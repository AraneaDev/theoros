import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ScrollPlugin } from './scroll';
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

describe('ScrollPlugin', () => {
  let plugin: ScrollPlugin;
  let tracker: TrackerCore;

  beforeEach(() => {
    vi.useFakeTimers();
    tracker = createMockTracker();
    plugin = new ScrollPlugin();
    plugin.init(tracker);
  });

  afterEach(() => {
    plugin.destroy();
    vi.useRealTimers();
  });

  it('should track scroll depth thresholds', async () => {
    // Make page scrollable
    Object.defineProperty(document.body, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 750, configurable: true });

    window.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(600);

    expect(tracker.track).toHaveBeenCalledWith(
      'scroll',
      expect.objectContaining({ depth: 25 })
    );
    expect(tracker.track).toHaveBeenCalledWith(
      'scroll',
      expect.objectContaining({ depth: 50 })
    );
  });

  it('should track 100% for non-scrollable pages', async () => {
    Object.defineProperty(document.body, 'scrollHeight', { value: 500, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 500, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });

    window.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(600);

    expect(tracker.track).toHaveBeenCalledWith(
      'scroll',
      expect.objectContaining({ depth: 100 })
    );
  });

  it('should reset scroll state on page change', async () => {
    Object.defineProperty(document.body, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 750, configurable: true });

    window.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(600);

    const callCount = (tracker.track as any).mock.calls.length;

    // Simulate page change
    plugin.onPageChange(window.location.href);

    // Scroll again
    window.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(600);

    // Should have additional calls after reset
    expect((tracker.track as any).mock.calls.length).toBeGreaterThan(callCount);
  });

  it('should clean up on destroy', async () => {
    plugin.destroy();

    window.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(600);

    expect(tracker.track).not.toHaveBeenCalled();
  });
});
