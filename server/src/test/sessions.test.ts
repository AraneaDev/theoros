import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import sessionsRoutes from '../routes/stats/sessions.js';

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
  validateElementParam: vi.fn((element?: string) => {
    if (!element) return { valid: true, value: null };
    return { valid: true, value: element.trim() };
  }),
  validateSessionId: vi.fn((sessionId: string) => {
    if (!sessionId || typeof sessionId !== 'string') return false;
    if (sessionId.length > 128) return false;
    return /^[a-zA-Z0-9_-]+$/.test(sessionId);
  }),
  escapeLikePattern: vi.fn((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&')),
}));

vi.mock('../utils/filters.js', () => ({
  parseFilterParams: vi.fn().mockReturnValue({}),
  buildFilterClause: vi.fn().mockReturnValue({ filterClause: '', filterParams: [] }),
  filterHash: vi.fn().mockReturnValue(''),
  isEmptyFilter: vi.fn().mockReturnValue(true),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { validateDateRange, validateUrlParam, validateElementParam, validateSessionId, escapeLikePattern } from '../utils/validation.js';

describe('Sessions Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(sessionsRoutes);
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
    vi.mocked(validateElementParam).mockImplementation((element?: string) => {
      if (!element) return { valid: true, value: null };
      return { valid: true, value: element.trim() };
    });
    vi.mocked(validateSessionId).mockImplementation((sessionId: string) => {
      if (!sessionId || typeof sessionId !== 'string') return false;
      if (sessionId.length > 128) return false;
      return /^[a-zA-Z0-9_-]+$/.test(sessionId);
    });
    vi.mocked(escapeLikePattern).mockImplementation((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&'));
  });

  afterAll(() => {
    app.close();
  });

  it('should return paginated session list', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '2' }] } as any;
      }
      return {
        rows: [
          { session_id: 's1', start_time: '2024-01-15T10:00:00Z', last_active: '2024-01-15T10:05:00Z', event_count: '5', user_agent: 'Chrome', viewport: '1920x1080', referrer: 'https://google.com' },
          { session_id: 's2', start_time: '2024-01-15T09:00:00Z', last_active: '2024-01-15T09:02:00Z', event_count: '3', user_agent: 'Firefox', viewport: '1366x768', referrer: null },
        ]
      } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(2);
    expect(body.data[0].session_id).toBe('s1');
    expect(body.pagination).toBeDefined();
    expect(body.pagination.total).toBe(2);
  });

  it('should include X-Cache header', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [{ total: '0' }] } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions',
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
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '1' }] } as any;
      }
      return {
        rows: [
          { session_id: 's1', start_time: '2024-01-15T10:00:00Z', last_active: '2024-01-15T10:05:00Z', event_count: '5', user_agent: null, viewport: null, referrer: null },
        ]
      } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions?startDate=2024-01-01&endDate=2024-01-31',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(1);

    // Verify date filtering is applied to the count query
    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT session_id) as total'));
    expect(countCall).toBeDefined();
    const countSql = countCall![0] as string;
    expect(countSql).toContain('created_at >=');
    expect(countSql).toContain('created_at <');
  });

  it('should include date filter in session_stats CTE', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-06-01'),
      end: new Date('2024-06-30'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions?startDate=2024-06-01&endDate=2024-06-30',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const mainCall = calls.find(c => (c[0] as string).includes('session_stats'));
    if (mainCall) {
      const sql = mainCall[0] as string;
      expect(sql).toContain('created_at >=');
      expect(sql).toContain('created_at <');
    }
  });

  it('should reject invalid date range', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: false,
      error: 'Invalid startDate format',
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions?startDate=not-a-date',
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
      url: '/stats/test-project/sessions?startDate=2024-12-31&endDate=2024-01-01',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('startDate must be before endDate');
  });

  it('should work without date range', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT session_id) as total'));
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
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions?startDate=2024-01-01',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT session_id) as total'));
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
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions?endDate=2024-12-31',
    });

    expect(response.statusCode).toBe(200);

    const calls = vi.mocked(query).mock.calls;
    const countCall = calls.find(c => (c[0] as string).includes('COUNT(DISTINCT session_id) as total'));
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
      if (sql.includes('DISTINCT session_id FROM events') && sql.includes('ILIKE')) {
        return { rows: [{ session_id: 's1' }] } as any;
      }
      if (sql.includes('COUNT(DISTINCT session_id) as total')) {
        return { rows: [{ total: '1' }] } as any;
      }
      return {
        rows: [{ session_id: 's1', start_time: '2024-01-15T10:00:00Z', last_active: '2024-01-15T10:05:00Z', event_count: '5', user_agent: null, viewport: null, referrer: null }]
      } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions?url=home&startDate=2024-01-01&endDate=2024-06-30',
    });

    expect(response.statusCode).toBe(200);

    // Check the filter query includes both date and url filters
    const calls = vi.mocked(query).mock.calls;
    const filterCall = calls.find(c => (c[0] as string).includes('DISTINCT session_id FROM events') && (c[0] as string).includes('ILIKE'));
    if (filterCall) {
      const sql = filterCall[0] as string;
      expect(sql).toContain('ILIKE');
      expect(sql).toContain('created_at >=');
      expect(sql).toContain('created_at <');
    }
  });

  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions',
    });

    expect(response.statusCode).toBe(403);
  });

  it('should return session detail by sessionId', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [
        { id: 1, session_id: 'sess_abc123', event_type: 'pageview', created_at: '2024-01-15T10:00:00Z' },
        { id: 2, session_id: 'sess_abc123', event_type: 'click', created_at: '2024-01-15T10:01:00Z' },
      ]
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions/sess_abc123',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(2);
  });

  it('should reject invalid session ID format', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/sessions/invalid session!@#',
    });

    expect(response.statusCode).toBe(400);
  });
});
