import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import Fastify from 'fastify';
import webhookRoutes from '../routes/webhooks.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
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

vi.mock('../crypto.js', () => ({
  encrypt: vi.fn((val: string) => `encrypted:${val}`),
  decrypt: vi.fn((val: string) => val.replace('encrypted:', '')),
  isEncrypted: vi.fn((val: string) => typeof val === 'string' && val.startsWith('encrypted:')),
}));

vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
  validateDateRange: vi.fn().mockReturnValue({ valid: true, start: null, end: null }),
  escapeLikePattern: vi.fn((pattern: string) => pattern.replaceAll(/[\\%_]/g, '\\$&')),
}));

vi.mock('../utils/logger.js', () => ({
  createServiceLogger: vi.fn().mockReturnValue({
    info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  }),
}));

// Mock DNS resolution so dispatcher tests don't hang on real DNS lookups
vi.mock('dns', () => ({
  default: {
    promises: {
      resolve4: vi.fn().mockResolvedValue(['93.184.216.34']),
      resolve6: vi.fn().mockResolvedValue([]),
    },
  },
  promises: {
    resolve4: vi.fn().mockResolvedValue(['93.184.216.34']),
    resolve6: vi.fn().mockResolvedValue([]),
  },
}));

// Mock the webhook dispatcher's sendTestWebhook
vi.mock('../services/webhookDispatcher.js', async () => {
  const actual = await vi.importActual<typeof import('../services/webhookDispatcher.js')>('../services/webhookDispatcher.js');
  return {
    ...actual,
    sendTestWebhook: vi.fn().mockResolvedValue(true),
    reEnableWebhook: vi.fn().mockResolvedValue(undefined),
  };
});

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { sendTestWebhook, reEnableWebhook } from '../services/webhookDispatcher.js';

const PROJECT_ID = '550e8400-e29b-41d4-a716-446655440000';
const WEBHOOK_ID = '660e8400-e29b-41d4-a716-446655440001';

