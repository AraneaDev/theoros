import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import fingerprintRulesRoutes from '../routes/fingerprintRules.js';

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

describe('Fingerprint Rules Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(fingerprintRulesRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should list fingerprint rules', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ id: VALID_UUID, pattern: '.*TypeError.*', group_name: 'Type Errors', priority: 1 }],
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/fingerprint-rules/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).data).toHaveLength(1);
  });

  it('should create a fingerprint rule', async () => {
    vi.mocked(query)
      .mockResolvedValueOnce({ rows: [{ count: '0' }] } as any)
      .mockResolvedValueOnce({
        rows: [{ id: VALID_UUID, pattern: '.*Error.*', group_name: 'All Errors', priority: 0 }],
      } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/fingerprint-rules/${PROJECT_ID}`,
      payload: { pattern: '.*Error.*', group_name: 'All Errors' },
    });

    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.payload).data.group_name).toBe('All Errors');
  });

  it('should reject invalid regex pattern', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/fingerprint-rules/${PROJECT_ID}`,
      payload: { pattern: '[invalid', group_name: 'Bad Pattern' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Invalid regex');
  });

  it('should reject missing pattern', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/fingerprint-rules/${PROJECT_ID}`,
      payload: { group_name: 'No Pattern' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Pattern is required');
  });

  it('should reject missing group name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/fingerprint-rules/${PROJECT_ID}`,
      payload: { pattern: '.*' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Group name is required');
  });

  it('should enforce per-project limit', async () => {
    vi.mocked(query).mockResolvedValueOnce({ rows: [{ count: '50' }] } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/fingerprint-rules/${PROJECT_ID}`,
      payload: { pattern: '.*', group_name: 'Over Limit' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Maximum');
  });

  it('should delete a fingerprint rule', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/fingerprint-rules/${PROJECT_ID}/${VALID_UUID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).success).toBe(true);
  });

  it('should return 404 for non-existent rule', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/fingerprint-rules/${PROJECT_ID}/${VALID_UUID}`,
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
      url: `/fingerprint-rules/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(404);
  });
});
