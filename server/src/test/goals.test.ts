import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import goalsRoutes from '../routes/goals.js';

// Mock DB — withTransaction delegates to the same query mock so
// pattern-based query responses work inside transactions too.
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

vi.mock('../utils/filters.js', () => ({
  parseFilterParams: vi.fn().mockReturnValue({}),
  buildFilterClause: vi.fn().mockReturnValue({ filterClause: '', filterParams: [] }),
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
  escapeLikePattern: vi.fn((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&')),
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

import { query, withTransaction } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { validateDateRange } from '../utils/validation.js';

const PROJECT_ID = 'test-project';

describe('Goals Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(goalsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
    vi.mocked(validateDateRange).mockReturnValue({ valid: true, start: null, end: null } as any);
    // Re-set withTransaction to delegate to the same query mock (cleared by clearAllMocks)
    vi.mocked(withTransaction).mockImplementation(async (fn: any) => fn({ query }));
  });

  afterAll(() => {
    app.close();
  });

  // ===== CRUD: GET list (empty) =====
  it('should return empty goals list when no goals exist', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(0);
  });

  // ===== CRUD: GET list with stats =====
  it('should list goals with conversion stats', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      // First call: SELECT * FROM goals
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1',
            project_id: PROJECT_ID,
            name: 'Pricing Page',
            goal_type: 'pageview',
            match_pattern: '/pricing',
            match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      // Count query (inside withTransaction): contains total_count but not daily_count
      if (sqlLower.includes('total_count') && !sqlLower.includes('daily_count')) {
        return {
          rows: [{ goal_id: 'g1', total_count: '25' }]
        } as any;
      }
      // Trend query (inside withTransaction): contains daily_count
      if (sqlLower.includes('daily_count')) {
        return {
          rows: [
            { goal_id: 'g1', date: '2024-01-03', daily_count: '12' },
            { goal_id: 'g1', date: '2024-01-02', daily_count: '8' },
            { goal_id: 'g1', date: '2024-01-01', daily_count: '5' },
          ]
        } as any;
      }
      // Count distinct sessions (top-level query for total session count)
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '100' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].name).toBe('Pricing Page');
    expect(body.data[0].conversions).toBe(25);
    expect(body.data[0].conversion_rate).toBe(25);
    expect(body.data[0].trend).toHaveLength(3);
  });

  // ===== CRUD: POST create (valid - pageview) =====
  it('should create a pageview goal', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{
        id: 'g1',
        project_id: PROJECT_ID,
        name: 'Signup Page',
        goal_type: 'pageview',
        match_pattern: '/signup',
        match_mode: 'contains',
        created_at: '2024-01-01T00:00:00Z',
      }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Signup Page',
        goal_type: 'pageview',
        match_pattern: '/signup',
        match_mode: 'contains',
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.name).toBe('Signup Page');
    expect(body.data.goal_type).toBe('pageview');
  });

  // ===== CRUD: POST create (valid - click) =====
  it('should create a click goal', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{
        id: 'g2',
        project_id: PROJECT_ID,
        name: 'Buy Button',
        goal_type: 'click',
        match_pattern: '#buy-now',
        match_mode: 'exact',
        created_at: '2024-01-01T00:00:00Z',
      }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Buy Button',
        goal_type: 'click',
        match_pattern: '#buy-now',
        match_mode: 'exact',
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.goal_type).toBe('click');
    expect(body.data.match_mode).toBe('exact');
  });

  // ===== CRUD: POST create (valid - custom_event) =====
  it('should create a custom_event goal', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{
        id: 'g3',
        project_id: PROJECT_ID,
        name: 'Purchase Complete',
        goal_type: 'custom_event',
        match_pattern: 'purchase_complete',
        match_mode: 'exact',
        created_at: '2024-01-01T00:00:00Z',
      }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Purchase Complete',
        goal_type: 'custom_event',
        match_pattern: 'purchase_complete',
        match_mode: 'exact',
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.goal_type).toBe('custom_event');
  });

  // ===== CRUD: POST create with regex match_mode =====
  it('should create a goal with regex match mode', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{
        id: 'g4',
        project_id: PROJECT_ID,
        name: 'Product Pages',
        goal_type: 'pageview',
        match_pattern: '^/products/\\d+$',
        match_mode: 'regex',
        created_at: '2024-01-01T00:00:00Z',
      }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Product Pages',
        goal_type: 'pageview',
        match_pattern: '^/products/\\d+$',
        match_mode: 'regex',
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.match_mode).toBe('regex');
  });

  // ===== Validation: missing name =====
  it('should reject goal without name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        goal_type: 'pageview',
        match_pattern: '/signup',
      },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('Name is required');
  });

  // ===== Validation: empty name =====
  it('should reject goal with empty name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: '   ',
        goal_type: 'pageview',
        match_pattern: '/signup',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Name is required');
  });

  // ===== Validation: name too long =====
  it('should reject goal with name > 255 chars', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'x'.repeat(256),
        goal_type: 'pageview',
        match_pattern: '/signup',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('255 characters');
  });

  // ===== Validation: invalid goal_type =====
  it('should reject goal with invalid goal_type', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Test',
        goal_type: 'invalid_type',
        match_pattern: '/signup',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Invalid goal_type');
  });

  // ===== Validation: missing match_pattern =====
  it('should reject goal without match_pattern', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Test',
        goal_type: 'pageview',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('match_pattern is required');
  });

  // ===== Validation: match_pattern too long =====
  it('should reject goal with match_pattern > 500 chars', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Test',
        goal_type: 'pageview',
        match_pattern: 'x'.repeat(501),
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('500 characters');
  });

  // ===== Validation: invalid match_mode =====
  it('should reject goal with invalid match_mode', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Test',
        goal_type: 'pageview',
        match_pattern: '/signup',
        match_mode: 'fuzzy',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Invalid match_mode');
  });

  // ===== Validation: invalid regex =====
  it('should reject goal with invalid regex pattern', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Bad Regex',
        goal_type: 'pageview',
        match_pattern: '[invalid',
        match_mode: 'regex',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Invalid regex');
  });

  // ===== Validation: defaults to contains match_mode =====
  it('should default match_mode to contains when not provided', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{
        id: 'g1',
        project_id: PROJECT_ID,
        name: 'Test',
        goal_type: 'pageview',
        match_pattern: '/test',
        match_mode: 'contains',
        created_at: '2024-01-01T00:00:00Z',
      }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Test',
        goal_type: 'pageview',
        match_pattern: '/test',
        // no match_mode
      },
    });

    expect(response.statusCode).toBe(201);
    // Verify the query was called with 'contains' as match_mode
    const insertCall = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO goals')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall![1]).toContain('contains');
  });

  // ===== CRUD: DELETE =====
  it('should delete a goal', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/goals/${PROJECT_ID}/00000000-0000-0000-0000-000000000001`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).success).toBe(true);
  });

  it('should return 404 when deleting non-existent goal', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/goals/${PROJECT_ID}/00000000-0000-0000-0000-000000000099`,
    });

    expect(response.statusCode).toBe(404);
    expect(JSON.parse(response.payload).error).toContain('Goal not found');
  });

  // ===== Goal matching: pageview type uses payload->>'url' =====
  it('should query payload url for pageview goals', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'PV Goal',
            goal_type: 'pageview', match_pattern: '/pricing', match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      if (sqlLower.includes("payload->>'url'") && sqlLower.includes('like')) {
        return { rows: [{ count: '10' }] } as any;
      }
      if (sqlLower.includes('date_trunc')) {
        return { rows: [] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    // Verify that a query with payload->>'url' and LIKE was executed
    const urlQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes("payload->>'url'") && call[0].includes('LIKE')
    );
    expect(urlQuery).toBeDefined();
  });

  // ===== Goal matching: click type uses element_selector =====
  it('should query element_selector for click goals', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g2', project_id: PROJECT_ID, name: 'Click Goal',
            goal_type: 'click', match_pattern: '#buy', match_mode: 'exact',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      if (sqlLower.includes('element_selector') && sqlLower.includes('=')) {
        return { rows: [{ count: '5' }] } as any;
      }
      if (sqlLower.includes('date_trunc')) {
        return { rows: [] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const selectorQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('element_selector') && call[0].includes("event_type = 'click'")
    );
    expect(selectorQuery).toBeDefined();
  });

  // ===== Goal matching: custom_event type uses payload->>'name' =====
  it('should query payload name for custom_event goals', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g3', project_id: PROJECT_ID, name: 'CE Goal',
            goal_type: 'custom_event', match_pattern: 'purchase', match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      if (sqlLower.includes("payload->>'name'") && sqlLower.includes('like')) {
        return { rows: [{ count: '3' }] } as any;
      }
      if (sqlLower.includes('date_trunc')) {
        return { rows: [] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const nameQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes("payload->>'name'") && call[0].includes("event_type = 'custom'")
    );
    expect(nameQuery).toBeDefined();
  });

  // ===== Match modes: exact =====
  it('should use = operator for exact match mode', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Exact',
            goal_type: 'pageview', match_pattern: '/pricing', match_mode: 'exact',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    // Check that = operator was used (not LIKE or ~)
    const exactQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes("payload->>'url' = $")
    );
    expect(exactQuery).toBeDefined();
  });

  // ===== Match modes: contains uses LIKE =====
  it('should use LIKE operator for contains match mode', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Contains',
            goal_type: 'pageview', match_pattern: '/pricing', match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const likeQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes("payload->>'url' LIKE $")
    );
    expect(likeQuery).toBeDefined();
    // Verify the LIKE param is wrapped in %...%
    if (likeQuery) {
      const params = likeQuery[1] as unknown[];
      const likeParam = params.find(p => typeof p === 'string' && p.startsWith('%') && p.endsWith('%'));
      expect(likeParam).toBe('%/pricing%');
    }
  });

  // ===== Match modes: regex uses ~ operator =====
  it('should use ~ operator for regex match mode', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Regex',
            goal_type: 'pageview', match_pattern: '^/products/\\d+$', match_mode: 'regex',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const regexQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes("payload->>'url' ~ $")
    );
    expect(regexQuery).toBeDefined();
  });

  // ===== Conversion rate calculation =====
  it('should calculate conversion rate correctly', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Test',
            goal_type: 'pageview', match_pattern: '/test', match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      // Count query (inside withTransaction): contains total_count but not daily_count
      if (sqlLower.includes('total_count') && !sqlLower.includes('daily_count')) {
        return {
          rows: [{ goal_id: 'g1', total_count: '33' }]
        } as any;
      }
      // Trend query (inside withTransaction): contains daily_count
      if (sqlLower.includes('daily_count')) {
        return {
          rows: [{ goal_id: 'g1', date: '2024-01-01', daily_count: '33' }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '200' }] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data[0].conversions).toBe(33);
    // 33 / 200 = 16.5%
    expect(body.data[0].conversion_rate).toBe(16.5);
  });

  // ===== Conversion rate with zero sessions =====
  it('should return 0 conversion rate when no sessions exist', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Test',
            goal_type: 'pageview', match_pattern: '/test', match_mode: 'exact',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '0' }] } as any;
      }
      // Combined conversion count + trend query
      if (sqlLower.includes('total_count') && sqlLower.includes('daily_count')) {
        return { rows: [] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data[0].conversion_rate).toBe(0);
  });

  // ===== Date range filtering =====
  it('should pass date range to queries', async () => {
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Test',
            goal_type: 'pageview', match_pattern: '/test', match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      // Combined conversion count + trend query
      if (sqlLower.includes('total_count') && sqlLower.includes('daily_count')) {
        return { rows: [{ total_count: '10', date: '2024-01-15', daily_count: '10' }] } as any;
      }
      return { rows: [{ count: '10' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}?startDate=2024-01-01&endDate=2024-01-31`,
    });

    expect(response.statusCode).toBe(200);
    // Verify date filter was applied to session count query
    const sessionQuery = vi.mocked(query).mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('COUNT(DISTINCT session_id)') && call[0].includes('created_at >=')
    );
    expect(sessionQuery).toBeDefined();
    // Verify date params include ISO date strings
    if (sessionQuery) {
      const params = sessionQuery[1] as unknown[];
      const hasDateParam = params.some(p => typeof p === 'string' && p.includes('2024-01-01'));
      expect(hasDateParam).toBe(true);
    }
  });

  // ===== Auth: deny access when checkProjectAccess fails =====
  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(403);
  });

  it('should deny create when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'POST',
      url: `/goals/${PROJECT_ID}`,
      payload: {
        name: 'Test',
        goal_type: 'pageview',
        match_pattern: '/test',
      },
    });

    expect(response.statusCode).toBe(403);
  });

  it('should deny delete when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'DELETE',
      url: `/goals/${PROJECT_ID}/00000000-0000-0000-0000-000000000001`,
    });

    expect(response.statusCode).toBe(403);
  });

  // ===== LIKE pattern escaping =====
  it('should escape LIKE special characters in contains mode', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [{
            id: 'g1', project_id: PROJECT_ID, name: 'Test',
            goal_type: 'pageview', match_pattern: '100%_off', match_mode: 'contains',
            created_at: '2024-01-01T00:00:00Z',
          }]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '50' }] } as any;
      }
      return { rows: [{ count: '0' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    // The escapeLikePattern mock should have been called
    const { escapeLikePattern } = await import('../utils/validation.js');
    expect(escapeLikePattern).toHaveBeenCalledWith('100%_off');
  });

  // ===== Multiple goals with different types =====
  it('should handle multiple goals with different types', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('from goals')) {
        return {
          rows: [
            { id: 'g1', project_id: PROJECT_ID, name: 'PV', goal_type: 'pageview', match_pattern: '/pricing', match_mode: 'contains', created_at: '2024-01-01T00:00:00Z' },
            { id: 'g2', project_id: PROJECT_ID, name: 'Click', goal_type: 'click', match_pattern: '#buy', match_mode: 'exact', created_at: '2024-01-01T00:00:00Z' },
            { id: 'g3', project_id: PROJECT_ID, name: 'CE', goal_type: 'custom_event', match_pattern: 'signup', match_mode: 'regex', created_at: '2024-01-01T00:00:00Z' },
          ]
        } as any;
      }
      if (sqlLower.includes('count(distinct session_id)')) {
        return { rows: [{ count: '100' }] } as any;
      }
      return { rows: [{ count: '10' }] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/goals/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(3);
    expect(body.data[0].goal_type).toBe('pageview');
    expect(body.data[1].goal_type).toBe('click');
    expect(body.data[2].goal_type).toBe('custom_event');
  });
});
