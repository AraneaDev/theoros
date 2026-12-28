import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import sourceMapsRoutes from '../routes/sourceMaps.js';

vi.mock('../db.js', () => {
  const queryFn = vi.fn();
  return {
    query: queryFn,
    withTransaction: vi.fn().mockImplementation(async (fn: any) => fn({ query: queryFn })),
    default: {},
  };
});

vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(true),
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { id: 'u1', role: req.headers['x-role'] || 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
  hasMinimumRole: vi.fn().mockReturnValue(true),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  notFound: (reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` }),
  forbidden: (reply: any, msg = 'Access denied') => reply.code(403).send({ error: msg }),
}));

vi.mock('../utils/logger.js', () => ({
  createServiceLogger: vi.fn().mockReturnValue({
    info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  }),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';
const VALID_UUID = '00000000-0000-0000-0000-000000000001';

const VALID_SOURCE_MAP = {
  version: 3,
  sources: ['src/app.ts'],
  mappings: 'AAAA',
  names: [],
};

describe('Source Maps Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(sourceMapsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should upload valid source map', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ id: VALID_UUID, project_id: PROJECT_ID, filename: 'app.js', version: '1.0', created_at: '2024-01-01' }],
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/upload`,
      payload: { filename: 'app.js', version: '1.0', source_map: VALID_SOURCE_MAP },
    });

    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.payload).data.filename).toBe('app.js');
  });

  it('should reject invalid source map format', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/upload`,
      payload: { filename: 'app.js', source_map: { foo: 'bar' } },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Invalid source map');
  });

  it('should reject missing filename', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/upload`,
      payload: { source_map: VALID_SOURCE_MAP },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Filename is required');
  });

  it('should reject missing source_map', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/upload`,
      payload: { filename: 'app.js' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('source_map must be');
  });

  it('should resolve frame with matching source map', async () => {
    vi.mocked(query).mockResolvedValue({
      rowCount: 1,
      rows: [{ source_map: VALID_SOURCE_MAP }],
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/resolve`,
      payload: { frames: [{ file: 'app.js', line: 1, column: 0 }] },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data[0].sourceMapFound).toBe(true);
  });

  it('should return null for frame with no source map', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/resolve`,
      payload: { frames: [{ file: 'unknown.js', line: 1, column: 0 }] },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data[0]).toBeNull();
  });

  it('should list uploaded source maps', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ id: VALID_UUID, filename: 'app.js', version: '1.0', created_at: '2024-01-01' }],
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/source-maps/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).data).toHaveLength(1);
  });

  it('should delete a source map', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/source-maps/${PROJECT_ID}/${VALID_UUID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).success).toBe(true);
  });

  it('should return 404 for non-existent source map', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/source-maps/${PROJECT_ID}/${VALID_UUID}`,
    });

    expect(response.statusCode).toBe(404);
  });

  it('should deny access for non-member', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(404).send({ error: 'Project not found' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/source-maps/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(404);
  });

  it('should reject resolve with empty frames', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/source-maps/${PROJECT_ID}/resolve`,
      payload: { frames: [] },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('frames array is required');
  });
});
