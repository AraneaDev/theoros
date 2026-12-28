import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import adminRoutes from '../routes/admin.js';
import memberRoutes from '../routes/members.js';
import dataRoutes from '../routes/data.js';

// Configurable mock user (set per-test via mockUser)
let mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };

// Pattern-based query mock for project-access + data routes
function createQueryMock(overrides: Record<string, any> = {}) {
  return vi.fn().mockImplementation((sql: string, params?: any[]) => {
    const sqlLower = sql.toLowerCase();

    for (const [pattern, result] of Object.entries(overrides)) {
      if (sqlLower.includes(pattern.toLowerCase())) {
        return Promise.resolve(typeof result === 'function' ? result(sql, params) : result);
      }
    }

    // Single LEFT JOIN project access check (non-admin path)
    if (sqlLower.includes('left join project_members') && sqlLower.includes('from projects')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project', is_demo: false, role: 'owner' }] });
    }

    // Admin project lookup (no LEFT JOIN, just projects table)
    if (sqlLower.includes('from projects') && sqlLower.includes('owner_id') && !sqlLower.includes('left join')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project' }] });
    }

    // Project lookup without owner
    if (sqlLower.includes('from projects') && !sqlLower.includes('owner_id')) {
      return Promise.resolve({ rowCount: 1, rows: [{ id: params?.[0], name: 'Test Project' }] });
    }

    // Count queries
    if (sqlLower.includes('count(*)') && sqlLower.includes('from events')) {
      return Promise.resolve({ rows: [{ count: '100', total: '100' }] });
    }

    // Age breakdown
    if (sqlLower.includes('filter') && sqlLower.includes('interval')) {
      return Promise.resolve({ rows: [{ last_7_days: '10', last_30_days: '30', last_90_days: '40', older: '20' }] });
    }

    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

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

// Mock DB
vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  withTransaction: (...args: any[]) => transactionMock(...args),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockImplementation((key: string) => {
    const defaults: Record<string, unknown> = {
      password_min_length: 12,
      data_retention_days: 90,
      max_export_rows: 10000,
      session_timeout_hours: 8,
    };
    return defaults[key];
  }),
  loadSettings: vi.fn()
}));

// Mock Auth — role determined by mockUser
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { ...mockUser };
  },
  requireAdmin: async (req: any, reply: any) => {
    if (req.user?.role !== 'admin') {
      return reply.code(403).send({ error: 'Access denied' });
    }
  }
}));

