import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import visitorsRoutes from '../routes/stats/visitors.js';

// Pattern-based query mock that returns data based on SQL content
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

    // Summary query: total_visitors, new_visitors, returning_visitors
    if (sqlLower.includes('total_visitors') && sqlLower.includes('new_visitors') && sqlLower.includes('returning_visitors') && !sqlLower.includes('generate_series')) {
      return Promise.resolve({
        rows: [{
          total_visitors: '120',
          new_visitors: '80',
          returning_visitors: '40',
        }],
      });
    }

    // Trend query: generate_series with daily new vs returning
    if (sqlLower.includes('generate_series') && sqlLower.includes('new_visitors') && sqlLower.includes('returning_visitors')) {
      return Promise.resolve({
        rows: [
          { date: '2026-01-25', new_visitors: '10', returning_visitors: '5' },
          { date: '2026-01-26', new_visitors: '12', returning_visitors: '8' },
          { date: '2026-01-27', new_visitors: '8', returning_visitors: '6' },
        ],
      });
    }

    // Frequency distribution: visits bucket with count
    if (sqlLower.includes('session_count') && sqlLower.includes("when session_count")) {
      return Promise.resolve({
        rows: [
          { visits: '1', count: '50', sort_order: 1 },
          { visits: '2', count: '30', sort_order: 2 },
          { visits: '3-5', count: '25', sort_order: 3 },
          { visits: '6-10', count: '10', sort_order: 4 },
          { visits: '11+', count: '5', sort_order: 5 },
        ],
      });
    }

    // Behavior comparison: vtype with avg_session_duration, avg_pages_per_session, bounce_rate
    if (sqlLower.includes('vtype') && sqlLower.includes('avg_session_duration') && sqlLower.includes('bounce_rate')) {
      return Promise.resolve({
        rows: [
          { vtype: 'new', avg_session_duration: '120', avg_pages_per_session: '2.5', bounce_rate: '55.0' },
          { vtype: 'returning', avg_session_duration: '240', avg_pages_per_session: '4.2', bounce_rate: '30.0' },
        ],
      });
    }

    // Default fallback
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

// Mock DB with pattern-based query
let queryMock = createQueryMock();
vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  default: {}
}));

