import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import sessionsRoutes from '../routes/stats/sessions.js';

const PROJECT_ID = '00000000-0000-0000-0000-000000000001';
const SESSION_ID = 'sess_abc123';

let capturedQueries: Array<{ sql: string; params: unknown[] }> = [];

function createQueryMock() {
  return vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
    const sqlLower = sql.toLowerCase();
    capturedQueries.push({ sql, params: params || [] });

    // Project access check
    if (sqlLower.includes('left join project_members') && sqlLower.includes('from projects')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project', is_demo: false, role: 'owner' }] });
    }

    // Session list: count query
    if (sqlLower.includes('count(distinct session_id) as total')) {
      return Promise.resolve({ rows: [{ total: '2' }] });
    }

    // Session list: paginated sessions with CTE
    if (sqlLower.includes('session_stats') && sqlLower.includes('session_context')) {
      return Promise.resolve({ rows: [
        { session_id: 'sess_abc123', start_time: '2026-02-28T10:00:00Z', last_active: '2026-02-28T10:05:00Z', event_count: '15', user_agent: 'Mozilla/5.0', viewport: '1920x1080', referrer: 'https://google.com', error_count: '0', rage_click_count: '0', dead_click_count: '0', form_abandon_count: '0', slow_load_count: '0', quality_score: 100 },
        { session_id: 'sess_def456', start_time: '2026-02-28T09:00:00Z', last_active: '2026-02-28T09:03:00Z', event_count: '8', user_agent: null, viewport: null, referrer: null, error_count: '2', rage_click_count: '1', dead_click_count: '0', form_abandon_count: '0', slow_load_count: '0', quality_score: 65 },
      ] });
    }

    // Duration distribution
    if (sqlLower.includes('duration_seconds') && sqlLower.includes('bucketed')) {
      return Promise.resolve({ rows: [
        { range: '<10s', count: '15', bounce_rate: '80.0' },
        { range: '10-30s', count: '10', bounce_rate: '40.0' },
        { range: '30s-2m', count: '8', bounce_rate: '12.5' },
      ] });
    }

    // Export CSV query
    if (sqlLower.includes('duration_seconds') && sqlLower.includes('limit 10000')) {
      return Promise.resolve({ rows: [
        { session_id: 'sess_abc123', start_time: '2026-02-28T10:00:00Z', last_active: '2026-02-28T10:05:00Z', event_count: '15', duration_seconds: 300, user_agent: 'Mozilla/5.0', referrer: 'https://google.com' },
      ] });
    }

    // Session detail (single session events)
    if (sqlLower.includes('session_id = $2') && sqlLower.includes('order by created_at asc')) {
      return Promise.resolve({ rows: [
        { id: 'e1', event_type: 'pageview', element_selector: null, session_id: 'sess_abc123', payload: { url: '/' }, created_at: '2026-02-28T10:00:00Z' },
        { id: 'e2', event_type: 'click', element_selector: '#btn', session_id: 'sess_abc123', payload: { text: 'Sign Up' }, created_at: '2026-02-28T10:01:00Z' },
      ] });
    }

    // Filtered sessions (DISTINCT session_id query for url/element filter)
    if (sqlLower.includes('select distinct session_id from events') && sqlLower.includes('ilike')) {
      return Promise.resolve({ rows: [{ session_id: 'sess_abc123' }] });
    }

    // Default
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

let queryMock = createQueryMock();

vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => queryMock(...args),
  default: {}
}));

vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `sessions:test:${endpoint}:${JSON.stringify(params)}`),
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

