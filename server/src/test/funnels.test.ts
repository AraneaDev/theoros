import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import funnelsRoutes from '../routes/stats/funnels.js';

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

// Mock cache
vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params?: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`),
  withCache: vi.fn(async (_key: string, _ttl: number, fn: () => Promise<unknown>) => {
    const data = await fn();
    return { data, cacheHit: false };
  }),
}));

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
    req.user = { id: 'u1', role: 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (_reply: any, msg: string) => _reply.code(400).send({ error: msg }),
  notFound: (reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` }),
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

import { query, withTransaction } from '../db.js';
import { withCache, cacheKey } from '../cache.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { validateDateRange, validateUUID } from '../utils/validation.js';

const PROJECT_ID = 'test-project';

const validSteps = [
  { type: 'pageview', match: '/home', label: 'Home' },
  { type: 'click', match: 'Sign Up', label: 'Sign Up Click' },
];

/** Reset withTransaction to default empty-result behavior. */
function resetWithTransaction() {
  vi.mocked(withTransaction).mockImplementation(async (fn: any) => {
    const mockClient = {
      query: vi.fn().mockResolvedValue({ rows: [] })
    };
    return fn(mockClient);
  });
}

/** Reset withCache to pass-through behavior. */
function resetWithCache() {
  vi.mocked(withCache).mockImplementation(async (_key: string, _ttl: number, fn: () => Promise<unknown>) => {
    const data = await fn();
    return { data, cacheHit: false };
  });
}

