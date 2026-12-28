import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import Fastify from 'fastify';
import serverEventsRoutes from '../routes/serverEvents.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock ingest buffer
vi.mock('../services/ingestBuffer.js', () => ({
  ingestBuffer: {
    push: vi.fn(() => true),
  }
}));

// Mock cache
vi.mock('../cache.js', () => ({
  queryCache: {
    scheduleInvalidation: vi.fn(),
  },
}));

// Mock GeoIP service
vi.mock('../services/geoip.js', () => ({
  lookupCountry: vi.fn(() => 'US'),
}));

import { query } from '../db.js';
import { ingestBuffer } from '../services/ingestBuffer.js';
import { queryCache } from '../cache.js';
import { lookupCountry } from '../services/geoip.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_PROJECT = { id: 'proj-123', is_demo: false };
const DEMO_PROJECT = { id: 'demo-proj', is_demo: true };

/** Mock a successful project lookup for the next query call. */
function mockProjectLookup(project = VALID_PROJECT) {
  (query as any).mockResolvedValueOnce({ rows: [project] });
}

/** Mock a failed project lookup (invalid API key). */
function mockProjectLookupMiss() {
  (query as any).mockResolvedValueOnce({ rows: [] });
}

/** Build a minimal valid event. */
function validEvent(overrides: Record<string, unknown> = {}) {
  return { type: 'purchase', ...overrides };
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('Server Events Route — POST /api/v1/events', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(serverEventsRoutes);
    await app.ready();
  }, 20000);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  // =========================================================================
  // Authentication
  // =========================================================================

  describe('API Key Authentication', () => {
    it('should return 401 when X-API-Key header is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        payload: { events: [validEvent()] }
      });

      expect(response.statusCode).toBe(401);
      expect(JSON.parse(response.body).error).toBe('Missing API Key');
      // DB should never be queried
      expect(query).not.toHaveBeenCalled();
    });

    it('should return 403 when API key does not match any project', async () => {
      mockProjectLookupMiss();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'bad-key-123' },
        payload: { events: [validEvent()] }
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).error).toBe('Invalid API Key');
    });

    it('should query projects by api_key or previous_api_key', async () => {
      mockProjectLookup();

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'my-key-abc' },
        payload: { events: [validEvent()] }
      });

      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('api_key = $1'),
        ['my-key-abc']
      );
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('previous_api_key = $1'),
        ['my-key-abc']
      );
    });
  });

  // =========================================================================
  // Demo project protection
  // =========================================================================

  describe('Demo Project Protection', () => {
    it('should return 403 for a demo project', async () => {
      mockProjectLookup(DEMO_PROJECT);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'demo-key' },
        payload: { events: [validEvent()] }
      });

      expect(response.statusCode).toBe(403);
      expect(JSON.parse(response.body).error).toBe('Demo project cannot ingest events');
    });
  });

  // =========================================================================
  // Body-level validation
  // =========================================================================

  describe('Body-Level Validation', () => {
    it('should return 400 when events is not an array', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: 'not-an-array' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('events must be an array');
    });

    it('should return 400 when events is missing from body', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {}
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('events must be an array');
    });

    it('should return 400 when events exceeds 500 items', async () => {
      mockProjectLookup();

      const events = Array.from({ length: 501 }, () => validEvent());

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toContain('500');
    });

    it('should accept exactly 500 events', async () => {
      mockProjectLookup();

      const events = Array.from({ length: 500 }, () => validEvent());

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(500);
    });

    it('should return success with count 0 for an empty events array', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(0);
      // Buffer should not be called for empty events
      expect(ingestBuffer.push).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Per-event validation
  // =========================================================================

  describe('Per-Event Validation', () => {
    it('should reject non-object events with error messages', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: ['string-event', null, 42]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(0);
      expect(body.errors).toHaveLength(3);
      expect(body.errors[0]).toContain('events[0]');
      expect(body.errors[1]).toContain('events[1]');
      expect(body.errors[2]).toContain('events[2]');
    });

    it('should default event type to "custom" when type is missing', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ payload: { foo: 'bar' } }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1);

      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].event_type).toBe('custom');
    });

    it('should lowercase and trim event type', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: '  PURCHASE  ' }] }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].event_type).toBe('purchase');
    });

    it('should truncate event type longer than 50 characters', async () => {
      mockProjectLookup();

      const longType = 'a'.repeat(80);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: longType }] }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].event_type).toHaveLength(50);
    });

    it('should reject event with array payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', payload: [1, 2, 3] }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors).toHaveLength(1);
      expect(body.errors[0]).toContain('payload must be an object');
    });

    it('should reject event with string payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', payload: 'not-object' }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('payload must be an object');
    });

    it('should reject event with payload exceeding 10KB', async () => {
      mockProjectLookup();

      const largePayload = { data: 'x'.repeat(15000) };

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', payload: largePayload }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('10KB');
    });

    it('should accept event with no payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'heartbeat' }] }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).count).toBe(1);
    });

    it('should accept event with null payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'heartbeat', payload: null }] }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).count).toBe(1);
    });
  });

  // =========================================================================
  // session_id validation
  // =========================================================================

  describe('session_id Validation', () => {
    it('should accept a valid session_id', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', session_id: 'sess-abc_123' }] }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].session_id).toBe('sess-abc_123');
    });

    it('should default session_id to "server" when not provided', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase' }] }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].session_id).toBe('server');
    });

    it('should reject session_id with special characters', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', session_id: 'sess<script>alert(1)</script>' }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('invalid session_id');
    });

    it('should reject session_id longer than 128 characters', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', session_id: 'a'.repeat(129) }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('invalid session_id');
    });

    it('should reject non-string session_id', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', session_id: 12345 }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('invalid session_id');
    });
  });

  // =========================================================================
  // visitor_id validation
  // =========================================================================

  describe('visitor_id Validation', () => {
    it('should accept a valid visitor_id', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', visitor_id: 'vis_abc-123' }] }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].visitor_id).toBe('vis_abc-123');
    });

    it('should set visitor_id to null when not provided', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase' }] }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].visitor_id).toBeNull();
    });

    it('should reject visitor_id with special characters', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', visitor_id: 'vis@#$%' }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('invalid visitor_id');
    });

    it('should reject visitor_id longer than 128 characters', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', visitor_id: 'v'.repeat(129) }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('invalid visitor_id');
    });
  });

  // =========================================================================
  // Timestamp validation
  // =========================================================================

  describe('Timestamp Validation', () => {
    it('should accept a valid ISO 8601 timestamp', async () => {
      mockProjectLookup();

      const ts = new Date().toISOString();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', timestamp: ts }] }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).count).toBe(1);

      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].created_at).toBe(ts);
    });

    it('should assign current timestamp when timestamp is omitted', async () => {
      mockProjectLookup();

      const before = new Date();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase' }] }
      });

      const after = new Date();

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      const assignedTs = new Date(pushed[0].created_at);
      expect(assignedTs.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(assignedTs.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should reject non-string timestamp', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', timestamp: 1234567890 }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('timestamp must be an ISO 8601 string');
    });

    it('should reject unparseable timestamp string', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', timestamp: 'not-a-date' }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('invalid timestamp format');
    });

    it('should reject timestamp more than 1 year in the future', async () => {
      mockProjectLookup();

      const future = new Date();
      future.setFullYear(future.getFullYear() + 2);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', timestamp: future.toISOString() }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('timestamp out of valid range');
    });

    it('should reject timestamp more than 1 year in the past', async () => {
      mockProjectLookup();

      const past = new Date();
      past.setFullYear(past.getFullYear() - 2);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', timestamp: past.toISOString() }] }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.count).toBe(0);
      expect(body.errors[0]).toContain('timestamp out of valid range');
    });

    it('should accept timestamp just within the 1 year range', async () => {
      mockProjectLookup();

      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: { events: [{ type: 'purchase', timestamp: sixMonthsAgo.toISOString() }] }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).count).toBe(1);
    });
  });

  // =========================================================================
  // Payload sanitization
  // =========================================================================

  describe('Payload Sanitization', () => {
    it('should strip HTML tags from string values in payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: { name: '<script>alert("xss")</script>Clean' }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.name).not.toContain('<script>');
      expect(pushed[0].payload.name).toContain('Clean');
    });

    it('should strip javascript: URIs from payload strings', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: { url: 'javascript:alert(1)' }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.url).not.toContain('javascript:');
    });

    it('should strip inline event handlers from payload strings', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: { content: 'onclick=alert(1) text' }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.content).not.toMatch(/onclick\s*=/i);
    });

    it('should strip data: base64 URIs from payload strings', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: { img: 'data:image/png;base64,abc123' }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.img).not.toContain('data:image/png;base64');
    });

    it('should truncate individual payload strings to 2000 characters', async () => {
      mockProjectLookup();

      const longString = 'x'.repeat(3000);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: { description: longString }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.description).toHaveLength(2000);
    });

    it('should sanitize nested objects in payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: {
              meta: {
                label: '<b>bold</b>text'
              }
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.meta.label).not.toContain('<b>');
      expect(pushed[0].payload.meta.label).toContain('text');
    });

    it('should sanitize strings inside arrays in payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: {
              tags: ['<script>xss</script>clean', 'safe']
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.tags[0]).not.toContain('<script>');
      expect(pushed[0].payload.tags[0]).toContain('clean');
      expect(pushed[0].payload.tags[1]).toBe('safe');
    });

    it('should sanitize objects nested inside arrays in payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: {
              items: [{ name: '<img src=x onerror=alert(1)>Widget' }]
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.items[0].name).not.toContain('<img');
      expect(pushed[0].payload.items[0].name).toContain('Widget');
    });

    it('should preserve non-string values in payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            payload: { amount: 99.99, count: 3, active: true }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.amount).toBe(99.99);
      expect(pushed[0].payload.count).toBe(3);
      expect(pushed[0].payload.active).toBe(true);
    });
  });

  // =========================================================================
  // user_agent handling
  // =========================================================================

  describe('user_agent Handling', () => {
    it('should merge user_agent into payload', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            user_agent: 'MyApp/1.0 (Server)'
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.user_agent).toBe('MyApp/1.0 (Server)');
    });

    it('should truncate user_agent to 500 characters', async () => {
      mockProjectLookup();

      const longUA = 'UA/'.repeat(300); // 900 chars

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            user_agent: longUA
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload.user_agent).toHaveLength(500);
    });

    it('should not set user_agent in payload when empty string', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            user_agent: ''
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].payload).not.toHaveProperty('user_agent');
    });
  });

  // =========================================================================
  // GeoIP (user_ip)
  // =========================================================================

  describe('GeoIP via user_ip', () => {
    it('should resolve country_code from user_ip', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'purchase',
            user_ip: '8.8.8.8'
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(lookupCountry).toHaveBeenCalledWith('8.8.8.8');
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].country_code).toBe('US');
    });

    it('should set country_code to null when user_ip is not provided', async () => {
      mockProjectLookup();
      (lookupCountry as any).mockReturnValueOnce(null);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{ type: 'purchase' }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].country_code).toBeNull();
    });

    it('should not store user_ip in the buffered event (privacy)', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{ type: 'purchase', user_ip: '1.2.3.4' }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      // The buffered event should not contain the raw IP address
      expect(pushed[0]).not.toHaveProperty('user_ip');
      expect(JSON.stringify(pushed[0])).not.toContain('1.2.3.4');
    });
  });

  // =========================================================================
  // Successful ingestion
  // =========================================================================

  describe('Successful Ingestion', () => {
    it('should return 202-equivalent (200) with accepted count', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [
            { type: 'purchase', payload: { amount: 49.99 } },
            { type: 'signup', payload: { plan: 'pro' } },
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(2);
      expect(body).not.toHaveProperty('errors');
    });

    it('should push events to ingest buffer with correct project_id', async () => {
      mockProjectLookup({ id: 'proj-999', is_demo: false });

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{ type: 'purchase' }]
        }
      });

      expect(ingestBuffer.push).toHaveBeenCalledTimes(1);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed[0].project_id).toBe('proj-999');
    });

    it('should schedule cache invalidation for the project', async () => {
      mockProjectLookup({ id: 'proj-456', is_demo: false });

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{ type: 'purchase' }]
        }
      });

      expect(queryCache.scheduleInvalidation).toHaveBeenCalledWith('proj-456');
    });

    it('should set element_selector to null for all events', async () => {
      mockProjectLookup();

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [
            { type: 'purchase' },
            { type: 'signup' },
          ]
        }
      });

      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      for (const event of pushed) {
        expect(event.element_selector).toBeNull();
      }
    });
  });

  // =========================================================================
  // Partial acceptance (mix of valid and invalid events)
  // =========================================================================

  describe('Partial Acceptance', () => {
    it('should accept valid events and report errors for invalid ones', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [
            { type: 'purchase', payload: { amount: 10 } },               // valid
            null,                                                          // invalid — not an object
            { type: 'signup', payload: [1, 2] },                          // invalid — array payload
            { type: 'refund', session_id: 'valid-sess' },                 // valid
            { type: 'test', session_id: 'bad session!' },                 // invalid — bad session_id
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(2);       // 2 valid events
      expect(body.errors).toHaveLength(3); // 3 errors
      expect(body.errors[0]).toContain('events[1]');
      expect(body.errors[1]).toContain('events[2]');
      expect(body.errors[2]).toContain('events[4]');
    });

    it('should still push valid events to buffer even when some fail', async () => {
      mockProjectLookup();

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [
            { type: 'purchase' },
            { type: 'bad', payload: 'not-an-object' },
            { type: 'signup' },
          ]
        }
      });

      expect(ingestBuffer.push).toHaveBeenCalledTimes(1);
      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed).toHaveLength(2);
      expect(pushed[0].event_type).toBe('purchase');
      expect(pushed[1].event_type).toBe('signup');
    });

    it('should not push to buffer when all events are invalid', async () => {
      mockProjectLookup();

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [
            null,
            'bad',
            { type: 'x', payload: [1] },
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(0);
      expect(body.errors).toHaveLength(3);
      // Buffer should not be called when there are no valid events
      expect(ingestBuffer.push).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Buffer full — 503
  // =========================================================================

  describe('Buffer Full (503)', () => {
    it('should return 503 with Retry-After when buffer rejects events', async () => {
      mockProjectLookup();
      (ingestBuffer.push as any).mockResolvedValueOnce(false);

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{ type: 'purchase' }]
        }
      });

      expect(response.statusCode).toBe(503);
      expect(response.headers['retry-after']).toBe('5');
      expect(JSON.parse(response.body).error).toContain('buffer full');
    });

    it('should not schedule cache invalidation when buffer is full', async () => {
      mockProjectLookup();
      (ingestBuffer.push as any).mockResolvedValueOnce(false);

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{ type: 'purchase' }]
        }
      });

      expect(queryCache.scheduleInvalidation).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Buffered event shape
  // =========================================================================

  describe('Buffered Event Shape', () => {
    it('should produce a correctly shaped buffered event', async () => {
      mockProjectLookup({ id: 'proj-shape', is_demo: false });

      const ts = new Date().toISOString();

      await app.inject({
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          events: [{
            type: 'Purchase',
            payload: { amount: 25 },
            timestamp: ts,
            session_id: 'sess-abc',
            visitor_id: 'vis-def',
            user_agent: 'TestBot/1.0',
            user_ip: '8.8.4.4'
          }]
        }
      });

      const pushed = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushed).toHaveLength(1);

      const event = pushed[0];
      expect(event.project_id).toBe('proj-shape');
      expect(event.event_type).toBe('purchase'); // lowercased
      expect(event.session_id).toBe('sess-abc');
      expect(event.visitor_id).toBe('vis-def');
      expect(event.element_selector).toBeNull();
      expect(event.created_at).toBe(ts);
      expect(event.country_code).toBe('US');
      expect(event.payload.amount).toBe(25);
      expect(event.payload.user_agent).toBe('TestBot/1.0');
    });
  });
});
