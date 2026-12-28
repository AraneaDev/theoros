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
import { cacheKey } from '../cache.js';
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';

describe('Custom Events Enhanced Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(customEventsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  // ===== GET /trend =====
  describe('GET /trend', () => {
    it('should return trend data for a named event', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [
          { bucket: '2024-01-01', count: '10' },
          { bucket: '2024-01-02', count: '15' },
        ]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=purchase`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.trend).toHaveLength(2);
      expect(body.data.trend[0].count).toBe('10');
    });

    it('should require name parameter', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('name');
    });

    it('should default granularity to day', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=signup`,
      });

      expect(response.statusCode).toBe(200);
      // Verify the SQL uses parameterized CASE for granularity
      const sql = vi.mocked(query).mock.calls[0]![0] as string;
      expect(sql).toContain('CASE');
      expect(sql).toContain('::int');
      // Default granularity (day) is passed as int param, not interpolated
      const params = vi.mocked(query).mock.calls[0]![1] as unknown[];
      expect(params).toContain(2); // day = 2
    });

    it('should accept valid granularity values', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=signup&granularity=hour`,
      });

      expect(response.statusCode).toBe(200);
      const sql = vi.mocked(query).mock.calls[0]![0] as string;
      expect(sql).toContain('CASE');
      // hour granularity is passed as int param = 1
      const params = vi.mocked(query).mock.calls[0]![1] as unknown[];
      expect(params).toContain(1); // hour = 1
    });

    it('should fall back to day for invalid granularity', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=signup&granularity=invalid`,
      });

      expect(response.statusCode).toBe(200);
      const sql = vi.mocked(query).mock.calls[0]![0] as string;
      expect(sql).toContain('CASE');
      // Invalid granularity falls back to day = 2
      const params = vi.mocked(query).mock.calls[0]![1] as unknown[];
      expect(params).toContain(2); // day = 2
    });

    it('should include new params in cache key', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=purchase&granularity=week`,
      });

      expect(cacheKey).toHaveBeenCalledWith(
        PROJECT_ID,
        'custom-events-trend',
        expect.objectContaining({ name: 'purchase', granularity: 'week' })
      );
    });

    it('should accept date range filtering', async () => {
      const { validateDateRange } = await import('../utils/validation.js');
      vi.mocked(validateDateRange).mockReturnValue({
        valid: true,
        start: new Date('2024-01-01'),
        end: new Date('2024-01-31'),
      } as any);

      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=purchase&startDate=2024-01-01&endDate=2024-01-31`,
      });

      expect(response.statusCode).toBe(200);
    });

    it('should include X-Cache header', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/trend?name=test`,
      });

      expect(response.headers['x-cache']).toBe('MISS');
    });
  });

  // ===== GET /correlation =====
  describe('GET /correlation', () => {
    it('should return co-occurrence data for multiple events', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{ co_occurrence_count: '10', total_sessions: '50' }]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/correlation?events=signup,purchase`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.events).toEqual(['signup', 'purchase']);
      expect(body.data.coOccurrenceCount).toBe(10);
      expect(body.data.totalSessions).toBe(50);
      expect(body.data.coOccurrenceRate).toBe(20);
    });

    it('should require events parameter', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/correlation`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('events');
    });

    it('should require at least 2 event names', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/correlation?events=only_one`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('two');
    });

    it('should handle empty co-occurrence results', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{ co_occurrence_count: '0', total_sessions: '0' }]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/correlation?events=a,b`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.coOccurrenceCount).toBe(0);
      expect(body.data.coOccurrenceRate).toBe(0);
    });

    it('should accept date range filtering', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{ co_occurrence_count: '5', total_sessions: '20' }]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/correlation?events=a,b&startDate=2024-01-01&endDate=2024-01-31`,
      });

      expect(response.statusCode).toBe(200);
    });

    it('should include X-Cache header', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{ co_occurrence_count: '0', total_sessions: '0' }]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/stats/${PROJECT_ID}/custom-events/correlation?events=a,b`,
      });

      expect(response.headers['x-cache']).toBe('MISS');
    });
  });
});
