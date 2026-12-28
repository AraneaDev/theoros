import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import errorsRoutes from '../routes/stats/errors.js';

const PROJECT_ID = '00000000-0000-0000-0000-000000000001';

// Track SQL queries for assertion
let capturedQueries: Array<{ sql: string; params: unknown[] }> = [];

// Pattern-based query mock for error routes
function createQueryMock() {
  return vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
    const sqlLower = sql.toLowerCase();
    capturedQueries.push({ sql, params: params || [] });

    // Project access check (LEFT JOIN)
    if (sqlLower.includes('left join project_members') && sqlLower.includes('from projects')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project', is_demo: false, role: 'owner' }] });
    }

    // byMessage query (with source, improved grouping)
    if (sqlLower.includes('group_key') && sqlLower.includes('affected_sessions')) {
      return Promise.resolve({ rows: [
        { group_key: 'TypeError: undefined', message: 'TypeError: undefined', filename: 'app.js', lineno: '42', count: '5', affected_sessions: '3', affected_visitors: '2', first_seen: '2026-02-27T08:00:00Z', last_seen: '2026-02-28T10:00:00Z', source: 'client' },
      ] });
    }

    // byEndpoint query (server errors only)
    if (sqlLower.includes("payload->>'endpoint' as endpoint")) {
      return Promise.resolve({ rows: [
        { endpoint: 'POST /api/users', count: '5' },
      ] });
    }

    // byPage query (with error rate)
    if (sqlLower.includes("payload->>'url' as url") && sqlLower.includes('group by')) {
      return Promise.resolve({ rows: [
        { url: 'https://example.com/dashboard', count: '4', pageviews: '100', error_rate: '4.00' },
      ] });
    }

    // Trend query (with client_count/server_count)
    if (sqlLower.includes('date_trunc') && sqlLower.includes('client_count')) {
      return Promise.resolve({ rows: [
        { date: '2026-02-27', count: '3', client_count: '2', server_count: '1' },
      ] });
    }

    // Total count query (with client_count/server_count)
    if (sqlLower.includes('count(*)') && sqlLower.includes('client_count') && sqlLower.includes('server_count')) {
      return Promise.resolve({ rows: [{ count: '8', client_count: '5', server_count: '3' }] });
    }

    // distinctAffectedSessions query
    if (sqlLower.includes('count(distinct session_id) as count') && sqlLower.includes("event_type = 'error'")) {
      return Promise.resolve({ rows: [{ count: '4' }] });
    }

    // priorTotal query (prior period)
    if (sqlLower.includes('count(*)') && sqlLower.includes("event_type = 'error'") && (sqlLower.includes('interval') || sqlLower.includes('prior'))) {
      return Promise.resolve({ rows: [{ count: '6' }] });
    }

    // errorSessionRate query
    if (sqlLower.includes('error_sessions') && sqlLower.includes('total_sessions')) {
      return Promise.resolve({ rows: [{ error_sessions: '4', total_sessions: '50' }] });
    }

    // filterValues query (ARRAY_AGG)
    if (sqlLower.includes('array_agg') && sqlLower.includes('severities')) {
      return Promise.resolve({ rows: [{
        severities: ['error', 'warning'],
        error_classes: ['PDOException', 'TypeError'],
        runtimes: ['php-8.2', 'node-20'],
        http_statuses: ['500', '404'],
      }] });
    }

    // errors/list count query
    if (sqlLower.includes('count(*)') && sqlLower.includes('as total')) {
      return Promise.resolve({ rows: [{ total: '1' }] });
    }

    // errors/list data query
    if (sqlLower.includes("payload->>'message' as message") && sqlLower.includes('limit')) {
      return Promise.resolve({ rows: [
        { message: 'TypeError: undefined', filename: 'app.js', line: '42', column: '10', url: 'https://example.com/dashboard', source: 'client', created_at: '2026-02-28T10:00:00Z', session_id: 'sess1' },
      ] });
    }

    // Default fallback
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

let queryMock = createQueryMock();
vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => queryMock(...args),
  default: {}
}));

const cacheKeyMock = vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `errors:test:${endpoint}:${JSON.stringify(params)}`);