// Mock cache to pass through (no caching between tests)
let cacheHitOverride = false;
vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`),
  withCache: vi.fn(async (_key: string, _ttl: number, fn: () => Promise<unknown>) => {
    if (cacheHitOverride) {
      const data = await fn();
      return { data, cacheHit: true };
    }
    const data = await fn();
    return { data, cacheHit: false };
  }),
}));

// Mock Auth
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    if (req.headers['x-deny-auth'] === 'true') {
      throw new Error('Unauthorized');
    }
    req.user = { id: 'u1', role: 'user' };
  }
}));

describe('Visitors Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(visitorsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = createQueryMock();
    cacheHitOverride = false;
  });

  afterAll(() => {
    app.close();
  });

  describe('GET /stats/:projectId/visitors', () => {
    const validProjectId = '550e8400-e29b-41d4-a716-446655440000';
    const baseUrl = `/stats/${validProjectId}/visitors`;

    it('should return summary data with totalVisitors, newVisitors, returningVisitors, returnRate', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
      expect(body.data.summary).toBeDefined();
      expect(body.data.summary.totalVisitors).toBe(120);
      expect(body.data.summary.newVisitors).toBe(80);
      expect(body.data.summary.returningVisitors).toBe(40);
      expect(typeof body.data.summary.returnRate).toBe('number');
      // returnRate = round((40 / 120) * 100, 1) = 33.3
      expect(body.data.summary.returnRate).toBe(33.3);
    });

    it('should return trend data with daily new/returning breakdown', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.trend).toBeDefined();
      expect(Array.isArray(body.data.trend)).toBe(true);
      expect(body.data.trend.length).toBe(3);
      expect(body.data.trend[0]).toHaveProperty('date');
      expect(body.data.trend[0]).toHaveProperty('newVisitors');
      expect(body.data.trend[0]).toHaveProperty('returningVisitors');
      expect(body.data.trend[0].newVisitors).toBe(10);
      expect(body.data.trend[0].returningVisitors).toBe(5);
    });

    it('should return frequency distribution with visits buckets', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.frequencyDistribution).toBeDefined();
      expect(Array.isArray(body.data.frequencyDistribution)).toBe(true);
      expect(body.data.frequencyDistribution.length).toBe(5);
      expect(body.data.frequencyDistribution[0]).toHaveProperty('visits');
      expect(body.data.frequencyDistribution[0]).toHaveProperty('count');
      expect(body.data.frequencyDistribution[0].visits).toBe('1');
      expect(body.data.frequencyDistribution[0].count).toBe(50);
    });

    it('should return behavior comparison for new vs returning', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.behaviorComparison).toBeDefined();
      expect(body.data.behaviorComparison.new).toBeDefined();
      expect(body.data.behaviorComparison.returning).toBeDefined();

      // New visitor metrics
      expect(body.data.behaviorComparison.new.avgSessionDuration).toBe(120);
      expect(body.data.behaviorComparison.new.avgPagesPerSession).toBe(2.5);
      expect(body.data.behaviorComparison.new.bounceRate).toBe(55);

      // Returning visitor metrics
      expect(body.data.behaviorComparison.returning.avgSessionDuration).toBe(240);
      expect(body.data.behaviorComparison.returning.avgPagesPerSession).toBe(4.2);
      expect(body.data.behaviorComparison.returning.bounceRate).toBe(30);
    });

    it('should support date range filtering with startDate and endDate', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `${baseUrl}?startDate=2026-01-01&endDate=2026-01-31`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
      expect(body.data.summary).toBeDefined();
      expect(body.data.trend).toBeDefined();

      // Verify that date params were passed to queries
      expect(queryMock).toHaveBeenCalled();
      const calls = queryMock.mock.calls;
      // At least one call should include the startDate as a parameter
      const hasDateParam = calls.some((call: any[]) => {
        const params = call[1];
        return Array.isArray(params) && params.some((p: any) =>
          typeof p === 'string' && p.includes('2026-01-01')
        );
      });
      expect(hasDateParam).toBe(true);
    });

    it('should return 400 for invalid date range (startDate after endDate)', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `${baseUrl}?startDate=2026-02-01&endDate=2026-01-01`,
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBeDefined();
    });

    it('should return 400 for invalid date format', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `${baseUrl}?startDate=not-a-date`,
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBeDefined();
    });

    it('should deny access for non-owned project', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 0, rows: [] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/660e8400-e29b-41d4-a716-446655440002/visitors',
      });

      expect(response.statusCode).toBe(404);
    });

    it('should require authentication', async () => {
      const response = await app.inject({
        method: 'GET',
        url: baseUrl,
        headers: { 'x-deny-auth': 'true' },
      });

      expect(response.statusCode).toBe(500);
    });

    it('should handle empty results gracefully (no visitors)', async () => {
      queryMock = createQueryMock({
        'total_visitors': { rows: [{}] },
        'generate_series': { rows: [] },
        'session_count': { rows: [] },
        'vtype': { rows: [] },
      });

      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);

      // Summary should default to zeroes
      expect(body.data.summary.totalVisitors).toBe(0);
      expect(body.data.summary.newVisitors).toBe(0);
      expect(body.data.summary.returningVisitors).toBe(0);
      expect(body.data.summary.returnRate).toBe(0);

      // Trend should be empty array
      expect(body.data.trend).toEqual([]);

      // Frequency should be empty array
      expect(body.data.frequencyDistribution).toEqual([]);

      // Behavior comparison should have zeroed-out values
      expect(body.data.behaviorComparison.new.avgSessionDuration).toBe(0);
      expect(body.data.behaviorComparison.new.avgPagesPerSession).toBe(0);
      expect(body.data.behaviorComparison.new.bounceRate).toBe(0);
      expect(body.data.behaviorComparison.returning.avgSessionDuration).toBe(0);
      expect(body.data.behaviorComparison.returning.avgPagesPerSession).toBe(0);
      expect(body.data.behaviorComparison.returning.bounceRate).toBe(0);
    });

    it('should set X-Cache header to MISS on first request', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      expect(response.headers['x-cache']).toBe('MISS');
    });

    it('should set X-Cache header to HIT on cache hit', async () => {
      cacheHitOverride = true;

      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      expect(response.headers['x-cache']).toBe('HIT');
    });

    it('should use the cache via withCache', async () => {
      const { withCache } = await import('../cache.js');

      await app.inject({ method: 'GET', url: baseUrl });

      expect(withCache).toHaveBeenCalled();
    });

    it('should return all four data sections in a single response', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toHaveProperty('summary');
      expect(body.data).toHaveProperty('trend');
      expect(body.data).toHaveProperty('frequencyDistribution');
      expect(body.data).toHaveProperty('behaviorComparison');
    });

    it('should handle only startDate without endDate', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `${baseUrl}?startDate=2026-01-01`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
    });

    it('should handle only endDate without startDate', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `${baseUrl}?endDate=2026-02-01`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
    });

    it('should reject invalid project ID format', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/not-a-uuid/visitors',
      });

      // The project access middleware validates UUID format
      expect(response.statusCode).toBe(400);
    });

    it('should return JSON content type', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.headers['content-type']).toContain('application/json');
    });

    it('should compute returnRate correctly when all visitors are new', async () => {
      queryMock = createQueryMock({
        'total_visitors': {
          rows: [{ total_visitors: '50', new_visitors: '50', returning_visitors: '0' }],
        },
      });

      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.summary.returnRate).toBe(0);
    });

    it('should compute returnRate correctly when all visitors are returning', async () => {
      queryMock = createQueryMock({
        'total_visitors': {
          rows: [{ total_visitors: '50', new_visitors: '0', returning_visitors: '50' }],
        },
      });

      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.summary.returnRate).toBe(100);
    });

    it('should parse integer values for summary fields', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      // Values should be numbers, not strings
      expect(typeof body.data.summary.totalVisitors).toBe('number');
      expect(typeof body.data.summary.newVisitors).toBe('number');
      expect(typeof body.data.summary.returningVisitors).toBe('number');
    });

    it('should parse integer values for trend entries', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      for (const entry of body.data.trend) {
        expect(typeof entry.newVisitors).toBe('number');
        expect(typeof entry.returningVisitors).toBe('number');
      }
    });

    it('should parse integer values for frequency distribution counts', async () => {
      const response = await app.inject({ method: 'GET', url: baseUrl });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      for (const entry of body.data.frequencyDistribution) {
        expect(typeof entry.count).toBe('number');
      }
    });
  });
});
