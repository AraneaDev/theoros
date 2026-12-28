import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import annotationRoutes from '../routes/annotations.js';

const PROJECT_ID = '00000000-0000-0000-0000-000000000001';
const ANNOTATION_ID = '00000000-0000-0000-0000-000000000099';
const USER_ID = 'u1';

// ---- Query mock ----

let queryMock = vi.fn();

function defaultQueryMock() {
  return vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
    const s = sql.toLowerCase();

    // SELECT annotation for update/delete checks (has both id = $1 AND project_id = $2)
    if (s.includes('select') && s.includes('from annotations') && s.includes('id = $1') && s.includes('project_id = $2')) {
      return Promise.resolve({
        rowCount: 1,
        rows: [{ id: params?.[0], user_id: USER_ID }],
      });
    }

    // INSERT annotation
    if (s.includes('insert into annotations')) {
      return Promise.resolve({
        rows: [{
          id: ANNOTATION_ID,
          project_id: params?.[0],
          user_id: params?.[1],
          timestamp: params?.[2],
          content: params?.[3],
          category: null,
          created_at: new Date().toISOString(),
        }],
      });
    }

    // UPDATE annotation
    if (s.includes('update annotations')) {
      return Promise.resolve({
        rows: [{
          id: ANNOTATION_ID,
          project_id: PROJECT_ID,
          user_id: USER_ID,
          timestamp: new Date().toISOString(),
          content: 'updated',
          category: null,
          created_at: new Date().toISOString(),
        }],
      });
    }

    // DELETE annotation
    if (s.includes('delete from annotations')) {
      return Promise.resolve({ rowCount: 1 });
    }

    // SELECT list annotations
    if (s.includes('select') && s.includes('from annotations') && s.includes('order by')) {
      return Promise.resolve({
        rows: [
          { id: 'a1', project_id: PROJECT_ID, user_id: USER_ID, timestamp: '2026-01-01T00:00:00Z', content: 'Note 1', category: null, created_at: '2026-01-01T00:00:00Z' },
          { id: 'a2', project_id: PROJECT_ID, user_id: USER_ID, timestamp: '2026-01-02T00:00:00Z', content: 'Note 2', category: 'deploy', created_at: '2026-01-02T00:00:00Z' },
        ],
      });
    }

    return Promise.resolve({ rows: [], rowCount: 0 });
  });
}

vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => queryMock(...args),
  default: {},
}));

vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = { id: USER_ID, role: 'user' };
  },
}));

