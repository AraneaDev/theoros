import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UsageTracker } from '../../src/index.js';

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

function createTracker(): UsageTracker {
  const tracker = new UsageTracker({
    apiKey: 'test-key',
    endpoint: 'https://example.com/api/v1/events',
    flushIntervalMs: 600_000,
  });
  trackersToCleanup.push(tracker);
  return tracker;
}

describe('Express error middleware', () => {
  it('captures the error and calls next', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const middleware = tracker.expressErrorHandler();
    const next = vi.fn();

    const err = new Error('express error');
    const req = { method: 'POST', path: '/api/users', headers: {} };
    const res = { statusCode: 500 };

    middleware(err, req, res, next);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(err);
  });

  it('extracts endpoint from req.method and req.path', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const middleware = tracker.expressErrorHandler();
    const next = vi.fn();

    const err = new Error('test');
    const req = { method: 'DELETE', path: '/api/items/42', headers: {} };
    const res = { statusCode: 500 };

    middleware(err, req, res, next);

    const context = spy.mock.calls[0]![1]!;
    expect(context.endpoint).toBe('DELETE /api/items/42');
  });

  it('uses res.statusCode when >= 400', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const middleware = tracker.expressErrorHandler();
    const next = vi.fn();

    const err = new Error('not found');
    const req = { method: 'GET', path: '/api/missing', headers: {} };
    const res = { statusCode: 404 };

    middleware(err, req, res, next);

    const context = spy.mock.calls[0]![1]!;
    expect(context.httpStatus).toBe(404);
    expect(context.severity).toBe('warning');
  });

  it('defaults to 500 when res.statusCode < 400', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const middleware = tracker.expressErrorHandler();
    const next = vi.fn();

    const err = new Error('unexpected');
    const req = { method: 'GET', path: '/', headers: {} };
    const res = { statusCode: 200 };

    middleware(err, req, res, next);

    const context = spy.mock.calls[0]![1]!;
    expect(context.httpStatus).toBe(500);
    expect(context.severity).toBe('error');
  });

  it('extracts x-request-id from headers', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const middleware = tracker.expressErrorHandler();
    const next = vi.fn();

    const err = new Error('test');
    const req = { method: 'GET', path: '/', headers: { 'x-request-id': 'abc-123' } };
    const res = { statusCode: 500 };

    middleware(err, req, res, next);

    const context = spy.mock.calls[0]![1]!;
    expect(context.requestId).toBe('abc-123');
  });

  it('always calls next(err) even if capture throws', () => {
    const tracker = createTracker();
    vi.spyOn(tracker, 'captureException').mockImplementation(() => {
      throw new Error('capture failed');
    });
    const middleware = tracker.expressErrorHandler();
    const next = vi.fn();

    const err = new Error('original error');
    const req = { method: 'GET', path: '/', headers: {} };
    const res = { statusCode: 500 };

    middleware(err, req, res, next);

    expect(next).toHaveBeenCalledWith(err);
  });
});
