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

describe('Attribution Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(attributionRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset default mock implementations
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should return channel grouping with correct categories', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('utmSource') && sql.includes('GROUP BY')) {
        return { rows: [{ utm_source: 'google', count: '5' }] } as any;
      }
      if (sql.includes('utmMedium') && sql.includes('GROUP BY')) {
        return { rows: [{ utm_medium: 'cpc', count: '5' }] } as any;
      }
      if (sql.includes('utmCampaign') && sql.includes('GROUP BY')) {
        return { rows: [{ utm_campaign: 'launch', count: '3' }] } as any;
      }
      if (sql.includes('regexp_replace') && sql.includes('GROUP BY')) {
        return { rows: [{ domain: 'google.com', count: '10' }] } as any;
      }
      if (sql.includes('COUNT(DISTINCT session_id) as count') && !sql.includes('GROUP BY')) {
        return { rows: [{ count: '25' }] } as any;
      }
      if (sql.includes('DISTINCT ON (session_id)')) {
        return {
          rows: [
            { session_id: 's1', referrer: '', utm_source: 'google' },
            { session_id: 's2', referrer: '', utm_source: null },
            { session_id: 's3', referrer: 'https://google.com/search', utm_source: null },
            { session_id: 's4', referrer: 'https://facebook.com/post', utm_source: null },
            { session_id: 's5', referrer: 'https://example.com/page', utm_source: null },
          ]
        } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/attribution',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    const data = body.data;

    expect(data.channels).toBeDefined();
    expect(data.channels.length).toBeGreaterThan(0);

    // Check channel names
    const channelNames = data.channels.map((c: any) => c.channel);
    expect(channelNames).toContain('Campaign');
    expect(channelNames).toContain('Direct');
    expect(channelNames).toContain('Organic Search');
    expect(channelNames).toContain('Social');
    expect(channelNames).toContain('Referral');

    // Verify UTM data
    expect(data.utmSources).toEqual([{ utm_source: 'google', count: '5' }]);
    expect(data.utmCampaigns).toEqual([{ utm_campaign: 'launch', count: '3' }]);
    expect(data.totalSessions).toBe('25');
  });

  it('should return empty data when no context events', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/attribution',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.channels).toEqual([]);
    expect(body.data.utmSources).toEqual([]);
    expect(body.data.totalSessions).toBe('0');
  });

  it('should accept date range filters', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const { validateDateRange } = await import('../utils/validation.js');
    vi.mocked(validateDateRange).mockReturnValue({
      valid: true,
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31'),
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/attribution?startDate=2024-01-01&endDate=2024-01-31',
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
      url: '/stats/test-project/attribution',
    });

    expect(response.statusCode).toBe(403);
  });

  it('should include X-Cache header', async () => {
    vi.mocked(query).mockResolvedValue({ rows: [] } as any);

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/attribution',
    });

    expect(response.headers['x-cache']).toBe('MISS');
  });

  it('should classify channels correctly', async () => {
    vi.mocked(query).mockImplementation(async (sql: string) => {
      if (sql.includes('DISTINCT ON (session_id)')) {
        return {
          rows: [
            // Campaign: has utm_source
            { session_id: 's1', referrer: 'https://blog.com', utm_source: 'newsletter' },
            // Direct: no referrer, no utm
            { session_id: 's2', referrer: '', utm_source: null },
            { session_id: 's3', referrer: null, utm_source: null },
            // Organic Search: search engine referrer
            { session_id: 's4', referrer: 'https://www.google.com/search?q=test', utm_source: null },
            { session_id: 's5', referrer: 'https://bing.com/search', utm_source: null },
            { session_id: 's6', referrer: 'https://duckduckgo.com', utm_source: null },
            // Social: social network referrer
            { session_id: 's7', referrer: 'https://t.co/abc', utm_source: null },
            { session_id: 's8', referrer: 'https://www.reddit.com/r/test', utm_source: null },
            // Referral: other referrer
            { session_id: 's9', referrer: 'https://other-blog.com/article', utm_source: null },
          ]
        } as any;
      }
      if (sql.includes('COUNT(DISTINCT session_id) as count') && !sql.includes('GROUP BY')) {
        return { rows: [{ count: '9' }] } as any;
      }
      return { rows: [] } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: '/stats/test-project/attribution',
    });

    const data = JSON.parse(response.payload).data;
    const channelMap = Object.fromEntries(data.channels.map((c: any) => [c.channel, Number.parseInt(c.count)]));

    expect(channelMap['Campaign']).toBe(1);
    expect(channelMap['Direct']).toBe(2);
    expect(channelMap['Organic Search']).toBe(3);
    expect(channelMap['Social']).toBe(2);
    expect(channelMap['Referral']).toBe(1);
  });
});
