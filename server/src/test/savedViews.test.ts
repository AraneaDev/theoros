import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import savedViewsRoutes from '../routes/savedViews.js';

// Mock DB
vi.mock('../db.js', () => {
  const queryFn = vi.fn();
  return {
    query: queryFn,
    withTransaction: vi.fn().mockImplementation(async (fn: any) => fn({ query: queryFn })),
    default: {},
  };
});

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(true),
}));

// Mock Middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    if (req.headers['x-role'] === 'unauthorized') {
      throw new Error('Unauthorized');
    }
    req.user = { id: 'u1', role: req.headers['x-role'] || 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
  hasMinimumRole: vi.fn().mockReturnValue(true),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
  notFound: (reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` }),
  forbidden: (reply: any, msg = 'Access denied') => reply.code(403).send({ error: msg }),
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
  escapeLikePattern: vi.fn((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&')),
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

vi.mock('../utils/logger.js', () => ({
  createServiceLogger: vi.fn().mockReturnValue({
    info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  }),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';
const VALID_UUID = '00000000-0000-0000-0000-000000000001';
const USER_ID = 'u1';

const makeView = (overrides: Record<string, unknown> = {}) => ({
  id: VALID_UUID,
  user_id: USER_ID,
  project_id: PROJECT_ID,
  name: 'My Dashboard',
  config: JSON.stringify({ tab: 'overview', dateRange: '7d' }),
  is_default: false,
  created_at: '2024-06-01T00:00:00Z',
  updated_at: '2024-06-01T00:00:00Z',
  ...overrides,
});

describe('Saved Views Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(savedViewsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  // =========================================================================
  // GET /saved-views/:projectId
  // =========================================================================
  describe('GET /saved-views/:projectId', () => {
    it('should return an empty list when no saved views exist', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/saved-views/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(0);
    });

    it('should return saved views for the authenticated user', async () => {
      const views = [
        makeView({ id: '00000000-0000-0000-0000-000000000001', name: 'View A' }),
        makeView({ id: '00000000-0000-0000-0000-000000000002', name: 'View B' }),
      ];
      vi.mocked(query).mockResolvedValue({ rows: views } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/saved-views/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(2);
      expect(body.data[0].name).toBe('View A');
      expect(body.data[1].name).toBe('View B');
    });

    it('should query with the correct user_id and project_id', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      await app.inject({
        method: 'GET',
        url: `/saved-views/${PROJECT_ID}`,
      });

      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('WHERE user_id = $1 AND project_id = $2'),
        [USER_ID, PROJECT_ID]
      );
    });

    it('should deny access when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'GET',
        url: `/saved-views/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 500 when query throws', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB down'));

      const response = await app.inject({
        method: 'GET',
        url: `/saved-views/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toBe('Saved views error');
    });
  });

  // =========================================================================
  // POST /saved-views/:projectId
  // =========================================================================
  describe('POST /saved-views/:projectId', () => {
    const validPayload = {
      name: 'My View',
      config: { tab: 'overview', dateRange: '7d' },
      is_default: false,
    };

    it('should create a saved view successfully', async () => {
      const created = makeView({ name: 'My View' });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [created] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: validPayload,
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data.name).toBe('My View');
    });

    it('should trim the name before inserting', async () => {
      const created = makeView({ name: 'Trimmed' });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [created] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { ...validPayload, name: '  Trimmed  ' },
      });

      const insertCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO saved_views')
      );
      expect(insertCall).toBeDefined();
      expect(insertCall![1]![2]).toBe('Trimmed');
    });

    it('should clear other defaults when is_default is true', async () => {
      const created = makeView({ is_default: true });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (sql.includes('UPDATE saved_views SET is_default = false')) {
          return { rows: [] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [created] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { ...validPayload, is_default: true },
      });

      expect(response.statusCode).toBe(201);
      // Verify the UPDATE to clear defaults was called
      const clearCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE saved_views SET is_default = false')
      );
      expect(clearCall).toBeDefined();
      expect(clearCall![1]).toEqual([USER_ID, PROJECT_ID]);
    });

    it('should not clear other defaults when is_default is false', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [makeView()] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { ...validPayload, is_default: false },
      });

      const clearCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE saved_views SET is_default = false')
      );
      expect(clearCall).toBeUndefined();
    });

    it('should default is_default to false when not provided', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [makeView()] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: { tab: 'overview' } },
      });

      const insertCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO saved_views')
      );
      expect(insertCall).toBeDefined();
      // is_default param is the 5th param ($5)
      expect(insertCall![1]![4]).toBe(false);
    });

    // --- Validation: name ---

    it('should reject when name is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { config: { tab: 'overview' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name is required');
    });

    it('should reject when name is empty string', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: '', config: { tab: 'overview' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name is required');
    });

    it('should reject when name is only whitespace', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: '   ', config: { tab: 'overview' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name is required');
    });

    it('should reject when name is not a string', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 123, config: { tab: 'overview' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name is required');
    });

    it('should reject when name exceeds 100 characters', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'x'.repeat(101), config: { tab: 'overview' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name must be 100 characters or less');
    });

    it('should accept name with exactly 100 characters', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [makeView({ name: 'x'.repeat(100) })] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'x'.repeat(100), config: { tab: 'overview' } },
      });

      expect(response.statusCode).toBe(201);
    });

    // --- Validation: config ---

    it('should reject when config is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be an object');
    });

    it('should reject when config is not an object', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: 'not-an-object' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be an object');
    });

    it('should reject when config is an array', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: [1, 2, 3] },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be an object');
    });

    it('should reject when config is null', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: null },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be an object');
    });

    it('should reject when config has no tab property', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: { dateRange: '7d' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must have a tab string property');
    });

    it('should reject when config.tab is not a string', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: { tab: 42 } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must have a tab string property');
    });

    it('should reject when config exceeds 10KB serialized', async () => {
      const largeConfig = { tab: 'overview', data: 'x'.repeat(11 * 1024) };
      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: { name: 'Test', config: largeConfig },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be 10KB or less when serialized');
    });

    // --- Validation: max views limit ---

    it('should reject when user already has 20 saved views for the project', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '20' }] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: validPayload,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Maximum of 20 saved views per project');
    });

    it('should allow creating when user has 19 saved views', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '19' }] } as any;
        }
        if (sql.includes('INSERT INTO saved_views')) {
          return { rows: [makeView()] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: validPayload,
      });

      expect(response.statusCode).toBe(201);
    });

    // --- Auth ---

    it('should deny create when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: validPayload,
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 500 when insert throws', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT COUNT')) {
          return { rows: [{ count: '0' }] } as any;
        }
        throw new Error('DB insert failure');
      });

      const response = await app.inject({
        method: 'POST',
        url: `/saved-views/${PROJECT_ID}`,
        payload: validPayload,
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toBe('Saved views error');
    });
  });

  // =========================================================================
  // PUT /saved-views/:viewId
  // =========================================================================
  describe('PUT /saved-views/:viewId', () => {
    const existingView = makeView();

    it('should update name successfully', async () => {
      const updated = makeView({ name: 'Updated Name' });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('UPDATE saved_views SET name')) {
          return { rows: [updated] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: 'Updated Name' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.name).toBe('Updated Name');
    });

    it('should update config successfully', async () => {
      const newConfig = { tab: 'sessions', filter: 'mobile' };
      const updated = makeView({ config: JSON.stringify(newConfig) });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('UPDATE saved_views SET name')) {
          return { rows: [updated] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { config: newConfig },
      });

      expect(response.statusCode).toBe(200);
      // Verify the config was serialized in the update call
      const updateCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE saved_views SET name')
      );
      expect(updateCall).toBeDefined();
      expect(updateCall![1]![1]).toBe(JSON.stringify(newConfig));
    });

    it('should update is_default and clear other defaults', async () => {
      const updated = makeView({ is_default: true });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('UPDATE saved_views SET is_default = false')) {
          return { rows: [] } as any;
        }
        if (sql.includes('UPDATE saved_views SET name')) {
          return { rows: [updated] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { is_default: true },
      });

      expect(response.statusCode).toBe(200);
      // Verify the clear-defaults call happened
      const clearCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE saved_views SET is_default = false')
      );
      expect(clearCall).toBeDefined();
      expect(clearCall![1]).toEqual([USER_ID, PROJECT_ID]);
    });

    it('should preserve existing values when fields are not provided', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('UPDATE saved_views SET name')) {
          return { rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: {},
      });

      const updateCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE saved_views SET name')
      );
      expect(updateCall).toBeDefined();
      // Should use existing values: name, config, is_default, viewId
      expect(updateCall![1]![0]).toBe(existingView.name);
      expect(updateCall![1]![1]).toBe(existingView.config);
      expect(updateCall![1]![2]).toBe(existingView.is_default);
      expect(updateCall![1]![3]).toBe(VALID_UUID);
    });

    it('should trim the updated name', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('UPDATE saved_views SET name')) {
          return { rows: [makeView({ name: 'Trimmed' })] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: '  Trimmed  ' },
      });

      const updateCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE saved_views SET name')
      );
      expect(updateCall![1]![0]).toBe('Trimmed');
    });

    // --- Validation: UUID ---

    it('should reject invalid UUID format for viewId', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: '/saved-views/not-a-uuid',
        payload: { name: 'Test' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Invalid view ID format');
    });

    it('should reject a partial UUID', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: '/saved-views/00000000-0000-0000',
        payload: { name: 'Test' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Invalid view ID format');
    });

    // --- Validation: name on update ---

    it('should reject empty name on update', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: '' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name is required');
    });

    it('should reject whitespace-only name on update', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: '   ' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name is required');
    });

    it('should reject name over 100 characters on update', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: 'x'.repeat(101) },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Name must be 100 characters or less');
    });

    // --- Validation: config on update ---

    it('should reject invalid config on update (not an object)', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { config: 'string-config' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be an object');
    });

    it('should reject config array on update', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { config: [1, 2] },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be an object');
    });

    it('should reject config without tab on update', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { config: { dateRange: '30d' } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must have a tab string property');
    });

    it('should reject oversized config on update', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { config: { tab: 'overview', data: 'x'.repeat(11 * 1024) } },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Config must be 10KB or less when serialized');
    });

    // --- Ownership / 404 ---

    it('should return 404 when view does not exist', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 0, rows: [] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: 'Updated' },
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error).toBe('Saved view not found');
    });

    it('should return 404 when view belongs to a different user', async () => {
      const otherUserView = makeView({ user_id: 'other-user' });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [otherUserView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: 'Hijack' },
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error).toBe('Saved view not found');
    });

    it('should return 500 when update throws', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        throw new Error('DB update failure');
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/saved-views/${VALID_UUID}`,
        payload: { name: 'Fails' },
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toBe('Saved views error');
    });
  });

  // =========================================================================
  // DELETE /saved-views/:viewId
  // =========================================================================
  describe('DELETE /saved-views/:viewId', () => {
    const existingView = makeView();

    it('should delete a saved view successfully', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('DELETE FROM saved_views')) {
          return { rowCount: 1, rows: [] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/saved-views/${VALID_UUID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });

    it('should call DELETE with the correct viewId', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        if (sql.includes('DELETE FROM saved_views')) {
          return { rowCount: 1, rows: [] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'DELETE',
        url: `/saved-views/${VALID_UUID}`,
      });

      const deleteCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('DELETE FROM saved_views')
      );
      expect(deleteCall).toBeDefined();
      expect(deleteCall![1]).toEqual([VALID_UUID]);
    });

    // --- Validation: UUID ---

    it('should reject invalid UUID format for viewId', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/saved-views/not-a-valid-uuid',
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Invalid view ID format');
    });

    it('should reject numeric viewId', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/saved-views/12345',
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBe('Invalid view ID format');
    });

    // --- Ownership / 404 ---

    it('should return 404 when view does not exist', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 0, rows: [] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/saved-views/${VALID_UUID}`,
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error).toBe('Saved view not found');
    });

    it('should return 404 when view belongs to a different user (ownership check)', async () => {
      const otherUserView = makeView({ user_id: 'other-user' });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [otherUserView] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/saved-views/${VALID_UUID}`,
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error).toBe('Saved view not found');
    });

    it('should not execute DELETE query when ownership check fails', async () => {
      const otherUserView = makeView({ user_id: 'other-user' });
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [otherUserView] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'DELETE',
        url: `/saved-views/${VALID_UUID}`,
      });

      const deleteCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('DELETE FROM saved_views')
      );
      expect(deleteCall).toBeUndefined();
    });

    it('should return 500 when delete throws', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM saved_views WHERE id')) {
          return { rowCount: 1, rows: [existingView] } as any;
        }
        throw new Error('DB delete failure');
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/saved-views/${VALID_UUID}`,
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toBe('Saved views error');
    });
  });
});
