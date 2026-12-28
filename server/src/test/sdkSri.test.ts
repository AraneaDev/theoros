import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import { createHash } from 'node:crypto';

// Mock fs/promises
const statMock = vi.fn();
const readFileMock = vi.fn();
vi.mock('fs/promises', () => ({
  stat: (...args: any[]) => statMock(...args),
  readFile: (...args: any[]) => readFileMock(...args),
}));

describe('SDK SRI Endpoint', () => {
  let app: ReturnType<typeof Fastify>;

  beforeAll(async () => {
    const sdkSriRoutes = (await import('../routes/sdkSri.js')).default;
    app = Fastify();
    app.register(sdkSriRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should return a sha384 hash in JSON', async () => {
    const content = Buffer.from('console.log("tracker");');
    const expectedDigest = createHash('sha384').update(content).digest('base64');
    const expectedHash = `sha384-${expectedDigest}`;

    statMock.mockResolvedValue({ mtimeMs: 1000 });
    readFileMock.mockResolvedValue(content);

    const response = await app.inject({
      method: 'GET',
      url: '/sdk/sri',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.hash).toBe(expectedHash);
    expect(body.hash).toMatch(/^sha384-/);
  });

  it('should return JSON with a hash field', async () => {
    const content = Buffer.from('var t=1;');
    statMock.mockResolvedValue({ mtimeMs: 2000 });
    readFileMock.mockResolvedValue(content);

    const response = await app.inject({
      method: 'GET',
      url: '/sdk/sri',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('hash');
    expect(typeof body.hash).toBe('string');
  });

  it('should cache by mtime and not re-read file when mtime unchanged', async () => {
    const content = Buffer.from('(function(){})();');
    const mtime = 5000;

    statMock.mockResolvedValue({ mtimeMs: mtime });
    readFileMock.mockResolvedValue(content);

    // First request — reads the file
    const response1 = await app.inject({ method: 'GET', url: '/sdk/sri' });
    expect(response1.statusCode).toBe(200);
    const body1 = JSON.parse(response1.body);

    // Reset call counts (but keep the mock implementations)
    readFileMock.mockClear();
    statMock.mockClear();
    statMock.mockResolvedValue({ mtimeMs: mtime }); // same mtime

    // Second request — should use cache, not read file again
    const response2 = await app.inject({ method: 'GET', url: '/sdk/sri' });
    expect(response2.statusCode).toBe(200);
    const body2 = JSON.parse(response2.body);

    expect(body1.hash).toBe(body2.hash);
    expect(statMock).toHaveBeenCalledTimes(1);
    expect(readFileMock).not.toHaveBeenCalled();
  });

  it('should recompute hash when mtime changes', async () => {
    const content1 = Buffer.from('version1');
    const content2 = Buffer.from('version2');

    statMock.mockResolvedValue({ mtimeMs: 9000 });
    readFileMock.mockResolvedValue(content1);

    const response1 = await app.inject({ method: 'GET', url: '/sdk/sri' });
    expect(response1.statusCode).toBe(200);
    const hash1 = JSON.parse(response1.body).hash;

    // File changed — different mtime
    statMock.mockResolvedValue({ mtimeMs: 9999 });
    readFileMock.mockResolvedValue(content2);

    const response2 = await app.inject({ method: 'GET', url: '/sdk/sri' });
    expect(response2.statusCode).toBe(200);
    const hash2 = JSON.parse(response2.body).hash;

    expect(hash1).not.toBe(hash2);
  });

  it('should return 500 when SDK file is missing', async () => {
    statMock.mockRejectedValue(new Error('ENOENT: no such file or directory'));

    const response = await app.inject({
      method: 'GET',
      url: '/sdk/sri',
    });

    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Internal server error');
    expect(body.requestId).toBeDefined();
  });

  it('should return 500 when readFile fails', async () => {
    statMock.mockResolvedValue({ mtimeMs: 77777 });
    readFileMock.mockRejectedValue(new Error('permission denied'));

    const response = await app.inject({
      method: 'GET',
      url: '/sdk/sri',
    });

    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Internal server error');
    expect(body.requestId).toBeDefined();
  });

  it('should not require authentication', async () => {
    // SRI endpoint is public — no auth headers needed
    const content = Buffer.from('public-sdk');
    statMock.mockResolvedValue({ mtimeMs: 30000 });
    readFileMock.mockResolvedValue(content);

    const response = await app.inject({
      method: 'GET',
      url: '/sdk/sri',
      // No authorization header
    });

    expect(response.statusCode).toBe(200);
  });

  it('should return JSON content type', async () => {
    const content = Buffer.from('sdk-content');
    statMock.mockResolvedValue({ mtimeMs: 40000 });
    readFileMock.mockResolvedValue(content);

    const response = await app.inject({
      method: 'GET',
      url: '/sdk/sri',
    });

    expect(response.headers['content-type']).toContain('application/json');
  });
});
