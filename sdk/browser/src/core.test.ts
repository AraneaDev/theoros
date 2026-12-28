import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TrackerCore } from './core';

// Mock Performance API
Object.defineProperty(performance, 'timing', {
  value: { navigationStart: 0, loadEventEnd: 100, domContentLoadedEventEnd: 50 },
  configurable: true,
  writable: true
});

const originalGetEntriesByType = performance.getEntriesByType?.bind(performance);

describe('TrackerCore', () => {
  let core: TrackerCore;

  const sessionStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
      getItem: (key: string) => store[key] || null,
      setItem: (key: string, value: string) => { store[key] = value.toString(); },
      removeItem: (key: string) => { delete store[key]; },
      clear: () => { store = {}; }
    };
  })();
  Object.defineProperty(window, 'sessionStorage', { value: sessionStorageMock });

  const localStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
      getItem: (key: string) => store[key] || null,
      setItem: (key: string, value: string) => { store[key] = value.toString(); },
      removeItem: (key: string) => { delete store[key]; },
      clear: () => { store = {}; }
    };
  })();
  Object.defineProperty(window, 'localStorage', { value: localStorageMock, configurable: true });

  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({})
    });

    performance.getEntriesByType = vi.fn((type: string) => {
      if (type === 'paint') return [{ name: 'first-contentful-paint', startTime: 50 }];
      return originalGetEntriesByType?.(type) || [];
    }) as typeof performance.getEntriesByType;

    sessionStorage.clear();
    localStorage.clear();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    if (core) core.destroy();
  });

  it('should construct without auto-starting', () => {
    core = new TrackerCore({ apiKey: 'test-key' });

    // Core does NOT auto-start, so queue should be empty
    expect((core as any).queue.length).toBe(0);
    expect((core as any).timer).toBeNull();
  });

  it('should start tracking when start() is called', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    core.start();

    // After start(), should have context + pageview events
    expect((core as any).queue.length).toBeGreaterThanOrEqual(2);
    const types = (core as any).queue.map((e: { type: string }) => e.type);
    expect(types).toContain('context');
    expect(types).toContain('pageview');
  });

  it('should not start if disabled', () => {
    core = new TrackerCore({ apiKey: 'test-key', enabled: false });
    core.start();

    expect((core as any).queue.length).toBe(0);
    expect((core as any).enabled).toBe(false);
  });

  it('should accept and initialize plugins on start', () => {
    const mockPlugin = {
      name: 'test-plugin',
      init: vi.fn(),
      destroy: vi.fn()
    };

    core = new TrackerCore({ apiKey: 'test-key' });
    core.registerPlugin(mockPlugin);
    core.start();

    expect(mockPlugin.init).toHaveBeenCalledWith(core);
  });

  it('should destroy all registered plugins on destroy', () => {
    const mockPlugin = {
      name: 'test-plugin',
      init: vi.fn(),
      destroy: vi.fn()
    };

    core = new TrackerCore({ apiKey: 'test-key' });
    core.registerPlugin(mockPlugin);
    core.start();
    core.destroy();

    expect(mockPlugin.destroy).toHaveBeenCalled();
  });

  it('should track events via the public track() method', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    core.start();

    core.track('custom_event', { foo: 'bar' });

    const events = (core as any).queue;
    const customEvent = events.find((e: { type: string }) => e.type === 'custom_event');
    expect(customEvent).toBeDefined();
    expect(customEvent.payload.foo).toBe('bar');
  });

  it('should provide isDuplicate for plugins', () => {
    core = new TrackerCore({ apiKey: 'test-key' });

    // First call should NOT be duplicate
    expect(core.isDuplicate('click', '#btn')).toBe(false);
    // Immediate second call SHOULD be duplicate
    expect(core.isDuplicate('click', '#btn')).toBe(true);
  });

  it('should provide isPiiFiltered()', () => {
    core = new TrackerCore({ apiKey: 'test-key', piiFilter: true });
    expect(core.isPiiFiltered()).toBe(true);

    core.destroy();
    core = new TrackerCore({ apiKey: 'test-key', piiFilter: false });
    expect(core.isPiiFiltered()).toBe(false);
  });

  it('should provide isDestroyed()', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    expect(core.isDestroyed()).toBe(false);
    core.destroy();
    expect(core.isDestroyed()).toBe(true);
  });

  it('should provide getConfig() with feature flags', () => {
    core = new TrackerCore({
      apiKey: 'test-key',
      scrollTracking: false,
      errorTracking: true
    });

    const config = core.getConfig();
    expect(config.scrollTracking).toBe(false);
    expect(config.errorTracking).toBe(true);
    expect(config.formTracking).toBe(true); // default
  });

  it('should handle enable/disable lifecycle', () => {
    core = new TrackerCore({ apiKey: 'test-key', enabled: false });
    core.start();

    expect(core.isEnabled()).toBe(false);
    expect((core as any).queue.length).toBe(0);

    core.enable();
    expect(core.isEnabled()).toBe(true);
    expect((core as any).queue.length).toBeGreaterThan(0);

    core.disable();
    expect(core.isEnabled()).toBe(false);
    expect((core as any).queue.length).toBe(0);
  });

  it('should flush events via fetch', async () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    core.start();

    // Add a test event to ensure queue is non-empty
    core.track('test_event', { data: 'test' });

    await (core as any).flush();

    expect(fetch).toHaveBeenCalled();
  });

  it('should handle getStats()', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    core.start();

    const stats = core.getStats();
    expect(stats).toHaveProperty('queueSize');
    expect(stats).toHaveProperty('enabled');
    expect(stats).toHaveProperty('sessionId');
    expect(stats).toHaveProperty('isOffline');
    expect(stats.enabled).toBe(true);
  });

  it('should handle clearConsent()', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    sessionStorage.setItem('tracker_session_id', 'test');
    sessionStorage.setItem('tracker_context_sent', '1');

    core.clearConsent();

    expect(sessionStorage.getItem('tracker_session_id')).toBeNull();
    expect(sessionStorage.getItem('tracker_context_sent')).toBeNull();
  });

  it('should notify plugins on page change', () => {
    const onPageChange = vi.fn();
    const mockPlugin = {
      name: 'test-plugin',
      init: vi.fn(),
      destroy: vi.fn(),
      onPageChange
    };

    core = new TrackerCore({ apiKey: 'test-key' });
    core.registerPlugin(mockPlugin);
    core.start();

    // Trigger SPA navigation
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(onPageChange).toHaveBeenCalled();
  });

  it('should schedule flush timer on start', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    core.start();

    expect((core as any).timer).not.toBeNull();
  });

  it('should handle network online/offline', () => {
    core = new TrackerCore({ apiKey: 'test-key' });
    core.start();

    window.dispatchEvent(new Event('offline'));
    expect((core as any).isOffline).toBe(true);

    window.dispatchEvent(new Event('online'));
    expect((core as any).isOffline).toBe(false);
  });

  // ── visitorTracking defaults ──────────────────────────────────────
  describe('visitorTracking', () => {
    it('should default to false (no localStorage write)', () => {
      core = new TrackerCore({ apiKey: 'test-key' });
      expect((core as any).visitorTracking).toBe(false);
      expect(localStorage.getItem('tracker_visitor_id')).toBeNull();
    });

    it('should write to localStorage when visitorTracking is true', () => {
      core = new TrackerCore({ apiKey: 'test-key', visitorTracking: true });
      expect((core as any).visitorTracking).toBe(true);
      expect(localStorage.getItem('tracker_visitor_id')).not.toBeNull();
    });
  });

  // ── DNT / GPC support ────────────────────────────────────────────
  describe('DNT / GPC support', () => {
    const originalDoNotTrack = navigator.doNotTrack;

    afterEach(() => {
      Object.defineProperty(navigator, 'doNotTrack', { value: originalDoNotTrack, configurable: true });
      Object.defineProperty(navigator, 'globalPrivacyControl', { value: undefined, configurable: true });
    });

    it('should disable tracking when DNT=1', () => {
      Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
      core = new TrackerCore({ apiKey: 'test-key' });
      expect((core as any).enabled).toBe(false);
    });

    it('should disable tracking when GPC=true', () => {
      Object.defineProperty(navigator, 'doNotTrack', { value: '0', configurable: true });
      Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
      core = new TrackerCore({ apiKey: 'test-key' });
      expect((core as any).enabled).toBe(false);
    });

    it('should ignore DNT/GPC when respectDnt is false', () => {
      Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
      core = new TrackerCore({ apiKey: 'test-key', respectDnt: false });
      expect((core as any).enabled).toBe(true);
    });

    it('should let DNT override stored consent', () => {
      // Store consent=true first
      localStorage.setItem('tracker_consent', JSON.stringify({ consent: true, timestamp: Date.now() }));
      Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });

      core = new TrackerCore({ apiKey: 'test-key' });
      expect((core as any).enabled).toBe(false);
    });

    it('should default respectDnt to true', () => {
      core = new TrackerCore({ apiKey: 'test-key' });
      expect((core as any).respectDnt).toBe(true);
    });
  });
});
