import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ErrorsPlugin } from './errors';
import type { TrackerCore } from '../core';

function createMockTracker(): TrackerCore {
  return {
    track: vi.fn(),
    log: vi.fn(),
    isDuplicate: vi.fn().mockReturnValue(false),
    isPiiFiltered: vi.fn().mockReturnValue(true),
    isDestroyed: vi.fn().mockReturnValue(false),
    getConfig: vi.fn().mockReturnValue({}),
  } as unknown as TrackerCore;
}

describe('ErrorsPlugin', () => {
  let plugin: ErrorsPlugin;
  let tracker: TrackerCore;

  beforeEach(() => {
    window.onerror = null;
    tracker = createMockTracker();
    plugin = new ErrorsPlugin();
    plugin.init(tracker);
  });

  afterEach(() => {
    plugin.destroy();
    window.onerror = null;
  });

  it('should capture JS errors via window.onerror', () => {
    if (window.onerror) {
      (window.onerror as (...args: unknown[]) => void)('Test error', 'test.js', 10, 5, new Error('Test'));
    }

    expect(tracker.track).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({
        source: 'client',
        message: 'Test error',
        filename: 'test.js',
        lineno: 10,
      })
    );
  });

  it('should capture unhandled promise rejections', () => {
    const rejectionEvent = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(rejectionEvent, 'reason', { value: new Error('Promise failed') });

    window.dispatchEvent(rejectionEvent);

    expect(tracker.track).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({
        source: 'client',
        message: expect.stringContaining('Unhandled Promise Rejection'),
      })
    );
  });

  it('should handle non-Error rejection reasons', () => {
    const rejectionEvent = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(rejectionEvent, 'reason', { value: 'String rejection' });

    window.dispatchEvent(rejectionEvent);

    expect(tracker.track).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({
        source: 'client',
        message: expect.stringContaining('String rejection'),
      })
    );
  });

  it('should chain with existing window.onerror', () => {
    plugin.destroy();

    const previousHandler = vi.fn();
    window.onerror = previousHandler;

    plugin = new ErrorsPlugin();
    plugin.init(tracker);

    if (window.onerror) {
      (window.onerror as (...args: unknown[]) => void)('test', 'file.js', 1, 1, new Error('test'));
    }

    expect(previousHandler).toHaveBeenCalled();
  });

  it('should restore previous onerror on destroy', () => {
    plugin.destroy();

    const previousHandler = vi.fn();
    window.onerror = previousHandler;

    plugin = new ErrorsPlugin();
    plugin.init(tracker);
    plugin.destroy();

    expect(window.onerror).toBe(previousHandler);
  });

  it('should handle Event type error message', () => {
    (plugin as any).handleError(new Event('error'), undefined, undefined, undefined, undefined);

    expect(tracker.track).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ source: 'client', message: 'Unknown error' })
    );
  });

  it('should always include source: client in error payloads', () => {
    if (window.onerror) {
      (window.onerror as (...args: unknown[]) => void)('Error 1', 'a.js', 1, 1, new Error('e'));
    }

    const rejectionEvent = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(rejectionEvent, 'reason', { value: new Error('e2') });
    window.dispatchEvent(rejectionEvent);

    const calls = (tracker.track as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const [type, payload] of calls) {
      expect(type).toBe('error');
      expect(payload.source).toBe('client');
    }
  });
});
