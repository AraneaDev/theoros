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
  // Restore default listeners.
  process.removeAllListeners('uncaughtException');
  process.removeAllListeners('unhandledRejection');
});

function createTracker(): UsageTracker {
  const tracker = new UsageTracker({
    apiKey: 'test-key',
    endpoint: 'https://example.com/api/v1/events',
    flushIntervalMs: 600_000,
  });
  trackersToCleanup.push(tracker);
  return tracker;
}

describe('handlers', () => {
  describe('setupUncaughtExceptionHandler', () => {
    it('registers a process listener for uncaughtException', () => {
      // Clear any pre-existing listeners so we start from a known state.
      process.removeAllListeners('uncaughtException');
      expect(process.listenerCount('uncaughtException')).toBe(0);

      const tracker = createTracker();
      tracker.setupUncaughtExceptionHandler();

      expect(process.listenerCount('uncaughtException')).toBeGreaterThanOrEqual(1);
    });

    it('captures the exception with fatal severity', () => {
      const tracker = createTracker();
      const spy = vi.spyOn(tracker, 'captureException');

      tracker.setupUncaughtExceptionHandler();

      const error = new Error('uncaught!');
      // Manually emit the event to test the handler without crashing the process.
      process.emit('uncaughtException', error, 'uncaughtException');

      expect(spy).toHaveBeenCalledWith(error, { severity: 'fatal' });
    });

    it('chains with existing uncaughtException listeners', () => {
      const existingHandler = vi.fn();
      process.on('uncaughtException', existingHandler);

      const tracker = createTracker();
      tracker.setupUncaughtExceptionHandler();

      const error = new Error('chained');
      process.emit('uncaughtException', error, 'uncaughtException');

      expect(existingHandler).toHaveBeenCalledWith(error, 'uncaughtException');
    });
  });

  describe('setupUnhandledRejectionHandler', () => {
    it('registers a process listener for unhandledRejection', () => {
      const tracker = createTracker();
      const before = process.listenerCount('unhandledRejection');

      tracker.setupUnhandledRejectionHandler();

      expect(process.listenerCount('unhandledRejection')).toBeGreaterThan(before);
    });

    it('captures a rejection with an Error reason', () => {
      const tracker = createTracker();
      const spy = vi.spyOn(tracker, 'captureException');

      tracker.setupUnhandledRejectionHandler();

      const error = new TypeError('rejected!');
      const fakePromise = Promise.resolve();
      process.emit('unhandledRejection', error, fakePromise);

      expect(spy).toHaveBeenCalledWith(error, { severity: 'error' });
    });

    it('wraps non-Error rejection reasons in an Error', () => {
      const tracker = createTracker();
      const spy = vi.spyOn(tracker, 'captureException');

      tracker.setupUnhandledRejectionHandler();

      const fakePromise = Promise.resolve();
      process.emit('unhandledRejection', 'string reason', fakePromise);

      expect(spy).toHaveBeenCalledTimes(1);
      const capturedError = spy.mock.calls[0]![0] as Error;
      expect(capturedError).toBeInstanceOf(Error);
      expect(capturedError.message).toBe('string reason');
    });

    it('chains with existing unhandledRejection listeners', () => {
      const existingHandler = vi.fn();
      process.on('unhandledRejection', existingHandler);

      const tracker = createTracker();
      tracker.setupUnhandledRejectionHandler();

      const fakePromise = Promise.resolve();
      process.emit('unhandledRejection', 'reason', fakePromise);

      expect(existingHandler).toHaveBeenCalledWith('reason', fakePromise);
    });
  });
});