vi.mock('../cache.js', () => ({
  cacheKey: (...args: unknown[]) => cacheKeyMock(...(args as [string, string, Record<string, unknown>])),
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

describe('Error Stats - URL Filter', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(errorsRoutes);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    capturedQueries = [];
    queryMock = createQueryMock();
    cacheKeyMock.mockClear();
  });

  // 1. GET /stats/:projectId/errors with `url` query parameter filters all results
  it('url filter adds payload url clause to all queries', async () => {
    const testUrl = 'https://example.com/dashboard';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}`,
    });

    expect(res.statusCode).toBe(200);

    // All error queries (except project access check) should contain the url filter
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    expect(errorQueries.length).toBeGreaterThan(0);
    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'url' = $");
      expect(q.params).toContain(testUrl);
    }
  });

  // 2. GET /stats/:projectId/errors without `url` returns unfiltered results
  it('without url parameter, queries do not contain url filter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    expect(res.statusCode).toBe(200);

    // Queries should NOT contain the url equality filter (byPage has url in SELECT, but not as a WHERE filter param)
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    for (const q of errorQueries) {
      // None of the params should be a URL string used as a filter
      const hasUrlFilterParam = q.params.some(p => typeof p === 'string' && p.startsWith('https://'));
      expect(hasUrlFilterParam).toBe(false);
    }
  });

  // Response structure is correct with url filter
  it('url filter returns full response structure', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent('https://example.com/dashboard')}`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data.total).toBeDefined();
    expect(body.data.totalClient).toBeDefined();
    expect(body.data.totalServer).toBeDefined();
    expect(body.data.byMessage).toBeDefined();
    expect(body.data.byPage).toBeDefined();
    expect(body.data.byEndpoint).toBeDefined();
    expect(body.data.trend).toBeDefined();
    expect(body.data.distinctAffectedSessions).toBeDefined();
    expect(body.data.priorTotal).toBeDefined();
    expect(body.data.errorSessionRate).toBeDefined();
    expect(body.data.filterValues).toBeDefined();
  });

  // 3. url filter combined with source filter works correctly
  it('url + source=client filters both are applied', async () => {
    const testUrl = 'https://example.com/login';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}&source=client`,
    });

    expect(res.statusCode).toBe(200);

    // Check that queries have both url and source clauses
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members') &&
      !q.sql.includes("payload->>'endpoint' as endpoint") &&
      !q.sql.includes('error_sessions') &&
      !q.sql.includes('count(distinct session_id) as count')
    );

    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'url' = $");
      expect(q.params).toContain(testUrl);
      expect(q.sql).toContain("payload->>'source' = 'client' OR payload->>'source' IS NULL");
    }
  });

  it('url + source=server filters both are applied', async () => {
    const testUrl = 'https://example.com/api';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}&source=server`,
    });

    expect(res.statusCode).toBe(200);

    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members') &&
      !q.sql.includes("payload->>'endpoint' as endpoint") &&
      !q.sql.includes('error_sessions') &&
      !q.sql.includes('count(distinct session_id) as count')
    );

    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'url' = $");
      expect(q.params).toContain(testUrl);
      expect(q.sql).toContain("payload->>'source' = 'server'");
    }
  });

  // 4. url filter combined with date range works correctly
  it('url + date range filters both are applied', async () => {
    const testUrl = 'https://example.com/dashboard';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}&startDate=2026-02-01&endDate=2026-02-28`,
    });

    expect(res.statusCode).toBe(200);

    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'url' = $");
      expect(q.params).toContain(testUrl);
      // Date params should also be present
      expect(q.sql).toContain('created_at');
    }
  });

  it('url filter is applied to prior period query when date range provided', async () => {
    const testUrl = 'https://example.com/dashboard';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}&startDate=2026-02-01&endDate=2026-02-28`,
    });

    expect(res.statusCode).toBe(200);

    // All error queries should include url filter — just verify that ALL queries with event_type='error'
    // have the url param (the prior period query is among them)
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    // Every single error query should have the url in its params
    for (const q of errorQueries) {
      expect(q.params).toContain(testUrl);
    }
  });

  it('url filter is applied to prior period query when no date range (default 60/30 day interval)', async () => {
    const testUrl = 'https://example.com/home';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}`,
    });

    expect(res.statusCode).toBe(200);

    // Find the prior period query (uses INTERVAL)
    const priorQuery = capturedQueries.find(q =>
      q.sql.includes('INTERVAL') && q.sql.includes("event_type = 'error'")
    );

    expect(priorQuery).toBeTruthy();
    expect(priorQuery!.sql).toContain("payload->>'url' = $");
    expect(priorQuery!.params).toContain(testUrl);
  });

  // 5. url parameter is included in cache key
  it('cache key includes url when provided', async () => {
    const testUrl = 'https://example.com/dashboard';
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}`,
    });

    expect(cacheKeyMock).toHaveBeenCalledWith(
      PROJECT_ID,
      'errors',
      expect.objectContaining({ url: testUrl })
    );
  });

  it('cache key does not include url when omitted', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    const call = cacheKeyMock.mock.calls.find(c => c[1] === 'errors');
    expect(call).toBeTruthy();
    expect(call![2]).not.toHaveProperty('url');
  });

  it('different url values produce different cache keys', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent('https://example.com/page1')}`,
    });

    const firstCallKey = cacheKeyMock.mock.calls.find(c => c[1] === 'errors');

    cacheKeyMock.mockClear();
    capturedQueries = [];
    queryMock = createQueryMock();

    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent('https://example.com/page2')}`,
    });

    const secondCallKey = cacheKeyMock.mock.calls.find(c => c[1] === 'errors');

    expect(firstCallKey![2].url).toBe('https://example.com/page1');
    expect(secondCallKey![2].url).toBe('https://example.com/page2');
    expect(firstCallKey![2].url).not.toBe(secondCallKey![2].url);
  });

  // 6. byPage query excludes non-http URLs (server endpoints)
  it('byPage query includes http-only filter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    expect(res.statusCode).toBe(200);

    // Find the byPage query — it contains LEFT JOIN LATERAL for pageviews
    const byPageQuery = capturedQueries.find(q =>
      q.sql.includes('LEFT JOIN LATERAL') && q.sql.includes('pageviews')
    );

    expect(byPageQuery).toBeTruthy();
    expect(byPageQuery!.sql).toContain("LIKE 'http%'");
  });

  // 7. url filter uses parameterized queries (test with special characters)
  it('url with special characters uses parameterized query (not interpolated)', async () => {
    const specialUrl = "https://example.com/page?q=hello&x=1' OR 1=1 --";
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(specialUrl)}`,
    });

    expect(res.statusCode).toBe(200);

    // The URL should be in params, not in the SQL string itself
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    for (const q of errorQueries) {
      // SQL should use parameterized placeholder, not contain the raw URL
      expect(q.sql).not.toContain(specialUrl);
      expect(q.params).toContain(specialUrl);
    }
  });

  it('url with unicode characters is passed as parameter', async () => {
    const unicodeUrl = 'https://example.com/page/\u00E9\u00E8\u00EA';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(unicodeUrl)}`,
    });

    expect(res.statusCode).toBe(200);

    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    for (const q of errorQueries) {
      expect(q.sql).not.toContain(unicodeUrl);
      expect(q.params).toContain(unicodeUrl);
    }
  });

  // url filter on /errors/list endpoint
  it('url filter works on /errors/list endpoint', async () => {
    const testUrl = 'https://example.com/dashboard';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?url=${encodeURIComponent(testUrl)}`,
    });

    expect(res.statusCode).toBe(200);

    // Check the list queries include the url filter
    const listQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    for (const q of listQueries) {
      expect(q.sql).toContain("payload->>'url' = $");
      expect(q.params).toContain(testUrl);
    }
  });

  // url on /errors/list combined with source
  it('url + source filter on /errors/list', async () => {
    const testUrl = 'https://example.com/dashboard';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?url=${encodeURIComponent(testUrl)}&source=client`,
    });

    expect(res.statusCode).toBe(200);

    const listQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes('left join project_members')
    );

    for (const q of listQueries) {
      expect(q.params).toContain(testUrl);
      expect(q.sql).toContain("payload->>'source' = 'client' OR payload->>'source' IS NULL");
    }
  });

  // url param index correctness (url is $2, then dates follow)
  it('url filter parameter index is correct when combined with dates', async () => {
    const testUrl = 'https://example.com/dashboard';
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?url=${encodeURIComponent(testUrl)}&startDate=2026-02-01&endDate=2026-02-28`,
    });

    expect(res.statusCode).toBe(200);

    // Find the distinctSessions query — it's simpler and uses dateParams directly
    const sessQuery = capturedQueries.find(q =>
      q.sql.includes('COUNT(DISTINCT session_id) as count') && q.sql.includes("event_type = 'error'")
    );

    expect(sessQuery).toBeTruthy();
    // Params should be: [projectId, url, startDate ISO, endDate ISO]
    expect(sessQuery!.params[0]).toBe(PROJECT_ID);
    expect(sessQuery!.params[1]).toBe(testUrl);
    // startDate and endDate should be ISO strings
    expect(typeof sessQuery!.params[2]).toBe('string');
    expect(typeof sessQuery!.params[3]).toBe('string');
  });
});
