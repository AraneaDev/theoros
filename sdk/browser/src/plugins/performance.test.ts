import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PerformancePlugin } from './performance';
import type { TrackerCore } from '../core';

// Mock Performance API
Object.defineProperty(performance, 'timing', {
  value: { navigationStart: 0, loadEventEnd: 100, domContentLoadedEventEnd: 50 },
  configurable: true,
  writable: true
});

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

describe('PerformancePlugin', () => {
  let plugin: PerformancePlugin;
  let tracker: TrackerCore;

  beforeEach(() => {
    Object.defineProperty(document, 'readyState', { value: 'complete', configurable: true });
    performance.getEntriesByType = vi.fn((type: string) => {
      if (type === 'paint') return [{ name: 'first-contentful-paint', startTime: 50 }];
      if (type === 'navigation') return [{ startTime: 0, loadEventEnd: 100 }];
      return [];
    }) as typeof performance.getEntriesByType;

    tracker = createMockTracker();
    plugin = new PerformancePlugin();
  });

  afterEach(() => {
    plugin.destroy();
  });

  it('should capture performance metrics on init when document is complete', () => {
    plugin.init(tracker);

    expect(tracker.track).toHaveBeenCalledWith(
      'performance',
      expect.objectContaining({
        loadTime: 100,
        fcp: 50,
      }),
    );
  });

  it('should capture LCP from PerformanceObserver', () => {
    const originalPO = window.PerformanceObserver;
    class MockPO {
      private callback: PerformanceObserverCallback;
      constructor(callback: PerformanceObserverCallback) { this.callback = callback; }
      observe(options: { type: string }) {
        if (options.type === 'largest-contentful-paint') {
          this.callback({ getEntries: () => [{ startTime: 200 }] } as any, this as any);
        } else if (options.type === 'layout-shift') {
          this.callback({ getEntries: () => [] } as any, this as any);
        } else if (options.type === 'event') {
          this.callback({ getEntries: () => [] } as any, this as any);
        }
      }
      disconnect() {}
    }
    (window as any).PerformanceObserver = MockPO;

    plugin.init(tracker);

    expect(tracker.track).toHaveBeenCalledWith(
      'performance',
      expect.objectContaining({ lcp: 200 }),
    );

    window.PerformanceObserver = originalPO;
  });

  it('should capture CLS from PerformanceObserver', () => {
    const originalPO = window.PerformanceObserver;
    class MockPO {
      private callback: PerformanceObserverCallback;
      constructor(callback: PerformanceObserverCallback) { this.callback = callback; }
      observe(options: { type: string }) {
        if (options.type === 'layout-shift') {
          this.callback({
            getEntries: () => [
              { hadRecentInput: false, value: 0.1 },
              { hadRecentInput: true, value: 0.5 },
              { hadRecentInput: false, value: 0.05 }
            ]
          } as any, this as any);
        } else if (options.type === 'largest-contentful-paint') {
          this.callback({ getEntries: () => [] } as any, this as any);
        } else if (options.type === 'event') {
          this.callback({ getEntries: () => [] } as any, this as any);
        }
      }
      disconnect() {}
    }
    (window as any).PerformanceObserver = MockPO;

    plugin.init(tracker);

    expect(tracker.track).toHaveBeenCalledWith(
      'performance',
      expect.objectContaining({ cls: 0.15 }),
    );

    window.PerformanceObserver = originalPO;
  });

  it('should capture INP from PerformanceObserver event entries', () => {
    const originalPO = window.PerformanceObserver;
    class MockPO {
      private callback: PerformanceObserverCallback;
      constructor(callback: PerformanceObserverCallback) { this.callback = callback; }
      observe(options: { type: string }) {
        if (options.type === 'event') {
          this.callback({
            getEntries: () => [
              { duration: 50 },
              { duration: 250 },
              { duration: 120 }
            ]
          } as any, this as any);
        } else if (options.type === 'largest-contentful-paint') {
          this.callback({ getEntries: () => [] } as any, this as any);
        } else if (options.type === 'layout-shift') {
          this.callback({ getEntries: () => [] } as any, this as any);
        }
      }
      disconnect() {}
    }
    (window as any).PerformanceObserver = MockPO;

    plugin.init(tracker);

    expect(tracker.track).toHaveBeenCalledWith(
      'performance',
      expect.objectContaining({ inp: 250 }),
    );

    window.PerformanceObserver = originalPO;
  });

  it('should handle missing PerformanceObserver', () => {
    const originalPO = (window as any).PerformanceObserver;
    delete (window as any).PerformanceObserver;

    plugin.init(tracker);

    expect(tracker.track).toHaveBeenCalledWith(
      'performance',
      expect.objectContaining({ lcp: null, cls: null, inp: null }),
    );

    (window as any).PerformanceObserver = originalPO;
  });

  it('should disconnect observers on destroy', () => {
    const disconnectFn = vi.fn();
    const originalPO = window.PerformanceObserver;
    class MockPO {
      private callback: PerformanceObserverCallback;
      constructor(callback: PerformanceObserverCallback) { this.callback = callback; }
      observe(options: { type: string }) {
        if (options.type === 'largest-contentful-paint') {
          this.callback({ getEntries: () => [] } as any, this as any);
        } else if (options.type === 'layout-shift') {
          this.callback({ getEntries: () => [] } as any, this as any);
        } else if (options.type === 'event') {
          this.callback({ getEntries: () => [] } as any, this as any);
        }
      }
      disconnect = disconnectFn;
    }
    (window as any).PerformanceObserver = MockPO;

    plugin.init(tracker);
    plugin.destroy();

    expect(disconnectFn).toHaveBeenCalled();

    window.PerformanceObserver = originalPO;
  });
});
