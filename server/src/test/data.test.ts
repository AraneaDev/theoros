import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import dataRoutes from '../routes/data.js';

// Mock user state for auth
let mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };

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
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project' }] });
    }

    // Total count
    if (sqlLower.includes('count(*)') && sqlLower.includes('from events') && !sqlLower.includes('filter')) {
      return Promise.resolve({ rows: [{ count: '100' }] });
    }

    // Age breakdown
    if (sqlLower.includes('filter') && sqlLower.includes('interval')) {
      return Promise.resolve({ rows: [{ last_7_days: '10', last_30_days: '30', last_90_days: '40', older: '20' }] });
    }

    // Export events
    if (sqlLower.includes('select') && sqlLower.includes('from events') && sqlLower.includes('order by created_at')) {
      return Promise.resolve({
        rows: [
          { id: 'e1', event_type: 'pageview', element_selector: null, payload: { url: 'http://test.com' }, session_id: 's1', created_at: new Date().toISOString() },
          { id: 'e2', event_type: 'click', element_selector: '#btn', payload: { url: 'http://test.com', text: 'Click' }, session_id: 's1', created_at: new Date().toISOString() }
        ]
      });
    }

    // Default fallback
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

// Mock transaction helper
function createTransactionMock(deleteCount = 50) {
  return vi.fn().mockImplementation(async (fn: (client: any) => Promise<any>) => {
    const mockClient = {
      query: vi.fn().mockResolvedValue({ rowCount: deleteCount })
    };
    return fn(mockClient);
  });
}

let queryMock = createQueryMock();
let transactionMock = createTransactionMock();

// Helper: create an async-iterable stream mock for QueryStream-based exports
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
  { id: 'e1', event_type: 'pageview', element_selector: null, payload: { url: 'http://test.com' }, session_id: 's1', visitor_id: 'vis_abc', created_at: new Date().toISOString() },
  { id: 'e2', event_type: 'click', element_selector: '#btn', payload: { url: 'http://test.com', text: 'Click' }, session_id: 's1', visitor_id: 'vis_abc', created_at: new Date().toISOString() },
];

vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  withTransaction: (...args: any[]) => transactionMock(...args),
  default: { connect: vi.fn().mockImplementation(async () => ({ query: vi.fn().mockReturnValue(createStreamMock(poolStreamRows)), release: vi.fn() })) }
}));

// Mock Auth
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = mockUser;
  }
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true, role: 'admin' }),
  hasMinimumRole: vi.fn().mockReturnValue(true),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  forbidden: (reply: any, msg = 'Access denied') => reply.code(403).send({ error: msg }),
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
  createPaginatedResponse: vi.fn((data: any, total: any, pagination: any) => ({ data, total, ...pagination })),
}));

vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(100000),
}));

import { checkProjectAccess } from '../middleware/project-access.js';
import { isDemoProject } from '../middleware/demo-protection.js';

