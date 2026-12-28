import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import attributionRoutes from '../routes/stats/attribution.js';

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
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';

describe('Attribution Campaigns Endpoint', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(attributionRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should return campaign performance data', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      // Campaign performance query (has campaign_sessions CTE)
      if (sqlLower.includes('campaign_sessions') && sqlLower.includes('conversion_sessions')) {
        return {
          rows: [
            {
              utm_source: 'google',
              utm_medium: 'cpc',
              utm_campaign: 'spring-sale',
              sessions: '100',
              conversions: '15',
              conversion_rate: '15.00',
              avg_session_duration: '120',
            },
            {
              utm_source: 'facebook',
              utm_medium: 'social',
              utm_campaign: 'brand-awareness',
              sessions: '50',
              conversions: '5',
              conversion_rate: '10.00',
              avg_session_duration: '90',
            },
          ]
        } as any;
      }
      // Attribution main endpoint queries (for the GET /attribution route)
      if (sqlLower.includes('distinct on (session_id)')) {
        return { rows: [] } as any;
      }
      if (sqlLower.includes('count(distinct session_id) as count') && !sqlLower.includes('group by')) {
        return { rows: [{ count: '0' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/attribution/campaigns`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.campaigns).toBeDefined();
    expect(body.data.campaigns).toHaveLength(2);
    expect(body.data.campaigns[0].utm_campaign).toBe('spring-sale');
    expect(body.data.campaigns[0].sessions).toBe('100');
    expect(body.data.campaigns[0].conversions).toBe('15');
  });

  it('should accept conversionEvent filter', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('campaign_sessions') && sqlLower.includes('conversion_sessions')) {
        // Verify the conversion filter is in the SQL
        expect(sqlLower).toContain("payload->>'name'");
        return {
          rows: [{
            utm_source: 'google',
            utm_medium: 'cpc',
            utm_campaign: 'sale',
            sessions: '80',
            conversions: '20',
            conversion_rate: '25.00',
            avg_session_duration: '150',
          }]
        } as any;
      }
      if (sqlLower.includes('distinct on (session_id)')) return { rows: [] } as any;
      if (sqlLower.includes('count(distinct session_id)') && !sqlLower.includes('group by')) return { rows: [{ count: '0' }] } as any;
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/attribution/campaigns?conversionEvent=purchase`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.campaigns).toHaveLength(1);
  });

  it('should return empty campaigns array when no data', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      const sqlLower = sql.toLowerCase();
      if (sqlLower.includes('campaign_sessions')) {
        return { rows: [] } as any;
      }
      if (sqlLower.includes('distinct on (session_id)')) return { rows: [] } as any;
      if (sqlLower.includes('count(distinct session_id)') && !sqlLower.includes('group by')) return { rows: [{ count: '0' }] } as any;
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/attribution/campaigns`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.campaigns).toEqual([]);
  });

  it('should accept date range filtering', async () => {
    const { validateDateRange } = await import('../utils/validation.js');
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.toLowerCase().includes('campaign_sessions')) return { rows: [] } as any;
      if (sql.toLowerCase().includes('distinct on (session_id)')) return { rows: [] } as any;
      if (sql.toLowerCase().includes('count(distinct session_id)') && !sql.toLowerCase().includes('group by')) return { rows: [{ count: '0' }] } as any;
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/attribution/campaigns?startDate=2024-01-01&endDate=2024-01-31`,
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
      url: `/stats/${PROJECT_ID}/attribution/campaigns`,
    });

    expect(response.statusCode).toBe(403);
  });

  it('should include X-Cache header', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.toLowerCase().includes('campaign_sessions')) return { rows: [] } as any;
      if (sql.toLowerCase().includes('distinct on (session_id)')) return { rows: [] } as any;
      if (sql.toLowerCase().includes('count(distinct session_id)') && !sql.toLowerCase().includes('group by')) return { rows: [{ count: '0' }] } as any;
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/stats/${PROJECT_ID}/attribution/campaigns`,
    });

    expect(response.headers['x-cache']).toBe('MISS');
  });
});
