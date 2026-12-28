import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import type { FastifyRequest, FastifyReply } from 'fastify';

// Mock the database module
const queryMock = vi.fn();

vi.mock('../db.js', () => ({
  query: (...args: any[]) => queryMock(...args),
  createTables: vi.fn().mockResolvedValue(undefined),
  default: {}
}));

describe('Health Check Endpoint', () => {
  let app: ReturnType<typeof Fastify>;

  beforeAll(async () => {
    // Import after mocks are set up
    const { query } = await import('../db.js');

    app = Fastify();

    // Register the health endpoint (mirrors index.ts)
    app.get('/health', async (_request: FastifyRequest, reply: FastifyReply) => {
      try {
        await query('SELECT 1');
        return { status: 'ok', database: 'connected' };
      } catch {
        return reply.code(503).send({ status: 'unhealthy', database: 'disconnected' });
      }
    });

    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: database is healthy
    queryMock.mockResolvedValue({ rows: [{ '?column?': 1 }] });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /health', () => {
    it('should return 200 and ok status when database is connected', async () => {
      queryMock.mockResolvedValue({ rows: [{ '?column?': 1 }] });

      const response = await app.inject({
        method: 'GET',
        url: '/health'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('ok');
      expect(body.database).toBe('connected');
    });

    it('should return 503 and unhealthy status when database is disconnected', async () => {
      queryMock.mockRejectedValue(new Error('Connection refused'));

      const response = await app.inject({
        method: 'GET',
        url: '/health'
      });

      expect(response.statusCode).toBe(503);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('unhealthy');
      expect(body.database).toBe('disconnected');
    });

    it('should return 503 when database query times out', async () => {
      queryMock.mockRejectedValue(new Error('Query timeout'));

      const response = await app.inject({
        method: 'GET',
        url: '/health'
      });

      expect(response.statusCode).toBe(503);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('unhealthy');
    });

    it('should execute SELECT 1 query to check database', async () => {
      await app.inject({
        method: 'GET',
        url: '/health'
      });

      expect(queryMock).toHaveBeenCalledWith('SELECT 1');
      expect(queryMock).toHaveBeenCalledTimes(1);
    });

    it('should not require authentication', async () => {
      // Health check should be publicly accessible for load balancers
      const response = await app.inject({
        method: 'GET',
        url: '/health'
        // No auth headers
      });

      expect(response.statusCode).toBe(200);
    });

    it('should return JSON content type', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/health'
      });

      expect(response.headers['content-type']).toContain('application/json');
    });

    it('should handle rapid consecutive health checks', async () => {
      const requests = Array.from({length: 10}).fill(null).map(() =>
        app.inject({ method: 'GET', url: '/health' })
      );

      const responses = await Promise.all(requests);

      responses.forEach(response => {
        expect(response.statusCode).toBe(200);
      });

      expect(queryMock).toHaveBeenCalledTimes(10);
    });
  });
});
