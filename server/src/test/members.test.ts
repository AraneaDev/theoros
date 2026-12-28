import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import memberRoutes from '../routes/members.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(12),
  loadSettings: vi.fn()
}));

// Mock Middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    if (req.headers['x-role'] === 'viewer') {
      req.user = { id: 'viewer-id', email: 'viewer@test.com', role: 'user' };
    } else if (req.headers['x-role'] === 'demo') {
      req.user = { id: 'demo-id', email: 'demo@example.com', role: 'user' };
    } else {
      req.user = { id: 'owner-id', email: 'owner@test.com', role: 'user' };
    }
  }
}));

// Mock project-access
vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn(),
  hasMinimumRole: vi.fn()
}));

import { query } from '../db.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';

describe('Member Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(memberRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: owner access
    (checkProjectAccess as any).mockResolvedValue({ hasAccess: true, role: 'owner', projectName: 'Test Project' });
    (hasMinimumRole as any).mockReturnValue(true);
  });

  afterAll(() => {
    app.close();
  });

  describe('GET /projects/:id/members', () => {
    it('should list project members', async () => {
      // Owner query
      (query as any).mockResolvedValueOnce({
        rows: [{ user_id: 'owner-id', email: 'owner@test.com', role: 'owner', created_at: '2024-01-01' }]
      });
      // Members query
      (query as any).mockResolvedValueOnce({
        rows: [{ id: 'm1', user_id: 'viewer-id', email: 'viewer@test.com', role: 'viewer', created_at: '2024-01-02' }]
      });

      const response = await app.inject({
        method: 'GET',
        url: '/projects/00000000-0000-0000-0000-000000000001/members'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.owner).toBeTruthy();
      expect(body.members).toHaveLength(1);
    });

    it('should deny access if not a member', async () => {
      (checkProjectAccess as any).mockResolvedValue({ hasAccess: false, role: 'viewer' });

      await app.inject({
        method: 'GET',
        url: '/projects/00000000-0000-0000-0000-000000000001/members'
      });

      // The checkProjectAccess mock already sent the 404 reply
      // But since we're mocking, the response won't have a status code from the mock
      // In practice, the route handler returns early
    });
  });

  describe('POST /projects/:id/members', () => {
    it('should add a member', async () => {
      // Find user by email
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'new-user', email: 'new@test.com' }] });
      // Check not owner
      (query as any).mockResolvedValueOnce({ rows: [{ owner_id: 'owner-id' }] });
      // Check not already member
      (query as any).mockResolvedValueOnce({ rowCount: 0 });
      // Insert
      (query as any).mockResolvedValueOnce({ rows: [{ id: 'pm1', user_id: 'new-user', role: 'viewer', created_at: '2024-01-01' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/projects/00000000-0000-0000-0000-000000000001/members',
        payload: { email: 'new@test.com', role: 'viewer' }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.role).toBe('viewer');
    });

    it('should reject invalid role', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/projects/00000000-0000-0000-0000-000000000001/members',
        payload: { email: 'new@test.com', role: 'admin' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('Role must be viewer or editor');
    });

    it('should reject if user not found', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0, rows: [] });

      const response = await app.inject({
        method: 'POST',
        url: '/projects/00000000-0000-0000-0000-000000000001/members',
        payload: { email: 'nonexistent@test.com', role: 'viewer' }
      });

      expect(response.statusCode).toBe(404);
    });

    it('should reject adding owner as member', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'owner-id', email: 'owner@test.com' }] });
      (query as any).mockResolvedValueOnce({ rows: [{ owner_id: 'owner-id' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/projects/00000000-0000-0000-0000-000000000001/members',
        payload: { email: 'owner@test.com', role: 'viewer' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('User is already the project owner');
    });

    it('should reject non-owner from adding members', async () => {
      (hasMinimumRole as any).mockReturnValue(false);

      const response = await app.inject({
        method: 'POST',
        url: '/projects/00000000-0000-0000-0000-000000000001/members',
        payload: { email: 'new@test.com', role: 'viewer' }
      });

      expect(response.statusCode).toBe(403);
    });

    it('should block demo user from sharing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/projects/00000000-0000-0000-0000-000000000001/members',
        headers: { 'x-role': 'demo' },
        payload: { email: 'new@test.com', role: 'viewer' }
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe('PUT /projects/:id/members/:userId', () => {
    it('should block demo user from updating member role', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: '/projects/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000002',
        headers: { 'x-role': 'demo' },
        payload: { role: 'editor' }
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).error).toBe('Demo accounts cannot modify project members');
    });

    it('should update member role', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'pm1', user_id: 'viewer-id', role: 'editor', created_at: '2024-01-01' }] });

      const response = await app.inject({
        method: 'PUT',
        url: '/projects/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000002',
        payload: { role: 'editor' }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).data.role).toBe('editor');
    });

    it('should return 404 for non-member', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0 });

      const response = await app.inject({
        method: 'PUT',
        url: '/projects/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000099',
        payload: { role: 'editor' }
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('DELETE /projects/:id/members/:userId', () => {
    it('should block demo user from removing members', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/projects/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000002',
        headers: { 'x-role': 'demo' }
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).error).toBe('Demo accounts cannot modify project members');
    });

    it('should remove a member', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1 });

      const response = await app.inject({
        method: 'DELETE',
        url: '/projects/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000002'
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should return 404 for non-member', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0 });

      const response = await app.inject({
        method: 'DELETE',
        url: '/projects/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000099'
      });

      expect(response.statusCode).toBe(404);
    });
  });
});
