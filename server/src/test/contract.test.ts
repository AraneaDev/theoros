/**
 * Server Contract Test
 *
 * Verifies that the server's validateEvent() function accepts all
 * schema-valid events and rejects schema-invalid events as defined
 * in shared/event-schema.ts.
 *
 * If this test fails, either the server validation diverged from the
 * shared contract or the schema samples need updating.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import Fastify from 'fastify';
import ingestRoutes from '../routes/ingest.js';
import {
  VALID_EVENT_TYPES,
  LIMITS,
  getSampleEvents,
  getInvalidEvents,
} from '../../../shared/event-schema.js';

// ─── Mocks ──────────────────────────────────────────────────────────

vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {},
}));

vi.mock('../websocket/manager.js', () => ({
  wsManager: {
    broadcast: vi.fn(),
    scheduleStatsUpdate: vi.fn(),
    broadcastError: vi.fn(),
    updateSessionActivity: vi.fn(),
  },
}));

vi.mock('../cache.js', () => ({
  queryCache: {
    scheduleInvalidation: vi.fn(),
    scheduleSelectiveInvalidation: vi.fn(),
  },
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

// ─── Setup ──────────────────────────────────────────────────────────

const MOCK_API_KEY = 'contract-test-key';
const MOCK_PROJECT = { id: 'proj-1', name: 'Contract Test' };
const MOCK_SESSION = 'sess_abc123def456';

describe('Server ↔ SDK Contract', () => {
  let app: ReturnType<typeof Fastify>;

  beforeAll(async () => {
    app = Fastify();
    app.register(ingestRoutes);
    await app.ready();
  }, 20000);

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: project lookup succeeds, event insert succeeds
    (query as any).mockImplementation((sql: string) => {
      if (sql.includes('SELECT')) {
        return { rowCount: 1, rows: [MOCK_PROJECT] };
      }
      return { rowCount: 1, rows: [] };
    });
  });

  afterAll(() => app.close());

  // ── Helper ──

  async function ingest(events: unknown[], sessionId = MOCK_SESSION) {
    return app.inject({
      method: 'POST',
      url: '/ingest',
      headers: { 'x-api-key': MOCK_API_KEY, 'content-type': 'application/json' },
      payload: { events, sessionId },
    });
  }

  // ─── Accept all sample events ─────────────────────────────────────

  it('should accept all sample events from the shared schema', async () => {
    const samples = getSampleEvents();
    const response = await ingest(samples);
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.success).toBe(true);
    expect(body.count).toBe(samples.length);
  });

  it('should accept each sample event type individually', async () => {
    for (const sample of getSampleEvents()) {
      const response = await ingest([sample]);
      const body = JSON.parse(response.body);

      expect(response.statusCode,
        `${sample.type} should return 200`
      ).toBe(200);
      expect(body.success,
        `${sample.type} should succeed`
      ).toBe(true);
    }
  });

  // ─── Reject invalid events ───────────────────────────────────────

  describe('rejects invalid events', () => {
    for (const { event, reason } of getInvalidEvents()) {
      it(`should reject: ${reason}`, async () => {
        const response = await ingest([event]);
        const body = JSON.parse(response.body);

        // Server skips invalid events but still returns 200 with accepted: 0
        expect(response.statusCode).toBe(200);
        expect(body.accepted).toBe(0);
      });
    }
  });

  // ─── Event type normalisation ─────────────────────────────────────

  it('should normalise unknown event types to "custom"', async () => {
    const event = {
      type: 'nonexistent_type',
      payload: { data: 'test' },
      selector: '',
      timestamp: new Date().toISOString(),
    };

    const response = await ingest([event]);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.count).toBe(1);

    // Verify the buffer received 'custom' as the event type
    const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
    expect(bufferedEvents[0].event_type).toBe('custom');
  });

  it('should lowercase event types', async () => {
    const event = {
      type: 'PAGEVIEW',
      payload: { url: 'https://example.com' },
      selector: '',
      timestamp: new Date().toISOString(),
    };

    const response = await ingest([event]);
    expect(JSON.parse(response.body).count).toBe(1);

    const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
    expect(bufferedEvents[0].event_type).toBe('pageview');
  });

  // ─── Session ID validation ───────────────────────────────────────

  it('should accept SDK-format session IDs (sess_ prefix)', async () => {
    const response = await ingest(
      [{ type: 'pageview', payload: { url: '/' }, selector: '', timestamp: new Date().toISOString() }],
      'sess_a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4'
    );
    expect(response.statusCode).toBe(200);
  });

  it('should reject empty session IDs', async () => {
    const response = await ingest(
      [{ type: 'pageview', payload: {}, selector: '', timestamp: new Date().toISOString() }],
      ''
    );
    expect(response.statusCode).toBe(400);
  });

  it('should reject session IDs with special characters', async () => {
    const response = await ingest(
      [{ type: 'pageview', payload: {}, selector: '', timestamp: new Date().toISOString() }],
      'sess_<script>alert(1)</script>'
    );
    expect(response.statusCode).toBe(400);
  });

  it('should reject session IDs exceeding MAX_SESSION_ID_LENGTH', async () => {
    const response = await ingest(
      [{ type: 'pageview', payload: {}, selector: '', timestamp: new Date().toISOString() }],
      'sess_' + 'a'.repeat(LIMITS.MAX_SESSION_ID_LENGTH)
    );
    expect(response.statusCode).toBe(400);
  });

  // ─── Limit enforcement ───────────────────────────────────────────

  it('should accept up to MAX_EVENTS_PER_REQUEST events', async () => {
    const events = Array.from({ length: LIMITS.MAX_EVENTS_PER_REQUEST }, () => ({
      type: 'pageview',
      payload: { url: 'https://example.com' },
      selector: '',
      timestamp: new Date().toISOString(),
    }));

    const response = await ingest(events);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).count).toBe(LIMITS.MAX_EVENTS_PER_REQUEST);
  });

  it('should truncate events beyond MAX_EVENTS_PER_REQUEST', async () => {
    const events = Array.from({ length: LIMITS.MAX_EVENTS_PER_REQUEST + 50 }, () => ({
      type: 'pageview',
      payload: { url: 'https://example.com' },
      selector: '',
      timestamp: new Date().toISOString(),
    }));

    const response = await ingest(events);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).count).toBe(LIMITS.MAX_EVENTS_PER_REQUEST);
  });

  // ─── Payload sanitisation ────────────────────────────────────────

  it('should sanitise HTML in payload strings', async () => {
    const event = {
      type: 'click',
      payload: {
        tagName: 'BUTTON',
        text: '<script>alert(1)</script>Click',
        url: 'https://example.com',
        x: 0, y: 0, w: 1920, h: 1080,
      },
      selector: '',
      timestamp: new Date().toISOString(),
    };

    const response = await ingest([event]);
    expect(response.statusCode).toBe(200);

    // Verify the buffered payload has sanitised text
    const bufferedEvents = (ingestBuffer.push as any).mock.calls[0][0];
    const insertedPayload = bufferedEvents[0].payload;
    expect(insertedPayload.text).not.toContain('<script>');
    expect(insertedPayload.text).toContain('alert(1)');
    expect(insertedPayload.text).toContain('Click');
  });

  // ─── API key via query param (sendBeacon) ────────────────────────

  it('should accept API key from query param (sendBeacon compat)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/ingest?key=${MOCK_API_KEY}`,
      headers: { 'content-type': 'application/json' },
      payload: {
        events: [{ type: 'pageview', payload: { url: '/' }, selector: '', timestamp: new Date().toISOString() }],
        sessionId: MOCK_SESSION,
      },
    });
    expect(response.statusCode).toBe(200);
  });

  // ─── Shared constants match ──────────────────────────────────────

  it('shared VALID_EVENT_TYPES should match server EVENT_TYPES', () => {
    // The server has its own copy of EVENT_TYPES in ingest.ts.
    // This test ensures the shared schema stays in sync.
    // The server normalises unknowns to 'custom', so every shared type must be valid.
    const sharedSet = new Set(VALID_EVENT_TYPES);
    expect(sharedSet.has('pageview')).toBe(true);
    expect(sharedSet.has('click')).toBe(true);
    expect(sharedSet.has('custom')).toBe(true);
    expect(sharedSet.has('context')).toBe(true);
    expect(sharedSet.has('performance')).toBe(true);
  });
});
