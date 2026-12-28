import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import dataSubjectRoutes from '../routes/dataSubject.js';

// Mock user state for auth
let mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };

const queryMock = vi.fn();

vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  default: {},
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = mockUser;
  }
}));

let mockAccessResult: any = { hasAccess: true, role: 'admin', projectName: 'Test Project' };

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockImplementation(async () => mockAccessResult),
  hasMinimumRole: vi.fn().mockImplementation((role: string, minimum: string) => {
    const levels: Record<string, number> = { viewer: 0, editor: 1, admin: 2 };
    return (levels[role] ?? 0) >= (levels[minimum] ?? 0);
  }),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  forbidden: (reply: any, msg = 'Access denied') => reply.code(403).send({ error: msg }),
}));

vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

const PROJECT_ID = '123e4567-e89b-12d3-a456-426614174000';

describe('Data Subject Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(dataSubjectRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'u1', email: 'user@example.com', role: 'user' };
    mockAccessResult = { hasAccess: true, role: 'admin', projectName: 'Test Project' };
  });

  afterAll(() => {
    app.close();
  });

  // ── GET /data-subject/:projectId/access ─────────────────────────
  describe('GET /data-subject/:projectId/access', () => {
    it('should return events by session_id', async () => {
      queryMock.mockResolvedValue({
        rows: [
          { id: 'e1', event_type: 'pageview', element_selector: null, payload: {}, session_id: 'sess_123', visitor_id: 'vis_abc', created_at: '2026-03-01T00:00:00Z' },
        ]
      });

      const response = await app.inject({
        method: 'GET',
        url: `/data-subject/${PROJECT_ID}/access?identifier=sess_123&type=session_id`
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.events).toHaveLength(1);
      expect(body.count).toBe(1);
    });

    it('should return events by visitor_id', async () => {
      queryMock.mockResolvedValue({
        rows: [
          { id: 'e1', event_type: 'click', element_selector: '#btn', payload: {}, session_id: 's1', visitor_id: 'vis_abc', created_at: '2026-03-01T00:00:00Z' },
          { id: 'e2', event_type: 'pageview', element_selector: null, payload: {}, session_id: 's2', visitor_id: 'vis_abc', created_at: '2026-03-01T01:00:00Z' },
        ]
      });

      const response = await app.inject({
        method: 'GET',
        url: `/data-subject/${PROJECT_ID}/access?identifier=vis_abc&type=visitor_id`
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.events).toHaveLength(2);
      expect(body.count).toBe(2);
    });

    it('should reject missing identifier', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/data-subject/${PROJECT_ID}/access?type=session_id`
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('identifier');
    });

    it('should reject invalid type', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/data-subject/${PROJECT_ID}/access?identifier=test&type=ip_address`
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toContain('type');
    });

    it('should reject invalid project ID', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/data-subject/invalid-uuid/access?identifier=test&type=session_id`
      });

      expect(response.statusCode).toBe(400);
    });
  });

  // ── DELETE /data-subject/:projectId/erase ───────────────────────
  describe('DELETE /data-subject/:projectId/erase', () => {
    it('should erase events and return count', async () => {
      queryMock.mockResolvedValue({ rowCount: 5 });

      const response = await app.inject({
        method: 'DELETE',
        url: `/data-subject/${PROJECT_ID}/erase?identifier=sess_123&type=session_id`
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.deleted).toBe(5);
    });

    it('should reject missing identifier', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/data-subject/${PROJECT_ID}/erase?type=session_id`
      });

      expect(response.statusCode).toBe(400);
    });

    it('should reject invalid type', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/data-subject/${PROJECT_ID}/erase?identifier=test&type=email`
      });

      expect(response.statusCode).toBe(400);
    });

    it('should deny erase for viewer role', async () => {
      mockAccessResult = { hasAccess: true, role: 'viewer', projectName: 'Test Project' };

      const response = await app.inject({
        method: 'DELETE',
        url: `/data-subject/${PROJECT_ID}/erase?identifier=sess_123&type=session_id`
      });

      expect(response.statusCode).toBe(403);
    });

    it('should allow erase for editor role', async () => {
      mockAccessResult = { hasAccess: true, role: 'editor', projectName: 'Test Project' };
      queryMock.mockResolvedValue({ rowCount: 3 });

      const response = await app.inject({
        method: 'DELETE',
        url: `/data-subject/${PROJECT_ID}/erase?identifier=sess_123&type=session_id`
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.deleted).toBe(3);
    });
  });
});
