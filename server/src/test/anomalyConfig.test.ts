import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import anomalyConfigRoutes from '../routes/anomalyConfig.js';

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
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true, role: 'owner' }),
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
  default: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { query } from '../db.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';

const DEFAULT_CONFIGS = [
  { metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
  { metric: 'conversion', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
  { metric: 'performance', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
];

describe('Anomaly Config Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(anomalyConfigRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'owner' } as any);
    vi.mocked(hasMinimumRole).mockReturnValue(true);
  });

  afterAll(() => {
    app.close();
  });

  // =========================================================================
  // GET /anomaly-config/:projectId
  // =========================================================================

  describe('GET /anomaly-config/:projectId', () => {
    // ===== Success: returns stored configs =====
    it('should return stored anomaly configs', async () => {
      const storedConfigs = [
        { metric: 'traffic', enabled: true, threshold_pct: 30, cooldown_minutes: 120 },
        { metric: 'conversion', enabled: false, threshold_pct: 40, cooldown_minutes: 60 },
        { metric: 'performance', enabled: true, threshold_pct: 20, cooldown_minutes: 30 },
      ];
      vi.mocked(query).mockResolvedValue({ rows: storedConfigs } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.configs).toHaveLength(3);
      expect(body.data.configs).toEqual(storedConfigs);
    });

    // ===== Success: returns defaults when no configs in DB =====
    it('should return default configs when none exist in database', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.configs).toHaveLength(3);
      expect(body.data.configs).toEqual(DEFAULT_CONFIGS);
    });

    // ===== Default config has correct values =====
    it('should return defaults with threshold_pct 50 and cooldown_minutes 60 for all metrics', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);

      for (const config of body.data.configs) {
        expect(config.enabled).toBe(true);
        expect(config.threshold_pct).toBe(50);
        expect(config.cooldown_minutes).toBe(60);
      }

      const metrics = body.data.configs.map((c: any) => c.metric);
      expect(metrics).toContain('traffic');
      expect(metrics).toContain('conversion');
      expect(metrics).toContain('performance');
    });

    // ===== Partial stored configs (only some metrics) =====
    it('should return only stored configs even if not all metrics are present', async () => {
      const partialConfigs = [
        { metric: 'traffic', enabled: false, threshold_pct: 25, cooldown_minutes: 30 },
      ];
      vi.mocked(query).mockResolvedValue({ rows: partialConfigs } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      // Returns whatever the DB has (even if partial), since rows.length > 0
      expect(body.data.configs).toHaveLength(1);
      expect(body.data.configs[0].metric).toBe('traffic');
    });

    // ===== Queries correct SQL =====
    it('should query the anomaly_config table with correct projectId', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(query).toHaveBeenCalledWith(
        'SELECT metric, enabled, threshold_pct, cooldown_minutes FROM anomaly_config WHERE project_id = $1',
        [PROJECT_ID]
      );
    });

    // ===== Auth: denies access when checkProjectAccess fails =====
    it('should deny access when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(403);
    });

    // ===== Auth: viewer can access (viewer+) =====
    it('should allow viewer role to read config', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);
      vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'viewer' } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
        headers: { 'x-role': 'viewer' },
      });

      expect(response.statusCode).toBe(200);
    });

    // ===== Internal error handling =====
    it('should return 500 when database query throws', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB connection failed'));

      const response = await app.inject({
        method: 'GET',
        url: `/anomaly-config/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.payload);
      expect(body.error).toBe('Error fetching anomaly config');
    });
  });

  // =========================================================================
  // PUT /anomaly-config/:projectId
  // =========================================================================

  describe('PUT /anomaly-config/:projectId', () => {
    const validConfigs = [
      { metric: 'traffic', enabled: true, threshold_pct: 30, cooldown_minutes: 120 },
      { metric: 'conversion', enabled: false, threshold_pct: 50, cooldown_minutes: 60 },
      { metric: 'performance', enabled: true, threshold_pct: 20, cooldown_minutes: 30 },
    ];

    // ===== Success: update all configs =====
    it('should update all three metric configs successfully', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('INSERT INTO anomaly_config')) {
          return { rows: [] } as any;
        }
        if (sql.includes('SELECT')) {
          return { rows: validConfigs } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: { configs: validConfigs },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.configs).toEqual(validConfigs);
    });

    // ===== Success: partial update (single metric) =====
    it('should update a single metric config', async () => {
      const singleConfig = [
        { metric: 'traffic', enabled: false, threshold_pct: 25, cooldown_minutes: 30 },
      ];
      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('INSERT INTO anomaly_config')) {
          return { rows: [] } as any;
        }
        if (sql.includes('SELECT')) {
          return { rows: singleConfig } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: { configs: singleConfig },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.configs).toHaveLength(1);
    });

    // ===== Success: upsert SQL is correct =====
    it('should execute upsert query with correct parameters', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const config = { metric: 'traffic', enabled: true, threshold_pct: 40, cooldown_minutes: 90 };

      await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: { configs: [config] },
      });

      const insertCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO anomaly_config')
      );
      expect(insertCall).toBeDefined();
      expect(insertCall![0]).toContain('ON CONFLICT');
      expect(insertCall![0]).toContain('DO UPDATE SET');
      expect(insertCall![1]).toEqual([PROJECT_ID, 'traffic', true, 40, 90]);
    });

    // ===== Success: boundary values accepted =====
    it('should accept threshold_pct at minimum boundary (10)', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 10, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept threshold_pct at maximum boundary (90)', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 90, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept cooldown_minutes at minimum boundary (15)', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 15 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept cooldown_minutes at maximum boundary (1440)', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 1440 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    // ===== Validation: configs array is required =====
    it('should reject when configs is missing from body', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {},
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('configs array is required');
    });

    it('should reject when configs is not an array', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: { configs: 'not-an-array' },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('configs array is required');
    });

    it('should reject when configs is an empty array', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: { configs: [] },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('configs array is required');
    });

    // ===== Validation: invalid metric =====
    it('should reject invalid metric name', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'invalid_metric', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid metric');
      expect(body.error).toContain('traffic');
      expect(body.error).toContain('conversion');
      expect(body.error).toContain('performance');
    });

    it('should reject when metric is missing', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid metric');
    });

    // ===== Validation: enabled must be boolean =====
    it('should reject when enabled is not a boolean', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: 'yes', threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('enabled must be a boolean');
    });

    it('should reject when enabled is a number', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: 1, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('enabled must be a boolean');
    });

    // ===== Validation: threshold_pct range =====
    it('should reject threshold_pct below 10', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 9, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('threshold_pct must be a number between 10 and 90');
    });

    it('should reject threshold_pct above 90', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 91, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('threshold_pct must be a number between 10 and 90');
    });

    it('should reject threshold_pct that is not a number', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 'high', cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('threshold_pct must be a number between 10 and 90');
    });

    // ===== Validation: cooldown_minutes range =====
    it('should reject cooldown_minutes below 15', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 14 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('cooldown_minutes must be a number between 15 and 1440');
    });

    it('should reject cooldown_minutes above 1440', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 1441 }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('cooldown_minutes must be a number between 15 and 1440');
    });

    it('should reject cooldown_minutes that is not a number', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: '60' }],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('cooldown_minutes must be a number between 15 and 1440');
    });

    // ===== Validation: first invalid config in array triggers error =====
    it('should reject on the first invalid config in the array', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [
            { metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
            { metric: 'bogus', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
          ],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid metric');
    });

    // ===== Validation: each valid metric is accepted =====
    it('should accept traffic as a valid metric', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept conversion as a valid metric', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'conversion', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    it('should accept performance as a valid metric', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'performance', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    // ===== Validation: enabled accepts both true and false =====
    it('should accept enabled as false', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: false, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(200);
    });

    // ===== Auth: owner role required =====
    it('should return 403 when user does not have owner role', async () => {
      vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'viewer' } as any);
      vi.mocked(hasMinimumRole).mockReturnValue(false);

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.payload);
      expect(body.error).toBe('Owner role required');
    });

    // ===== Auth: denies access when checkProjectAccess fails =====
    it('should deny access when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(403);
    });

    // ===== Auth: hasMinimumRole is called with correct args =====
    it('should check hasMinimumRole with owner level', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);
      vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'editor' } as any);

      await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(hasMinimumRole).toHaveBeenCalledWith('editor', 'owner');
    });

    // ===== Internal error handling =====
    it('should return 500 when database query throws during update', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB write error'));

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 }],
        },
      });

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.payload);
      expect(body.error).toBe('Error updating anomaly config');
    });

    // ===== Upsert: executes one INSERT per config =====
    it('should execute one upsert query per config entry', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: { configs: validConfigs },
      });

      const insertCalls = vi.mocked(query).mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO anomaly_config')
      );
      expect(insertCalls).toHaveLength(3);

      // Verify each config was sent with correct params
      expect(insertCalls[0]![1]).toEqual([PROJECT_ID, 'traffic', true, 30, 120]);
      expect(insertCalls[1]![1]).toEqual([PROJECT_ID, 'conversion', false, 50, 60]);
      expect(insertCalls[2]![1]).toEqual([PROJECT_ID, 'performance', true, 20, 30]);
    });

    // ===== Returns updated configs from DB after upsert =====
    it('should return the refreshed configs from the database after upsert', async () => {
      const updatedRows = [
        { metric: 'traffic', enabled: false, threshold_pct: 25, cooldown_minutes: 30 },
        { metric: 'conversion', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
        { metric: 'performance', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
      ];

      vi.mocked(query).mockImplementation(async (sql: string) => {
        if (sql.includes('INSERT INTO anomaly_config')) {
          return { rows: [] } as any;
        }
        if (sql.includes('SELECT')) {
          return { rows: updatedRows } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: {
          configs: [{ metric: 'traffic', enabled: false, threshold_pct: 25, cooldown_minutes: 30 }],
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.configs).toEqual(updatedRows);
    });

    // ===== Null/undefined body handling =====
    it('should reject when request body is null', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: `/anomaly-config/${PROJECT_ID}`,
        payload: null,
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
