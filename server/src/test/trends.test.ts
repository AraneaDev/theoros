import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import trendsRoutes from '../routes/stats/trends.js';

// Pattern-based query mock
function createQueryMock(overrides: Record<string, any> = {}) {
  return vi.fn().mockImplementation((sql: string, params?: any[]) => {
    const sqlLower = sql.toLowerCase();

    // Check overrides first
    for (const [pattern, result] of Object.entries(overrides)) {
      if (sqlLower.includes(pattern.toLowerCase())) {
        return Promise.resolve(result);
      }
    }

    // Ownership check (projects table with owner_id)
    if (sqlLower.includes('from projects') && sqlLower.includes('owner_id')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0] }] });
    }

    // Trend query (date_trunc with group by and order by)
    if (sqlLower.includes('date_trunc') && sqlLower.includes('group by') && sqlLower.includes('order by')) {
      return Promise.resolve({ rows: [
        { date: '2026-01-15', count: '10' },
        { date: '2026-01-16', count: '15' },
        { date: '2026-01-17', count: '20' },
      ] });
    }

    // Prior period total
    if (sqlLower.includes('as total') && !sqlLower.includes('date_trunc')) {
      return Promise.resolve({ rows: [{ total: '30' }] });
    }

    // Default fallback
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

let queryMock = createQueryMock();
vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  default: {}
}));

vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`),
  withCache: vi.fn(async (_key: string, _ttl: number, fn: () => Promise<unknown>) => {
    const data = await fn();
    return { data, cacheHit: false };
  }),
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { id: 'u1', role: 'user' };
  }
}));

describe('Trends Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(trendsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = createQueryMock();
  });

  afterAll(() => {
    app.close();
  });

  it('should return trends for valid metric and granularity', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=day'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data).toBeDefined();
    expect(body.data.trend).toBeDefined();
    expect(Array.isArray(body.data.trend)).toBe(true);
    expect(body.data.summary).toBeDefined();
    expect(body.data.summary.total).toBeDefined();
    expect(body.data.summary.average).toBeDefined();
    expect(typeof body.data.summary.change_percent).not.toBe('undefined');
  });

  it('should return 400 for missing metric', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?granularity=day'
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('metric');
  });

  it('should return 400 for invalid metric', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=invalid&granularity=day'
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('metric');
  });

  it('should return 400 for missing granularity', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews'
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('granularity');
  });

  it('should return 400 for invalid granularity', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=hour'
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toContain('granularity');
  });

  it('should accept all valid metrics', async () => {
    for (const metric of ['pageviews', 'sessions', 'errors', 'performance']) {
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=${metric}&granularity=day`
      });
      expect(response.statusCode).toBe(200);
    }
  });

  it('should accept all valid granularities', async () => {
    for (const granularity of ['day', 'week', 'month']) {
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=${granularity}`
      });
      expect(response.statusCode).toBe(200);
    }
  });

  it('should handle date range parameters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=day&startDate=2026-01-01&endDate=2026-01-31'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data.trend).toBeDefined();
    expect(body.data.summary).toBeDefined();
  });

  it('should compute change_percent from prior period', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=day'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // Current total = 10 + 15 + 20 = 45, prior total = 30
    // Change = ((45 - 30) / 30) * 100 = 50%
    expect(body.data.summary.change_percent).toBe(50);
  });

  it('should return null change_percent when no prior data', async () => {
    queryMock = createQueryMock({
      'as total': { rows: [{ total: null }] }
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=day'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data.summary.change_percent).toBeNull();
  });

  it('should deny access for non-owned project', async () => {
    queryMock = createQueryMock({
      'from projects': { rowCount: 0, rows: [] }
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/660e8400-e29b-41d4-a716-446655440002/trends?metric=pageviews&granularity=day'
    });

    expect(response.statusCode).toBe(404);
  });

  it('should compute correct summary values', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=sessions&granularity=week'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // Total = 10 + 15 + 20 = 45
    expect(body.data.summary.total).toBe(45);
    // Average = 45 / 3 = 15
    expect(body.data.summary.average).toBe(15);
  });

  it('should use cache', async () => {
    const { withCache } = await import('../cache.js');

    await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000/trends?metric=pageviews&granularity=day'
    });

    expect(withCache).toHaveBeenCalled();
  });
});
