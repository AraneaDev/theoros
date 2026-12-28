import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UsageTracker } from '../src/index.js';

let mockFetch: ReturnType<typeof vi.fn>;
let trackersToCleanup: UsageTracker[] = [];

beforeEach(() => {
  mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal('fetch', mockFetch);
});

afterEach(async () => {
  for (const t of trackersToCleanup) {
    await t.close();
  }
  trackersToCleanup = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createTracker(overrides: Record<string, unknown> = {}): UsageTracker {
  const tracker = new UsageTracker({
    apiKey: 'test-key',
    endpoint: 'https://example.com/api/v1/events',
    flushIntervalMs: 600_000, // Long interval so timer doesn't fire during tests
    ...overrides,
  });
  trackersToCleanup.push(tracker);
  return tracker;
}

describe('UsageTracker', () => {
  describe('constructor', () => {
    it('throws when apiKey is missing', () => {
      expect(() => new UsageTracker({ apiKey: '', endpoint: 'https://example.com' }))
        .toThrow('apiKey is required');
    });

    it('throws when endpoint is missing', () => {
      expect(() => new UsageTracker({ apiKey: 'key', endpoint: '' }))
        .toThrow('endpoint is required');
    });
  });

  describe('buildPayload', () => {
    it('populates all required fields from an Error', () => {
      const tracker = createTracker();
      const error = new TypeError('Cannot read property "x" of undefined');
      const payload = tracker.buildPayload(error, {
        endpoint: 'GET /api/users',
        httpStatus: 500,
        requestId: 'req-123',
      });

      expect(payload.source).toBe('server');
      expect(payload.message).toBe('Cannot read property "x" of undefined');
      expect(payload.error_class).toBe('TypeError');
      expect(payload.runtime).toMatch(/^node-\d+\.\d+\.\d+$/);
      expect(payload.endpoint).toBe('GET /api/users');
      expect(payload.url).toBe('GET /api/users');
      expect(payload.http_status).toBe(500);
      expect(payload.severity).toBe('error');
      expect(payload.request_id).toBe('req-123');
      expect(payload.stack).toBeTypeOf('string');
      expect(payload.filename).toBeTypeOf('string');
      expect(payload.lineno).toBeTypeOf('number');
    });

    it('truncates long messages to 500 characters', () => {
      const tracker = createTracker();
      const longMessage = 'x'.repeat(1000);
      const error = new Error(longMessage);
      const payload = tracker.buildPayload(error);

      expect(payload.message).toHaveLength(500);
    });

    it('truncates long stacks to 2048 characters', () => {
      const tracker = createTracker();
      const error = new Error('test');
      // Simulate a very long stack trace
      Object.defineProperty(error, 'stack', { value: 'y'.repeat(5000) });
      const payload = tracker.buildPayload(error);

      expect(payload.stack).toHaveLength(2048);
    });

    it('sets stack to null when error has no stack', () => {
      const tracker = createTracker();
      const error = new Error('test');
      Object.defineProperty(error, 'stack', { value: undefined });
      const payload = tracker.buildPayload(error);

      expect(payload.stack).toBeNull();
    });

    it('defaults severity to "error" when no context', () => {
      const tracker = createTracker();
      const payload = tracker.buildPayload(new Error('test'));
      expect(payload.severity).toBe('error');
    });

    it('uses severity from context', () => {
      const tracker = createTracker();
      const payload = tracker.buildPayload(new Error('test'), { severity: 'fatal' });
      expect(payload.severity).toBe('fatal');
    });

    it('defaults http_status to null when not provided', () => {
      const tracker = createTracker();
      const payload = tracker.buildPayload(new Error('test'));
      expect(payload.http_status).toBeNull();
    });

    it('defaults request_id to null when not provided', () => {
      const tracker = createTracker();
      const payload = tracker.buildPayload(new Error('test'));
      expect(payload.request_id).toBeNull();
    });

    it('includes environment and release when configured', () => {
      const tracker = createTracker({ environment: 'production', release: '1.2.3' });
      const payload = tracker.buildPayload(new Error('test'));
      expect(payload.environment).toBe('production');
      expect(payload.release).toBe('1.2.3');
    });

    it('does not include environment/release when not configured', () => {
      const tracker = createTracker();
      const payload = tracker.buildPayload(new Error('test'));
      expect(payload.environment).toBeUndefined();
      expect(payload.release).toBeUndefined();
    });

    it('parses filename and lineno from the stack trace', () => {
      const tracker = createTracker();
      const error = new Error('test');
      // Provide a controlled stack trace.
      Object.defineProperty(error, 'stack', {
        value: [
          'Error: test',
          '    at Object.<anonymous> (/home/user/app/src/handler.ts:42:10)',
          '    at Module._compile (node:internal/modules/cjs/loader:1234:14)',
        ].join('\n'),
      });

      const payload = tracker.buildPayload(error);
      expect(payload.filename).toBe('/home/user/app/src/handler.ts');
      expect(payload.lineno).toBe(42);
    });

    it('skips node_modules frames during stack parsing', () => {
      const tracker = createTracker();
      const error = new Error('test');
      Object.defineProperty(error, 'stack', {
        value: [
          'Error: test',
          '    at something (/home/user/app/node_modules/lib/index.js:10:5)',
          '    at handler (/home/user/app/src/routes.ts:99:3)',
        ].join('\n'),
      });

      const payload = tracker.buildPayload(error);
      expect(payload.filename).toBe('/home/user/app/src/routes.ts');
      expect(payload.lineno).toBe(99);
    });

    it('returns "unknown" filename when stack has no parseable frames', () => {
      const tracker = createTracker();
      const error = new Error('test');
      Object.defineProperty(error, 'stack', { value: 'Error: test' });

      const payload = tracker.buildPayload(error);
      expect(payload.filename).toBe('unknown');
      expect(payload.lineno).toBe(0);
    });

    it('detects the correct runtime string', () => {
      const tracker = createTracker();
      const payload = tracker.buildPayload(new Error('test'));
      expect(payload.runtime).toBe(`node-${process.versions.node}`);
    });
  });

  describe('captureException', () => {
    it('enqueues an event and sends on flush', async () => {
      const tracker = createTracker();
      const error = new TypeError('fail');

      tracker.captureException(error, { endpoint: 'POST /api/users', httpStatus: 500 });
      await tracker.flush();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(callBody.events).toHaveLength(1);
      expect(callBody.events[0].type).toBe('error');
      expect(callBody.events[0].payload.source).toBe('server');
      expect(callBody.events[0].payload.error_class).toBe('TypeError');
      expect(callBody.sessionId).toBeTypeOf('string');
      expect(callBody.visitorId).toBeNull();
    });

    it('does not throw when given a non-standard error', () => {
      const tracker = createTracker();
      // Passing an Error with no message
      const error = new Error();
      expect(() => tracker.captureException(error)).not.toThrow();
    });
  });

  describe('captureMessage', () => {
    it('enqueues a message event with default severity', async () => {
      const tracker = createTracker();

      tracker.captureMessage('Something happened');
      await tracker.flush();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(callBody.events[0].payload.message).toBe('Something happened');
      expect(callBody.events[0].payload.severity).toBe('error');
    });

    it('uses the specified severity', async () => {
      const tracker = createTracker();

      tracker.captureMessage('Low priority issue', 'warning');
      await tracker.flush();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(callBody.events[0].payload.severity).toBe('warning');
    });
  });

  describe('flush', () => {
    it('sends all queued events', async () => {
      const tracker = createTracker();

      tracker.captureException(new Error('one'));
      tracker.captureException(new Error('two'));
      await tracker.flush();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(callBody.events).toHaveLength(2);
    });

    it('is a no-op when the queue is empty', async () => {
      const tracker = createTracker();
      await tracker.flush();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('close', () => {
    it('flushes remaining events on close', async () => {
      const tracker = createTracker();

      tracker.captureException(new Error('pending'));
      await tracker.close();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callBody = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(callBody.events[0].payload.message).toBe('pending');
    });
  });
});
