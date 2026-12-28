import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { corsOptionsFor } from '../cors.js';
import { registerStatic } from '../static.js';

const ENV = ['DASHBOARD_PATH', 'SDK_PATH', 'DOCS_PATH', 'SDK_DOWNLOADS_PATH'] as const;

describe('single-port hosting', () => {
  let root: string;
  let app: FastifyInstance;
  const saved: Record<string, string | undefined> = {};

  function file(name: string, content: string, compress = false) {
    const target = path.join(root, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
    if (compress) writeFileSync(target + '.gz', gzipSync(content));
  }

  const get = (url: string) => app.inject({ url, headers: { 'accept-encoding': 'gzip' } });

  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), 'ut-static-'));
    file('dashboard/index.html', 'DASHBOARD');
    file('dashboard/favicon.svg', '<svg/>');
    file('dashboard/assets/app-abc.js', 'app()', true);
    file('sdk/t.js', 'track()', true);
    file('docs/index.html', 'DOCS');
    file('docs/en/manual/funnels.html', 'FUNNELS');
    file('downloads/sdk.zip', 'zip');
    for (const key of ENV) saved[key] = process.env[key];
    process.env.DASHBOARD_PATH = path.join(root, 'dashboard');
    process.env.SDK_PATH = path.join(root, 'sdk');
    process.env.DOCS_PATH = path.join(root, 'docs');
    process.env.SDK_DOWNLOADS_PATH = path.join(root, 'downloads');

    app = Fastify();
    app.register(cors, { delegator: corsOptionsFor(['https://stats.example']) });
    app.register(async (instance) => registerStatic(instance));
    app.post('/ingest', async () => ({ ok: true }));
    app.post('/api/v1/projects', async () => ({ ok: true }));
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    for (const key of ENV) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    rmSync(root, { recursive: true, force: true });
  });

  it.each(['/', '/login', '/errors/abc123?range=7d'])('serves the dashboard at %s', async (url) => {
    const res = await get(url);
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('DASHBOARD');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it.each(['/api/nope', '/missing.js', '/docs/nope'])('returns a JSON 404 for %s', async (url) => {
    const res = await get(url);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Not found' });
  });

  it('serves hashed assets compressed and cached for a year', async () => {
    const res = await get('/assets/app-abc.js');
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('serves files without a compressed variant', async () => {
    const res = await get('/favicon.svg');
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('<svg/>');
  });

  it('serves docs with clean URLs and their own CSP', async () => {
    expect((await get('/docs')).headers.location).toBe('/docs/');
    expect((await get('/docs/')).body).toBe('DOCS');
    const page = await get('/docs/en/manual/funnels');
    expect(page.body).toBe('FUNNELS');
    expect(page.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
  });

  it('lets any website load the SDK and send events', async () => {
    const headers = { origin: 'https://customer.example' };
    const sdk = await app.inject({ url: '/t.js', headers });
    expect(sdk.headers['access-control-allow-origin']).toBe('*');
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/ingest',
      headers: { ...headers, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-api-key' },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('*');
    expect(preflight.headers['access-control-allow-headers']).toContain('X-API-Key');
  });

  it('keeps the API closed to other websites', async () => {
    const call = (origin: string) => app.inject({ method: 'POST', url: '/api/v1/projects', headers: { origin } });
    expect((await call('https://customer.example')).headers['access-control-allow-origin']).toBeUndefined();
    expect((await call('https://stats.example')).headers['access-control-allow-origin']).toBe('https://stats.example');
  });
});
