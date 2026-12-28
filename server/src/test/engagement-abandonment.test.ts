import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import engagementRoutes from '../routes/stats/engagement.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock cache
vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`),
  withCache: vi.fn(async (_key: string, _ttl: number, fn: () => Promise<unknown>) => {
    const data = await fn();
    return { data, cacheHit: false };
  }),
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(true),
}));

// Mock Middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { id: 'u1', role: 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';

describe('Form Abandonment Endpoint', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(engagementRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should return form abandonment data with fields', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      // Form abandonment query (has abandoned CTE and last_inputs)
      if (sqlLower.includes('abandoned') && sqlLower.includes('last_inputs')) {
        return {
          rows: [
            { field_name: 'email', field_type: 'email', abandonment_count: '15' },
            { field_name: 'phone', field_type: 'tel', abandonment_count: '8' },
            { field_name: 'address', field_type: 'text', abandonment_count: '3' },
          ]
        } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/engagement/form-abandonment`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.fields).toBeDefined();
    expect(body.data.fields).toHaveLength(3);
    expect(body.data.fields[0].field_name).toBe('email');
    expect(body.data.fields[0].abandonment_count).toBe('15');
  });

  it('should return empty fields when no abandonment data', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/engagement/form-abandonment`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.fields).toEqual([]);
  });

  it('should accept date range filtering', async () => {
    const { validateDateRange } = await import('../utils/validation.js');
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/engagement/form-abandonment?startDate=2024-01-01&endDate=2024-01-31`,
    });

    expect(response.statusCode).toBe(200);
  });

  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/engagement/form-abandonment`,
    });

    expect(response.statusCode).toBe(403);
  });

  it('should include X-Cache header', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/engagement/form-abandonment`,
    });

    expect(response.headers['x-cache']).toBe('MISS');
  });
});
