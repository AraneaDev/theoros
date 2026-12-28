import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import errorsRoutes from '../routes/stats/errors.js';

const PROJECT_ID = '00000000-0000-0000-0000-000000000001';

let capturedQueries: Array<{ sql: string; params: unknown[] }> = [];

function createQueryMock() {
  return vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
    const sqlLower = sql.toLowerCase();
    capturedQueries.push({ sql, params: params || [] });

    // Project access check
    if (sqlLower.includes('left join project_members') && sqlLower.includes('from projects')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project', is_demo: false, role: 'owner' }] });
    }

    // COUNT query for pagination
    if (sqlLower.includes('count(*)') && sqlLower.includes('as total') && !sqlLower.includes('client_count')) {
      return Promise.resolve({ rows: [{ total: '42' }] });
    }

    // Paginated data query (SELECT with LIMIT/OFFSET)
    if (sqlLower.includes("payload->>'message' as message") && sqlLower.includes('limit')) {
      return Promise.resolve({ rows: [
        {
          message: 'TypeError: undefined', filename: 'app.js', line: '42', column: '10',
          url: 'https://example.com/dashboard', stack: 'TypeError: undefined\n  at app.js:42:10',
          source: 'client', runtime: null, endpoint: null, http_status: null,
          severity: null, request_id: null, error_class: null,
          session_id: 'sess-1', created_at: '2026-02-28T10:00:00Z',
        },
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

describe('GET /stats/:projectId/errors/list', () => {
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

  it('returns paginated response structure', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('pagination');
    expect(body.pagination).toMatchObject({
      page: 1,
      total: 42,
      hasNext: expect.any(Boolean),
      hasPrev: false,
    });
  });

  it('passes OFFSET/LIMIT from page/limit params', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?page=3&limit=10`,
    });

    // Find the data query (the one with LIMIT/OFFSET)
    const dataQuery = capturedQueries.find(q =>
      q.sql.toLowerCase().includes("payload->>'message' as message") && q.sql.toLowerCase().includes('limit')
    );
    expect(dataQuery).toBeTruthy();
    // params should include limit=10 and offset=20 at the end
    const params = dataQuery!.params;
    expect(params.at(-2)).toBe(10); // limit
    expect(params.at(-1)).toBe(20); // offset = (3-1)*10
  });

  it('search adds ILIKE clause', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?search=TypeError`,
    });

    const dataQuery = capturedQueries.find(q =>
      q.sql.includes('ILIKE') && q.sql.includes("payload->>'message'")
    );
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.params).toContain('%TypeError%');
  });

  it('source=client filters correctly', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?source=client`,
    });

    const errorQueries = capturedQueries.filter(q => q.sql.includes("event_type = 'error'"));
    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'source' = 'client' OR payload->>'source' IS NULL");
    }
  });

  it('source=server filters correctly', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?source=server`,
    });

    const errorQueries = capturedQueries.filter(q => q.sql.includes("event_type = 'error'"));
    for (const q of errorQueries) {
      expect(q.sql).toContain("payload->>'source' = 'server'");
    }
  });

  it('severity filter adds exact match clause', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?severity=fatal`,
    });

    const dataQuery = capturedQueries.find(q => q.sql.includes("payload->>'severity'"));
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.params).toContain('fatal');
  });

  it('httpStatus filter adds exact match clause', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?httpStatus=500`,
    });

    const dataQuery = capturedQueries.find(q => q.sql.includes("payload->>'http_status'"));
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.params).toContain('500');
  });

  it('errorClass filter adds exact match clause', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?errorClass=PDOException`,
    });

    const dataQuery = capturedQueries.find(q => q.sql.includes("payload->>'error_class'"));
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.params).toContain('PDOException');
  });

  it('runtime filter adds exact match clause', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?runtime=php-8.2`,
    });

    const dataQuery = capturedQueries.find(q => q.sql.includes("payload->>'runtime'"));
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.params).toContain('php-8.2');
  });

  it('invalid sortBy defaults to created_at', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?sortBy=invalid`,
    });

    const dataQuery = capturedQueries.find(q =>
      q.sql.includes('ORDER BY') && q.sql.includes("event_type = 'error'")
    );
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.sql).toContain('ORDER BY created_at');
  });

  it('sortBy=message uses payload expression', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?sortBy=message&sortDir=asc`,
    });

    const dataQuery = capturedQueries.find(q =>
      q.sql.includes('ORDER BY') && q.sql.includes("event_type = 'error'")
    );
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.sql).toContain("ORDER BY payload->>'message' ASC");
  });

  it('invalid sortDir defaults to DESC', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?sortDir=invalid`,
    });

    const dataQuery = capturedQueries.find(q =>
      q.sql.includes('ORDER BY') && q.sql.includes("event_type = 'error'")
    );
    expect(dataQuery).toBeTruthy();
    expect(dataQuery!.sql).toContain('DESC');
  });

  it('empty results return valid paginated response', async () => {
    queryMock = vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
      const sqlLower = sql.toLowerCase();
      capturedQueries.push({ sql, params: params || [] });

      if (sqlLower.includes('left join project_members')) {
        return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test', is_demo: false, role: 'owner' }] });
      }
      if (sqlLower.includes('count(*)') && sqlLower.includes('as total') && !sqlLower.includes('client_count')) {
        return Promise.resolve({ rows: [{ total: '0' }] });
      }
      return Promise.resolve({ rows: [] });
    });

    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list`,
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data).toEqual([]);
    expect(body.pagination.total).toBe(0);
    expect(body.pagination.totalPages).toBe(0);
  });

  it('cache key includes all params', async () => {
    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?search=test&severity=error&httpStatus=500&source=server&sortBy=message&sortDir=asc&page=2&limit=50`,
    });

    expect(cacheKeyMock).toHaveBeenCalledWith(
      PROJECT_ID,
      'errors-list',
      expect.objectContaining({
        search: 'test',
        severity: 'error',
        httpStatus: '500',
        source: 'server',
        sortBy: 'message',
        sortDir: 'asc',
        page: 2,
        limit: 50,
      })
    );
  });

  it('rejects invalid source parameter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/errors/list?source=invalid`,
    });

    expect(res.statusCode).toBe(400);
  });
});
