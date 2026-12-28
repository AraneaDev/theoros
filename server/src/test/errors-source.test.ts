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
        { group_key: 'PDOException', message: 'PDOException: Connection refused', filename: '/app/db.php', lineno: '85', count: '3', affected_sessions: '2', affected_visitors: '1', first_seen: '2026-02-27T09:00:00Z', last_seen: '2026-02-28T09:00:00Z', source: 'server' },
      ] });
    }

    // byEndpoint query (server errors only)
    if (sqlLower.includes("payload->>'endpoint' as endpoint")) {
      return Promise.resolve({ rows: [
        { endpoint: 'POST /api/users', count: '5' },
        { endpoint: 'GET /api/orders', count: '2' },
      ] });
    }

    // byPage query (with error rate)
    if (sqlLower.includes("payload->>'url' as url") && sqlLower.includes('group by')) {
      return Promise.resolve({ rows: [
        { url: 'https://example.com/dashboard', count: '4', pageviews: '100', error_rate: '4.00' },
        { url: 'https://example.com/login', count: '2', pageviews: '200', error_rate: '1.00' },
      ] });
    }

    // Trend query (with client_count/server_count)
    if (sqlLower.includes('date_trunc') && sqlLower.includes('client_count')) {
      return Promise.resolve({ rows: [
        { date: '2026-02-27', count: '3', client_count: '2', server_count: '1' },
        { date: '2026-02-28', count: '5', client_count: '3', server_count: '2' },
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

describe('Error Stats - Source Filtering', () => {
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

  it('GET /stats/:projectId/errors returns totalClient, totalServer, byEndpoint', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data.total).toBe('8');
    expect(body.data.totalClient).toBe('5');
    expect(body.data.totalServer).toBe('3');
    expect(body.data.byEndpoint).toEqual([
      { endpoint: 'POST /api/users', count: '5' },
      { endpoint: 'GET /api/orders', count: '2' },
    ]);
  });

  it('response includes distinctAffectedSessions and priorTotal', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    const body = JSON.parse(res.payload);
    expect(body.data.distinctAffectedSessions).toBeDefined();
    expect(body.data.priorTotal).toBeDefined();
    expect(body.data.errorSessionRate).toBeDefined();
  });

  it('trend items include client_count, server_count', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    const body = JSON.parse(res.payload);
    const trend = body.data.trend;
    expect(trend[0].client_count).toBe('2');
    expect(trend[0].server_count).toBe('1');
    expect(trend[1].client_count).toBe('3');
    expect(trend[1].server_count).toBe('2');
  });

  it('byMessage includes source, first_seen, lineno, and affected_visitors fields', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    const body = JSON.parse(res.payload);
    expect(body.data.byMessage[0].source).toBe('client');
    expect(body.data.byMessage[0].first_seen).toBeDefined();
    expect(body.data.byMessage[0].lineno).toBe('42');
    expect(body.data.byMessage[0].affected_visitors).toBeDefined();
    expect(body.data.byMessage[1].source).toBe('server');
  });

  it('?source=client filters with correct SQL clause', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?source=client`,
    });

    expect(res.statusCode).toBe(200);
    // Check that source clause was included in queries (skip errorSessionRate which has no source clause, and byEndpoint)
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes("payload->>'endpoint' as endpoint") &&
      !q.sql.includes('error_sessions') &&
      !q.sql.includes('count(distinct session_id) as count')
    );
    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'source' = 'client' OR payload->>'source' IS NULL");
    }
  });

  it('?source=server filters with correct SQL clause', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?source=server`,
    });

    expect(res.statusCode).toBe(200);
    const errorQueries = capturedQueries.filter(q =>
      q.sql.includes("event_type = 'error'") &&
      !q.sql.includes("payload->>'endpoint' as endpoint") &&
      !q.sql.includes('error_sessions') &&
      !q.sql.includes('count(distinct session_id) as count')
    );
    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'source' = 'server'");
    }
  });

  it('rejects invalid source parameter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?source=invalid`,
    });

    expect(res.statusCode).toBe(400);
  });

  it('cache key includes source when provided', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors?source=server`,
    });

    expect(cacheKeyMock).toHaveBeenCalledWith(
      PROJECT_ID,
      'errors',
      expect.objectContaining({ source: 'server' })
    );
  });

  it('cache key does not include source when omitted', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    // cacheKeyMock should have been called, check the params
    const call = cacheKeyMock.mock.calls.find(c => c[1] === 'errors');
    expect(call).toBeTruthy();
    expect(call![2]).not.toHaveProperty('source');
  });

  it('response includes filterValues with correct structure', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data.filterValues).toBeDefined();
    expect(body.data.filterValues).toEqual({
      severities: ['error', 'warning'],
      errorClasses: ['PDOException', 'TypeError'],
      runtimes: ['php-8.2', 'node-20'],
      httpStatuses: ['500', '404'],
    });
  });
});