const checkProjectAccessMock = vi.fn().mockResolvedValue({ hasAccess: true, role: 'owner' });
const hasMinimumRoleMock = vi.fn().mockReturnValue(true);

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: (...args: unknown[]) => checkProjectAccessMock(...args),
  hasMinimumRole: (...args: unknown[]) => hasMinimumRoleMock(...args),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  forbidden: (reply: any, msg: string) => reply.code(403).send({ error: msg }),
  notFound: (reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` }),
}));

vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
  validateDateRange: vi.fn((startDate?: string, endDate?: string) => {
    if (!startDate && !endDate) return { valid: true, start: null, end: null };
    let start: Date | null = null;
    let end: Date | null = null;
    if (startDate) {
      start = new Date(startDate);
      if (Number.isNaN(start.getTime())) return { valid: false, error: 'Invalid startDate format' };
    }
    if (endDate) {
      end = new Date(endDate);
      if (Number.isNaN(end.getTime())) return { valid: false, error: 'Invalid endDate format' };
    }
    return { valid: true, start, end };
  }),
}));

describe('Annotation Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(annotationRoutes);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryMock = defaultQueryMock();
    checkProjectAccessMock.mockResolvedValue({ hasAccess: true, role: 'owner' });
    hasMinimumRoleMock.mockReturnValue(true);
  });

  // ---------------------------------------------------------------------------
  // GET /annotations/:projectId
  // ---------------------------------------------------------------------------

  describe('GET /annotations/:projectId', () => {
    it('returns list of annotations', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/annotations/${PROJECT_ID}`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data).toHaveLength(2);
      expect(body.data[0].content).toBe('Note 1');
      expect(body.data[1].content).toBe('Note 2');
    });

    it('passes date filters to query', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/annotations/${PROJECT_ID}?startDate=2026-01-01&endDate=2026-01-31`,
      });

      expect(res.statusCode).toBe(200);
      // The query should include date filter parameters
      const lastCall = queryMock.mock.calls.at(-1)!;
      expect(lastCall[0]).toContain('timestamp >=');
      expect(lastCall[0]).toContain('timestamp <');
    });

    it('rejects invalid date range', async () => {
      const { validateDateRange } = await import('../utils/validation.js');
      vi.mocked(validateDateRange).mockReturnValueOnce({ valid: false, error: 'Invalid startDate format' });

      const res = await app.inject({
        method: 'GET',
        url: `/annotations/${PROJECT_ID}?startDate=not-a-date`,
      });

      expect(res.statusCode).toBe(400);
    });

    it('denies access when project access check fails', async () => {
      checkProjectAccessMock.mockImplementation(async (_pid: any, _user: any, reply: any) => {
        reply.code(404).send({ error: 'Project not found' });
        return { hasAccess: false, role: 'viewer' };
      });

      const res = await app.inject({
        method: 'GET',
        url: `/annotations/${PROJECT_ID}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ---------------------------------------------------------------------------
  // POST /annotations/:projectId
  // ---------------------------------------------------------------------------

  describe('POST /annotations/:projectId', () => {
    it('creates annotation with valid data', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: {
          timestamp: '2026-03-01T12:00:00Z',
          content: 'Deployed v2.0',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.data.id).toBe(ANNOTATION_ID);
      expect(body.data.project_id).toBe(PROJECT_ID);
    });

    it('rejects when timestamp is missing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: { content: 'No timestamp' },
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.error).toContain('timestamp and content are required');
    });

    it('rejects when content is missing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: { timestamp: '2026-03-01T12:00:00Z' },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('timestamp and content are required');
    });

    it('rejects content longer than 500 characters', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: {
          timestamp: '2026-03-01T12:00:00Z',
          content: 'a'.repeat(501),
        },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('500 characters');
    });

    it('rejects invalid timestamp', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: {
          timestamp: 'not-a-date',
          content: 'Test',
        },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Invalid timestamp');
    });

    it('forbids non-editor role', async () => {
      hasMinimumRoleMock.mockReturnValue(false);

      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: {
          timestamp: '2026-03-01T12:00:00Z',
          content: 'Test',
        },
      });

      expect(res.statusCode).toBe(403);
      expect(JSON.parse(res.payload).error).toContain('Editor role');
    });

    it('sanitizes HTML in content', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/annotations/${PROJECT_ID}`,
        payload: {
          timestamp: '2026-03-01T12:00:00Z',
          content: 'Hello <script>alert("xss")</script> world',
        },
      });

      expect(res.statusCode).toBe(201);
      // The INSERT query should have been called with sanitized content
      const insertCall = queryMock.mock.calls.find((c: any) =>
        c[0].toLowerCase().includes('insert into annotations')
      );
      expect(insertCall).toBeTruthy();
      // Content should have HTML stripped
      expect(insertCall![1][3]).not.toContain('<script>');
      expect(insertCall![1][3]).toContain('Hello');
      expect(insertCall![1][3]).toContain('world');
    });
  });

  // ---------------------------------------------------------------------------
  // PUT /annotations/:projectId/:annotationId
  // ---------------------------------------------------------------------------

  describe('PUT /annotations/:projectId/:annotationId', () => {
    it('updates annotation content', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { content: 'Updated note' },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data).toBeDefined();
    });

    it('updates annotation timestamp', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { timestamp: '2026-06-01T00:00:00Z' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('updates annotation category', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { category: 'release' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('rejects invalid annotation ID format', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/not-a-uuid`,
        payload: { content: 'Updated' },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Invalid annotation ID');
    });

    it('returns 404 when annotation not found', async () => {
      queryMock = vi.fn().mockImplementation((sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select') && s.includes('from annotations') && s.includes('id = $1')) {
          return Promise.resolve({ rowCount: 0, rows: [] });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { content: 'Updated' },
      });

      expect(res.statusCode).toBe(404);
    });

    it('rejects when no fields to update', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('No fields to update');
    });

    it('rejects content longer than 500 characters on update', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { content: 'x'.repeat(501) },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('500 characters');
    });

    it('rejects invalid timestamp on update', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { timestamp: 'bad-date' },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('Invalid timestamp');
    });

    it('rejects category longer than 50 characters', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { category: 'c'.repeat(51) },
      });

      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.payload).error).toContain('category');
    });

    it('forbids non-owner/non-creator from editing', async () => {
      // Annotation owned by different user
      queryMock = vi.fn().mockImplementation((sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select') && s.includes('from annotations') && s.includes('id = $1')) {
          return Promise.resolve({ rowCount: 1, rows: [{ id: ANNOTATION_ID, user_id: 'other-user' }] });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });
      // Not admin/owner role
      hasMinimumRoleMock.mockReturnValue(false);

      const res = await app.inject({
        method: 'PUT',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
        payload: { content: 'Hacked' },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // DELETE /annotations/:projectId/:annotationId
  // ---------------------------------------------------------------------------

  describe('DELETE /annotations/:projectId/:annotationId', () => {
    it('deletes annotation owned by user', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
    });

    it('rejects invalid annotation ID format', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${PROJECT_ID}/bad-id`,
      });

      expect(res.statusCode).toBe(400);
    });

    it('returns 404 when annotation not found', async () => {
      queryMock = vi.fn().mockImplementation((sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select') && s.includes('from annotations') && s.includes('id = $1')) {
          return Promise.resolve({ rowCount: 0, rows: [] });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });

      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
      });

      expect(res.statusCode).toBe(404);
    });

    it('forbids non-owner/non-creator from deleting', async () => {
      queryMock = vi.fn().mockImplementation((sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select') && s.includes('from annotations') && s.includes('id = $1')) {
          return Promise.resolve({ rowCount: 1, rows: [{ id: ANNOTATION_ID, user_id: 'other-user' }] });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });
      hasMinimumRoleMock.mockReturnValue(false);

      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
      });

      expect(res.statusCode).toBe(403);
    });

    it('allows project admin to delete any annotation', async () => {
      // Annotation owned by different user
      queryMock = vi.fn().mockImplementation((sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select') && s.includes('from annotations') && s.includes('id = $1')) {
          return Promise.resolve({ rowCount: 1, rows: [{ id: ANNOTATION_ID, user_id: 'other-user' }] });
        }
        if (s.includes('delete from annotations')) {
          return Promise.resolve({ rowCount: 1 });
        }
        return Promise.resolve({ rows: [], rowCount: 0 });
      });
      // Admin/owner role passes the hasMinimumRole check
      hasMinimumRoleMock.mockReturnValue(true);

      const res = await app.inject({
        method: 'DELETE',
        url: `/annotations/${PROJECT_ID}/${ANNOTATION_ID}`,
      });

      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload).success).toBe(true);
    });
  });
});
