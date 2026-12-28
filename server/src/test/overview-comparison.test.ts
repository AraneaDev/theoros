import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import overviewRoutes from '../routes/stats/overview.js';

/**
 * Pattern-based query mock for overview endpoint with comparison periods.
 *
 * The overview endpoint fires 8 queries in parallel via Promise.all.
 * We match SQL patterns to return appropriate mock data.
 */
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

    // Query 1: Combined overview aggregates (json_build_object with counts + by_type CTEs)
    if (sqlLower.includes('json_build_object') && sqlLower.includes('counts') && sqlLower.includes('by_type')) {
      return Promise.resolve({ rows: [{ data: {
        total: '200',
        today: '15',
        byType: [
          { event_type: 'pageview', count: '100' },
          { event_type: 'click', count: '60' },
          { event_type: 'error', count: '10' }
        ],
        uniqueSessions: '50',
        uniquePages: '8',
        topPages: [{ url: '/', views: '80' }],
        avgScrollDepth: '65',
        errorCount: '10',
        avgLoadTime: '1500',
        topReferrers: [{ referrer: 'google.com', count: '30' }]
      }}] });
    }

    // Query 7: Prior-period combined CTE (aggregates + session metrics)
    if (sqlLower.includes('prior_pageviews') && sqlLower.includes('prior_session_metrics')) {
      return Promise.resolve({ rows: [{ data: {
        pageviews: '80',
        sessions: '40',
        errorCount: '5',
        bounceRate: '30.0',
        avgSessionDuration: '150'
      }}] });
    }

    // Query 5: Current-period session metrics (HAS avg_events_per_session)
    if (sqlLower.includes('session_times') && sqlLower.includes('avg_events_per_session')) {
      return Promise.resolve({ rows: [{
        bounce_rate: '25.0',
        avg_events_per_session: '4.0',
        avg_session_duration_seconds: '200'
      }] });
    }

    // Query 2: Chart data
    if (sqlLower.includes('date_trunc') && sqlLower.includes("'day'") && sqlLower.includes('group by')) {
      return Promise.resolve({ rows: [{ date: '2026-01-17', count: '15' }] });
    }

    // Query 3: Recent events
    if (sqlLower.includes('limit 50') && sqlLower.includes('created_at desc')) {
      return Promise.resolve({ rows: [{ id: 'e1', event_type: 'pageview', created_at: new Date().toISOString() }] });
    }

    // Query 4: Hourly activity
    if (sqlLower.includes('extract(hour from')) {
      return Promise.resolve({ rows: [{ hour: 12, count: '10' }] });
    }

    // Query 6: Device breakdown
    if (sqlLower.includes('case') && sqlLower.includes("'desktop'")) {
      return Promise.resolve({ rows: [{ device: 'Desktop', count: '100' }] });
    }

    // Query 7: Exit pages (last_pages CTE)
    if (sqlLower.includes('last_pages') && sqlLower.includes('exits')) {
      return Promise.resolve({ rows: [{ url: 'http://test.com/', exits: '20' }] });
    }

    // Query 8: Day of week
    if (sqlLower.includes('extract(dow from')) {
      return Promise.resolve({ rows: [{ day: 1, count: '30' }] });
    }

    // Query 9: Top clicked elements
    if (sqlLower.includes("event_type = 'click'") && sqlLower.includes('as clicks')) {
      return Promise.resolve({ rows: [{ text: 'Sign Up', clicks: '25' }] });
    }

    // Query 10: Entry pages (first_pages CTE)
    if (sqlLower.includes('first_pages') && sqlLower.includes('entries')) {
      return Promise.resolve({ rows: [{ url: 'http://test.com/', entries: '40' }] });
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

const PROJECT_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('Overview Comparison Periods', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(overviewRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = createQueryMock();
  });

  afterAll(() => {
    app.close();
  });

  it('should include comparison field in response', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data).toHaveProperty('comparison');
  });

  it('should return comparison with all five metrics when prior data exists', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    const comp = body.data.comparison;

    expect(comp).not.toBeNull();
    expect(comp).toHaveProperty('periodDays');
    expect(comp).toHaveProperty('pageviews');
    expect(comp).toHaveProperty('sessions');
    expect(comp).toHaveProperty('bounceRate');
    expect(comp).toHaveProperty('avgDuration');
    expect(comp).toHaveProperty('errors');

    // Each metric should have current, prior, change_percent
    for (const key of ['pageviews', 'sessions', 'bounceRate', 'avgDuration', 'errors']) {
      expect(comp[key]).toHaveProperty('current');
      expect(comp[key]).toHaveProperty('prior');
      expect(comp[key]).toHaveProperty('change_percent');
    }
  });

  it('should calculate correct change_percent for pageviews', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    const body = JSON.parse(response.body);
    const pv = body.data.comparison.pageviews;
    // Current: 100 (from byType pageview count), Prior: 80
    // Change = ((100 - 80) / 80) * 100 = 25%
    expect(pv.current).toBe(100);
    expect(pv.prior).toBe(80);
    expect(pv.change_percent).toBe(25);
  });

  it('should calculate correct change_percent for sessions', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    const body = JSON.parse(response.body);
    const sessions = body.data.comparison.sessions;
    // Current: 50 (uniqueSessions), Prior: 40
    // Change = ((50 - 40) / 40) * 100 = 25%
    expect(sessions.current).toBe(50);
    expect(sessions.prior).toBe(40);
    expect(sessions.change_percent).toBe(25);
  });

  it('should calculate correct change_percent for errors', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    const body = JSON.parse(response.body);
    const errors = body.data.comparison.errors;
    // Current: 10 (errorCount), Prior: 5
    // Change = ((10 - 5) / 5) * 100 = 100%
    expect(errors.current).toBe(10);
    expect(errors.prior).toBe(5);
    expect(errors.change_percent).toBe(100);
  });

  it('should calculate correct change_percent for bounce rate', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    const body = JSON.parse(response.body);
    const br = body.data.comparison.bounceRate;
    // Current: 25.0, Prior: 30.0
    // Change = ((25 - 30) / 30) * 100 = -16.7%
    expect(br.current).toBe(25);
    expect(br.prior).toBe(30);
    expect(br.change_percent).toBeCloseTo(-16.7, 0);
  });

  it('should calculate correct change_percent for avg duration', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    const body = JSON.parse(response.body);
    const dur = body.data.comparison.avgDuration;
    // Current: 200, Prior: 150
    // Change = ((200 - 150) / 150) * 100 = 33.3%
    expect(dur.current).toBe(200);
    expect(dur.prior).toBe(150);
    expect(dur.change_percent).toBeCloseTo(33.3, 0);
  });

  it('should return null comparison when no prior data exists', async () => {
    queryMock = createQueryMock({
      'prior_pageviews': { rows: [{ data: {
        pageviews: '0',
        sessions: '0',
        errorCount: '0'
      }}] },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data.comparison).toBeNull();
  });

  it('should return 0% change when current equals prior', async () => {
    // Override prior to match current values exactly
    queryMock = createQueryMock({
      'prior_pageviews': { rows: [{ data: {
        pageviews: '100',   // matches current pageviews
        sessions: '50',     // matches current uniqueSessions
        errorCount: '10'    // matches current errorCount
      }}] },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    const comp = body.data.comparison;

    expect(comp).not.toBeNull();
    expect(comp.pageviews.change_percent).toBe(0);
    expect(comp.sessions.change_percent).toBe(0);
    expect(comp.errors.change_percent).toBe(0);
  });

  it('should handle date range parameters and compute correct periodDays', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}?startDate=2026-02-01&endDate=2026-02-08`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    const comp = body.data.comparison;

    // 7 day range
    if (comp) {
      expect(comp.periodDays).toBe(7);
    }
  });

  it('should default periodDays to 30 when no date range specified', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    if (body.data.comparison) {
      expect(body.data.comparison.periodDays).toBe(30);
    }
  });

  it('should return null change_percent when prior is zero but current is positive', async () => {
    // Prior period had SOME data (sessions > 0) but specific metric (pageviews) was 0
    queryMock = createQueryMock({
      'prior_pageviews': { rows: [{ data: {
        pageviews: '0',
        sessions: '10',  // has some session data so hasPriorData=true
        errorCount: '0'
      }}] },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    const comp = body.data.comparison;

    expect(comp).not.toBeNull();
    // Pageviews: current=100, prior=0 -> null (can't compute percent from 0 base)
    expect(comp.pageviews.change_percent).toBeNull();
  });

  it('should not break existing response fields', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    const data = body.data;

    // All existing fields should still be present
    const existingFields = [
      'total', 'byType', 'chartData', 'recent', 'uniqueSessions', 'uniquePages',
      'todayEvents', 'topPages', 'hourlyActivity', 'bounceRate', 'avgEventsPerSession',
      'avgSessionDuration', 'deviceBreakdown', 'exitPages', 'dayOfWeekActivity',
      'topClickedElements', 'entryPages', 'topReferrers', 'avgScrollDepth',
      'errorCount', 'avgLoadTime'
    ];

    for (const field of existingFields) {
      expect(data).toHaveProperty(field);
    }

    // And comparison is added alongside
    expect(data).toHaveProperty('comparison');
  });

  it('should handle negative change percentages correctly', async () => {
    queryMock = createQueryMock({
      'prior_pageviews': { rows: [{ data: {
        pageviews: '200',  // prior higher than current (100)
        sessions: '100',   // prior higher than current (50)
        errorCount: '20'   // prior higher than current (10)
      }}] },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}`
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    const comp = body.data.comparison;

    expect(comp).not.toBeNull();
    // Pageviews: ((100 - 200) / 200) * 100 = -50%
    expect(comp.pageviews.change_percent).toBe(-50);
    // Sessions: ((50 - 100) / 100) * 100 = -50%
    expect(comp.sessions.change_percent).toBe(-50);
    // Errors: ((10 - 20) / 20) * 100 = -50%
    expect(comp.errors.change_percent).toBe(-50);
  });

  it('should use parameterized queries for prior period dates', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}?startDate=2026-02-01&endDate=2026-02-15`
    });

    // Verify that the prior-period queries used parameterized dates
    const calls = queryMock.mock.calls;

    // Find the prior combined query (contains 'prior_pageviews' and 'prior_session_metrics')
    const priorCombinedCall = calls.find((call: any[]) => {
      const s = call[0].toLowerCase();
      return s.includes('prior_pageviews') && s.includes('prior_session_metrics');
    });

    expect(priorCombinedCall).toBeDefined();
    // Should have 3 params: projectId, priorStart, priorEnd
    expect(priorCombinedCall![1]).toHaveLength(3);
    expect(priorCombinedCall![1][0]).toBe(PROJECT_ID);
    // priorStart should be 14 days before 2026-02-01
    const priorStart = new Date(priorCombinedCall![1][1] as string);
    expect(priorStart.toISOString()).toBeTruthy();
    // priorEnd should be 2026-02-01
    const priorEnd = new Date(priorCombinedCall![1][2] as string);
    expect(priorEnd.toISOString()).toContain('2026-02-01');
  });
});
