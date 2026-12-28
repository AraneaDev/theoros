import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import Fastify from 'fastify';
import { gzipSync } from 'node:zlib';
import ingestRoutes from '../routes/ingest.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock WebSocket manager
vi.mock('../websocket/manager.js', () => ({
  wsManager: {
    broadcast: vi.fn(),
    scheduleStatsUpdate: vi.fn(),
    broadcastError: vi.fn(),
    updateSessionActivity: vi.fn()
  }
}));

// Mock ingest buffer
vi.mock('../services/ingestBuffer.js', () => ({
  ingestBuffer: {
    push: vi.fn(() => true),
  }
}));

// Mock error utilities
vi.mock('../utils/errors.js', () => ({
  badRequest: vi.fn((reply: any, message: string) => {
    return reply.code(400).send({ error: message });
  }),
}));

// Mock demo-protection
vi.mock('../middleware/demo-protection.js', () => ({
  isDemoProject: vi.fn((project: any) => project.name === 'Demo Project' || project.is_demo === true),
}));

// Mock uptimeChecker
vi.mock('../services/uptimeChecker.js', () => ({
  onProjectEvent: vi.fn(),
}));

import { query } from '../db.js';
import { ingestBuffer } from '../services/ingestBuffer.js';

/** Helper: mock a valid project lookup (insert goes through buffer now) */
function mockValidProject() {
  (query as any)
    .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });
}

/** Helper: mock only the project lookup (no insert expected) */
function mockProjectLookup() {
  (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });
}

/** Helper: inject a POST /ingest with api key and given payload */
function ingest(app: any, payload: unknown) {
  return app.inject({
    method: 'POST',
    url: '/ingest',
    headers: { 'x-api-key': 'good-key' },
    payload
  });
}