describe('Funnels Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(funnelsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Re-set all implementations cleared by clearAllMocks
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
    vi.mocked(validateDateRange).mockReturnValue({ valid: true, start: null, end: null } as any);
    vi.mocked(validateUUID).mockImplementation((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
    vi.mocked(cacheKey).mockImplementation((_pid: string, endpoint: string, params?: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`);
    resetWithTransaction();
    resetWithCache();
  });

  afterAll(() => {
    app.close();
  });

  // ===== CRUD: GET list =====
  it('should list funnels for a project', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [
        { id: 'f1', project_id: PROJECT_ID, name: 'Checkout Funnel', steps: '[]' },
        { id: 'f2', project_id: PROJECT_ID, name: 'Signup Funnel', steps: '[]' },
      ]
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/funnels`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(2);
    expect(body.data[0].name).toBe('Checkout Funnel');
  });

  // ===== CRUD: POST create (valid) =====
  it('should create a funnel with valid data', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ id: 'f1', project_id: PROJECT_ID, name: 'New Funnel', steps: JSON.stringify(validSteps) }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels`,
      payload: {
        name: 'New Funnel',
        description: 'Test funnel',
        steps: validSteps,
        time_window_seconds: 3600,
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.name).toBe('New Funnel');
  });

  // ===== CRUD: POST create (invalid - no name) =====
  it('should reject funnel creation without name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels`,
      payload: { steps: validSteps },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('Name is required');
  });

  // ===== CRUD: POST create (invalid - empty name) =====
  it('should reject funnel creation with empty name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels`,
      payload: { name: '   ', steps: validSteps },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Name is required');
  });

  // ===== Validation: min 2 steps =====
  it('should reject funnel with fewer than 2 steps', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels`,
      payload: {
        name: 'Bad Funnel',
        steps: [{ type: 'pageview', match: '/home' }],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Steps must be an array');
  });

  // ===== Validation: invalid step type =====
  it('should reject funnel with invalid step types', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels`,
      payload: {
        name: 'Bad Funnel',
        steps: [
          { type: 'invalid', match: '/home' },
          { type: 'pageview', match: '/done' },
        ],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Steps must be an array');
  });

  // ===== CRUD: PUT update =====
  it('should update a funnel', async () => {
    vi.mocked(query).mockResolvedValue({
      rowCount: 1,
      rows: [{ id: 'f1', name: 'Updated Name', steps: JSON.stringify(validSteps) }]
    } as any);

    const response = await app.inject({
      method: 'PUT',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000001`,
      payload: { name: 'Updated Name' },
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).data.name).toBe('Updated Name');
  });

  it('should return 404 when updating non-existent funnel', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'PUT',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000099`,
      payload: { name: 'Updated' },
    });

    expect(response.statusCode).toBe(404);
  });

  it('should reject update with empty name', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000001`,
      payload: { name: '' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Name must be a non-empty string');
  });

  // ===== CRUD: DELETE =====
  it('should delete a funnel', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000001`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).success).toBe(true);
  });

  it('should return 404 when deleting non-existent funnel', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000099`,
    });

    expect(response.statusCode).toBe(404);
  });

  // ===== Analysis: POST /analyze =====
  it('should analyze an ad-hoc funnel', async () => {
    // Funnel analysis uses withTransaction for SQL CTE query
    vi.mocked(withTransaction).mockImplementation(async (fn: any) => {
      const mockClient = {
        query: vi.fn()
          .mockResolvedValueOnce({}) // SET LOCAL statement_timeout
          .mockResolvedValueOnce({
            rows: [{
              step_0_count: '2',
              step_1_count: '1',
              time_0_to_1: 60,
              median_total_time: 60,
            }]
          })
      };
      return fn(mockClient);
    });

    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels/analyze`,
      payload: {
        steps: validSteps,
        time_window_seconds: 1800,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.totalSessions).toBe(2);
    expect(body.data.steps).toHaveLength(2);
    expect(body.data.steps[0].count).toBe(2); // both sessions matched step 1
    expect(body.data.steps[1].count).toBe(1); // only s1 matched step 2
    expect(body.data.overallConversion).toBe(50);
  });

  it('should return empty results when no sessions match analysis', async () => {
    vi.mocked(withTransaction).mockImplementation(async (fn: any) => {
      const mockClient = {
        query: vi.fn()
          .mockResolvedValueOnce({}) // SET LOCAL statement_timeout
          .mockResolvedValueOnce({
            rows: [{
              step_0_count: '0',
              step_1_count: '0',
              time_0_to_1: null,
              median_total_time: null,
            }]
          })
      };
      return fn(mockClient);
    });

    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels/analyze`,
      payload: { steps: validSteps },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.totalSessions).toBe(0);
    expect(body.data.overallConversion).toBe(0);
    expect(body.data.steps).toHaveLength(2);
  });

  it('should reject analysis with invalid steps', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels/analyze`,
      payload: {
        steps: [{ type: 'pageview', match: '/only-one' }],
      },
    });

    expect(response.statusCode).toBe(400);
  });

  // ===== GET /:funnelId/results =====
  it('should return funnel results for a saved funnel', async () => {
    // First query: fetch funnel definition
    vi.mocked(query).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{
        id: 'f1',
        project_id: PROJECT_ID,
        steps: JSON.stringify(validSteps),
        time_window_seconds: 1800,
      }]
    } as any);

    // Analysis uses withTransaction for SQL CTE query
    vi.mocked(withTransaction).mockImplementation(async (fn: any) => {
      const mockClient = {
        query: vi.fn()
          .mockResolvedValueOnce({}) // SET LOCAL statement_timeout
          .mockResolvedValueOnce({
            rows: [{
              step_0_count: '1',
              step_1_count: '1',
              time_0_to_1: 60,
              median_total_time: 60,
            }]
          })
      };
      return fn(mockClient);
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000001/results`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.totalSessions).toBe(1);
    expect(body.data.steps).toHaveLength(2);
    expect(body.data.overallConversion).toBe(100);
  });

  it('should return 404 for results of non-existent funnel', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000099/results`,
    });

    expect(response.statusCode).toBe(404);
  });

  it('should accept date range for funnel results', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    // Funnel definition query
    vi.mocked(query).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 'f1', steps: JSON.stringify(validSteps), time_window_seconds: 1800 }]
    } as any);

    // Analysis uses withTransaction
    vi.mocked(withTransaction).mockImplementation(async (fn: any) => {
      const mockClient = {
        query: vi.fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({ rows: [{ step_0_count: '0', step_1_count: '0', time_0_to_1: null, median_total_time: null }] })
      };
      return fn(mockClient);
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/funnels/00000000-0000-0000-0000-000000000001/results?startDate=2024-01-01&endDate=2024-01-31`,
    });

    expect(response.statusCode).toBe(200);
  });

  // ===== Auth and project access =====
  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/funnels`,
    });

    expect(response.statusCode).toBe(403);
  });

  it('should include X-Cache header on analysis', async () => {
    vi.mocked(withTransaction).mockImplementation(async (fn: any) => {
      const mockClient = {
        query: vi.fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({ rows: [{ step_0_count: '0', step_1_count: '0', time_0_to_1: null, median_total_time: null }] })
      };
      return fn(mockClient);
    });

    const response = await app.inject({
      method: 'POST',
      url: `/stats/${PROJECT_ID}/funnels/analyze`,
      payload: { steps: validSteps },
    });

    expect(response.headers['x-cache']).toBe('MISS');
  });
});
