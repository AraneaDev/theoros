import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import statsRoutes from '../routes/stats/index.js';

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

    // ===== COMBINED OVERVIEW AGGREGATES (must be checked FIRST) =====
    if (sqlLower.includes('json_build_object') && sqlLower.includes('counts') && sqlLower.includes('by_type')) {
      return Promise.resolve({ rows: [{ data: {
        total: '10',
        today: '2',
        byType: [{ event_type: 'pageview', count: '5' }, { event_type: 'click', count: '3' }],
        uniqueSessions: '5',
        uniquePages: '3',
        topPages: [{ url: '/', views: '10' }],
        avgScrollDepth: '68.5',
        errorCount: '12',
        avgLoadTime: '1850.5',
        topReferrers: [
          { referrer: 'google.com', count: '65' },
          { referrer: 'twitter.com', count: '32' },
          { referrer: 'reddit.com', count: '18' }
        ]
      }}] });
    }

    // Activity breakdowns CTE (hourly, dow, devices, countries, topClicks, outbound)
    if (sqlLower.includes('json_build_object') && sqlLower.includes('hourly') && sqlLower.includes('dow') && sqlLower.includes('devices')) {
      return Promise.resolve({ rows: [{ data: {
        hourly: [{ hour: 12, count: '5' }],
        dow: [
          { day: 0, count: '50' }, { day: 1, count: '120' }, { day: 2, count: '115' },
          { day: 3, count: '130' }, { day: 4, count: '125' }, { day: 5, count: '90' }, { day: 6, count: '45' }
        ],
        devices: [
          { device: 'Desktop', count: '120' },
          { device: 'Mobile', count: '80' },
          { device: 'Tablet', count: '25' }
        ],
        countries: [{ country_code: 'US', sessions: '100' }],
        topClicks: [
          { text: 'Sign Up', clicks: '85' },
          { text: 'Learn More', clicks: '62' },
          { text: 'Get Started', clicks: '48' }
        ],
        outbound: [{ url: 'https://example.com', clicks: '10' }]
      }}] });
    }

    // Entry & Exit pages CTE
    if (sqlLower.includes('json_build_object') && sqlLower.includes('first_pages') && sqlLower.includes('last_pages') && sqlLower.includes('entry_agg') && sqlLower.includes('exit_agg')) {
      return Promise.resolve({ rows: [{ data: {
        entries: [
          { url: 'http://test.com/', entries: '120' },
          { url: 'http://test.com/login', entries: '45' },
          { url: 'http://test.com/pricing', entries: '30' }
        ],
        exits: [
          { url: 'http://test.com/checkout', exits: '45' },
          { url: 'http://test.com/pricing', exits: '30' },
          { url: 'http://test.com/', exits: '25' }
        ]
      }}] });
    }

    // Single LEFT JOIN project access check (non-admin path)
    if (sqlLower.includes('left join project_members') && sqlLower.includes('from projects')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project', is_demo: false, role: 'owner' }] });
    }

    // Admin project lookup (no LEFT JOIN, just projects table)
    if (sqlLower.includes('from projects') && sqlLower.includes('owner_id') && !sqlLower.includes('left join')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0] }] });
    }

    // ===== NEW ANALYTICS QUERIES (must be checked early) =====

    // Prior-period combined CTE (aggregates + session metrics merged into one query)
    if (sqlLower.includes('prior_pageviews') && sqlLower.includes('prior_session_metrics') && sqlLower.includes('bounce_rate')) {
      return Promise.resolve({ rows: [{ data: {
        pageviews: '0',
        sessions: '0',
        visitors: '0',
        errorCount: '0',
        bounceRate: null,
        avgSessionDuration: null
      }}] });
    }

    // Session metrics (bounce rate, avg events, avg duration) - CTE with session_times
    if (sqlLower.includes('session_times') && sqlLower.includes('bounce_rate')) {
      return Promise.resolve({ rows: [{
        bounce_rate: '25.5',
        avg_events_per_session: '4.2',
        avg_session_duration_seconds: '185'
      }] });
    }

    // Device breakdown - CASE with device categories
    if (sqlLower.includes('case') && sqlLower.includes("'desktop'") && sqlLower.includes("'tablet'")) {
      return Promise.resolve({ rows: [
        { device: 'Desktop', count: '120' },
        { device: 'Mobile', count: '80' },
        { device: 'Tablet', count: '25' }
      ] });
    }

    // Exit pages - CTE with last_pages using DISTINCT ON
    if (sqlLower.includes('with last_pages as') && sqlLower.includes('distinct on')) {
      return Promise.resolve({ rows: [
        { url: 'http://test.com/checkout', exits: '45' },
        { url: 'http://test.com/pricing', exits: '30' },
        { url: 'http://test.com/', exits: '25' }
      ] });
    }

    // Day of week activity - extract DOW
    if (sqlLower.includes('extract(dow from')) {
      return Promise.resolve({ rows: [
        { day: 0, count: '50' },
        { day: 1, count: '120' },
        { day: 2, count: '115' },
        { day: 3, count: '130' },
        { day: 4, count: '125' },
        { day: 5, count: '90' },
        { day: 6, count: '45' }
      ] });
    }

    // Top clicked elements - specific query with 'as clicks'
    if (sqlLower.includes("event_type = 'click'") && sqlLower.includes("payload->>'text'") && sqlLower.includes('as clicks')) {
      return Promise.resolve({ rows: [
        { text: 'Sign Up', clicks: '85' },
        { text: 'Learn More', clicks: '62' },
        { text: 'Get Started', clicks: '48' }
      ] });
    }

    // ===== NEW TRACKING ANALYTICS (scroll, context, performance, error) =====

    // Entry pages - CTE with first_pages using DISTINCT ON for first page per session
    if (sqlLower.includes('with first_pages as') && sqlLower.includes('distinct on') && sqlLower.includes('as entries')) {
      return Promise.resolve({ rows: [
        { url: 'http://test.com/', entries: '120' },
        { url: 'http://test.com/login', entries: '45' },
        { url: 'http://test.com/pricing', entries: '30' }
      ] });
    }

    // Top referrers - context events with referrer
    if (sqlLower.includes("event_type = 'context'") && sqlLower.includes("payload->>'referrer'") && sqlLower.includes('as count')) {
      return Promise.resolve({ rows: [
        { referrer: 'https://google.com', count: '65' },
        { referrer: 'https://twitter.com', count: '32' },
        { referrer: 'https://reddit.com', count: '18' }
      ] });
    }

    // Average scroll depth - scroll events with avg depth
    if (sqlLower.includes("event_type = 'scroll'") && sqlLower.includes("avg") && sqlLower.includes('as avg_depth')) {
      return Promise.resolve({ rows: [{ avg_depth: '68.5' }] });
    }

    // Error count - error events
    if (sqlLower.includes("event_type = 'error'") && sqlLower.includes('count(*)') && sqlLower.includes('as error_count')) {
      return Promise.resolve({ rows: [{ error_count: '12' }] });
    }

    // Average load time - performance events with avg loadTime
    if (sqlLower.includes("event_type = 'performance'") && sqlLower.includes("avg") && sqlLower.includes('as avg_load')) {
      return Promise.resolve({ rows: [{ avg_load: '1850.5' }] });
    }

    // ===== EXISTING QUERIES =====

    // Total count
    if (sqlLower.includes('count(*)') && !sqlLower.includes('group by') && !sqlLower.includes('distinct') && !sqlLower.includes('with')) {
      return Promise.resolve({ rows: [{ count: '10' }] });
    }

    // By type (group by event_type)
    if (sqlLower.includes('group by') && sqlLower.includes('event_type') && !sqlLower.includes('with')) {
      return Promise.resolve({ rows: [{ event_type: 'pageview', count: '5' }, { event_type: 'click', count: '3' }] });
    }

    // Chart data (group by date)
    if (sqlLower.includes('group by') && sqlLower.includes('date') && sqlLower.includes('date_trunc')) {
      return Promise.resolve({ rows: [{ date: '2026-01-17', count: '5' }] });
    }

    // Recent events (order by created_at desc limit)
    if (sqlLower.includes('order by') && sqlLower.includes('created_at desc') && sqlLower.includes('limit 50')) {
      return Promise.resolve({ rows: [{ id: 'e1', event_type: 'pageview', created_at: new Date().toISOString() }] });
    }

    // Unique sessions (both COUNT(DISTINCT session_id) and subquery pattern)
    if (sqlLower.includes('count(distinct session_id)') || (sqlLower.includes('distinct session_id') && sqlLower.includes('limit 100000'))) {
      return Promise.resolve({ rows: [{ count: '5' }] });
    }

    // Unique pages
    if (sqlLower.includes('count(distinct') && sqlLower.includes('url') && !sqlLower.includes('with')) {
      return Promise.resolve({ rows: [{ count: '3' }] });
    }

    // Today events
    if (sqlLower.includes('current_date')) {
      return Promise.resolve({ rows: [{ count: '2' }] });
    }

    // Top pages (group by url with views)
    if (sqlLower.includes('group by') && sqlLower.includes('url') && sqlLower.includes('as views') && !sqlLower.includes('with')) {
      return Promise.resolve({ rows: [{ url: '/', views: '10', visitors: '5' }] });
    }

    // Hourly activity
    if (sqlLower.includes('extract(hour from')) {
      return Promise.resolve({ rows: [{ hour: 12, count: '5' }] });
    }

    // Sessions list (with min/max for session aggregation)
    if (sqlLower.includes('session_id') && sqlLower.includes('group by') && sqlLower.includes('min(created_at)')) {
      return Promise.resolve({ rows: [{ session_id: 's1', start_time: new Date().toISOString(), event_count: '5' }] });
    }

    // Flow data (pageviews with session_id and url, ordered by session)
    if (sqlLower.includes("event_type = 'pageview'") && sqlLower.includes('session_id') && sqlLower.includes('order by session_id')) {
      return Promise.resolve({ rows: [
        { session_id: 's1', url: '/a', created_at: '2026-01-17T10:00:00Z' },
        { session_id: 's1', url: '/b', created_at: '2026-01-17T10:01:00Z' }
      ]});
    }

    // Session events (single session detail)
    if (sqlLower.includes('session_id = $2') && sqlLower.includes('order by created_at asc')) {
      return Promise.resolve({ rows: [{ id: 'e1', event_type: 'pageview' }] });
    }

    // Page details - stats (count with specific url filter)
    if (sqlLower.includes('count(*)') && sqlLower.includes("payload->>'url' = $2")) {
      return Promise.resolve({ rows: [{ views: '10', visitors: '5' }] });
    }

    // Page details - clicks (element_selector with click)
    if (sqlLower.includes('element_selector') && sqlLower.includes("event_type = 'click'") && sqlLower.includes("payload->>'url' = $2")) {
      return Promise.resolve({ rows: [{ element_selector: '#btn', text: 'Click', count: '3' }] });
    }

    // Page details - inputs
    if (sqlLower.includes('element_selector') && sqlLower.includes("event_type = 'input'")) {
      return Promise.resolve({ rows: [{ element_selector: '#email', name: 'email', count: '2' }] });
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
vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`),
  withCache: vi.fn(async (_key: string, _ttl: number, fn: () => Promise<unknown>) => {
    const data = await fn();
    return { data, cacheHit: false };
  }),
}));

// Mock Auth
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { id: 'u1', role: 'user' };
  }
}));

describe('Stats Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(statsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = createQueryMock();
  });

  afterAll(() => {
    app.close();
  });

  it('should return stats for owned project', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440000'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data).toBeDefined();
    expect(body.data.total).toBe('10');
    expect(body.data.uniqueSessions).toBe('5');
    expect(body.data.uniquePages).toBe('3');
  });

  it('should deny stats for others project', async () => {
    // Override ownership check to fail
    queryMock = createQueryMock({
      'from projects': { rowCount: 0, rows: [] }
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/660e8400-e29b-41d4-a716-446655440002'
    });

    expect(response.statusCode).toBe(404);
  });

  it('should return pages', async () => {
    const response = await app.inject({ method: 'GET', url: '/stats/550e8400-e29b-41d4-a716-446655440001/pages' });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // Paginated response
    expect(body.data).toBeDefined();
    expect(body.pagination).toBeDefined();
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('should return pages with URL filter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440001/pages?url=/dashboard'
    });
    expect(response.statusCode).toBe(200);
  });

  it('should return sessions', async () => {
    const response = await app.inject({ method: 'GET', url: '/stats/550e8400-e29b-41d4-a716-446655440001/sessions' });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // Paginated response
    expect(body.data).toBeDefined();
    expect(body.pagination).toBeDefined();
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('should return sessions with URL filter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440001/sessions?url=/home'
    });
    expect(response.statusCode).toBe(200);
  });

  it('should return sessions with element filter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440001/sessions?element=%23btn'
    });
    expect(response.statusCode).toBe(200);
  });

  it('should return session events', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440001/sessions/sess-123'
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data).toBeDefined();
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('should return page details', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440001/page-details?url=http://test.com'
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data).toBeDefined();
    expect(body.data.stats).toBeDefined();
  });

  it('should return 400 for page details without url', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/stats/550e8400-e29b-41d4-a716-446655440001/page-details'
    });
    expect(response.statusCode).toBe(400);
  });

  it('should return flow data', async () => {
    const response = await app.inject({ method: 'GET', url: '/stats/550e8400-e29b-41d4-a716-446655440001/flow' });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.data).toBeDefined();
    expect(body.data.nodes).toBeDefined();
    expect(body.data.links).toBeDefined();
    expect(Array.isArray(body.data.nodes)).toBe(true);
    expect(Array.isArray(body.data.links)).toBe(true);
  });

  it('should normalize URLs in flow data', async () => {
    const response = await app.inject({ method: 'GET', url: '/stats/550e8400-e29b-41d4-a716-446655440001/flow' });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // Flow should have nodes for /a and /b
    expect(body.data.nodes.length).toBeGreaterThanOrEqual(2);
  });

  // New Analytics Feature Tests
  describe('Analytics Enhancements', () => {
    it('should return bounce rate and session metrics', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.bounceRate).toBe('25.5');
      expect(body.data.avgEventsPerSession).toBe('4.2');
      expect(body.data.avgSessionDuration).toBe('185');
    });

    it('should return device breakdown', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.deviceBreakdown).toBeDefined();
      expect(Array.isArray(body.data.deviceBreakdown)).toBe(true);
      expect(body.data.deviceBreakdown.length).toBe(3);
      expect(body.data.deviceBreakdown[0]).toHaveProperty('device');
      expect(body.data.deviceBreakdown[0]).toHaveProperty('count');
    });

    it('should return exit pages', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.exitPages).toBeDefined();
      expect(Array.isArray(body.data.exitPages)).toBe(true);
      expect(body.data.exitPages[0]).toHaveProperty('url');
      expect(body.data.exitPages[0]).toHaveProperty('exits');
    });

    it('should return day of week activity', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.dayOfWeekActivity).toBeDefined();
      expect(Array.isArray(body.data.dayOfWeekActivity)).toBe(true);
      expect(body.data.dayOfWeekActivity.length).toBe(7);
      expect(body.data.dayOfWeekActivity[0]).toHaveProperty('day');
      expect(body.data.dayOfWeekActivity[0]).toHaveProperty('count');
    });

    it('should return top clicked elements', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.topClickedElements).toBeDefined();
      expect(Array.isArray(body.data.topClickedElements)).toBe(true);
      expect(body.data.topClickedElements[0]).toHaveProperty('text');
      expect(body.data.topClickedElements[0]).toHaveProperty('clicks');
    });

    it('should handle null session metrics gracefully', async () => {
      queryMock = createQueryMock({
        'session_times': { rows: [{}] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.bounceRate).toBeNull();
      expect(body.data.avgEventsPerSession).toBeNull();
      expect(body.data.avgSessionDuration).toBeNull();
    });

    it('should return empty arrays when no device/click data exists', async () => {
      queryMock = createQueryMock({
        "'desktop'": { rows: [] },
        'clicks': { rows: [] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.deviceBreakdown).toEqual([]);
    });

    it('should return entry pages', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.entryPages).toBeDefined();
      expect(Array.isArray(body.data.entryPages)).toBe(true);
      expect(body.data.entryPages[0]).toHaveProperty('url');
      expect(body.data.entryPages[0]).toHaveProperty('entries');
    });

    it('should return top referrers', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.topReferrers).toBeDefined();
      expect(Array.isArray(body.data.topReferrers)).toBe(true);
      expect(body.data.topReferrers.length).toBeGreaterThan(0);
      expect(body.data.topReferrers[0]).toHaveProperty('referrer');
      expect(body.data.topReferrers[0]).toHaveProperty('count');
    });

    it('should return average scroll depth', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.avgScrollDepth).toBeDefined();
    });

    it('should return error count', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.errorCount).toBeDefined();
    });

    it('should return average load time', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.avgLoadTime).toBeDefined();
    });

    it('should handle null values for new tracking metrics', async () => {
      queryMock = createQueryMock({
        "event_type = 'scroll'": { rows: [{ avg_depth: null }] },
        "event_type = 'error'": { rows: [{ error_count: '0' }] },
        "event_type = 'performance'": { rows: [{ avg_load: null }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.avgScrollDepth).toBeNull();
      expect(body.data.avgLoadTime).toBeNull();
    });
  });

  // Input validation tests
  describe('Input Validation', () => {
    it('should reject URL parameter that is too long (pages endpoint)', async () => {
      const longUrl = 'http://example.com/' + 'a'.repeat(2100);
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440001/pages?url=${encodeURIComponent(longUrl)}`
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('URL parameter too long');
    });

    it('should reject URL parameter that is too long (sessions endpoint)', async () => {
      const longUrl = 'http://example.com/' + 'a'.repeat(2100);
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440001/sessions?url=${encodeURIComponent(longUrl)}`
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('URL parameter too long');
    });

    it('should reject URL parameter that is too long (page-details endpoint)', async () => {
      const longUrl = 'http://example.com/' + 'a'.repeat(2100);
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440001/page-details?url=${encodeURIComponent(longUrl)}`
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('URL parameter too long');
    });

    it('should reject element parameter that is too long', async () => {
      const longElement = '#btn-' + 'a'.repeat(600);
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440001/sessions?element=${encodeURIComponent(longElement)}`
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('Element parameter too long');
    });

    it('should accept URL parameter within limit', async () => {
      const normalUrl = 'http://example.com/valid-path';
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440001/pages?url=${encodeURIComponent(normalUrl)}`
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept element parameter within limit', async () => {
      const normalElement = '#submit-btn';
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440001/sessions?element=${encodeURIComponent(normalElement)}`
      });

      expect(response.statusCode).toBe(200);
    });
  });

  // New Tab Endpoints Tests
  describe('Performance Endpoint', () => {
    it('should return performance data', async () => {
      queryMock = createQueryMock({
        "event_type = 'performance'": { rows: [{ avg_load_time: '1500', avg_fcp: '800', avg_lcp: '1200', avg_cls: '0.05', total_samples: '100' }] },
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/performance'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
      expect(body.data).toHaveProperty('byPage');
      expect(body.data).toHaveProperty('vitals');
      expect(body.data).toHaveProperty('byDevice');
      expect(body.data).toHaveProperty('slowest');
      expect(body.data).toHaveProperty('trend');
    });

    it('should deny performance data for unowned project', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 0, rows: [] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/660e8400-e29b-41d4-a716-446655440002/performance'
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('Errors Endpoint', () => {
    it('should return error data', async () => {
      queryMock = createQueryMock({
        "event_type = 'error'": { rows: [{ message: 'Test error', filename: 'app.js', count: '5', affected_sessions: '3', last_seen: new Date().toISOString() }] },
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/errors'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
      expect(body.data).toHaveProperty('total');
      expect(body.data).toHaveProperty('byMessage');
      expect(body.data).toHaveProperty('byPage');
      expect(body.data).toHaveProperty('trend');
      expect(body.data).toHaveProperty('distinctAffectedSessions');
    });

    it('should deny error data for unowned project', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 0, rows: [] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/660e8400-e29b-41d4-a716-446655440002/errors'
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('Engagement Endpoint', () => {
    it('should return engagement data', async () => {
      queryMock = createQueryMock({
        "event_type = 'scroll'": { rows: [{ url: 'http://test.com', avg_depth: '65', samples: '50' }] },
        "event_type = 'form'": { rows: [{ form_name: 'login', action: 'submit', count: '10' }] },
        "event_type = 'context'": { rows: [{ referrer: 'https://google.com', count: '30' }] },
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/engagement'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toBeDefined();
      expect(body.data).toHaveProperty('scroll');
      expect(body.data.scroll).toHaveProperty('byPage');
      expect(body.data.scroll).toHaveProperty('distribution');
      expect(body.data).toHaveProperty('forms');
      expect(body.data.forms).toHaveProperty('stats');
      expect(body.data.forms).toHaveProperty('completion');
      expect(body.data).toHaveProperty('traffic');
      expect(body.data.traffic).toHaveProperty('referrers');
      expect(body.data.traffic).toHaveProperty('sources');
    });

    it('should deny engagement data for unowned project', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 0, rows: [] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/660e8400-e29b-41d4-a716-446655440002/engagement'
      });

      expect(response.statusCode).toBe(404);
    });

    it('should handle empty engagement data gracefully', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] },
        // Override scroll queries to return empty
        "event_type = 'scroll'": { rows: [] },
        // Override form queries to return empty
        "event_type = 'form'": { rows: [] },
        // Override referrer queries to return empty
        "event_type = 'context'": { rows: [] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/engagement'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.scroll.byPage).toEqual([]);
      expect(body.data.scroll.avgDepth).toBeNull();
    });
  });

  describe('Security & Input Validation', () => {
    it('should reject invalid UUID format for projectId', async () => {
      const invalidIds = [
        'not-a-uuid',
        '12345',
        '../../../etc/passwd',
        "'; DROP TABLE events; --",
        '<script>alert(1)</script>',
        '00000000-0000-0000-0000-00000000000g', // Invalid hex char
      ];

      for (const invalidId of invalidIds) {
        const response = await app.inject({
          method: 'GET',
          url: `/stats/${encodeURIComponent(invalidId)}`
        });

        expect(response.statusCode).toBe(400);
        expect(JSON.parse(response.body).error).toContain('Invalid project ID');
      }
    });

    it('should accept valid UUID format', async () => {
      const validUUID = '550e8400-e29b-41d4-a716-446655440000';
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: validUUID }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${validUUID}`
      });

      expect(response.statusCode).toBe(200);
    });

    it('should handle SQL injection attempts in URL filter', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const maliciousUrls = [
        "'; DROP TABLE events; --",
        "1' OR '1'='1",
        "http://test.com/' UNION SELECT * FROM users --",
        "%27%20OR%20%271%27=%271",
      ];

      for (const malicious of maliciousUrls) {
        const response = await app.inject({
          method: 'GET',
          url: `/stats/550e8400-e29b-41d4-a716-446655440000/pages?url=${encodeURIComponent(malicious)}`
        });

        // Should not error - SQL injection should be safely escaped
        expect(response.statusCode).toBe(200);
      }
    });

    it('should reject URL parameter exceeding max length', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const longUrl = 'http://test.com/' + 'a'.repeat(2500);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440000/pages?url=${encodeURIComponent(longUrl)}`
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toContain('too long');
    });
  });

  describe('Session Detail Validation', () => {
    it('should reject invalid session ID format', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/stats/550e8400-e29b-41d4-a716-446655440000/sessions/${encodeURIComponent('sess id with spaces!')}`
      });

      expect(response.statusCode).toBe(400);
    });

    it('should accept valid session ID formats', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/sessions/sess_abc123'
      });

      expect(response.statusCode).toBe(200);
    });
  });

  describe('Pagination Edge Cases', () => {
    it('should handle page 0 (treat as page 1)', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/pages?page=0'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.pagination.page).toBe(1);
    });

    it('should handle negative page number', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/pages?page=-5'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.pagination.page).toBe(1);
    });

    it('should handle limit exceeding maximum (cap at 200)', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/pages?limit=500'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.pagination.limit).toBeLessThanOrEqual(200);
    });

    it('should handle non-numeric pagination values', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 1, rows: [{ id: '550e8400-e29b-41d4-a716-446655440000' }] }
      });

      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000/pages?page=abc&limit=xyz'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      // Should fall back to defaults
      expect(body.pagination.page).toBe(1);
    });
  });

  describe('Malformed Payload Resilience', () => {
    it('should handle stats endpoint when DB has non-numeric JSONB values', async () => {
      // The safe casting guards (e.g., payload->>'w' ~ '^\d+$') ensure
      // non-numeric values are filtered out rather than causing query crashes
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      // Should succeed regardless of what data is in the DB
      // because the SQL now filters non-numeric values before casting
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toHaveProperty('total');
      expect(body.data).toHaveProperty('deviceBreakdown');
      expect(body.data).toHaveProperty('avgScrollDepth');
      expect(body.data).toHaveProperty('avgLoadTime');
    });

    it('should return valid response shape after Promise.all parallelization', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/stats/550e8400-e29b-41d4-a716-446655440000'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);

      // Verify all expected fields are present (validates Promise.all destructuring)
      expect(body.data).toBeDefined();
      const expectedFields = [
        'total', 'byType', 'chartData', 'recent', 'uniqueSessions', 'uniquePages',
        'todayEvents', 'topPages', 'hourlyActivity', 'bounceRate', 'avgEventsPerSession',
        'avgSessionDuration', 'deviceBreakdown', 'exitPages', 'dayOfWeekActivity',
        'topClickedElements', 'entryPages', 'topReferrers', 'avgScrollDepth',
        'errorCount', 'avgLoadTime'
      ];

      for (const field of expectedFields) {
        expect(body.data).toHaveProperty(field);
      }
    });
  });
});