describe('Webhook Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(webhookRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  // ===== CRUD: GET list =====
  describe('GET /webhooks/:projectId', () => {
    it('should return empty list when no webhooks exist', async () => {
      vi.mocked(query).mockResolvedValue({ rows: [] } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/webhooks/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(0);
    });

    it('should list webhooks for a project', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: WEBHOOK_ID,
          project_id: PROJECT_ID,
          url: 'https://hooks.slack.com/test',
          events: ['uptime:silent'],
          enabled: true,
          consecutive_failures: 0,
          last_failure_at: null,
          created_at: '2026-01-01T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'GET',
        url: `/webhooks/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data).toHaveLength(1);
      expect(body.data[0].url).toBe('https://hooks.slack.com/test');
      expect(body.data[0].events).toContain('uptime:silent');
    });

    it('should deny access when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'GET',
        url: `/webhooks/${PROJECT_ID}`,
      });

      expect(response.statusCode).toBe(403);
    });
  });

  // ===== CRUD: POST create =====
  describe('POST /webhooks/:projectId', () => {
    it('should create a webhook with valid data', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: WEBHOOK_ID,
          project_id: PROJECT_ID,
          url: 'https://hooks.slack.com/test',
          events: ['uptime:silent', 'error:spike'],
          enabled: true,
          consecutive_failures: 0,
          last_failure_at: null,
          created_at: '2026-01-01T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://hooks.slack.com/test',
          events: ['uptime:silent', 'error:spike'],
          secret: 'my-secret',
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.data.url).toBe('https://hooks.slack.com/test');
      expect(body.data.events).toContain('uptime:silent');
      expect(body.data.events).toContain('error:spike');
    });

    it('should create a webhook without a secret', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: WEBHOOK_ID,
          project_id: PROJECT_ID,
          url: 'https://example.com/webhook',
          events: ['goal:completed'],
          enabled: true,
          consecutive_failures: 0,
          last_failure_at: null,
          created_at: '2026-01-01T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/webhook',
          events: ['goal:completed'],
        },
      });

      expect(response.statusCode).toBe(201);
    });

    it('should reject missing URL', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          events: ['uptime:silent'],
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('URL is required');
    });

    it('should reject URL that is too long', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/' + 'x'.repeat(2000),
          events: ['uptime:silent'],
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('2000 characters');
    });

    it('should reject non-HTTPS URL (not localhost)', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'http://evil.com/webhook',
          events: ['uptime:silent'],
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('https://');
    });

    it('should allow http://localhost for development', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: WEBHOOK_ID,
          project_id: PROJECT_ID,
          url: 'http://localhost:8080/webhook',
          events: ['uptime:silent'],
          enabled: true,
          consecutive_failures: 0,
          last_failure_at: null,
          created_at: '2026-01-01T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'http://localhost:8080/webhook',
          events: ['uptime:silent'],
        },
      });

      expect(response.statusCode).toBe(201);
    });

    it('should allow http://127.0.0.1 for development', async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{
          id: WEBHOOK_ID,
          project_id: PROJECT_ID,
          url: 'http://127.0.0.1:9000/hook',
          events: ['error:spike'],
          enabled: true,
          consecutive_failures: 0,
          last_failure_at: null,
          created_at: '2026-01-01T00:00:00Z',
        }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'http://127.0.0.1:9000/hook',
          events: ['error:spike'],
        },
      });

      expect(response.statusCode).toBe(201);
    });

    it('should reject empty events array', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/webhook',
          events: [],
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('At least one event');
    });

    it('should reject missing events', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/webhook',
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('At least one event');
    });

    it('should reject invalid event types', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/webhook',
          events: ['uptime:silent', 'invalid:event'],
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.payload);
      expect(body.error).toContain('Invalid events');
      expect(body.error).toContain('invalid:event');
    });

    it('should reject secret that is too long', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/webhook',
          events: ['uptime:silent'],
          secret: 'x'.repeat(256),
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('255 characters');
    });

    it('should reject invalid URL format', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'not-a-url',
          events: ['uptime:silent'],
        },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('https://');
    });

    it('should deny create when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: {
          url: 'https://example.com/webhook',
          events: ['uptime:silent'],
        },
      });

      expect(response.statusCode).toBe(403);
    });
  });

  // ===== CRUD: DELETE =====
  describe('DELETE /webhooks/:projectId/:webhookId', () => {
    it('should delete a webhook', async () => {
      vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

      const response = await app.inject({
        method: 'DELETE',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}`,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.payload).success).toBe(true);
    });

    it('should return 404 when deleting non-existent webhook', async () => {
      vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

      const response = await app.inject({
        method: 'DELETE',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}`,
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error).toContain('Webhook not found');
    });

    it('should reject invalid webhook ID format', async () => {
      const response = await app.inject({
        method: 'DELETE',
        url: `/webhooks/${PROJECT_ID}/not-a-uuid`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('Invalid webhook ID');
    });

    it('should deny delete when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'DELETE',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}`,
      });

      expect(response.statusCode).toBe(403);
    });
  });

  // ===== Test endpoint =====
  describe('POST /webhooks/:projectId/:webhookId/test', () => {
    it('should send a test payload successfully', async () => {
      vi.mocked(sendTestWebhook).mockResolvedValue(true);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}/test`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.message).toContain('Test webhook sent');
      expect(vi.mocked(sendTestWebhook)).toHaveBeenCalledWith(WEBHOOK_ID, PROJECT_ID);
    });

    it('should return 422 when test delivery fails', async () => {
      vi.mocked(sendTestWebhook).mockResolvedValue(false);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}/test`,
      });

      expect(response.statusCode).toBe(422);
      expect(JSON.parse(response.payload).error).toContain('test failed');
    });

    it('should reject invalid webhook ID format on test', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}/bad-id/test`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('Invalid webhook ID');
    });

    it('should deny test when project access check fails', async () => {
      vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
        reply.code(403).send({ error: 'Access denied' });
        return { hasAccess: false } as any;
      });

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}/test`,
      });

      expect(response.statusCode).toBe(403);
    });
  });

  // ===== Re-enable endpoint =====
  describe('PATCH /webhooks/:projectId/:webhookId/enable', () => {
    it('should re-enable a disabled webhook', async () => {
      vi.mocked(query).mockResolvedValueOnce({
        rows: [{ id: WEBHOOK_ID, enabled: false }]
      } as any);

      const response = await app.inject({
        method: 'PATCH',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}/enable`,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(vi.mocked(reEnableWebhook)).toHaveBeenCalledWith(WEBHOOK_ID);
    });

    it('should return 400 when webhook is already enabled', async () => {
      vi.mocked(query).mockResolvedValueOnce({
        rows: [{ id: WEBHOOK_ID, enabled: true }]
      } as any);

      const response = await app.inject({
        method: 'PATCH',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}/enable`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('already enabled');
    });

    it('should return 404 when webhook does not exist', async () => {
      vi.mocked(query).mockResolvedValueOnce({ rows: [] } as any);

      const response = await app.inject({
        method: 'PATCH',
        url: `/webhooks/${PROJECT_ID}/${WEBHOOK_ID}/enable`,
      });

      expect(response.statusCode).toBe(404);
    });

    it('should reject invalid webhook ID format', async () => {
      const response = await app.inject({
        method: 'PATCH',
        url: `/webhooks/${PROJECT_ID}/bad-id/enable`,
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toContain('Invalid webhook ID');
    });
  });
});

// ===== Webhook Dispatcher Unit Tests =====
describe('Webhook Dispatcher', () => {
  // Reset all mocks for dispatcher tests — we need fresh module mocks
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  // Ensure fake timers never leak to subsequent tests
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('signPayload', () => {
    it('should generate correct HMAC-SHA256 signature', async () => {
      // Import directly since signPayload is a pure function
      const crypto = await import('node:crypto');
      const { signPayload } = await import('../services/webhookDispatcher.js');

      const body = '{"event":"test"}';
      const secret = 'my-secret';
      const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');

      expect(signPayload(body, secret)).toBe(expected);
    });

    it('should produce different signatures for different secrets', async () => {
      const { signPayload } = await import('../services/webhookDispatcher.js');

      const body = '{"event":"test"}';
      const sig1 = signPayload(body, 'secret-1');
      const sig2 = signPayload(body, 'secret-2');

      expect(sig1).not.toBe(sig2);
    });

    it('should produce different signatures for different payloads', async () => {
      const { signPayload } = await import('../services/webhookDispatcher.js');

      const secret = 'my-secret';
      const sig1 = signPayload('{"event":"a"}', secret);
      const sig2 = signPayload('{"event":"b"}', secret);

      expect(sig1).not.toBe(sig2);
    });
  });

  describe('ALLOWED_EVENTS', () => {
    it('should contain expected event types', async () => {
      const { ALLOWED_EVENTS } = await import('../services/webhookDispatcher.js');

      expect(ALLOWED_EVENTS).toContain('uptime:silent');
      expect(ALLOWED_EVENTS).toContain('error:spike');
      expect(ALLOWED_EVENTS).toContain('goal:completed');
      expect(ALLOWED_EVENTS).toContain('anomaly:traffic');
      expect(ALLOWED_EVENTS).toContain('anomaly:conversion');
      expect(ALLOWED_EVENTS).toContain('anomaly:performance');
      expect(ALLOWED_EVENTS).toContain('report:digest');
      expect(ALLOWED_EVENTS).toHaveLength(7);
    });
  });

  describe('MAX_CONSECUTIVE_FAILURES', () => {
    it('should be 10', async () => {
      const { MAX_CONSECUTIVE_FAILURES } = await import('../services/webhookDispatcher.js');
      expect(MAX_CONSECUTIVE_FAILURES).toBe(10);
    });
  });

  describe('dispatchWebhook', () => {
    it('should look up webhooks and dispatch to matching ones', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('OK', { status: 200 })
      );

      vi.mocked(query)
        // First call: get project name
        .mockResolvedValueOnce({ rows: [{ name: 'Test Project' }] } as any)
        // Second call: get webhooks
        .mockResolvedValueOnce({
          rows: [{
            id: 'wh1',
            url: 'https://hooks.slack.com/test',
            secret: null,
            events: ['uptime:silent'],
            consecutive_failures: 0,
          }]
        } as any)
        // Third call: record success (reset failures)
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook } = await import('../services/webhookDispatcher.js');
      await dispatchWebhook(PROJECT_ID, 'uptime:silent', 'No events for 2 hours', { silentForMinutes: 120 });

      // Verify fetch was called
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const callArgs = fetchSpy.mock.calls[0]!;
      expect(callArgs[0]).toBe('https://hooks.slack.com/test');

      // Verify the payload
      const fetchOptions = callArgs[1]! as RequestInit;
      const sentPayload = JSON.parse(fetchOptions.body as string);
      expect(sentPayload.event).toBe('uptime:silent');
      expect(sentPayload.project.id).toBe(PROJECT_ID);
      expect(sentPayload.project.name).toBe('Test Project');
      expect(sentPayload.message).toBe('No events for 2 hours');
      expect(sentPayload.details.silentForMinutes).toBe(120);
      expect(sentPayload.timestamp).toBeDefined();

      fetchSpy.mockRestore();
    });

    it('should not call fetch when no matching webhooks exist', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      vi.mocked(query)
        .mockResolvedValueOnce({ rows: [{ name: 'Test Project' }] } as any)
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook } = await import('../services/webhookDispatcher.js');
      await dispatchWebhook(PROJECT_ID, 'error:spike', 'Error spike detected');

      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });

    it('should include X-Signature-256 header when secret is set', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('OK', { status: 200 })
      );

      vi.mocked(query)
        .mockResolvedValueOnce({ rows: [{ name: 'Test Project' }] } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'wh1',
            url: 'https://example.com/hook',
            secret: 'my-webhook-secret',
            events: ['uptime:silent'],
            consecutive_failures: 0,
          }]
        } as any)
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook } = await import('../services/webhookDispatcher.js');
      await dispatchWebhook(PROJECT_ID, 'uptime:silent', 'Test');

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const fetchOptions = fetchSpy.mock.calls[0]![1]! as RequestInit;
      const headers = fetchOptions.headers as Record<string, string>;
      expect(headers['X-Signature-256']).toBeDefined();
      expect(headers['X-Signature-256']).toMatch(/^sha256=[a-f0-9]{64}$/);

      fetchSpy.mockRestore();
    });

    it('should not include X-Signature-256 header when no secret', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('OK', { status: 200 })
      );

      vi.mocked(query)
        .mockResolvedValueOnce({ rows: [{ name: 'Test Project' }] } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'wh1',
            url: 'https://example.com/hook',
            secret: null,
            events: ['uptime:silent'],
            consecutive_failures: 0,
          }]
        } as any)
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook } = await import('../services/webhookDispatcher.js');
      await dispatchWebhook(PROJECT_ID, 'uptime:silent', 'Test');

      const fetchOptions = fetchSpy.mock.calls[0]![1]! as RequestInit;
      const headers = fetchOptions.headers as Record<string, string>;
      expect(headers['X-Signature-256']).toBeUndefined();

      fetchSpy.mockRestore();
    });

    it('should record failure and increment counter on failed delivery', async () => {
      vi.useFakeTimers();

      // All fetch attempts fail
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('Server Error', { status: 500 })
      );

      vi.mocked(query)
        .mockResolvedValueOnce({ rows: [{ name: 'Test' }] } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'wh1',
            url: 'https://example.com/hook',
            secret: null,
            events: ['uptime:silent'],
            consecutive_failures: 5,
          }]
        } as any)
        // recordFailure call
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook } = await import('../services/webhookDispatcher.js');
      const dispatchPromise = dispatchWebhook(PROJECT_ID, 'uptime:silent', 'Test');

      // Advance through all retry delays (with margin for ±25% jitter)
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(8000);
      await vi.advanceTimersByTimeAsync(35000);

      await dispatchPromise;

      // Should have called fetch 4 times (initial + 3 retries)
      expect(fetchSpy).toHaveBeenCalledTimes(4);

      // Should have called query to record failure
      const failureCalls = vi.mocked(query).mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes('consecutive_failures')
      );
      expect(failureCalls.length).toBeGreaterThan(0);

      fetchSpy.mockRestore();
    });

    it('should record success and reset failure counter on successful delivery', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('OK', { status: 200 })
      );

      vi.mocked(query)
        .mockResolvedValueOnce({ rows: [{ name: 'Test' }] } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'wh1',
            url: 'https://example.com/hook',
            secret: null,
            events: ['uptime:silent'],
            consecutive_failures: 3,
          }]
        } as any)
        // recordSuccess call
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook } = await import('../services/webhookDispatcher.js');
      await dispatchWebhook(PROJECT_ID, 'uptime:silent', 'Test');

      // Should succeed on first try
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Should have called query to reset failures
      const successCalls = vi.mocked(query).mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes('consecutive_failures = 0')
      );
      expect(successCalls.length).toBe(1);

      fetchSpy.mockRestore();
    });

    it('should disable webhook via SQL after reaching MAX_CONSECUTIVE_FAILURES', async () => {
      vi.useFakeTimers();

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('Server Error', { status: 500 })
      );

      vi.mocked(query)
        .mockResolvedValueOnce({ rows: [{ name: 'Test' }] } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'wh1',
            url: 'https://example.com/hook',
            secret: null,
            events: ['uptime:silent'],
            consecutive_failures: 9, // One more failure will trigger disable
          }]
        } as any)
        // recordFailure call — the SQL should handle the disable logic
        .mockResolvedValueOnce({ rows: [] } as any);

      const { dispatchWebhook, MAX_CONSECUTIVE_FAILURES } = await import('../services/webhookDispatcher.js');
      const dispatchPromise = dispatchWebhook(PROJECT_ID, 'uptime:silent', 'Test');

      // Advance through all retry delays (with margin for ±25% jitter)
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(8000);
      await vi.advanceTimersByTimeAsync(35000);

      await dispatchPromise;

      // Verify the recordFailure query includes the disable logic
      const failureCall = vi.mocked(query).mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('enabled = CASE')
      );
      expect(failureCall).toBeDefined();
      // Verify it passes MAX_CONSECUTIVE_FAILURES as a parameter
      expect(failureCall![1]).toContain(MAX_CONSECUTIVE_FAILURES);

      fetchSpy.mockRestore();
    });
  });

  describe('sendTestWebhook', () => {
    it('should be called with correct parameters', async () => {
      // This was tested via the route test above, but let's verify the mock works
      vi.mocked(sendTestWebhook).mockResolvedValue(true);
      const result = await sendTestWebhook('wh-id', 'proj-id');
      expect(result).toBe(true);
      expect(sendTestWebhook).toHaveBeenCalledWith('wh-id', 'proj-id');
    });
  });
});

