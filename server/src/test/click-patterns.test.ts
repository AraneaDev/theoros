import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import clickPatternsRoutes from '../routes/stats/click-patterns.js';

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
}));

vi.mock('../utils/validation.js', () => ({
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';

describe('Click Patterns Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(clickPatternsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should return rage clicks and dead clicks', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      // Rage clicks query (contains click_gaps / rage_sessions CTE)
      if (sqlLower.includes('rage_sessions')) {
        return {
          rows: [
            { element_selector: '#close-btn', url: '/modal', rage_click_count: '5', affected_sessions: '3' },
          ]
        } as any;
      }
      // Dead clicks query (non-interactive tags)
      if (sqlLower.includes("not in ('a'") || sqlLower.includes('not in (')) {
        return {
          rows: [
            { element_selector: 'div.hero', url: '/home', tag: 'DIV', click_count: '12' },
          ]
        } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.rageClicks).toBeDefined();
    expect(body.data.deadClicks).toBeDefined();
    expect(body.data.rageClicks).toHaveLength(1);
    expect(body.data.rageClicks[0].element_selector).toBe('#close-btn');
    expect(body.data.deadClicks).toHaveLength(1);
    expect(body.data.deadClicks[0].tag).toBe('DIV');
  });

  it('should return empty results when no click patterns found', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.rageClicks).toEqual([]);
    expect(body.data.deadClicks).toEqual([]);
  });

  it('should accept date range filters', async () => {
    const { validateDateRange } = await import('../utils/validation.js');
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns?startDate=2024-01-01&endDate=2024-01-31`,
    });

    expect(response.statusCode).toBe(200);
  });

  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns`,
    });

    expect(response.statusCode).toBe(403);
  });

  it('should include X-Cache header', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns`,
    });

    expect(response.headers['x-cache']).toBe('MISS');
  });
});
