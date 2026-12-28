import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Transport } from '../src/transport.js';
import type { EventEnvelope, ErrorPayload } from '../src/types.js';

let mockFetch: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal('fetch', mockFetch);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeEvent(message = 'test error'): EventEnvelope {
  const payload: ErrorPayload = {
    source: 'server',
    message,
    stack: null,
    filename: 'test.ts',
    lineno: 1,
    error_class: 'Error',
    runtime: 'node-20.0.0',
    endpoint: 'GET /test',
    http_status: 500,
    severity: 'error',
    request_id: null,
    url: 'GET /test',
  };
  return { type: 'error', payload };
}

function createTransport(overrides: Record<string, unknown> = {}): Transport {
  return new Transport({
    apiKey: 'test-key',
    endpoint: 'https://example.com/api/v1/events',
    flushIntervalMs: 600_000, // Very long so timer never fires during tests
    ...overrides,
  });
}

describe('Transport', () => {
  describe('enqueue', () => {
    it('adds events to the queue', () => {
      const transport = createTransport();
      transport.enqueue(makeEvent());
      expect(transport.pending).toBe(1);
    });

    it('accumulates multiple events', () => {
      const transport = createTransport();
      transport.enqueue(makeEvent('a'));
      transport.enqueue(makeEvent('b'));
      transport.enqueue(makeEvent('c'));
      expect(transport.pending).toBe(3);
    });
  });

  describe('auto-flush at batch size', () => {
    it('flushes when queue reaches batchSize', async () => {
      const transport = createTransport({ batchSize: 3 });

      transport.enqueue(makeEvent('1'));
      transport.enqueue(makeEvent('2'));
      expect(mockFetch).not.toHaveBeenCalled();

      transport.enqueue(makeEvent('3'));

      // Let the microtask (void flush()) resolve.
      await vi.advanceTimersByTimeAsync(0);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const body = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(body.events).toHaveLength(3);
      expect(transport.pending).toBe(0);
    });
  });

  describe('flush timer', () => {
    it('flushes on the interval timer', async () => {
      const transport = createTransport({ flushIntervalMs: 5_000 });
      transport.enqueue(makeEvent());

      // Advance past the interval.
      await vi.advanceTimersByTimeAsync(5_000);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('sendBatch', () => {
    it('sends correct headers and body format', async () => {
      const transport = createTransport();
      const events = [makeEvent()];

      await transport.sendBatch(events);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, options] = mockFetch.mock.calls[0]!;
      expect(url).toBe('https://example.com/api/v1/events');
      expect(options.method).toBe('POST');
      expect(options.headers['Content-Type']).toBe('application/json');
      expect(options.headers['X-API-Key']).toBe('test-key');

      const body = JSON.parse(options.body);
      expect(body.events).toHaveLength(1);
      expect(body.sessionId).toBeTypeOf('string');
      expect(body.visitorId).toBeNull();
    });
  });

  describe('retry logic', () => {
    it('retries on 503 with exponential backoff', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce({ ok: true, status: 200 });

      const transport = createTransport({ maxRetries: 3 });
      const sendPromise = transport.sendBatch([makeEvent()]);

      // First retry after 1s.
      await vi.advanceTimersByTimeAsync(1_000);
      // Second retry after 2s.
      await vi.advanceTimersByTimeAsync(2_000);

      await sendPromise;

      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('retries on 429 (rate limited)', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: false, status: 429 })
        .mockResolvedValueOnce({ ok: true, status: 200 });

      const transport = createTransport({ maxRetries: 3 });
      const sendPromise = transport.sendBatch([makeEvent()]);

      // First retry after 1s.
      await vi.advanceTimersByTimeAsync(1_000);

      await sendPromise;

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry on 400 (bad request)', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 400 });

      const transport = createTransport({ maxRetries: 3 });
      await transport.sendBatch([makeEvent()]);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('does not retry on 401 (unauthorized)', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 401 });

      const transport = createTransport({ maxRetries: 3 });
      await transport.sendBatch([makeEvent()]);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('does not retry on 403 (forbidden)', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 403 });

      const transport = createTransport({ maxRetries: 3 });
      await transport.sendBatch([makeEvent()]);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('retries on network errors', async () => {
      mockFetch
        .mockRejectedValueOnce(new Error('ECONNREFUSED'))
        .mockResolvedValueOnce({ ok: true, status: 200 });

      const transport = createTransport({ maxRetries: 3 });
      const sendPromise = transport.sendBatch([makeEvent()]);

      await vi.advanceTimersByTimeAsync(1_000);

      await sendPromise;

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('gives up after max retries', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 503 });

      const transport = createTransport({ maxRetries: 2 });
      const sendPromise = transport.sendBatch([makeEvent()]);

      // 1s + 2s for two retries
      await vi.advanceTimersByTimeAsync(1_000);
      await vi.advanceTimersByTimeAsync(2_000);

      await sendPromise;

      // Initial attempt + 2 retries = 3 calls
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
  });

  describe('close', () => {
    it('flushes remaining events on close', async () => {
      const transport = createTransport();
      transport.enqueue(makeEvent('remaining'));

      await transport.close();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const body = JSON.parse(mockFetch.mock.calls[0]![1].body);
      expect(body.events[0].payload.message).toBe('remaining');
    });

    it('stops accepting events after close', async () => {
      const transport = createTransport();
      await transport.close();

      transport.enqueue(makeEvent('ignored'));
      expect(transport.pending).toBe(0);
    });

    it('is safe to call close multiple times', async () => {
      const transport = createTransport();
      transport.enqueue(makeEvent());

      await transport.close();
      await transport.close();

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('session ID', () => {
    it('generates a UUID session ID', () => {
      const transport = createTransport();
      const sessionId = transport.getSessionId();
      expect(sessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    });

    it('uses the same session ID for all batches', async () => {
      const transport = createTransport();
      const sessionId = transport.getSessionId();

      await transport.sendBatch([makeEvent()]);
      await transport.sendBatch([makeEvent()]);

      const body1 = JSON.parse(mockFetch.mock.calls[0]![1].body);
      const body2 = JSON.parse(mockFetch.mock.calls[1]![1].body);
      expect(body1.sessionId).toBe(sessionId);
      expect(body2.sessionId).toBe(sessionId);
    });
  });
});
