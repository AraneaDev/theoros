import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import adminRoutes from '../routes/admin.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  withTransaction: vi.fn().mockImplementation(async (fn: any) => {
    const mockClient = {
      query: vi.fn().mockResolvedValue({ rows: [] })
    };
    return fn(mockClient);
  }),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockImplementation((key: string) => {
    const defaults: Record<string, unknown> = {
      password_min_length: 12,
      data_retention_days: 90
    };
    return defaults[key];
  }),
  loadSettings: vi.fn()
}));

// Mock partitionManager - default to non-partitioned so existing tests hit row-level fallback
vi.mock('../services/partitionManager.js', () => ({
  isPartitioned: vi.fn().mockResolvedValue(false),
  getPartitions: vi.fn().mockResolvedValue([]),
  detachAndDropPartition: vi.fn().mockResolvedValue(true),
}));

// Mock Middleware - Default to Admin for happy paths
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
      req.user = req.headers['x-role'] === 'user'
        ? { id: 'u2', role: 'user', email: 'user@test.com' }
        : { id: 'u1', role: 'admin', email: 'admin@test.com' };
  },
  requireAdmin: async (req: any, reply: any) => {
      if (req.user?.role !== 'admin') {
          return reply.code(403).send({ error: 'Access denied' });
      }
  },
  invalidateAuthCache: vi.fn().mockResolvedValue(undefined)
}));

import { query } from '../db.js';