describe('Security — API Authorization', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(adminRoutes);
    app.register(memberRoutes);
    app.register(dataRoutes);
    await app.ready();
  }, 20000);

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };
    queryMock = createQueryMock();
    transactionMock = createTransactionMock();
  });

  afterAll(() => {
    app.close();
  });

  // ---------------------------------------------------------------------------
  // Privilege Escalation — Admin Routes (~8 tests)
  // ---------------------------------------------------------------------------
  describe('Privilege Escalation — Admin Routes', () => {
    it('should deny non-admin GET /admin/users', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/users' });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin POST /admin/users', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/users',
        payload: { email: 'new@test.com', password: 'SecurePass123' }
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin DELETE /admin/users/:id', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/admin/users/00000000-0000-0000-0000-000000000002'
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin PUT /admin/users/:id', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000002',
        payload: { email: 'changed@test.com' }
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin POST reset-password', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000002/reset-password',
        payload: { password: 'NewSecurePass1' }
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin POST reset-2fa', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000002/reset-2fa'
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin GET /admin/retention', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/retention' });
      expect(res.statusCode).toBe(403);
    });

    it('should deny non-admin POST /admin/retention/cleanup', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/retention/cleanup',
        payload: {}
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // IDOR / Project Access (~5 tests)
  // ---------------------------------------------------------------------------
  describe('IDOR / Project Access', () => {
    it('should return 404 (not 403) for unowned project to prevent enumeration', async () => {
      queryMock = createQueryMock({
        'from projects': { rowCount: 0, rows: [] }
      });

      const res = await app.inject({
        method: 'GET',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/stats'
      });
      expect(res.statusCode).toBe(404);
    });

    it('should reject invalid UUID in project path', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/data/not-a-uuid/stats'
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject path traversal in projectId', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/data/..%2F..%2F..%2Fetc%2Fpasswd/stats'
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject SQL injection in admin user ID', async () => {
      mockUser = { id: 'u1', email: 'admin@test.com', role: 'admin' };
      const res = await app.inject({
        method: 'DELETE',
        url: "/admin/users/'; DROP TABLE users; --"
      });
      expect(res.statusCode).toBe(400);
    });

    it('should deny viewer from deleting data', async () => {
      // Mock as a viewer member (single LEFT JOIN query returns viewer role)
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: 'p1', name: 'Test Project', is_demo: false, role: 'viewer' }] }
      });

      const res = await app.inject({
        method: 'DELETE',
        url: '/data/123e4567-e89b-12d3-a456-426614174000/events',
        payload: {}
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Role Manipulation via Members (~4 tests)
  // ---------------------------------------------------------------------------
  describe('Role Manipulation via Members', () => {
    const projectId = '123e4567-e89b-12d3-a456-426614174000';

    it('should reject adding member with role "admin"', async () => {
      // Mock as project owner (single LEFT JOIN query returns owner role)
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Test Project', is_demo: false, role: 'owner' }] }
      });

      const res = await app.inject({
        method: 'POST',
        url: `/projects/${projectId}/members`,
        payload: { email: 'other@test.com', role: 'admin' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toContain('viewer or editor');
    });

    it('should reject adding member with role "owner"', async () => {
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Test Project', is_demo: false, role: 'owner' }] }
      });

      const res = await app.inject({
        method: 'POST',
        url: `/projects/${projectId}/members`,
        payload: { email: 'other@test.com', role: 'owner' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should deny viewer from adding members', async () => {
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Test Project', is_demo: false, role: 'viewer' }] }
      });

      const res = await app.inject({
        method: 'POST',
        url: `/projects/${projectId}/members`,
        payload: { email: 'other@test.com', role: 'viewer' }
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny editor from changing member roles', async () => {
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Test Project', is_demo: false, role: 'editor' }] }
      });

      const res = await app.inject({
        method: 'PUT',
        url: `/projects/${projectId}/members/00000000-0000-0000-0000-000000000002`,
        payload: { role: 'viewer' }
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Admin UUID Validation (~4 tests)
  // ---------------------------------------------------------------------------
  describe('Admin UUID Validation', () => {
    beforeEach(() => {
      mockUser = { id: 'u1', email: 'admin@test.com', role: 'admin' };
    });

    it('should reject non-UUID on DELETE /admin/users/:id', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/admin/users/not-a-uuid'
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject non-UUID on PUT /admin/users/:id', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/admin/users/not-a-uuid',
        payload: { email: 'new@test.com' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject non-UUID on reset-password', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/users/not-a-uuid/reset-password',
        payload: { password: 'NewSecurePass1' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject non-UUID on member PUT', async () => {
      const projectId = '123e4567-e89b-12d3-a456-426614174000';
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Test Project', is_demo: false, role: 'owner' }] }
      });

      const res = await app.inject({
        method: 'PUT',
        url: `/projects/${projectId}/members/not-a-uuid`,
        payload: { role: 'viewer' }
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ---------------------------------------------------------------------------
  // Demo User Protection (~4 tests)
  // ---------------------------------------------------------------------------
  describe('Demo User Protection', () => {
    const projectId = '123e4567-e89b-12d3-a456-426614174000';

    it('should deny demo user from deleting project data', async () => {
      mockUser = { id: 'demo-id', email: 'demo@example.com', role: 'user' };

      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${projectId}/events`,
        payload: {}
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny demo user from adding members', async () => {
      mockUser = { id: 'demo-id', email: 'demo@example.com', role: 'user' };

      const res = await app.inject({
        method: 'POST',
        url: `/projects/${projectId}/members`,
        payload: { email: 'other@test.com', role: 'viewer' }
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny demo user from removing members', async () => {
      mockUser = { id: 'demo-id', email: 'demo@example.com', role: 'user' };

      const res = await app.inject({
        method: 'DELETE',
        url: `/projects/${projectId}/members/00000000-0000-0000-0000-000000000002`
      });
      expect(res.statusCode).toBe(403);
    });

    it('should prevent demoting the last admin', async () => {
      mockUser = { id: 'u1', email: 'admin@test.com', role: 'admin' };
      queryMock = createQueryMock({
        'where id = $1': { rowCount: 1, rows: [{ id: 'u1', email: 'admin@test.com', role: 'admin' }] },
        "where role = 'admin'": { rows: [{ count: '1' }] }
      });

      const res = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000001',
        payload: { role: 'user' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toContain('last admin');
    });
  });

  // ---------------------------------------------------------------------------
  // Data Route Authorization (~3 tests)
  // ---------------------------------------------------------------------------
  describe('Data Route Authorization', () => {
    const projectId = '123e4567-e89b-12d3-a456-426614174000';

    it('should deny viewer from deleting data', async () => {
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Test Project', is_demo: false, role: 'viewer' }] }
      });

      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${projectId}/events`,
        payload: {}
      });
      expect(res.statusCode).toBe(403);
    });

    it('should deny deletion of demo project data', async () => {
      queryMock = createQueryMock({
        'left join project_members': { rowCount: 1, rows: [{ id: projectId, name: 'Demo Project', is_demo: true, role: 'owner' }] }
      });

      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${projectId}/events`,
        payload: {}
      });
      expect(res.statusCode).toBe(403);
    });

    it('should reject invalid olderThanDays range', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/data/${projectId}/events`,
        payload: { olderThanDays: 0 }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toContain('olderThanDays');
    });
  });
});