// ===== URL Validation Tests =====
describe('Webhook URL Validation', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(webhookRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  const validUrls = [
    'https://hooks.slack.com/services/T/B/xxx',
    'https://discord.com/api/webhooks/123/abc',
    'https://example.com/webhook',
    'http://localhost:3000/webhook',
    'http://localhost/webhook',
    'http://127.0.0.1:8080/hook',
  ];

  const invalidUrls = [
    'http://evil.com/webhook',
    'ftp://example.com/file',
    'not-a-url',
    '',
    'javascript:alert(1)',
    'http://192.168.1.1/webhook',
  ];

  for (const url of validUrls) {
    it(`should accept valid URL: ${url}`, async () => {
      vi.mocked(query).mockResolvedValue({
        rows: [{ id: WEBHOOK_ID, project_id: PROJECT_ID, url, events: ['uptime:silent'], enabled: true, consecutive_failures: 0, last_failure_at: null, created_at: '2026-01-01T00:00:00Z' }]
      } as any);

      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: { url, events: ['uptime:silent'] },
      });

      expect(response.statusCode).toBe(201);
    });
  }

  for (const url of invalidUrls) {
    it(`should reject invalid URL: ${url || '(empty)'}`, async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/webhooks/${PROJECT_ID}`,
        payload: { url: url || undefined, events: ['uptime:silent'] },
      });

      expect(response.statusCode).toBe(400);
    });
  }
});

// ===== Events Validation Tests =====
describe('Webhook Events Validation', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(webhookRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  it('should accept all valid event types', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ id: WEBHOOK_ID, project_id: PROJECT_ID, url: 'https://example.com/hook', events: ['uptime:silent', 'error:spike', 'goal:completed'], enabled: true, consecutive_failures: 0, last_failure_at: null, created_at: '2026-01-01T00:00:00Z' }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/webhooks/${PROJECT_ID}`,
      payload: {
        url: 'https://example.com/hook',
        events: ['uptime:silent', 'error:spike', 'goal:completed'],
      },
    });

    expect(response.statusCode).toBe(201);
  });

  it('should reject a mix of valid and invalid events', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/webhooks/${PROJECT_ID}`,
      payload: {
        url: 'https://example.com/hook',
        events: ['uptime:silent', 'page:viewed'],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('page:viewed');
  });

  it('should reject non-array events', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/webhooks/${PROJECT_ID}`,
      payload: {
        url: 'https://example.com/hook',
        events: 'uptime:silent',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('At least one event');
  });
});