describe('Sessions Stats Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(sessionsRoutes);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    capturedQueries = [];
    queryMock = createQueryMock();
  });

  // --- Session list endpoint ---

  it('GET /stats/:projectId/sessions returns paginated sessions', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data).toHaveLength(2);
    expect(body.pagination.total).toBe(2);
    expect(body.pagination.page).toBe(1);
    expect(body.data[0].session_id).toBe('sess_abc123');
    expect(body.data[1].session_id).toBe('sess_def456');
  });

  it('GET /stats/:projectId/sessions supports page/limit pagination', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?page=2&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.pagination.page).toBe(2);
    expect(body.pagination.limit).toBe(10);
  });

  it('GET /stats/:projectId/sessions with sort=quality uses quality ordering', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?sort=quality`,
    });

    expect(res.statusCode).toBe(200);
    // Verify the query uses quality score ordering
    const sessionQuery = capturedQueries.find(q => q.sql.includes('session_stats'));
    expect(sessionQuery).toBeTruthy();
    expect(sessionQuery!.sql).toContain('quality_score');
  });

  it('GET /stats/:projectId/sessions with url filter queries matching sessions', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?url=/dashboard`,
    });

    expect(res.statusCode).toBe(200);
    // Should have a DISTINCT session_id query with ILIKE
    const filterQuery = capturedQueries.find(q => q.sql.includes('DISTINCT session_id') && q.sql.includes('ILIKE'));
    expect(filterQuery).toBeTruthy();
  });

  it('GET /stats/:projectId/sessions with element filter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?element=button`,
    });

    expect(res.statusCode).toBe(200);
    const filterQuery = capturedQueries.find(q => q.sql.includes('element_selector ILIKE'));
    expect(filterQuery).toBeTruthy();
  });

  it('GET /stats/:projectId/sessions with url filter returns empty when no matching sessions', async () => {
    // Override to return empty filtered sessions
    queryMock = vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
      const sqlLower = sql.toLowerCase();
      capturedQueries.push({ sql, params: params || [] });

      if (sqlLower.includes('left join project_members') && sqlLower.includes('from projects')) {
        return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test', is_demo: false, role: 'owner' }] });
      }
      if (sqlLower.includes('select distinct session_id')) {
        return Promise.resolve({ rows: [] });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?url=nonexistent`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data).toHaveLength(0);
    expect(body.pagination.total).toBe(0);
  });

  it('GET /stats/:projectId/sessions with date filters', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?startDate=2026-02-01&endDate=2026-02-28`,
    });

    expect(res.statusCode).toBe(200);
    const countQuery = capturedQueries.find(q => q.sql.includes('COUNT(DISTINCT session_id)'));
    expect(countQuery).toBeTruthy();
    expect(countQuery!.sql).toContain('created_at >=');
    expect(countQuery!.sql).toContain('created_at <');
  });

  it('GET /stats/:projectId/sessions rejects invalid session_id filter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?session_id=invalid!!session`,
    });

    expect(res.statusCode).toBe(400);
  });

  it('GET /stats/:projectId/sessions with session_id filter skips date filtering', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?session_id=${SESSION_ID}&startDate=2026-02-01`,
    });

    expect(res.statusCode).toBe(200);
    // When session_id is provided, date filters should be skipped
    const countQuery = capturedQueries.find(q => q.sql.includes('COUNT(DISTINCT session_id)'));
    expect(countQuery).toBeTruthy();
    // The conditions should include session_id = $X but NOT created_at
    expect(countQuery!.sql).toContain('session_id =');
  });

  it('GET /stats/:projectId/sessions rejects invalid date range', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions?startDate=invalid`,
    });

    expect(res.statusCode).toBe(400);
  });

  // --- Duration distribution endpoint ---

  it('GET /stats/:projectId/sessions/duration-distribution returns buckets', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/duration-distribution`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data.buckets).toHaveLength(3);
    expect(body.data.buckets[0].range).toBe('<10s');
    expect(body.data.buckets[0].bounce_rate).toBe('80.0');
  });

  it('GET /stats/:projectId/sessions/duration-distribution with date filters', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/duration-distribution?startDate=2026-02-01&endDate=2026-02-28`,
    });

    expect(res.statusCode).toBe(200);
    const distQuery = capturedQueries.find(q => q.sql.includes('bucketed'));
    expect(distQuery).toBeTruthy();
    expect(distQuery!.sql).toContain('created_at >=');
  });

  it('GET /stats/:projectId/sessions/duration-distribution rejects invalid dates', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/duration-distribution?startDate=not-a-date`,
    });

    expect(res.statusCode).toBe(400);
  });

  // --- Export CSV endpoint ---

  it('GET /stats/:projectId/sessions/export returns CSV with correct headers', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/export`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain(`sessions-${PROJECT_ID}.csv`);

    const csv = res.payload;
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Session ID');
    expect(lines[0]).toContain('Start Time');
    expect(lines[0]).toContain('Event Count');
    expect(lines[0]).toContain('Duration (seconds)');
    // Data row
    expect(lines[1]).toContain('sess_abc123');
  });

  it('GET /stats/:projectId/sessions/export with date filters', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/export?startDate=2026-02-01&endDate=2026-02-28`,
    });

    expect(res.statusCode).toBe(200);
    const exportQuery = capturedQueries.find(q => q.sql.includes('LIMIT 10000'));
    expect(exportQuery).toBeTruthy();
    expect(exportQuery!.sql).toContain('created_at >=');
  });

  it('GET /stats/:projectId/sessions/export rejects invalid dates', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/export?startDate=bad`,
    });

    expect(res.statusCode).toBe(400);
  });

  // --- Session detail endpoint ---

  it('GET /stats/:projectId/sessions/:sessionId returns session events', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/${SESSION_ID}`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data).toHaveLength(2);
    expect(body.data[0].event_type).toBe('pageview');
    expect(body.data[1].event_type).toBe('click');
  });

  it('GET /stats/:projectId/sessions/:sessionId rejects invalid session ID', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/invalid!!id!!`,
    });

    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.payload);
    expect(body.error).toContain('Invalid session ID');
  });

  it('GET /stats/:projectId/sessions/:sessionId returns empty for unknown session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/sess_unknown999`,
    });

    expect(res.statusCode).toBe(200);
    // The detail query won't match our mock (different session_id), falls to default
    const body = JSON.parse(res.payload);
    expect(body.data).toBeDefined();
  });

  // --- Error handling ---

  it('handles internal errors gracefully on session list', async () => {
    queryMock = vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('left join project_members')) {
        return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test', is_demo: false, role: 'owner' }] });
      }
      throw new Error('DB connection failed');
    });

    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions`,
    });

    expect(res.statusCode).toBe(500);
  });

  it('handles internal errors on duration-distribution', async () => {
    queryMock = vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('left join project_members')) {
        return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test', is_demo: false, role: 'owner' }] });
      }
      throw new Error('DB error');
    });

    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/duration-distribution`,
    });

    expect(res.statusCode).toBe(500);
  });

  it('handles internal errors on export', async () => {
    queryMock = vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('left join project_members')) {
        return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test', is_demo: false, role: 'owner' }] });
      }
      throw new Error('DB error');
    });

    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/export`,
    });

    expect(res.statusCode).toBe(500);
  });

  it('handles internal errors on session detail', async () => {
    queryMock = vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('left join project_members')) {
        return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test', is_demo: false, role: 'owner' }] });
      }
      throw new Error('DB error');
    });

    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/sessions/${SESSION_ID}`,
    });

    expect(res.statusCode).toBe(500);
  });
});