describe('Data Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(dataRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = createQueryMock();
    transactionMock = createTransactionMock();
    mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'admin', projectName: 'Test Project' } as any);
    vi.mocked(isDemoProject).mockReturnValue(false);
    poolStreamRows = [
      { id: 'e1', event_type: 'pageview', element_selector: null, payload: { url: 'http://test.com' }, session_id: 's1', visitor_id: 'vis_abc', created_at: new Date().toISOString() },
      { id: 'e2', event_type: 'click', element_selector: '#btn', payload: { url: 'http://test.com', text: 'Click' }, session_id: 's1', visitor_id: 'vis_abc', created_at: new Date().toISOString() },
    ];
  });

  afterAll(() => {
    app.close();
  });

  describe('GET /data/:projectId/stats', () => {
    it('should return event counts for owned project', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/stats'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.totalEvents).toBe(100);
      expect(body.eventsByAge).toBeDefined();
      expect(body.eventsByAge.last7Days).toBe(10);
      expect(body.eventsByAge.last30Days).toBe(30);
      expect(body.eventsByAge.last90Days).toBe(40);
      expect(body.eventsByAge.older).toBe(20);
    });

    it('should deny stats for unowned project', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/stats'
      });

      expect(response.statusCode).toBe(403);
    });

    it('should reject invalid project ID format', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/invalid-uuid/stats'
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('Invalid project ID format');
    });
  });

  describe('GET /data/:projectId/export', () => {
    it('should return JSON export by default', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export'
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain('.json');

      const body = JSON.parse(response.body);
      expect(body.events).toBeDefined();
      expect(body.events).toHaveLength(2);
    });

    it('should return JSON export with format=json', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=json'
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('application/json');
    });

    it('should return CSV export with format=csv', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=csv'
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('text/csv');
      expect(response.headers['content-disposition']).toContain('.csv');

      // Check CSV has headers (including visitor_id)
      expect(response.body).toContain('id,event_type,element_selector,session_id,visitor_id,created_at,payload');
    });

    it('should deny export for unowned project', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export'
      });

      expect(response.statusCode).toBe(403);
    });

    it('should include visitor_id in CSV export', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=csv'
      });

      expect(response.statusCode).toBe(200);
      expect(response.body).toContain('vis_abc');
    });

    it('should include visitor_id in JSON export', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=json'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.events[0]).toHaveProperty('visitor_id', 'vis_abc');
    });

    it('should reject invalid format', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=xml'
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('Format must be json or csv');
    });
  });

  describe('DELETE /data/:projectId/events', () => {
    it('should delete all events when no olderThanDays specified', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: {}
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.deleted).toBe(50);
    });

    it('should delete only old events when olderThanDays is specified', async () => {
      transactionMock = createTransactionMock(20);

      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: { olderThanDays: 30 }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.deleted).toBe(20);
    });

    it('should deny deletion for unowned project', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: {}
      });

      expect(response.statusCode).toBe(403);
    });

    it('should deny deletion for demo user', async () => {
      mockUser = { id: 'u1', email: 'demo@example.com', role: 'user' };

      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: {}
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('Demo accounts cannot delete data');
    });

    it('should deny deletion for demo project', async () => {
      vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'admin', projectName: 'Demo Project' } as any);
      vi.mocked(isDemoProject).mockReturnValue(true);

      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: {}
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('Demo project data cannot be deleted');
    });

    it('should reject invalid olderThanDays (non-number)', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: { olderThanDays: 'thirty' }
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject olderThanDays less than 1', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: { olderThanDays: 0 }
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject olderThanDays greater than 365', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: { olderThanDays: 500 }
      });

      expect(response.statusCode).toBe(400);
    });

    it('should accept olderThanDays values within valid range', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: { olderThanDays: 90 }
      });

      expect(response.statusCode).toBe(200);
    });
  });

  describe('CSV Formula Injection Prevention', () => {
    it('should sanitize CSV cells starting with formula characters', async () => {
      // Set stream data with potential formula injection attempts
      poolStreamRows = [
        { id: 'e1', event_type: '=cmd|calc', element_selector: '+HYPERLINK', payload: { url: 'http://test.com' }, session_id: '@inject', visitor_id: 'vis_1', created_at: new Date().toISOString() },
      ];

      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=csv'
      });

      expect(response.statusCode).toBe(200);
      const csv = response.body;

      // Formula characters should be prefixed with single quote
      expect(csv).toContain("\"'=cmd|calc\"");
      expect(csv).toContain("\"'+HYPERLINK\"");
      expect(csv).toContain("\"'@inject\"");
    });

    it('should not sanitize normal CSV cells', async () => {
      poolStreamRows = [
        { id: 'e1', event_type: 'pageview', element_selector: '#normal', payload: { url: 'http://test.com' }, session_id: 'sess_123', visitor_id: 'vis_1', created_at: new Date().toISOString() },
      ];

      const response = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/export?format=csv'
      });

      expect(response.statusCode).toBe(200);
      const csv = response.body;

      // Normal values should not be prefixed
      expect(csv).toContain('"pageview"');
      expect(csv).toContain('"#normal"');
      expect(csv).not.toContain("\"'pageview\"");
    });
  });
});
