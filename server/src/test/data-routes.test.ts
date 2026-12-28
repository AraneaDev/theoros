import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import dataRoutes from '../routes/data.js';

const PROJECT_ID = '00000000-0000-0000-0000-000000000001';

let mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };

// ---- Query mock ----

function createQueryMock(overrides: Record<string, any> = {}) {
  return vi.fn().mockImplementation((sql: string, _params?: any[]) => {
    const s = sql.toLowerCase();

    for (const [pattern, result] of Object.entries(overrides)) {
      if (s.includes(pattern.toLowerCase())) return Promise.resolve(result);
    }

    // Total count
    if (s.includes('count(*)') && s.includes('from events') && !s.includes('filter') && !s.includes('event_type,')) {
      return Promise.resolve({ rows: [{ count: '250', total: '250' }] });
    }

    // Age breakdown (stats)
    if (s.includes('filter') && s.includes('interval')) {
      return Promise.resolve({ rows: [{ last_7_days: '50', last_30_days: '80', last_90_days: '70', older: '50' }] });
    }

    // Events list (paginated)
    if (s.includes('select') && s.includes('from events') && s.includes('limit')) {
      return Promise.resolve({
        rows: [
          { id: 'e1', event_type: 'pageview', element_selector: null, payload: { url: '/home' }, session_id: 's1', visitor_id: 'v1', created_at: '2026-03-01T00:00:00Z' },
          { id: 'e2', event_type: 'click', element_selector: '#btn', payload: { text: 'Go' }, session_id: 's1', visitor_id: 'v1', created_at: '2026-03-01T01:00:00Z' },
        ],
      });
    }

    // Storage estimate (metrics) - check before byType since both have count
    if (s.includes('pg_column_size') || s.includes('pg_size_pretty')) {
      return Promise.resolve({ rows: [{ event_count: '250', payload_size: '1 MB', payload_bytes: '1048576' }] });
    }

    // Daily trend (metrics)
    if (s.includes('to_char') && s.includes("date_trunc('day'")) {
      return Promise.resolve({ rows: [{ date: '2026-03-01', count: '50' }, { date: '2026-03-02', count: '60' }] });
    }

    // byType (metrics) - event_type + group by but NOT limit (to distinguish from events list)
    if (s.includes('event_type') && s.includes('group by') && !s.includes('limit')) {
      return Promise.resolve({ rows: [{ event_type: 'pageview', count: '150' }, { event_type: 'click', count: '100' }] });
    }

    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

let queryMock = createQueryMock();
let transactionMock = vi.fn().mockImplementation(async (fn: (client: any) => Promise<any>) => {
  const mockClient = { query: vi.fn().mockResolvedValue({ rowCount: 75 }) };
  return fn(mockClient);
});

function createStreamMock(rows: any[] = []) {
  return {
    [Symbol.asyncIterator]: async function* () {
      for (const row of rows) yield row;
    },
    on: vi.fn(),
    pipe: vi.fn(),
    destroy: vi.fn(),
  };
}

let poolStreamRows: any[] = [
  { id: 'e1', event_type: 'pageview', element_selector: null, payload: { url: '/home' }, session_id: 's1', visitor_id: 'v1', created_at: '2026-03-01T00:00:00Z' },
];

vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  withTransaction: (...args: any[]) => transactionMock(...args),
  default: {
    connect: vi.fn().mockImplementation(async () => ({
      query: vi.fn().mockReturnValue(createStreamMock(poolStreamRows)),
      release: vi.fn(),
    })),
  },
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = mockUser;
  },
}));

const checkProjectAccessMock = vi.fn().mockResolvedValue({ hasAccess: true, role: 'admin', projectName: 'Test Project' });
const hasMinimumRoleMock = vi.fn().mockReturnValue(true);

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: (...args: unknown[]) => checkProjectAccessMock(...args),
  hasMinimumRole: (...args: unknown[]) => hasMinimumRoleMock(...args),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  forbidden: (reply: any, msg: string) => reply.code(403).send({ error: msg }),
}));

