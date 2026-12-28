import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import bugReportsRoutes from '../routes/bugReports.js';

// Mock DB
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
    if (req.headers['x-role'] === 'unauthorized') {
      throw new Error('Unauthorized');
    }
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

describe('Bug Reports Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(bugReportsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should return empty list for new project', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/bug-reports/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).data).toHaveLength(0);
  });

  it('should create bug report with valid data', async () => {
    vi.mocked(query)
      .mockResolvedValueOnce({ rows: [{ count: '0' }] } as any) // count check
      .mockResolvedValueOnce({
        rows: [{
          id: VALID_UUID, project_id: PROJECT_ID, user_id: 'u1',
          title: 'Test Bug', markdown: '## Bug', status: 'open',
          created_at: '2024-01-01',
        }],
      } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/bug-reports/${PROJECT_ID}`,
      payload: { title: 'Test Bug', markdown: '## Bug' },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.title).toBe('Test Bug');
    expect(body.data.status).toBe('open');
  });

  it('should reject missing title', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/bug-reports/${PROJECT_ID}`,
      payload: { markdown: '## Bug' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Title is required');
  });

  it('should reject missing markdown', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/bug-reports/${PROJECT_ID}`,
      payload: { title: 'Test Bug' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Markdown is required');
  });

  it('should reject oversized markdown', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/bug-reports/${PROJECT_ID}`,
      payload: { title: 'Test', markdown: 'x'.repeat(51 * 1024) },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('50KB');
  });

  it('should enforce per-project limit', async () => {
    vi.mocked(query).mockResolvedValueOnce({ rows: [{ count: '100' }] } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/bug-reports/${PROJECT_ID}`,
      payload: { title: 'Test', markdown: '## Bug' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Maximum');
  });

  it('should update status to valid value', async () => {
    vi.mocked(query).mockResolvedValue({
      rowCount: 1,
      rows: [{ id: VALID_UUID, status: 'resolved' }],
    } as any);

    const response = await app.inject({
      method: 'PATCH',
      url: `/bug-reports/${PROJECT_ID}/${VALID_UUID}`,
      payload: { status: 'resolved' },
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).data.status).toBe('resolved');
  });

  it('should reject invalid status', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/bug-reports/${PROJECT_ID}/${VALID_UUID}`,
      payload: { status: 'invalid_status' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Invalid status');
  });

  it('should delete by owner', async () => {
    vi.mocked(query)
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 'u1' }] } as any) // ownership check
      .mockResolvedValueOnce({ rowCount: 1 } as any); // delete

    const response = await app.inject({
      method: 'DELETE',
      url: `/bug-reports/${PROJECT_ID}/${VALID_UUID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).success).toBe(true);
  });

  it('should reject delete by non-owner non-admin', async () => {
    vi.mocked(query).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ user_id: 'other-user' }],
    } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/bug-reports/${PROJECT_ID}/${VALID_UUID}`,
      headers: { 'x-role': 'user' },
    });

    expect(response.statusCode).toBe(403);
  });

  it('should return 404 when deleting non-existent report', async () => {
    vi.mocked(query).mockResolvedValueOnce({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/bug-reports/${PROJECT_ID}/${VALID_UUID}`,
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
      url: `/bug-reports/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(404);
  });
});
