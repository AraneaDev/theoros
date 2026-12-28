import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import pagesRoutes from '../routes/stats/pages.js';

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
    if (req.headers['x-role'] === 'unauthorized') {
      throw new Error('Unauthorized');
    }
    req.user = { id: 'u1', role: 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
  validateUrlParam: vi.fn((url?: string) => {
    if (!url) return { valid: true, value: null };
    return { valid: true, value: url.trim() };
  }),
  escapeLikePattern: vi.fn((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&')),
}));

vi.mock('../utils/filters.js', () => ({
  parseFilterParams: vi.fn().mockReturnValue({}),
  buildFilterClause: vi.fn().mockReturnValue({ filterClause: '', filterParams: [] }),
  filterHash: vi.fn().mockReturnValue(''),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { validateDateRange, validateUrlParam, escapeLikePattern } from '../utils/validation.js';

describe('Pages Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(pagesRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
    vi.mocked(validateDateRange).mockReturnValue({ valid: true, start: null, end: null } as any);
    vi.mocked(validateUrlParam).mockImplementation((url?: string) => {
      if (!url) return { valid: true, value: null };
      return { valid: true, value: url.trim() };
    });
    vi.mocked(escapeLikePattern).mockImplementation((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&'));
  });

  afterAll(() => {
    app.close();
  });

  it('should return paginated page stats', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT') && !sql.includes('page_stats')) {
        return { rows: [{ total: '2' }] } as any;
      }
      return {
        rows: [
          { url: '/home', views: '10', visitors: '5', bounce_rate: '50.0', entry_count: '3', exit_count: '2' },
          { url: '/about', views: '5', visitors: '3', bounce_rate: '33.3', entry_count: '1', exit_count: '1' },
        ]
      } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(2);
    expect(body.data[0].url).toBe('/home');
    expect(body.pagination).toBeDefined();
    expect(body.pagination.total).toBe(2);
  });

  it('should include X-Cache header', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [{ total: '0' }] } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages',
    });

    expect(response.headers['x-cache']).toBe('MISS');
  });

  it('should accept date range query params', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT')) {
        return { rows: [{ total: '1' }] } as any;
      }
      return {
        rows: [
          { url: '/home', views: '3', visitors: '2', bounce_rate: '0', entry_count: '1', exit_count: '1' },
        ]
      } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?startDate=2024-01-01&endDate=2024-01-31',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(1);

    // Verify that query was called with date params
    const calls = vi.mocked(query).mock.calls;
    // The count query should include date filter
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT'));
    expect(countCall).toBeDefined();
    const countSql = countCall![0] as string;
    expect(countSql).toContain('created_at >=');
    expect(countSql).toContain('created_at <');
  });

  it('should include date filter in all CTEs', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-06-01'),
      end: new Date('2024-06-30'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?startDate=2024-06-01&endDate=2024-06-30',
    });

    expect(response.statusCode).toBe(200);

    // Check the main query includes date filters in all CTEs
    const calls = vi.mocked(query).mock.calls;
    const mainCall = calls.find(c => (c[0] as string).includes('page_stats'));
    if (mainCall) {
      const sql = mainCall[0] as string;
      // page_stats CTE
      expect(sql).toContain('created_at >=');
      expect(sql).toContain('created_at <');
      // session_pages CTE (single-pass for bounce/entry/exit)
      const sessionSection = sql.split('session_pages')[1];
      expect(sessionSection).toContain('created_at >=');
    }
  });

  it('should reject invalid date range', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: false,
      error: 'Invalid startDate format',
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?startDate=invalid-date',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('Invalid startDate');
  });

  it('should reject when startDate is after endDate', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: false,
      error: 'startDate must be before endDate',
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?startDate=2024-12-31&endDate=2024-01-01',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('startDate must be before endDate');
  });

  it('should work without date range (no filtering)', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages',
    });

    expect(response.statusCode).toBe(200);

    // The count query should NOT include date filter
    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT'));
    const countSql = countCall![0] as string;
    expect(countSql).not.toContain('created_at >=');
    expect(countSql).not.toContain('created_at <');
  });

  it('should support startDate only', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: null,
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?startDate=2024-01-01',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT'));
    const countSql = countCall![0] as string;
    expect(countSql).toContain('created_at >=');
    expect(countSql).not.toContain('created_at <');
  });

  it('should support endDate only', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: null,
      end: new Date('2024-12-31'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?endDate=2024-12-31',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT'));
    const countSql = countCall![0] as string;
    expect(countSql).not.toContain('created_at >=');
    expect(countSql).toContain('created_at <');
  });

  it('should combine url filter with date range', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-06-30'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT')) {
        return { rows: [{ total: '1' }] } as any;
      }
      return {
        rows: [{ url: '/home', views: '2', visitors: '1', bounce_rate: '0', entry_count: '1', exit_count: '1' }]
      } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages?url=home&startDate=2024-01-01&endDate=2024-06-30',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT'));
    const countSql = countCall![0] as string;
    expect(countSql).toContain('ILIKE');
    expect(countSql).toContain('created_at >=');
    expect(countSql).toContain('created_at <');
  });

  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/pages',
    });

    expect(response.statusCode).toBe(403);
  });
});