vi.mock('../middleware/demo-protection.js', () => ({
  isDemoUser: vi.fn((user: any) => user?.email === 'demo@example.com'),
  isDemoProject: vi.fn((project: any) => project?.name === 'Demo Project'),
}));

vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

vi.mock('../utils/pagination.js', () => ({
  parsePagination: vi.fn().mockReturnValue({ page: 1, limit: 50, offset: 0 }),
  createPaginatedResponse: vi.fn((data: any[], total: number, page: number, limit: number) => ({
    data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNext: false, hasPrev: false },
  })),
}));

vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(100000),
}));

import { isDemoProject } from '../middleware/demo-protection.js';
import { parsePagination } from '../utils/pagination.js';

describe('Data Routes (additional coverage)', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(dataRoutes);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = createQueryMock();
    transactionMock = vi.fn().mockImplementation(async (fn: (client: any) => Promise<any>) => {
      const mockClient = { query: vi.fn().mockResolvedValue({ rowCount: 75 }) };
      return fn(mockClient);
    });
    mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };
    checkProjectAccessMock.mockResolvedValue({ hasAccess: true, role: 'admin', projectName: 'Test Project' });
    hasMinimumRoleMock.mockReturnValue(true);
    vi.mocked(isDemoProject).mockReturnValue(false);
    poolStreamRows = [
      { id: 'e1', event_type: 'pageview', element_selector: null, payload: { url: '/home' }, session_id: 's1', visitor_id: 'v1', created_at: '2026-03-01T00:00:00Z' },
    ];
  });

  // ---------------------------------------------------------------------------
  // GET /data/:projectId/events
  // ---------------------------------------------------------------------------

  describe('GET /data/:projectId/events', () => {
    it('returns paginated events', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data).toHaveLength(2);
      expect(body.pagination).toBeDefined();
    });

    it('filters by event types', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?eventTypes=pageview,click`,
      });

      expect(res.statusCode).toBe(200);
      // Check that eventType filter was applied
      const countCall = queryMock.mock.calls.find((c: any) => c[0].toLowerCase().includes('count(*)'));
      expect(countCall).toBeTruthy();
      expect(countCall![0]).toContain('ANY');
    });

    it('rejects more than 20 event types', async () => {
      const types = Array.from({ length: 21 }, (_, i) => `type${i}`).join(',');

      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?eventTypes=${types}`,
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Too many event types');
    });

    it('filters by startDate', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?startDate=2026-01-01`,
      });

      expect(res.statusCode).toBe(200);
      const calls = queryMock.mock.calls;
      const hasDateFilter = calls.some((c: any) => c[0].includes('created_at >='));
      expect(hasDateFilter).toBe(true);
    });

    it('filters by endDate', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?endDate=2026-03-01`,
      });

      expect(res.statusCode).toBe(200);
      const calls = queryMock.mock.calls;
      const hasDateFilter = calls.some((c: any) => c[0].includes('created_at <'));
      expect(hasDateFilter).toBe(true);
    });

    it('rejects invalid startDate', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?startDate=not-a-date`,
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Invalid startDate');
    });

    it('rejects invalid endDate', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?endDate=bad`,
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Invalid endDate');
    });

    it('rejects invalid project ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/data/invalid-uuid/events',
      });

      expect(res.statusCode).toBe(400);
    });

    it('denies access when project check fails', async () => {
      checkProjectAccessMock.mockImplementation(async (_p: any, _u: any, reply: any) => {
        reply.code(404).send({ error: 'Project not found' });
        return { hasAccess: false, role: 'viewer' };
      });

      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events`,
      });

      expect(res.statusCode).toBe(404);
    });

    it('uses pagination parameters', async () => {
      vi.mocked(parsePagination).mockReturnValue({ page: 2, limit: 10, offset: 10 });

      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/events?page=2&limit=10`,
      });

      expect(res.statusCode).toBe(200);
      expect(parsePagination).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // GET /data/:projectId/stats
  // ---------------------------------------------------------------------------

  describe('GET /data/:projectId/stats', () => {
    it('returns event counts by age', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/stats`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.totalEvents).toBe(250);
      expect(body.eventsByAge).toBeDefined();
      expect(body.eventsByAge.last7Days).toBe(50);
    });
  });

  // ---------------------------------------------------------------------------
  // GET /data/:projectId/metrics
  // ---------------------------------------------------------------------------

  describe('GET /data/:projectId/metrics', () => {
    it('returns data size metrics', async () => {
      // Override queryMock with sequential responses for the 3 queries in metrics
      queryMock = vi.fn()
        .mockResolvedValueOnce({ rows: [{ event_type: 'pageview', count: '150' }, { event_type: 'click', count: '100' }] }) // byType
        .mockResolvedValueOnce({ rows: [{ event_count: '250', payload_size: '1 MB', payload_bytes: '1048576' }] }) // storage
        .mockResolvedValueOnce({ rows: [{ date: '2026-03-01', count: '50' }, { date: '2026-03-02', count: '60' }] }); // daily

      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/metrics`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.eventCount).toBe(250);
      expect(body.payloadSize).toBe('1 MB');
      expect(body.byType).toHaveLength(2);
      expect(body.dailyTrend).toHaveLength(2);
      expect(body.avgEventsPerDay).toBe(55); // (50+60)/2
    });

    it('rejects invalid project ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/data/bad-id/metrics',
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ---------------------------------------------------------------------------
  // GET /data/:projectId/export
  // ---------------------------------------------------------------------------

  describe('GET /data/:projectId/export', () => {
    it('returns JSON export by default', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('application/json');
      expect(res.headers['content-disposition']).toContain('.json');
    });

    it('returns CSV export', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?format=csv`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.body).toContain('id,event_type');
    });

    it('rejects invalid format', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?format=xml`,
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Format must be json or csv');
    });

    it('filters export by startDate and endDate', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?startDate=2026-01-01&endDate=2026-03-01`,
      });

      expect(res.statusCode).toBe(200);
    });

    it('rejects invalid startDate in export', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?startDate=nope`,
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects invalid endDate in export', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?endDate=nope`,
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects more than 20 event types in export', async () => {
      const types = Array.from({ length: 21 }, (_, i) => `t${i}`).join(',');

      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?eventTypes=${types}`,
      });

      expect(res.statusCode).toBe(400);
    });

    it('filters export by eventTypes', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/data/${PROJECT_ID}/export?eventTypes=pageview`,
      });

      expect(res.statusCode).toBe(200);
    });
  });

  // ---------------------------------------------------------------------------
  // DELETE /data/:projectId/events
  // ---------------------------------------------------------------------------

  describe('DELETE /data/:projectId/events', () => {
    it('deletes all events', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: {},
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.deleted).toBe(75);
    });

    it('deletes events older than N days', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: { olderThanDays: 30 },
      });

      expect(res.statusCode).toBe(200);
    });

    it('rejects invalid project ID', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/data/bad-id/events',
        payload: {},
      });

      expect(res.statusCode).toBe(400);
    });

    it('denies demo user', async () => {
      mockUser = { id: 'u1', email: 'demo@example.com', role: 'user' };

      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: {},
      });

      expect(res.statusCode).toBe(403);
      expect(JSON.parse(res.payload).error).toContain('Demo accounts');
    });

    it('denies demo project', async () => {
      checkProjectAccessMock.mockResolvedValue({ hasAccess: true, role: 'admin', projectName: 'Demo Project' });
      vi.mocked(isDemoProject).mockReturnValue(true);

      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: {},
      });

      expect(res.statusCode).toBe(403);
      expect(JSON.parse(res.payload).error).toContain('Demo project');
    });

    it('forbids viewer role', async () => {
      hasMinimumRoleMock.mockReturnValue(false);

      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: {},
      });

      expect(res.statusCode).toBe(403);
    });

    it('rejects invalid olderThanDays (non-number)', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: { olderThanDays: 'thirty' },
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects olderThanDays < 1', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: { olderThanDays: 0 },
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects olderThanDays > 365', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${PROJECT_ID}/events`,
        payload: { olderThanDays: 400 },
      });

      expect(res.statusCode).toBe(400);
    });
  });
});
