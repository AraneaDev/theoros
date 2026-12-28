/**
 * Static hosting: dashboard SPA, browser SDK, SDK downloads and documentation,
 * all from the same port as the API.
 *
 * Every directory is optional. In local development the dashboard runs on Vite
 * and the directories below usually do not exist.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';

const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

const YEAR = 'public, max-age=31536000, immutable';
const HOUR = 'public, max-age=3600';
const REVALIDATE = 'no-cache';

/** VitePress inlines its theme and hash-map scripts, so docs need 'unsafe-inline'. */
const DOCS_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'";

const STATIC_ROUTES = new Set(['/*', '/docs', '/docs/*', '/downloads/*', '/t.js', '/esm.mjs']);

const API_PREFIXES = ['/api', '/ingest', '/ws', '/health', '/downloads', '/docs'];

function dir(envValue: string | undefined, fallback: string): string | null {
  const resolved = envValue ? path.resolve(envValue) : path.join(REPO_ROOT, fallback);
  return existsSync(resolved) ? resolved : null;
}

function pathOf(request: FastifyRequest): string {
  return request.url.split('?', 1)[0]!;
}

/** True for requests served from disk, which should not count towards API rate limits. */
export function isStaticRequest(request: FastifyRequest): boolean {
  const route = request.routeOptions.url;
  return route !== undefined && STATIC_ROUTES.has(route);
}

/** Register static file routes. Must run before server.listen(). */
export async function registerStatic(server: FastifyInstance): Promise<void> {
  const dashboard = dir(process.env.DASHBOARD_PATH, 'dashboard/dist');
  const sdk = dir(process.env.SDK_PATH, 'sdk/browser/dist');
  const docs = dir(process.env.DOCS_PATH, 'docs/.vitepress/dist');
  const downloads = dir(process.env.SDK_DOWNLOADS_PATH, 'docs/public/downloads');

  if (docs) {
    server.get('/docs', (_request, reply) => reply.redirect('/docs/'));
    await server.register(fastifyStatic, {
      root: docs,
      prefix: '/docs/',
      decorateReply: false,
      redirect: true,
      extensions: ['html'], // clean URLs: /docs/en/manual/funnels
      cacheControl: false,
      preCompressed: true,
      setHeaders: (reply, file) => {
        reply.header('Cache-Control', file.includes('/assets/') ? YEAR : REVALIDATE);
        reply.header('Content-Security-Policy', DOCS_CSP);
      },
    });
  }

  if (downloads) {
    await server.register(fastifyStatic, { root: downloads, prefix: '/downloads/', decorateReply: false });
  }

  if (sdk) {
    await server.register(fastifyStatic, {
      root: sdk,
      prefix: '/',
      decorateReply: false,
      wildcard: false, // one route per file, so the dashboard can own /*
      cacheControl: false,
      preCompressed: true,
      setHeaders: (reply) => {
        reply.header('Cache-Control', HOUR);
        reply.header('Cross-Origin-Resource-Policy', 'cross-origin'); // embedded on other sites
      },
    });
  }

  if (dashboard) {
    await server.register(fastifyStatic, {
      root: dashboard,
      prefix: '/',
      cacheControl: false,
      preCompressed: true,
      setHeaders: (reply, file) => {
        reply.header('Cache-Control', file.includes('/assets/') ? YEAR : REVALIDATE);
      },
    });
  }

  // The dashboard routes client-side: any unknown page URL gets index.html
  server.setNotFoundHandler((request, reply) => {
    const url = pathOf(request);
    const isPage = request.method === 'GET'
      && !API_PREFIXES.some((prefix) => url === prefix || url.startsWith(prefix + '/'))
      && !path.extname(url);
    if (dashboard && isPage) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'Not found' });
  });
}