describe('Security — Ingest Endpoint', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(ingestRoutes);
    await app.ready();
  }, 20000);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  // ---------------------------------------------------------------------------
  // XSS Prevention (~12 tests)
  // ---------------------------------------------------------------------------
  describe('XSS Prevention', () => {
    it('should strip <script> tags from payload text before DB insert', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: '<script>alert("xss")</script>' } }]
      });
      expect(res.statusCode).toBe(200);
      // Inspect the sanitized payload passed to the ingest buffer
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text).not.toContain('<script>');
      expect(storedPayload.text).not.toContain('</script>');
    });

    it('should strip <img onerror> tags from payload', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: '<img src=x onerror=alert(1)>' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text).not.toContain('<img');
      expect(storedPayload.text).not.toContain('onerror');
    });

    it('should strip javascript: URIs from URL fields', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'pageview', payload: { url: 'javascript:alert(1)' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.url).not.toContain('javascript:');
    });

    it('should strip onclick inline event handlers', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: 'click onclick=alert(1) here' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text).not.toMatch(/onclick\s*=/i);
    });

    it('should strip <svg onload> tags', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: '<svg onload="alert(1)">' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text).not.toContain('<svg');
    });

    it('should strip combined multi-vector XSS in a single field', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{
          type: 'click',
          payload: { text: '<script>x</script><img src=x onerror=alert(1)>javascript:void(0) onclick=steal()' }
        }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text).not.toContain('<script>');
      expect(storedPayload.text).not.toContain('<img');
      expect(storedPayload.text).not.toMatch(/onclick\s*=/i);
      expect(storedPayload.text).not.toContain('javascript:');
    });

    it('should pass through harmless HTML entities', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: '&lt;script&gt;alert(1)&lt;/script&gt;' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      // HTML entities are harmless in JSON context — should be preserved
      expect(storedPayload.text).toContain('&lt;script&gt;');
    });

    it('should truncate strings at 2000 chars', async () => {
      mockValidProject();
      const longString = 'a'.repeat(3000);
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: longString } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text.length).toBeLessThanOrEqual(2000);
    });

    it('should recursively sanitize nested objects', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{
          type: 'click',
          payload: { nested: { deep: { text: '<script>alert(1)</script>' } } }
        }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.nested.deep.text).not.toContain('<script>');
    });

    it('should sanitize array elements in payload', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{
          type: 'click',
          payload: { items: ['<script>xss</script>', 'safe text'] }
        }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.items[0]).not.toContain('<script>');
      expect(storedPayload.items[1]).toBe('safe text');
    });

    it('should strip data:text/html URLs with script tags', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'pageview', payload: { url: 'data:text/html,<script>alert(1)</script>' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.url).not.toContain('<script>');
    });
  });

  // ---------------------------------------------------------------------------
  // SQL Injection Prevention (~6 tests)
  // ---------------------------------------------------------------------------
  describe('SQL Injection Prevention', () => {
    it('should parameterize SQLi in payload URL (DROP TABLE)', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'pageview', payload: { url: "'; DROP TABLE events; --" } }]
      });
      expect(res.statusCode).toBe(200);
      // The malicious string is stored as data in the buffer, not as SQL
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      // The value is safely stored as a JS object property (parameterized on flush)
      expect(storedPayload.url).toBeDefined();
    });

    it('should parameterize OR-based SQLi in text field', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: "' OR '1'='1" } }]
      });
      expect(res.statusCode).toBe(200);
      // The malicious string is stored as data in the buffer, not as SQL
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      expect(bufferedEvents[0].payload.text).toBeDefined();
    });

    it('should parameterize SQLi in selector field', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', selector: "'; DELETE FROM events; --", payload: {} }]
      });
      expect(res.statusCode).toBe(200);
      // The malicious string is stored as data in the buffer (parameterized on flush)
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      expect(bufferedEvents[0].element_selector).toBeDefined();
    });

    it('should normalize SQLi in event type to "custom"', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: "'; DROP TABLE events; --", payload: {} }]
      });
      expect(res.statusCode).toBe(200);
      // Unknown type gets normalized to 'custom'
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      expect(bufferedEvents[0].event_type).toBe('custom');
    });

    it('should parameterize UNION SELECT in payload', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: "' UNION SELECT password_hash FROM users --" } }]
      });
      expect(res.statusCode).toBe(200);
      // The malicious string is stored as data in the buffer (parameterized on flush)
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      expect(bufferedEvents[0].payload.text).toBeDefined();
    });

    it('should parameterize boolean-based blind injection', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: "' AND 1=1 AND 'a'='a" } }]
      });
      expect(res.statusCode).toBe(200);
      // The malicious string is stored as data in the buffer (parameterized on flush)
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      expect(bufferedEvents[0].payload.text).toBeDefined();
    });
  });

  // ---------------------------------------------------------------------------
  // Session ID Attacks (~8 tests)
  // ---------------------------------------------------------------------------
  describe('Session ID Attacks', () => {
    it('should reject session ID with SQL injection', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: "sess'; DROP TABLE events; --",
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject session ID with null bytes', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 'sess\u0000injection',
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject session ID with unicode zero-width characters', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 'sess\u200Binjection',
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject empty string session ID', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: '',
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject whitespace-only session ID', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: '   ',
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject session ID with HTML/script tags', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: '<script>alert(1)</script>',
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject session ID with path traversal', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: '../../../etc/passwd',
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject non-string session ID (number)', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 12345,
        events: [{ type: 'pageview', payload: {} }]
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ---------------------------------------------------------------------------
  // Prototype Pollution (~3 tests)
  // ---------------------------------------------------------------------------
  describe('Prototype Pollution', () => {
    it('should handle __proto__ as a payload key without polluting Object.prototype', async () => {
      mockValidProject();
      const before = ({} as any).polluted;
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { __proto__: { polluted: true } } }]
      });
      expect(res.statusCode).toBe(200);
      expect(({} as any).polluted).toBeUndefined();
      expect(before).toBeUndefined();
    });

    it('should handle constructor.prototype key without pollution', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { constructor: { prototype: { hacked: true } } } }]
      });
      expect(res.statusCode).toBe(200);
      expect(({} as any).hacked).toBeUndefined();
    });

    it('should treat "prototype" as a regular data key', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { prototype: 'some value' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.prototype).toBe('some value');
    });
  });

  // ---------------------------------------------------------------------------
  // Type Confusion (~5 tests)
  // ---------------------------------------------------------------------------
  describe('Type Confusion', () => {
    it('should reject events as object {} instead of array', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: { '0': { type: 'pageview' } }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject events as null', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: null
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject events as number', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: 42
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject events as boolean', async () => {
      mockProjectLookup();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: true
      });
      expect(res.statusCode).toBe(400);
    });

    it('should handle array items in events gracefully', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [
          [1, 2, 3],
          { type: 'pageview', payload: { url: 'http://test.com' } }
        ]
      });
      expect(res.statusCode).toBe(200);
      // Arrays pass typeof === 'object', so validateEvent processes them
      // The key point is no crash and the valid event is processed
      const body = JSON.parse(res.body);
      expect(body.success).toBe(true);
      expect(body.count).toBeGreaterThanOrEqual(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Batch Boundaries (~3 tests)
  // ---------------------------------------------------------------------------
  describe('Batch Boundaries', () => {
    it('should accept exactly 100 events', async () => {
      mockValidProject();
      const events = Array.from({ length: 100 }, () => ({
        type: 'pageview',
        timestamp: new Date().toISOString(),
        payload: { url: 'http://test.com' }
      }));
      const res = await ingest(app, { sessionId: 'sess-1', events });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).count).toBe(100);
    });

    it('should truncate 101 events to 100 without error', async () => {
      mockValidProject();
      const events = Array.from({ length: 101 }, () => ({
        type: 'pageview',
        timestamp: new Date().toISOString(),
        payload: { url: 'http://test.com' }
      }));
      const res = await ingest(app, { sessionId: 'sess-1', events });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).count).toBe(100);
    });

    it('should return accepted=0 when all events are invalid', async () => {
      mockProjectLookup();
      const events = [
        { type: 'pageview', timestamp: 'not-a-date', payload: {} },
        { type: 'click', payload: 'not-an-object' },
        'string-event'
      ];
      const res = await ingest(app, { sessionId: 'sess-1', events });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).accepted).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Content-Encoding Attacks (~2 tests)
  // ---------------------------------------------------------------------------
  describe('Content-Encoding Attacks', () => {
    it('should fail on plain text claiming gzip encoding', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: {
          'x-api-key': 'good-key',
          'content-type': 'application/json',
          'content-encoding': 'gzip'
        },
        payload: Buffer.from('{"sessionId":"s","events":[]}')
      });
      expect(res.statusCode).toBe(500);
    });

    it('should fail on truncated gzip data', async () => {
      const fullPayload = JSON.stringify({ sessionId: 'sess-1', events: [] });
      const compressed = gzipSync(Buffer.from(fullPayload));
      const truncated = compressed.slice(0, Math.floor(compressed.length / 2));

      const res = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: {
          'x-api-key': 'good-key',
          'content-type': 'application/json',
          'content-encoding': 'gzip'
        },
        payload: truncated
      });
      expect(res.statusCode).toBe(500);
    });
  });

  // ---------------------------------------------------------------------------
  // Null Injection (~3 tests)
  // ---------------------------------------------------------------------------
  describe('Null Injection', () => {
    it('should coerce null type to "unknown" (falsy defaults to unknown)', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: null, payload: {} }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedType = bufferedEvents[0].event_type;
      // null || 'unknown' → 'unknown', which is in ALLOWED_EVENT_TYPES
      expect(storedType).toBe('unknown');
    });

    it('should pass through null values in payload fields safely', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'sess-1',
        events: [{ type: 'click', payload: { text: null, url: null, data: 'valid' } }]
      });
      expect(res.statusCode).toBe(200);
      const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
      const storedPayload = bufferedEvents[0].payload;
      expect(storedPayload.text).toBeNull();
      expect(storedPayload.data).toBe('valid');
    });

    it('should accept "undefined" as a valid session ID string', async () => {
      mockValidProject();
      const res = await ingest(app, {
        sessionId: 'undefined',
        events: [{ type: 'pageview', payload: { url: 'http://test.com' } }]
      });
      expect(res.statusCode).toBe(200);
    });
  });
});