describe('Admin Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(adminRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  describe('GET /admin/users (paginated)', () => {
    it('should list users with pagination', async () => {
      // Count query
      (query as any).mockResolvedValueOnce({ rows: [{ total: '3' }] });
      // Data query
      const mockUsers = [
        { id: 'u1', email: 'admin@test.com', role: 'admin', disabled: false, totp_enabled: true, created_at: '2024-01-01' },
        { id: 'u2', email: 'user@test.com', role: 'user', disabled: false, totp_enabled: false, created_at: '2024-01-02' },
        { id: 'u3', email: 'other@test.com', role: 'user', disabled: true, totp_enabled: false, created_at: '2024-01-03' }
      ];
      (query as any).mockResolvedValueOnce({ rows: mockUsers });

      const response = await app.inject({
        method: 'GET',
        url: '/admin/users?page=1&limit=50'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toHaveLength(3);
      expect(body.pagination.total).toBe(3);
      expect(body.pagination.page).toBe(1);
    });

    it('should filter users by search', async () => {
      (query as any).mockResolvedValueOnce({ rows: [{ total: '1' }] });
      (query as any).mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'admin@test.com' }] });

      const response = await app.inject({
        method: 'GET',
        url: '/admin/users?search=admin'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data).toHaveLength(1);
    });

    it('should filter users by role', async () => {
      (query as any).mockResolvedValueOnce({ rows: [{ total: '1' }] });
      (query as any).mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'admin@test.com', role: 'admin' }] });

      const response = await app.inject({
        method: 'GET',
        url: '/admin/users?role=admin'
      });

      expect(response.statusCode).toBe(200);
    });

    it('should deny non-admin', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/users',
        headers: { 'x-role': 'user' }
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe('POST /admin/users', () => {
    it('should create user', async () => {
      (query as any)
          .mockResolvedValueOnce({ rowCount: 0 }) // check existing
          .mockResolvedValueOnce({ rows: [{ id: 'new', email: 'new@test.com', role: 'user', created_at: new Date().toISOString() }] }); // insert

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users',
        payload: { email: 'new@test.com', password: 'SecurePass123' }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).email).toBe('new@test.com');
    });

    it('should return 409 for duplicate email', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'existing' }] }); // user exists

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users',
        payload: { email: 'existing@test.com', password: 'SecurePass123' }
      });

      expect(response.statusCode).toBe(409);
      expect(JSON.parse(response.body).error).toBe('Unable to create user with this email');
    });

    it('should require email and password', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/users',
        payload: { email: 'test@test.com' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('Email and password required');
    });

    it('should validate email format', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/users',
        payload: { email: 'invalid-email', password: 'SecurePass123' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('Invalid email format');
    });

    it('should require minimum password length', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/users',
        payload: { email: 'test@test.com', password: 'short' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toContain('Password must be at least');
    });
  });

  describe('PUT /admin/users/:id (edit user)', () => {
    it('should update user email', async () => {
      // Check user exists
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'u2', email: 'old@test.com', role: 'user' }] });
      // Check email uniqueness
      (query as any).mockResolvedValueOnce({ rowCount: 0 });
      // Update
      (query as any).mockResolvedValueOnce({ rows: [{ id: 'u2', email: 'new@test.com', role: 'user', disabled: false }] });

      const response = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000002',
        payload: { email: 'new@test.com' }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).data.email).toBe('new@test.com');
    });

    it('should disable a user', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'u2', email: 'user@test.com', role: 'user' }] });
      (query as any).mockResolvedValueOnce({ rows: [{ id: 'u2', email: 'user@test.com', role: 'user', disabled: true }] });

      const response = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000002',
        payload: { disabled: true }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).data.disabled).toBe(true);
    });

    it('should prevent demoting the last admin', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'u1', email: 'admin@test.com', role: 'admin' }] });
      // Admin count = 1
      (query as any).mockResolvedValueOnce({ rows: [{ count: '1' }] });

      const response = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000001',
        payload: { role: 'user' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('Cannot demote the last admin');
    });

    it('should protect demo user from email/role changes', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'demo', email: 'demo@example.com', role: 'user' }] });

      const response = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000de0',
        payload: { email: 'changed@test.com' }
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 404 for non-existent user', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0, rows: [] });

      const response = await app.inject({
        method: 'PUT',
        url: '/admin/users/00000000-0000-0000-0000-000000000099',
        payload: { email: 'new@test.com' }
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('POST /admin/users/:id/reset-password', () => {
    it('should reset user password', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'u2', email: 'user@test.com' }] });
      (query as any).mockResolvedValueOnce({ rowCount: 1 });

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000002/reset-password',
        payload: { password: 'NewSecurePass1' }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should reject weak password on reset', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000002/reset-password',
        payload: { password: 'weak' }
      });

      expect(response.statusCode).toBe(400);
    });

    it('should protect demo user password reset', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'demo', email: 'demo@example.com' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000de0/reset-password',
        payload: { password: 'NewSecurePass1' }
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe('DELETE /admin/users/:id', () => {
    it('should delete user with exactly 3 cascade queries', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ email: 'user@test.com' }] });

      // Capture transaction queries
      const txQueries: string[] = [];
      const { withTransaction } = await import('../db.js');
      (withTransaction as any).mockImplementation(async (fn: any) => {
        const client = {
          query: async (sql: string, _params?: unknown[]) => {
            txQueries.push(sql);
            return { rows: [] };
          }
        };
        return fn(client);
      });

      const response = await app.inject({
        method: 'DELETE',
        url: '/admin/users/00000000-0000-0000-0000-000000000123'
      });

      expect(response.statusCode).toBe(200);

      // CASCADE FKs handle project children; only events, projects, and users need explicit DELETE
      expect(txQueries).toHaveLength(3);
      expect(txQueries[0]).toContain('DELETE FROM events');
      expect(txQueries[1]).toContain('DELETE FROM projects');
      expect(txQueries[2]).toContain('DELETE FROM users');
    });

    it('should protect demo user from deletion', async () => {
      vi.clearAllMocks();
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ email: 'demo@example.com' }] });

      const response = await app.inject({
        method: 'DELETE',
        url: '/admin/users/00000000-0000-0000-0000-000000000de0'
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).error).toBe('This user cannot be deleted');
    });
  });

  describe('Reset 2FA', () => {
    it('should successfully reset 2FA for a user', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: '00000000-0000-0000-0000-000000000001', email: 'user@test.com' }],
      });
      (query as any).mockResolvedValueOnce({ rowCount: 1 });

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000001/reset-2fa',
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should reject resetting 2FA for demo user', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: '00000000-0000-0000-0000-000000000de0', email: 'demo@example.com' }],
      });

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000de0/reset-2fa',
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).error).toBe('Cannot reset 2FA for this user');
    });

    it('should reject invalid user ID format', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/not-a-uuid/reset-2fa',
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 404 for non-existent user', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0, rows: [] });

      const response = await app.inject({
        method: 'POST',
        url: '/admin/users/00000000-0000-0000-0000-000000000099/reset-2fa',
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('Retention Settings', () => {
    it('should get retention settings', async () => {
      (query as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        rows: [{
          last_7_days: '100',
          last_30_days: '500',
          last_90_days: '1000',
          total: '1500',
          oldest_event: '2024-01-01',
          newest_event: '2024-12-01'
        }]
      });

      const response = await app.inject({
        method: 'GET',
        url: '/admin/retention'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('retention_days');
      expect(body).toHaveProperty('stats');
      expect(body.stats.total).toBe('1500');
    });

    it('should cleanup old events', async () => {
      (query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ rows: [{ count: '500' }] })
        .mockResolvedValueOnce({ rowCount: 500 });

      const response = await app.inject({
        method: 'POST',
        url: '/admin/retention/cleanup'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('events_deleted');
      expect(body.events_deleted).toBe(500);
    });

    it('should deny non-admin retention access', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/retention',
        headers: { 'x-role': 'user' }
      });

      expect(response.statusCode).toBe(403);
    });
  });
});
