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

// Mock GeoIP service
vi.mock('../services/geoip.js', () => ({
  lookupCountry: vi.fn(() => 'US'),
}));

import { query } from '../db.js';
import { ingestBuffer } from '../services/ingestBuffer.js';
import { lookupCountry } from '../services/geoip.js';

describe('Ingest Route', () => {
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

  it('should return 401 if missing api key', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      payload: { events: [], sessionId: '123' }
    });
    expect(response.statusCode).toBe(401);
  });

  it('should return 403 if invalid api key', async () => {
    (query as any).mockResolvedValueOnce({ rowCount: 0 }); // Mock project lookup fail
    
    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'bad-key' },
      payload: { events: [], sessionId: '123' }
    });
    expect(response.statusCode).toBe(403);
  });

  it('should return 403 for demo project api key', async () => {
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'demo-proj', name: 'Demo Project' }] });

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'demo-key' },
      payload: { events: [{ type: 'pageview' }], sessionId: 'sess-1' }
    });
    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body).error).toBe('Demo project cannot ingest events');
  });

  it('should insert events if valid', async () => {
    (query as any)
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] }); // Project lookup success

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'good-key' },
      payload: {
        sessionId: 'sess-1',
        events: [{ type: 'pageview', timestamp: new Date().toISOString() }]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).success).toBe(true);
    // 1 lookup only (insert goes to buffer)
    expect(query).toHaveBeenCalledTimes(1);
    expect(ingestBuffer.push).toHaveBeenCalledTimes(1);
  });

  it('should pass country_code from GeoIP to buffer', async () => {
    (query as any)
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'good-key' },
      payload: {
        sessionId: 'sess-1',
        events: [{ type: 'pageview', timestamp: new Date().toISOString() }]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(lookupCountry).toHaveBeenCalled();
    // Verify country_code is set on buffered events
    const pushCall = (ingestBuffer.push as any).mock.calls[0][0];
    expect(pushCall[0].country_code).toBe('US');
  });

  it('should handle gzip compressed requests', async () => {
    (query as any)
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

    const payload = JSON.stringify({
      sessionId: 'sess-1',
      events: [{ type: 'click', timestamp: new Date().toISOString() }]
    });
    const compressed = gzipSync(Buffer.from(payload));

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: {
        'x-api-key': 'good-key',
        'content-type': 'application/json',
        'content-encoding': 'gzip'
      },
      payload: compressed
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).success).toBe(true);
  });

  it('should reject invalid gzip data', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: {
        'x-api-key': 'good-key',
        'content-type': 'application/json',
        'content-encoding': 'gzip'
      },
      payload: Buffer.from('not valid gzip data')
    });

    // Fastify returns 500 for content type parser errors
    expect(response.statusCode).toBe(500);
  });

  it('should reject decompressed payload exceeding 1MB', async () => {
    // Create a payload that's small when compressed but large when decompressed
    // Repeated data compresses very well with gzip
    const largePayload = JSON.stringify({
      sessionId: 'sess-1',
      events: [{ type: 'pageview', payload: { data: 'x'.repeat(1024 * 1024 + 1) } }]
    });
    const compressed = gzipSync(Buffer.from(largePayload));

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: {
        'x-api-key': 'good-key',
        'content-type': 'application/json',
        'content-encoding': 'gzip'
      },
      payload: compressed
    });

    // Should fail at the content type parser level due to decompressed size
    expect(response.statusCode).toBe(500);
  });

  it('should truncate events to max 100', async () => {
    (query as any)
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

    const events = Array.from({ length: 150 }, () => ({
      type: 'pageview',
      timestamp: new Date().toISOString()
    }));

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'good-key' },
      payload: { sessionId: 'sess-1', events }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.count).toBe(100); // Max 100 events
  });

  it('should reject malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: {
        'x-api-key': 'good-key',
        'content-type': 'application/json'
      },
      payload: 'not valid json {'
    });

    // Fastify returns 500 for content type parser errors
    expect(response.statusCode).toBe(500);
  });

  it('should return 400 if events is not an array', async () => {
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'good-key' },
      payload: { sessionId: 'sess-1', events: 'not an array' }
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Events must be an array');
  });

  it('should return 400 if sessionId is missing', async () => {
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'good-key' },
      payload: { events: [] }
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Session ID is required');
  });

  it('should return success with count 0 for empty events array', async () => {
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

    const response = await app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': 'good-key' },
      payload: { sessionId: 'sess-1', events: [] }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.count).toBe(0);
    // Only project lookup, no insert
    expect(query).toHaveBeenCalledTimes(1);
  });

  // New event types tests
  describe('New Event Types', () => {
    it('should accept context events', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [{
            type: 'context',
            timestamp: new Date().toISOString(),
            payload: {
              referrer: 'https://google.com',
              language: 'en-US',
              screenWidth: 1920,
              screenHeight: 1080,
              timezone: 'America/New_York'
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should accept scroll events', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [{
            type: 'scroll',
            timestamp: new Date().toISOString(),
            payload: {
              url: 'http://localhost:9000/',
              depth: 75,
              maxDepth: 75,
              viewportHeight: 1080,
              contentHeight: 2500
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should accept error events', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [{
            type: 'error',
            timestamp: new Date().toISOString(),
            payload: {
              message: 'TypeError: Cannot read property of undefined',
              filename: 'app.js',
              lineno: 123,
              colno: 45,
              url: 'http://localhost:9000/dashboard'
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should accept performance events', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [{
            type: 'performance',
            timestamp: new Date().toISOString(),
            payload: {
              url: 'http://localhost:9000/',
              loadTime: 1500,
              fcp: 800,
              lcp: 1200,
              cls: 0.1
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should accept form events', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [{
            type: 'form',
            timestamp: new Date().toISOString(),
            payload: {
              formId: 'signup-form',
              formName: 'signup',
              action: 'submit',
              url: 'http://localhost:9000/signup',
              fieldCount: 4,
              timeToComplete: 15000
            }
          }]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should accept mixed event types in single batch', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'context', timestamp: new Date().toISOString(), payload: { language: 'en-US' } },
            { type: 'pageview', timestamp: new Date().toISOString(), payload: { url: 'http://test.com' } },
            { type: 'scroll', timestamp: new Date().toISOString(), payload: { depth: 50 } },
            { type: 'click', timestamp: new Date().toISOString(), payload: { text: 'Button' } },
            { type: 'performance', timestamp: new Date().toISOString(), payload: { loadTime: 1000 } },
            { type: 'error', timestamp: new Date().toISOString(), payload: { message: 'Error' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(6);
    });
  });

  describe('Event Validation', () => {
    it('should skip events with invalid timestamp format', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'pageview', timestamp: 'not-a-date', payload: { url: 'http://test.com' } },
            { type: 'pageview', timestamp: new Date().toISOString(), payload: { url: 'http://test2.com' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should skip events with timestamp too far in future', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 2);

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'pageview', timestamp: futureDate.toISOString(), payload: { url: 'http://test.com' } },
            { type: 'pageview', timestamp: new Date().toISOString(), payload: { url: 'http://test2.com' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should skip events with timestamp too far in past', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const pastDate = new Date();
      pastDate.setFullYear(pastDate.getFullYear() - 2);

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'pageview', timestamp: pastDate.toISOString(), payload: { url: 'http://test.com' } },
            { type: 'pageview', timestamp: new Date().toISOString(), payload: { url: 'http://test2.com' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should skip events with non-string selector', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'click', selector: 123, payload: { text: 'Button' } },
            { type: 'click', selector: '#valid', payload: { text: 'Button' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should skip events with non-object payload', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'pageview', payload: 'not an object' },
            { type: 'pageview', payload: { url: 'http://test.com' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should skip events with payload too large', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const largePayload = { data: 'x'.repeat(15000) }; // > 10KB

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'pageview', payload: largePayload },
            { type: 'pageview', payload: { url: 'http://test.com' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should skip non-object events', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            'not an object',
            null,
            { type: 'pageview', payload: { url: 'http://test.com' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1); // Only valid event
    });

    it('should convert unknown event types to custom', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'unknown_type_xyz', payload: { data: 'test' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(true);
      expect(body.count).toBe(1);
    });

    it('should truncate long event types', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'a'.repeat(100), payload: { data: 'test' } }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should truncate long selectors', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [
            { type: 'click', selector: '#' + 'a'.repeat(600), payload: {} }
          ]
        }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should return 400 for session ID with special characters', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess<script>alert(1)</script>',
          events: []
        }
      });

      expect(response.statusCode).toBe(400);
    });

    it('should return 400 for session ID too long', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'a'.repeat(200),
          events: []
        }
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('Payload Size Enforcement', () => {
    it('should reject request body exceeding 100KB', async () => {
      // Body larger than MAX_BODY_SIZE (100KB) — Fastify parser should reject
      const largePayload = { data: 'x'.repeat(60000) };

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: {
          'x-api-key': 'good-key',
          'content-type': 'application/json'
        },
        payload: JSON.stringify({
          sessionId: 'sess-1',
          events: [{ type: 'custom', payload: largePayload }, { type: 'custom', payload: largePayload }]
        })
      });

      // Should fail at the content type parser level
      expect(response.statusCode).toBeGreaterThanOrEqual(400);
    });

  });

  describe('Visitor ID', () => {
    it('should pass valid visitorId to buffer', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          visitorId: 'vis_abc123',
          events: [{ type: 'pageview', payload: { url: 'http://test.com' } }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushCall = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushCall[0].visitor_id).toBe('vis_abc123');
    });

    it('should set visitor_id to null for invalid visitorId', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          visitorId: 'vis_<script>alert(1)</script>',
          events: [{ type: 'pageview', payload: { url: 'http://test.com' } }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushCall = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushCall[0].visitor_id).toBeNull();
    });

    it('should set visitor_id to null when visitorId is missing', async () => {
      (query as any)
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'proj-123', name: 'Test Project' }] });

      const response = await app.inject({
        method: 'POST',
        url: '/ingest',
        headers: { 'x-api-key': 'good-key' },
        payload: {
          sessionId: 'sess-1',
          events: [{ type: 'pageview', payload: { url: 'http://test.com' } }]
        }
      });

      expect(response.statusCode).toBe(200);
      const pushCall = (ingestBuffer.push as any).mock.calls[0][0];
      expect(pushCall[0].visitor_id).toBeNull();
    });
  });

});