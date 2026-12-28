import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import annotationRoutes from '../routes/annotations.js';

// Mock database
const mockQuery = vi.fn();
vi.mock('../db.js', () => ({
  query: (...args: any[]) => mockQuery(...args),
  default: { end: vi.fn() }
}));

// Mock cache (withCache pass-through)
vi.mock('../cache.js', () => ({
  queryCache: { scheduleInvalidation: vi.fn(), shutdown: vi.fn(), clear: vi.fn() },
  cacheKey: (...args: any[]) => args.join(':'),
  withCache: async (_key: string, _ttl: number, fn: () => any) => ({ data: await fn(), cacheHit: false })
}));

// Mock auth middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (request: any) => {
    request.user = { id: 'user-1', email: 'test@example.com', role: 'admin' };
  },
  AuthRequest: {}
}));

// Mock project access
vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: async () => ({ hasAccess: true, role: 'owner' }),
  hasMinimumRole: (_role: string, _required: string) => {
    // owner has all roles
    return true;
  }
}));

const app = Fastify();

beforeAll(async () => {
  app.register(annotationRoutes);
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Annotation Routes', () => {
  const projectId = '550e8400-e29b-41d4-a716-446655440000';

  describe('GET /annotations/:projectId', () => {
    it('returns annotations for project', async () => {
      mockQuery.mockResolvedValue({
        rows: [
          { id: 'a1', project_id: projectId, user_id: 'user-1', timestamp: '2026-01-15T12:00:00Z', content: 'Deploy v1', created_at: '2026-01-15T12:00:00Z' },
          { id: 'a2', project_id: projectId, user_id: 'user-1', timestamp: '2026-01-20T12:00:00Z', content: 'Fix bug', created_at: '2026-01-20T12:00:00Z' }
        ]
      });

      const res = await app.inject({
        method: 'GET',
        url: `/annotations/${projectId}`
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data).toHaveLength(2);
      expect(body.data[0].content).toBe('Deploy v1');
    });

    it('passes date range filters to query', async () => {
      mockQuery.mockResolvedValue({ rows: [] });

      await app.inject({
        method: 'GET',
        url: `/annotations/${projectId}?startDate=2026-01-01&endDate=2026-02-01`
      });

      // Verify the query includes date filters
      const [sql, params] = mockQuery.mock.calls[0]!;
      expect(sql).toContain('timestamp >=');
      expect(sql).toContain('timestamp <');
      expect(params).toContain('2026-01-01T00:00:00.000Z');
      expect(params).toContain('2026-02-01T00:00:00.000Z');
    });

    it('returns all annotations when no date filter', async () => {
      mockQuery.mockResolvedValue({ rows: [] });

      await app.inject({
        method: 'GET',
        url: `/annotations/${projectId}`
      });

      const [sql] = mockQuery.mock.calls[0]!;
      expect(sql).not.toContain('timestamp >=');
      expect(sql).not.toContain('timestamp <');
    });
  });

  describe('POST /annotations/:projectId', () => {
    it('creates annotation with valid data', async () => {
      const newAnnotation = {
        id: 'a3', project_id: projectId, user_id: 'user-1',
        timestamp: '2026-01-25T12:00:00.000Z', content: 'New feature launch',
        created_at: '2026-02-01T12:00:00Z'
      };
      mockQuery.mockResolvedValue({ rows: [newAnnotation] });

      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${projectId}`,
        payload: { timestamp: '2026-01-25T12:00:00Z', content: 'New feature launch' }
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.content).toBe('New feature launch');
    });

    it('rejects missing timestamp', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${projectId}`,
        payload: { content: 'No timestamp' }
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain('required');
    });

    it('rejects missing content', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${projectId}`,
        payload: { timestamp: '2026-01-25T12:00:00Z' }
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain('required');
    });

    it('rejects content over 500 characters', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${projectId}`,
        payload: { timestamp: '2026-01-25T12:00:00Z', content: 'x'.repeat(501) }
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain('500');
    });

    it('rejects invalid timestamp', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${projectId}`,
        payload: { timestamp: 'not-a-date', content: 'Valid content' }
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain('Invalid timestamp');
    });
  });

  describe('DELETE /annotations/:projectId/:annotationId', () => {
    const annotationId = '660e8400-e29b-41d4-a716-446655440000';

    it('deletes annotation owned by user', async () => {
      // First call: find annotation
      mockQuery.mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: annotationId, user_id: 'user-1' }]
      });
      // Second call: delete
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${projectId}/${annotationId}`
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it('returns 404 for non-existent annotation', async () => {
      mockQuery.mockResolvedValue({ rowCount: 0, rows: [] });

      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${projectId}/${annotationId}`
      });

      expect(res.statusCode).toBe(404);
    });

    it('rejects invalid annotation ID format', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${projectId}/not-a-uuid`
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain('Invalid');
    });
  });
});
