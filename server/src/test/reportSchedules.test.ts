import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import reportScheduleRoutes from '../routes/reportSchedules.js';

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
  createServiceLogger: vi.fn().mockReturnValue({
    info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  }),
}));

import { query } from '../db.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';

const PROJECT_ID = '00000000-0000-0000-0000-000000000001';
const WEBHOOK_ID = '00000000-0000-0000-0000-000000000010';
const SCHEDULE_ID = '00000000-0000-0000-0000-000000000020';

describe('Report Schedule Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(reportScheduleRoutes);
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

  // ===================================================================
  // GET /report-schedules/:projectId
  // ===================================================================
  describe('GET /report-schedules/:projectId', () => {
    it('should return an empty list when no schedules exist', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/report-schedules/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(0);
    });

    it('should return schedules with webhook details', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [
          {
            id: SCHEDULE_ID,
            project_id: PROJECT_ID,
            webhook_id: WEBHOOK_ID,
            frequency: 'weekly',
            hour_utc: 9,
            day_of_week: 1,
            day_of_month: null,
            created_at: '2024-06-01T00:00:00Z',
            webhook_url: 'https://hooks.slack.com/services/test',
            webhook_type: 'slack',
          },
          {
            id: '00000000-0000-0000-0000-000000000021',
            project_id: PROJECT_ID,
            webhook_id: '00000000-0000-0000-0000-000000000011',
            frequency: 'daily',
            hour_utc: 14,
            day_of_week: null,
            day_of_month: null,
            created_at: '2024-05-15T00:00:00Z',
            webhook_url: 'https://discord.com/api/webhooks/test',
            webhook_type: 'discord',
          },
        ],
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/report-schedules/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(2);
      expect(body.data[0].frequency).toBe('weekly');
      expect(body.data[0].webhook_url).toBe('https://hooks.slack.com/services/test');
      expect(body.data[0].webhook_type).toBe('slack');
      expect(body.data[1].frequency).toBe('daily');
      expect(body.data[1].webhook_type).toBe('discord');
    });

    it('should join webhooks table to include url and type', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      await app.inject({
        method: 'GET',
        url: `/report-schedules/${PROJECT_ID}`,
      });

      expect(query).toHaveBeenCalledTimes(1);
      const sql = vi.mocked(query).mock.calls[0]![0] as string;
      expect(sql).toContain('JOIN webhooks');
      expect(sql).toContain('w.url as webhook_url');
      expect(sql).toContain('w.type as webhook_type');
    });

    it('should deny access when checkProjectAccess fails (viewer+)', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'GET',
        url: `/report-schedules/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 500 when query throws', async () => {
      vi.mocked(query).mockRejectedValue(new Error('DB connection failed'));

      const response = await app.inject({
        method: 'GET',
        url: `/report-schedules/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Error fetching report schedules');
    });
  });

  // ===================================================================
  // POST /report-schedules/:projectId
  // ===================================================================
  describe('POST /report-schedules/:projectId', () => {
    // Helper: mock webhook check (found) + count (under limit) + insert
    function mockCreateSuccess(overrides: Record<string, any> = {}) {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        // Webhook exists check
        if (s.includes('select id from webhooks')) {
          return { rows: [{ id: WEBHOOK_ID }] } as any;
        }
        // Count existing schedules
        if (s.includes('count(*)') && s.includes('report_schedules')) {
          return { rows: [{ count: '0' }] } as any;
        }
        // Insert
        if (s.includes('insert into report_schedules')) {
          return {
            rows: [{
              id: SCHEDULE_ID,
              project_id: PROJECT_ID,
              webhook_id: WEBHOOK_ID,
              frequency: 'daily',
              hour_utc: 9,
              day_of_week: null,
              day_of_month: null,
              created_at: '2024-06-01T00:00:00Z',
              ...overrides,
            }],
          } as any;
        }
        return { rows: [] } as any;
      });
    }

    // --- Success cases ---

    it('should create a daily schedule with defaults', async () => {
      mockCreateSuccess({ frequency: 'daily', hour_utc: 9 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data.frequency).toBe('daily');
      expect(body.data.hour_utc).toBe(9);
    });

    it('should create a weekly schedule with day_of_week', async () => {
      mockCreateSuccess({ frequency: 'weekly', day_of_week: 1, hour_utc: 8 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: 1,
          hour_utc: 8,
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data.frequency).toBe('weekly');
      expect(body.data.day_of_week).toBe(1);
      expect(body.data.hour_utc).toBe(8);
    });

    it('should create a monthly schedule with day_of_month', async () => {
      mockCreateSuccess({ frequency: 'monthly', day_of_month: 15, hour_utc: 0 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'monthly',
          day_of_month: 15,
          hour_utc: 0,
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data.frequency).toBe('monthly');
      expect(body.data.day_of_month).toBe(15);
      expect(body.data.hour_utc).toBe(0);
    });

    it('should pass correct parameters to INSERT query', async () => {
      mockCreateSuccess();

      await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: 3,
          hour_utc: 14,
        },
      });

      const insertCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO report_schedules')
      );
      expect(insertCall).toBeDefined();
      const params = insertCall![1] as unknown[];
      expect(params[0]).toBe(PROJECT_ID);       // project_id
      expect(params[1]).toBe(WEBHOOK_ID);        // webhook_id
      expect(params[2]).toBe('weekly');           // frequency
      expect(params[3]).toBe(14);                // hour_utc
      expect(params[4]).toBe(3);                 // day_of_week
      expect(params[5]).toBeNull();              // day_of_month
    });

    it('should default hour_utc to 9 when not provided', async () => {
      mockCreateSuccess();

      await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      const insertCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO report_schedules')
      );
      expect(insertCall).toBeDefined();
      const params = insertCall![1] as unknown[];
      expect(params[3]).toBe(9); // default hour_utc
    });

    // --- Validation: webhook_id ---

    it('should reject when webhook_id is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('webhook_id is required');
    });

    it('should reject when webhook_id is not a valid UUID', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: 'not-a-uuid',
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid webhook_id format');
    });

    it('should reject when webhook does not belong to the project', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id from webhooks')) {
          return { rows: [] } as any; // webhook not found for this project
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Webhook not found for this project');
    });

    // --- Validation: frequency ---

    it('should reject invalid frequency', async () => {
      await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'hourly',
        },
      });

      // webhook_id is valid UUID so it passes that check, but frequency check comes after webhook DB lookup
      // Need to mock the webhook lookup to pass first
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response2 = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'hourly',
        },
      });

      expect(response2.statusCode).toBe(400);
      const body = JSON.parse(response2.payload);
      expect(body.error).toContain('Invalid frequency');
      expect(body.error).toContain('daily');
      expect(body.error).toContain('weekly');
      expect(body.error).toContain('monthly');
    });

    it('should reject missing frequency', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid frequency');
    });

    // --- Validation: hour_utc ---

    it('should reject hour_utc below 0', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
          hour_utc: -1,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('hour_utc must be an integer between 0 and 23');
    });

    it('should reject hour_utc above 23', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
          hour_utc: 24,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('hour_utc must be an integer between 0 and 23');
    });

    it('should reject non-integer hour_utc', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
          hour_utc: 9.5,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('hour_utc must be an integer between 0 and 23');
    });

    it('should accept hour_utc of 0 (boundary)', async () => {
      mockCreateSuccess({ hour_utc: 0 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
          hour_utc: 0,
        },
      });

      expect(response.statusCode).toBe(201);
    });

    it('should accept hour_utc of 23 (boundary)', async () => {
      mockCreateSuccess({ hour_utc: 23 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
          hour_utc: 23,
        },
      });

      expect(response.statusCode).toBe(201);
    });

    // --- Validation: day_of_week ---

    it('should reject day_of_week below 0', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: -1,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('day_of_week must be an integer between 0 (Sunday) and 6 (Saturday)');
    });

    it('should reject day_of_week above 6', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: 7,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('day_of_week must be an integer between 0 (Sunday) and 6 (Saturday)');
    });

    it('should reject non-integer day_of_week', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: 1.5,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('day_of_week must be an integer between 0 (Sunday) and 6 (Saturday)');
    });

    it('should accept day_of_week of 0 (Sunday, boundary)', async () => {
      mockCreateSuccess({ day_of_week: 0 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: 0,
        },
      });

      expect(response.statusCode).toBe(201);
    });

    it('should accept day_of_week of 6 (Saturday, boundary)', async () => {
      mockCreateSuccess({ day_of_week: 6 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'weekly',
          day_of_week: 6,
        },
      });

      expect(response.statusCode).toBe(201);
    });

    // --- Validation: day_of_month ---

    it('should reject day_of_month below 1', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'monthly',
          day_of_month: 0,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('day_of_month must be an integer between 1 and 28');
    });

    it('should reject day_of_month above 28', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'monthly',
          day_of_month: 29,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('day_of_month must be an integer between 1 and 28');
    });

    it('should reject non-integer day_of_month', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [{ id: WEBHOOK_ID }] } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'monthly',
          day_of_month: 15.5,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('day_of_month must be an integer between 1 and 28');
    });

    it('should accept day_of_month of 1 (boundary)', async () => {
      mockCreateSuccess({ day_of_month: 1 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'monthly',
          day_of_month: 1,
        },
      });

      expect(response.statusCode).toBe(201);
    });

    it('should accept day_of_month of 28 (boundary)', async () => {
      mockCreateSuccess({ day_of_month: 28 });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'monthly',
          day_of_month: 28,
        },
      });

      expect(response.statusCode).toBe(201);
    });

    // --- Max limit enforcement ---

    it('should reject when max schedules per project (5) is reached', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id from webhooks')) {
          return { rows: [{ id: WEBHOOK_ID }] } as any;
        }
        if (s.includes('count(*)') && s.includes('report_schedules')) {
          return { rows: [{ count: '5' }] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Maximum of 5 report schedules per project');
    });

    it('should allow creation when under max limit (4 existing)', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id from webhooks')) {
          return { rows: [{ id: WEBHOOK_ID }] } as any;
        }
        if (s.includes('count(*)') && s.includes('report_schedules')) {
          return { rows: [{ count: '4' }] } as any;
        }
        if (s.includes('insert into report_schedules')) {
          return {
            rows: [{
              id: SCHEDULE_ID,
              project_id: PROJECT_ID,
              webhook_id: WEBHOOK_ID,
              frequency: 'daily',
              hour_utc: 9,
              day_of_week: null,
              day_of_month: null,
              created_at: '2024-06-01T00:00:00Z',
            }],
          } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(201);
    });

    // --- Auth: forbidden for non-owner ---

    it('should return 403 when user does not have owner role', async () => {
      vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'viewer' } as any);
      vi.mocked(hasMinimumRole).mockReturnValue(false);

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Owner role required');
    });

    it('should deny access when checkProjectAccess fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(403);
    });

    // --- Error handling ---

    it('should return 500 when insert throws', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id from webhooks')) {
          return { rows: [{ id: WEBHOOK_ID }] } as any;
        }
        if (s.includes('count(*)') && s.includes('report_schedules')) {
          return { rows: [{ count: '0' }] } as any;
        }
        if (s.includes('insert into report_schedules')) {
          throw new Error('Unique constraint violation');
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Error creating report schedule');
    });

    // --- Null handling for optional fields ---

    it('should set day_of_week to null when not provided', async () => {
      mockCreateSuccess();

      await app.inject({
        method: 'POST',
        url: `/report-schedules/${PROJECT_ID}`,
        payload: {
          webhook_id: WEBHOOK_ID,
          frequency: 'daily',
        },
      });

      const insertCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO report_schedules')
      );
      expect(insertCall).toBeDefined();
      const params = insertCall![1] as unknown[];
      expect(params[4]).toBeNull(); // day_of_week
      expect(params[5]).toBeNull(); // day_of_month
    });
  });

  // ===================================================================
  // DELETE /report-schedules/:scheduleId
  // ===================================================================
  describe('DELETE /report-schedules/:scheduleId', () => {
    it('should delete a schedule successfully', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id, project_id from report_schedules')) {
          return { rows: [{ id: SCHEDULE_ID, project_id: PROJECT_ID }] } as any;
        }
        if (s.includes('delete from report_schedules')) {
          return { rowCount: 1, rows: [] } as any;
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/report-schedules/${SCHEDULE_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
    });

    it('should verify project access for the schedule project_id', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id, project_id from report_schedules')) {
          return { rows: [{ id: SCHEDULE_ID, project_id: PROJECT_ID }] } as any;
        }
        if (s.includes('delete from report_schedules')) {
          return { rowCount: 1, rows: [] } as any;
        }
        return { rows: [] } as any;
      });

      await app.inject({
        method: 'DELETE',
        url: `/report-schedules/${SCHEDULE_ID}`,
      });

      expect(checkProjectAccess).toHaveBeenCalledWith(
        PROJECT_ID,
        expect.objectContaining({ id: 'u1' }),
        expect.anything()
      );
    });

    it('should return 400 for invalid schedule ID format', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: '/report-schedules/not-a-uuid',
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid schedule ID format');
    });

    it('should return 404 when schedule does not exist', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'DELETE',
        url: `/report-schedules/${SCHEDULE_ID}`,
      });

      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Report schedule not found');
    });

    it('should return 403 when user does not have owner role', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id, project_id from report_schedules')) {
          return { rows: [{ id: SCHEDULE_ID, project_id: PROJECT_ID }] } as any;
        }
        return { rows: [] } as any;
      });
      vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true, role: 'viewer' } as any);
      vi.mocked(hasMinimumRole).mockReturnValue(false);

      const response = await app.inject({
        method: 'DELETE',
        url: `/report-schedules/${SCHEDULE_ID}`,
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Owner role required');
    });

    it('should deny access when checkProjectAccess fails', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id, project_id from report_schedules')) {
          return { rows: [{ id: SCHEDULE_ID, project_id: PROJECT_ID }] } as any;
        }
        return { rows: [] } as any;
      });
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/report-schedules/${SCHEDULE_ID}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it('should return 500 when delete query throws', async () => {
      vi.mocked(query).mockImplementation(async (sql: string) => {
        const s = sql.toLowerCase();
        if (s.includes('select id, project_id from report_schedules')) {
          return { rows: [{ id: SCHEDULE_ID, project_id: PROJECT_ID }] } as any;
        }
        if (s.includes('delete from report_schedules')) {
          throw new Error('DB error');
        }
        return { rows: [] } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/report-schedules/${SCHEDULE_ID}`,
      });

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Error deleting report schedule');
    });
  });
});
