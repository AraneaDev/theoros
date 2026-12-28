import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import customEventsRoutes from '../routes/stats/custom-events.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock cache
vi.mock('../cache.js', () => ({
  cacheKey: vi.fn((_pid: string, endpoint: string, params: Record<string, unknown>) => `stats:test:${endpoint}:${JSON.stringify(params)}`),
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
    req.user = { id: 'u1', role: 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (reply: any, msg: string) => reply.code(400).send({ error: msg }),
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
}));

import { query } from '../db.js';

const PROJECT_ID = 'test-project';

describe('Custom Events Correlation', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(customEventsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  it('should return co-occurrence data for specified events', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      // The correlation query returns co_occurrence_count and total_sessions
      if (sql.includes('co_occurring')) {
        return {
          rows: [{ co_occurrence_count: '15', total_sessions: '50' }]
        } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/custom-events/correlation?events=signup_complete,feature_used`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.events).toEqual(['signup_complete', 'feature_used']);
    expect(body.data.coOccurrenceCount).toBe(15);
    expect(body.data.totalSessions).toBe(50);
    expect(body.data.coOccurrenceRate).toBe(30);
  });

  it('should use parameterized event count in HAVING clause', async () => {
    let capturedParams: unknown[] = [];
    vi.mocked(query).mockImplementation(async (_sql: string, params?: unknown[]) => {
      capturedParams = params || [];
      return { rows: [{ co_occurrence_count: '0', total_sessions: '0' }] } as any;
    });

    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/custom-events/correlation?events=a,b,c`,
    });

    // The event count (3) should be a parameter, not interpolated
    expect(capturedParams).toContain(3);
  });

  it('should require at least two event names', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/custom-events/correlation?events=single_event`,
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('two event names');
  });

  it('should require events query parameter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/custom-events/correlation`,
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error).toContain('events query parameter');
  });

  it('should handle zero sessions gracefully', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ co_occurrence_count: '0', total_sessions: '0' }]
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/custom-events/correlation?events=a,b`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.coOccurrenceRate).toBe(0);
  });

  it('should use parameterized granularity in trend query (no SQL interpolation)', async () => {
    let capturedSql = '';
    vi.mocked(query).mockImplementation(async (sql: string) => {
      capturedSql = sql;
      return { rows: [] } as any;
    });

    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/custom-events/trend?name=signup&granularity=week`,
    });

    // SQL should use CASE expression with parameterized int, not string interpolation
    expect(capturedSql).toContain('CASE');
    // The granularity value should be passed as an int param, not interpolated directly
    expect(capturedSql).toContain('::int');
  });
});
