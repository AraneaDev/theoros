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

describe('Fastify plugin', () => {
  it('registers an onError hook', () => {
    const tracker = createTracker();
    const plugin = tracker.fastifyPlugin();

    const hooks: Record<string, Function> = {};
    const fakeInstance = {
      addHook: vi.fn((name: string, handler: Function) => {
        hooks[name] = handler;
      }),
    };
    const done = vi.fn();

    plugin(fakeInstance, {}, done);

    expect(fakeInstance.addHook).toHaveBeenCalledWith('onError', expect.any(Function));
    expect(done).toHaveBeenCalledTimes(1);
    expect(hooks['onError']).toBeTypeOf('function');
  });

  it('captures errors through the onError hook', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const plugin = tracker.fastifyPlugin();

    let onErrorHandler: Function = () => {};
    const fakeInstance = {
      addHook: vi.fn((_name: string, handler: Function) => {
        onErrorHandler = handler;
      }),
    };
    const done = vi.fn();

    plugin(fakeInstance, {}, done);

    const error = new Error('fastify error');
    const request = { method: 'PUT', url: '/api/items/1', headers: {} };
    const reply = { statusCode: 500 };

    onErrorHandler(request, reply, error);

    expect(spy).toHaveBeenCalledTimes(1);
    const context = spy.mock.calls[0]![1]!;
    expect(context.endpoint).toBe('PUT /api/items/1');
    expect(context.httpStatus).toBe(500);
  });

  it('extracts x-request-id from request headers', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const plugin = tracker.fastifyPlugin();

    let onErrorHandler: Function = () => {};
    const fakeInstance = {
      addHook: vi.fn((_name: string, handler: Function) => {
        onErrorHandler = handler;
      }),
    };
    const done = vi.fn();

    plugin(fakeInstance, {}, done);

    const error = new Error('test');
    const request = { method: 'GET', url: '/test', headers: { 'x-request-id': 'req-456' } };
    const reply = { statusCode: 500 };

    onErrorHandler(request, reply, error);

    const context = spy.mock.calls[0]![1]!;
    expect(context.requestId).toBe('req-456');
  });

  it('sets severity to warning for 4xx status codes', () => {
    const tracker = createTracker();
    const spy = vi.spyOn(tracker, 'captureException');
    const plugin = tracker.fastifyPlugin();

    let onErrorHandler: Function = () => {};
    const fakeInstance = {
      addHook: vi.fn((_name: string, handler: Function) => {
        onErrorHandler = handler;
      }),
    };
    const done = vi.fn();

    plugin(fakeInstance, {}, done);

    const error = new Error('not found');
    const request = { method: 'GET', url: '/missing', headers: {} };
    const reply = { statusCode: 404 };

    onErrorHandler(request, reply, error);

    const context = spy.mock.calls[0]![1]!;
    expect(context.severity).toBe('warning');
    expect(context.httpStatus).toBe(404);
  });

  it('does not throw if captureException fails', () => {
    const tracker = createTracker();
    vi.spyOn(tracker, 'captureException').mockImplementation(() => {
      throw new Error('capture broken');
    });
    const plugin = tracker.fastifyPlugin();

    let onErrorHandler: Function = () => {};
    const fakeInstance = {
      addHook: vi.fn((_name: string, handler: Function) => {
        onErrorHandler = handler;
      }),
    };
    const done = vi.fn();

    plugin(fakeInstance, {}, done);

    const error = new Error('test');
    const request = { method: 'GET', url: '/', headers: {} };
    const reply = { statusCode: 500 };

    // Should not throw
    expect(() => onErrorHandler(request, reply, error)).not.toThrow();
  });

  it('calls done without error on registration', () => {
    const tracker = createTracker();
    const plugin = tracker.fastifyPlugin();

    const fakeInstance = { addHook: vi.fn() };
    const done = vi.fn();

    plugin(fakeInstance, {}, done);

    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith();
  });
});
