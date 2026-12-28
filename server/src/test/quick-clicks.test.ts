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

const PROJECT_ID = 'test-project';

describe('Quick Clicks', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(clickPatternsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  it('should return quickClicks alongside rageClicks and deadClicks', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('rage_sessions')) {
        return { rows: [] } as any;
      }
      if (sqlLower.includes("not in ('a'") || sqlLower.includes('not in (')) {
        return { rows: [] } as any;
      }
      // Quick clicks query
      if (sqlLower.includes('rapid_different') || sqlLower.includes('quick_sessions')) {
        return {
          rows: [
            { url: '/dashboard', affected_sessions: '5', total_quick_clicks: '18' },
            { url: '/settings', affected_sessions: '2', total_quick_clicks: '7' },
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
    expect(body.data.quickClicks).toBeDefined();
    expect(body.data.quickClicks).toHaveLength(2);
    expect(body.data.quickClicks[0].url).toBe('/dashboard');
    expect(body.data.quickClicks[0].total_quick_clicks).toBe('18');
    expect(body.data.quickClicks[0].affected_sessions).toBe('5');
  });

  it('should return empty quickClicks when none found', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.quickClicks).toEqual([]);
  });

  it('should detect rapid clicks on different selectors', async () => {
    let quickClickSql = '';
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('rapid_different')) {
        quickClickSql = sql;
      }
      return { rows: [] } as any;
    });

    await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/click-patterns`,
    });

    // Verify the quick clicks query checks for different selectors
    expect(quickClickSql).toContain('element_selector <> prev_selector');
    // Verify it uses 1.5s threshold
    expect(quickClickSql).toContain('1.5');
    // Verify it requires 3+ clicks (HAVING COUNT >= 2 means 3+ total with +1)
    expect(quickClickSql).toContain('HAVING COUNT(*) >= 2');
  });
});
