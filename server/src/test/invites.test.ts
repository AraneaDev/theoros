import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import inviteRoutes from '../routes/invites.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(true),
}));

// Mock Middleware — authenticate sets user, requireAdmin checks role
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { id: 'u1', email: 'admin@test.com', role: req.headers['x-role'] || 'admin' };
  },
  requireAdmin: async (req: any, reply: any) => {
    if (req.user?.role !== 'admin') {
      reply.code(403).send({ error: 'Admin access required' });
    }
  },
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  notFound: (reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` }),
}));

vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
  validateEmail: vi.fn((email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
}));

import { query } from '../db.js';

const INVITE_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('Invite Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(inviteRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  // ===== GET /admin/invites =====
  describe('GET /admin/invites', () => {
    it('should return empty list when no invites exist', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: '/admin/invites',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(0);
    });

    it('should list invites with join data', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'abc123',
          email: 'user@test.com',
          role: 'user',
          expires_at: '2026-03-01T00:00:00Z',
          used_at: null,
          created_at: '2026-02-01T00:00:00Z',
          created_by_email: 'admin@test.com',
          used_by_email: null,
        }]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: '/admin/invites',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.data[0].email).toBe('user@test.com');
      expect(body.data[0].created_by_email).toBe('admin@test.com');
    });

    it('should deny access to non-admin users', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/invites',
        headers: { 'x-role': 'user' },
      });

      expect(response.statusCode).toBe(403);
    });

    it('should handle DB errors gracefully', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB down'));

      const response = await app.inject({
        method: 'GET',
        url: '/admin/invites',
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toContain('Error fetching invites');
    });
  });

  // ===== POST /admin/invites =====
  describe('POST /admin/invites', () => {
    it('should create an invite with defaults', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'generated-token',
          email: null,
          role: 'user',
          expires_at: '2026-02-25T00:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: {},
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.token).toBe('generated-token');
      expect(body.invite_url).toContain('/register?token=');
    });

    it('should create an invite locked to an email', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'tok123',
          email: 'user@test.com',
          role: 'user',
          expires_at: '2026-02-25T00:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: { email: 'User@Test.com' },
      });

      expect(response.statusCode).toBe(200);
      // Verify the query was called with lowercased email
      const callArgs = vi.mocked(query).mock.calls[0]!;
      expect(callArgs[1]).toContain('user@test.com');
    });

    it('should create an admin invite', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'tok123',
          email: null,
          role: 'admin',
          expires_at: '2026-02-25T00:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: { role: 'admin' },
      });

      expect(response.statusCode).toBe(200);
      // Verify the role param passed to query
      const callArgs = vi.mocked(query).mock.calls[0]!;
      expect(callArgs[1]).toContain('admin');
    });

    it('should default unknown roles to user', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'tok123',
          email: null,
          role: 'user',
          expires_at: '2026-02-25T00:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: { role: 'superadmin' },
      });

      expect(response.statusCode).toBe(200);
      const callArgs = vi.mocked(query).mock.calls[0]!;
      // Should be 'user', not 'superadmin'
      expect(callArgs[1]![2]).toBe('user');
    });

    it('should reject invalid email format', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: { email: 'not-an-email' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('Invalid email');
    });

    it('should clamp expires_in_hours to valid range', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'tok',
          email: null,
          role: 'user',
          expires_at: '2026-02-22T01:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      // Negative value should clamp to 1 (0 is falsy so falls to default 72)
      await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: { expires_in_hours: -5 },
      });

      const callArgs = vi.mocked(query).mock.calls[0]!;
      // The hours param (5th param, index 4) should be clamped to 1
      expect(callArgs[1]![4]).toBe(1);
    });

    it('should cap expires_in_hours at 720', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'tok',
          email: null,
          role: 'user',
          expires_at: '2026-03-24T00:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: { expires_in_hours: 9999 },
      });

      const callArgs = vi.mocked(query).mock.calls[0]!;
      expect(callArgs[1]![4]).toBe(720);
    });

    it('should deny access to non-admin users', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        headers: { 'x-role': 'user' },
        payload: {},
      });

      expect(response.statusCode).toBe(403);
    });

    it('should handle DB errors gracefully', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB down'));

      const response = await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: {},
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toContain('Error creating invite');
    });

    it('should pass user.id as created_by', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: INVITE_ID,
          token: 'tok',
          email: null,
          role: 'user',
          expires_at: '2026-02-25T00:00:00Z',
          created_at: '2026-02-22T00:00:00Z',
        }]
      } as any);

      await app.inject({
        method: 'POST',
        url: '/admin/invites',
        payload: {},
      });

      const callArgs = vi.mocked(query).mock.calls[0]!;
      // created_by is the 4th param (index 3)
      expect(callArgs[1]![3]).toBe('u1');
    });
  });

  // ===== DELETE /admin/invites/:id =====
  describe('DELETE /admin/invites/:id', () => {
    it('should delete an invite', async () => {
      vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

      const response = await app.inject({
        method: 'DELETE',
        url: `/admin/invites/${INVITE_ID}`,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.payload).success).toBe(true);
    });

    it('should return 404 when invite does not exist', async () => {
      vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

      const response = await app.inject({
        method: 'DELETE',
        url: `/admin/invites/${INVITE_ID}`,
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error).toContain('Invite token not found');
    });

    it('should reject invalid UUID format', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/admin/invites/not-a-uuid',
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('Invalid invite ID');
    });

    it('should deny access to non-admin users', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/admin/invites/${INVITE_ID}`,
        headers: { 'x-role': 'user' },
      });

      expect(response.statusCode).toBe(403);
    });

    it('should handle DB errors gracefully', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB down'));

      const response = await app.inject({
        method: 'DELETE',
        url: `/admin/invites/${INVITE_ID}`,
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toContain('Error deleting invite');
    });
  });
});
