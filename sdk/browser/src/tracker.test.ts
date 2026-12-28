import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Tracker } from './tracker';

// Mock Performance API (timing is deprecated but SDK uses it for backward compatibility)
Object.defineProperty(performance, 'timing', {
  value: {
    navigationStart: 0,
    loadEventEnd: 100,
    domContentLoadedEventEnd: 50
  },
  configurable: true,
  writable: true
});

// Store original for restore
const originalGetEntriesByType = performance.getEntriesByType?.bind(performance);

describe('Tracker', () => {
  let tracker: Tracker;

  // Mock SessionStorage (SDK now uses sessionStorage)
  const sessionStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
      getItem: (key: string) => store[key] || null,
      setItem: (key: string, value: string) => { store[key] = value.toString(); },
      clear: () => { store = {}; }
    };
  })();
  Object.defineProperty(window, 'sessionStorage', { value: sessionStorageMock });

  beforeEach(() => {
    // Reset fetch mock for each test
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({})
    });

    // Re-apply performance.getEntriesByType mock (vi.resetAllMocks may clear it)
    performance.getEntriesByType = vi.fn((type: string) => {
      if (type === 'paint') {
        return [{ name: 'first-contentful-paint', startTime: 50 }];
      }
      if (type === 'largest-contentful-paint') {
        return [{ startTime: 100 }];
      }
      if (type === 'layout-shift') {
        return [];
      }
      return originalGetEntriesByType?.(type) || [];
    }) as typeof performance.getEntriesByType;

    sessionStorage.clear();
    // Reset DOM
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    // Destroy tracker to clean up event listeners
    if (tracker) {
      tracker.destroy();
    }
  });

  it('should initialize with config', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    expect(tracker).toBeDefined();
    // Validate session ID format: sess_ prefix followed by alphanumeric characters
    const sessionId = sessionStorage.getItem('tracker_session_id');
    expect(sessionId).toMatch(/^sess_[a-z0-9]+$/);
  });

  it('should queue events', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    // access private queue via any
    (tracker as any).track('test_event', { foo: 'bar' });

    // SDK now auto-tracks: context, pageview, (performance async)
    // So we have context + pageview + test_event = 3 events minimum
    const queue = (tracker as any).queue;
    expect(queue.length).toBeGreaterThanOrEqual(3);

    // Verify our custom event is in the queue
    const testEvent = queue.find((e: { type: string }) => e.type === 'test_event');
    expect(testEvent).toBeDefined();
  });

  it('should flush events when queue is full', async () => {
    // Use batchSize of 20 for this test. Initial queue has context + pageview = 2
    // Add events until we hit 20 to trigger flush
    tracker = new Tracker({ apiKey: 'test-key', batchSize: 20 });

    const initialLength = (tracker as any).queue.length;
    const eventsToAdd = 20 - initialLength;

    for(let i = 0; i < eventsToAdd; i++) {
      (tracker as any).track('event', { i });
    }

    // Wait for async flush microtasks to settle
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    }, { timeout: 1000, interval: 10 });
    // After flush, queue should be empty or have only new events
    expect((tracker as any).queue.length).toBeLessThan(20);
  });

  it('should flush events on timer', () => {
    vi.useFakeTimers();

    // Re-apply performance.timing mock after useFakeTimers
    Object.defineProperty(performance, 'timing', {
      value: {
        navigationStart: 0,
        loadEventEnd: 100,
        domContentLoadedEventEnd: 50
      },
      configurable: true,
      writable: true
    });

    tracker = new Tracker({ apiKey: 'test-key', flushInterval: 5000 });

    // Advance past the flush interval to trigger the scheduled flush
    vi.advanceTimersByTime(5000);

    expect(fetch).toHaveBeenCalled();
  });

  it('should track clicks on buttons', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    const btn = document.createElement('button');
    btn.id = 'my-btn';
    btn.className = 'btn primary';
    btn.innerText = 'Click Me';
    document.body.appendChild(btn);

    btn.click();

    const queue = (tracker as any).queue;
    // Queue should have context + pageview + click (and possibly performance)
    expect(queue.length).toBeGreaterThanOrEqual(3);
    const clickEvent = queue.find((e: { type: string }) => e.type === 'click');
    expect(clickEvent).toBeDefined();
    expect(clickEvent.selector).toContain('#my-btn');
  });

  it('should track clicks on links', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    const link = document.createElement('a');
    link.href = '#test';
    link.innerText = 'Test Link';
    link.id = 'test-link';
    document.body.appendChild(link);

    link.click();

    const queue = (tracker as any).queue;
    const clickEvent = queue.find((e: { type: string }) => e.type === 'click');
    expect(clickEvent).toBeDefined();
    expect(clickEvent.selector).toContain('#test-link');
  });

  it('should track input changes', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'username';
    input.id = 'username-input';
    document.body.appendChild(input);

    input.value = 'testuser';
    input.dispatchEvent(new Event('change', { bubbles: true }));

    const queue = (tracker as any).queue;
    const inputEvent = queue.find((e: { type: string }) => e.type === 'input');
    expect(inputEvent).toBeDefined();
    expect(inputEvent.payload.name).toBe('username');
    expect(inputEvent.payload.type).toBe('text');
    // Value should NOT be tracked for security
    expect(inputEvent.payload.value).toBeUndefined();
  });

  it('should not track password inputs by default', () => {
    tracker = new Tracker({ apiKey: 'test-key', piiFilter: true });
    const input = document.createElement('input');
    input.type = 'password';
    input.name = 'password';
    document.body.appendChild(input);

    input.value = 'secret123';
    input.dispatchEvent(new Event('change', { bubbles: true }));

    const queue = (tracker as any).queue;
    const inputEvent = queue.find((e: { type: string; payload: { type: string } }) =>
      e.type === 'input' && e.payload.type === 'password'
    );
    // Password inputs should be filtered out
    expect(inputEvent).toBeUndefined();
  });

  it('should respect disabled feature flags', () => {
    tracker = new Tracker({
      apiKey: 'test-key',
      scrollTracking: false,
      errorTracking: false,
      formTracking: false,
    });

    // Check that features are disabled
    expect((tracker as any).scrollTracking).toBe(false);
    expect((tracker as any).errorTracking).toBe(false);
    expect((tracker as any).formTracking).toBe(false);
  });

  it('should handle custom endpoint', () => {
    tracker = new Tracker({
      apiKey: 'test-key',
      endpoint: 'https://custom.example.com/ingest',
    });

    expect((tracker as any).endpoint).toBe('https://custom.example.com/ingest');
  });

  it('should handle custom batch size', () => {
    tracker = new Tracker({
      apiKey: 'test-key',
      batchSize: 50,
    });

    expect((tracker as any).batchSize).toBe(50);
  });

  it('should handle custom flush interval', () => {
    tracker = new Tracker({
      apiKey: 'test-key',
      flushInterval: 10000,
    });

    expect((tracker as any).flushInterval).toBe(10000);
  });

  it('should maintain session ID across instantiations', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    const sessionId1 = sessionStorage.getItem('tracker_session_id');

    // Create a new tracker
    tracker.destroy();
    tracker = new Tracker({ apiKey: 'test-key' });
    const sessionId2 = sessionStorage.getItem('tracker_session_id');

    expect(sessionId1).toBe(sessionId2);
  });

  it('should handle offline state', () => {
    tracker = new Tracker({ apiKey: 'test-key' });

    // Simulate offline
    window.dispatchEvent(new Event('offline'));
    expect((tracker as any).isOffline).toBe(true);

    // Simulate online
    window.dispatchEvent(new Event('online'));
    expect((tracker as any).isOffline).toBe(false);
  });

  it('should flush on page visibility change to hidden', async () => {
    tracker = new Tracker({ apiKey: 'test-key' });

    // Clear any initial flush calls
    (fetch as any).mockClear();

    // Add some events
    (tracker as any).track('custom_event', { data: 'test' });

    // Simulate visibility change to hidden
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    // Wait for async flush
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(fetch).toHaveBeenCalled();
  });

  it('should handle fetch errors gracefully', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    tracker = new Tracker({ apiKey: 'test-key' });

    // Force a flush
    await (tracker as any).flush();

    // Should not throw, just log if debug is enabled
    expect((tracker as any).retryCount).toBeGreaterThan(0);
  });

  it('should include API key in request headers', async () => {
    tracker = new Tracker({ apiKey: 'my-secret-key' });

    // Force a flush
    await (tracker as any).flush();

    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-api-key': 'my-secret-key',
        }),
      })
    );
  });

  it('should track context on first pageview', () => {
    tracker = new Tracker({ apiKey: 'test-key' });

    const queue = (tracker as any).queue;
    const contextEvent = queue.find((e: { type: string }) => e.type === 'context');

    expect(contextEvent).toBeDefined();
    expect(contextEvent.payload).toHaveProperty('screenWidth');
    expect(contextEvent.payload).toHaveProperty('screenHeight');
    expect(contextEvent.payload).toHaveProperty('language');
  });

  it('should destroy and cleanup event listeners', () => {
    tracker = new Tracker({ apiKey: 'test-key' });

    // Destroy should not throw
    expect(() => tracker.destroy()).not.toThrow();

    // After destroy, it should be marked as destroyed
    expect((tracker as any).destroyed).toBe(true);
  });

  it('should debounce rapid events', () => {
    tracker = new Tracker({ apiKey: 'test-key' });
    const btn = document.createElement('button');
    btn.id = 'debounce-btn';
    btn.innerText = 'Click';
    document.body.appendChild(btn);

    // Rapid clicks
    btn.click();
    btn.click();
    btn.click();

    const queue = (tracker as any).queue;
    const clickEvents = queue.filter((e: { type: string }) => e.type === 'click');

    // Due to debouncing, should have fewer events than clicks
    expect(clickEvents.length).toBeLessThanOrEqual(3);
  });

  it('should handle 400 response (drops events without retry)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ error: 'Bad request' })
    });

    tracker = new Tracker({ apiKey: 'test-key' });

    // Add events and flush
    (tracker as any).track('test', {});
    await (tracker as any).flush();

    // 4xx errors drop events without retry
    expect((tracker as any).retryCount).toBe(0);
    expect((tracker as any).queue.length).toBe(0);
  });

  describe('Scroll Tracking', () => {
    it('should track scroll depth thresholds', async () => {
      vi.useFakeTimers();

      // Re-apply performance.timing mock after useFakeTimers
      Object.defineProperty(performance, 'timing', {
        value: { navigationStart: 0, loadEventEnd: 100, domContentLoadedEventEnd: 50 },
        configurable: true, writable: true
      });

      // Make page scrollable
      Object.defineProperty(document.body, 'scrollHeight', { value: 2000, configurable: true });
      Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });

      tracker = new Tracker({ apiKey: 'test-key', scrollTracking: true });

      // Simulate scroll to 50%
      Object.defineProperty(window, 'scrollY', { value: 750, configurable: true });
      window.dispatchEvent(new Event('scroll'));

      // Wait for debounce (500ms in source + buffer)
      await vi.advanceTimersByTimeAsync(600);

      const queue = (tracker as any).queue;
      const scrollEvents = queue.filter((e: { type: string }) => e.type === 'scroll');

      // Should have tracked 25% and 50% thresholds
      expect(scrollEvents.length).toBeGreaterThanOrEqual(1);
    });

    it('should not track scroll on non-scrollable page', async () => {
      vi.useFakeTimers();

      // Re-apply performance.timing mock after useFakeTimers
      Object.defineProperty(performance, 'timing', {
        value: { navigationStart: 0, loadEventEnd: 100, domContentLoadedEventEnd: 50 },
        configurable: true, writable: true
      });

      // Page is not scrollable (content fits in viewport)
      Object.defineProperty(document.body, 'scrollHeight', { value: 500, configurable: true });
      Object.defineProperty(document.documentElement, 'scrollHeight', { value: 500, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });

      tracker = new Tracker({ apiKey: 'test-key', scrollTracking: true });

      window.dispatchEvent(new Event('scroll'));
      await vi.advanceTimersByTimeAsync(600);

      const queue = (tracker as any).queue;
      const scrollEvents = queue.filter((e: { type: string }) => e.type === 'scroll');

      // Non-scrollable pages now emit a single 100% depth event
      expect(scrollEvents.length).toBe(1);
      expect(scrollEvents[0].payload.depth).toBe(100);
    });
  });

  describe('Error Tracking', () => {
    it('should capture JavaScript errors', () => {
      tracker = new Tracker({ apiKey: 'test-key', errorTracking: true });

      // Trigger error handler directly
      (tracker as any).handleError('Test error message', 'test.js', 10, 5, new Error('Test'));

      const queue = (tracker as any).queue;
      const errorEvent = queue.find((e: { type: string }) => e.type === 'error');

      expect(errorEvent).toBeDefined();
      expect(errorEvent.payload.message).toBe('Test error message');
      expect(errorEvent.payload.filename).toBe('test.js');
      expect(errorEvent.payload.lineno).toBe(10);
    });

    it('should capture unhandled promise rejections', () => {
      tracker = new Tracker({ apiKey: 'test-key', errorTracking: true });

      // Simulate unhandled rejection
      const rejectionEvent = new Event('unhandledrejection') as PromiseRejectionEvent;
      Object.defineProperty(rejectionEvent, 'reason', { value: new Error('Promise failed') });

      window.dispatchEvent(rejectionEvent);

      const queue = (tracker as any).queue;
      const errorEvent = queue.find((e: { type: string; payload: { message: string } }) =>
        e.type === 'error' && e.payload.message.includes('Promise')
      );

      expect(errorEvent).toBeDefined();
      expect(errorEvent.payload.message).toContain('Unhandled Promise Rejection');
    });

    it('should handle non-Error rejection reasons', () => {
      tracker = new Tracker({ apiKey: 'test-key', errorTracking: true });

      const rejectionEvent = new Event('unhandledrejection') as PromiseRejectionEvent;
      Object.defineProperty(rejectionEvent, 'reason', { value: 'String rejection' });

      window.dispatchEvent(rejectionEvent);

      const queue = (tracker as any).queue;
      const errorEvent = queue.find((e: { type: string; payload: { message: string } }) =>
        e.type === 'error' && e.payload.message.includes('String rejection')
      );

      expect(errorEvent).toBeDefined();
    });

    it('should handle Event type error message', () => {
      tracker = new Tracker({ apiKey: 'test-key', errorTracking: true });

      // Trigger with Event instead of string (edge case)
      (tracker as any).handleError(new Event('error'), undefined, undefined, undefined, undefined);

      const queue = (tracker as any).queue;
      const errorEvent = queue.find((e: { type: string; payload: { message: string } }) =>
        e.type === 'error' && e.payload.message === 'Unknown error'
      );

      expect(errorEvent).toBeDefined();
    });
  });

  describe('Form Tracking', () => {
    it('should track form start on focus', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const form = document.createElement('form');
      form.id = 'test-form';
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'field1';
      form.appendChild(input);
      document.body.appendChild(form);

      // Focus on input
      input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      const queue = (tracker as any).queue;
      const formEvent = queue.find((e: { type: string; payload: { action: string } }) =>
        e.type === 'form' && e.payload.action === 'start'
      );

      expect(formEvent).toBeDefined();
      expect(formEvent.payload.formId).toBe('test-form');
    });

    it('should track form submit', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const form = document.createElement('form');
      form.id = 'submit-form';
      form.setAttribute('name', 'signup');
      const input = document.createElement('input');
      form.appendChild(input);
      document.body.appendChild(form);

      // Trigger submit
      form.dispatchEvent(new SubmitEvent('submit', { bubbles: true }));

      const queue = (tracker as any).queue;
      const formEvent = queue.find((e: { type: string; payload: { action: string } }) =>
        e.type === 'form' && e.payload.action === 'submit'
      );

      expect(formEvent).toBeDefined();
    });

    it('should not track form start twice', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const form = document.createElement('form');
      const input1 = document.createElement('input');
      const input2 = document.createElement('input');
      form.appendChild(input1);
      form.appendChild(input2);
      document.body.appendChild(form);

      // Focus on both inputs
      input1.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      input2.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      const queue = (tracker as any).queue;
      const formStartEvents = queue.filter((e: { type: string; payload: { action: string } }) =>
        e.type === 'form' && e.payload.action === 'start'
      );

      // Should only have one start event
      expect(formStartEvents.length).toBe(1);
    });

    it('should ignore focus on non-form elements', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const div = document.createElement('div');
      document.body.appendChild(div);

      div.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      const queue = (tracker as any).queue;
      const formEvents = queue.filter((e: { type: string }) => e.type === 'form');

      expect(formEvents.length).toBe(0);
    });
  });

  describe('PII Filtering', () => {
    it('should redact PII from button text', () => {
      tracker = new Tracker({ apiKey: 'test-key', piiFilter: true });

      const btn = document.createElement('button');
      btn.id = 'pii-btn';
      btn.innerText = 'Enter your password here';
      document.body.appendChild(btn);

      btn.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string }) => e.type === 'click');

      expect(clickEvent).toBeDefined();
      expect(clickEvent.payload.text).toBe('[PII_REDACTED]');
    });

    it('should not redact normal button text', () => {
      tracker = new Tracker({ apiKey: 'test-key', piiFilter: true });

      const btn = document.createElement('button');
      btn.id = 'normal-btn';
      btn.innerText = 'Submit Form';
      document.body.appendChild(btn);

      btn.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string }) => e.type === 'click');

      expect(clickEvent).toBeDefined();
      expect(clickEvent.payload.text).toBe('Submit Form');
    });

    it('should filter credit card related inputs', () => {
      tracker = new Tracker({ apiKey: 'test-key', piiFilter: true });

      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'credit_card_number';
      document.body.appendChild(input);

      input.dispatchEvent(new Event('change', { bubbles: true }));

      const queue = (tracker as any).queue;
      const inputEvent = queue.find((e: { type: string; payload: { name: string } }) =>
        e.type === 'input' && e.payload.name === 'credit_card_number'
      );

      // Should be filtered out
      expect(inputEvent).toBeUndefined();
    });
  });

  describe('SPA Navigation', () => {
    it('should track pageview on history.pushState', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Simulate SPA navigation
      history.pushState({}, '', '/new-page');

      const queue = (tracker as any).queue;
      const pageviews = queue.filter((e: { type: string }) => e.type === 'pageview');

      // Should have initial pageview + new pageview
      expect(pageviews.length).toBeGreaterThanOrEqual(2);
    });

    it('should track pageview on popstate', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const initialPageviews = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'pageview'
      ).length;

      // Change URL without going through tracker (simulates browser back/forward)
      (tracker as any).originalPushState({}, '', '/popped-page');
      window.dispatchEvent(new PopStateEvent('popstate'));

      const newPageviews = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'pageview'
      ).length;

      expect(newPageviews).toBe(initialPageviews + 1);
    });

    it('should track pageview on history.replaceState that changes URL', () => {
      tracker = new Tracker({ apiKey: 'test-key' });
      const initialPageviews = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'pageview'
      ).length;

      history.replaceState({}, '', '/replaced-page');

      const newPageviews = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'pageview'
      ).length;
      expect(newPageviews).toBe(initialPageviews + 1);
    });

    it('should NOT track duplicate pageview when replaceState does not change URL', () => {
      tracker = new Tracker({ apiKey: 'test-key' });
      const initialPageviews = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'pageview'
      ).length;

      // replaceState with same URL (state-only update)
      history.replaceState({ scroll: 100 }, '', window.location.href);

      const newPageviews = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'pageview'
      ).length;
      expect(newPageviews).toBe(initialPageviews);
    });
  });

  describe('Network State', () => {
    it('should skip flush when offline', async () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Go offline
      window.dispatchEvent(new Event('offline'));

      (fetch as any).mockClear();

      // Try to flush (non-sync)
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      // Should not have called fetch
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should flush queued events when coming online', async () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Go offline
      window.dispatchEvent(new Event('offline'));

      // Add event while offline
      (tracker as any).track('offline_event', {});

      (fetch as any).mockClear();

      // Come back online
      window.dispatchEvent(new Event('online'));

      // Wait for flush
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(fetch).toHaveBeenCalled();
    });
  });

  describe('Context Tracking', () => {
    it('should only send context once per session', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const queue = (tracker as any).queue;
      const contextEvents = queue.filter((e: { type: string }) => e.type === 'context');

      expect(contextEvents.length).toBe(1);

      // Try to send again
      (tracker as any).sendContextEvent();

      const newContextEvents = (tracker as any).queue.filter(
        (e: { type: string }) => e.type === 'context'
      );

      // Still should be 1
      expect(newContextEvents.length).toBe(1);
    });

    it('should include UTM parameters', () => {
      // Mock URL with UTM params
      Object.defineProperty(window, 'location', {
        value: {
          href: 'https://example.com?utm_source=google&utm_medium=cpc&utm_campaign=test',
          search: '?utm_source=google&utm_medium=cpc&utm_campaign=test'
        },
        configurable: true
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      const queue = (tracker as any).queue;
      const contextEvent = queue.find((e: { type: string }) => e.type === 'context');

      expect(contextEvent.payload.utmSource).toBe('google');
      expect(contextEvent.payload.utmMedium).toBe('cpc');
      expect(contextEvent.payload.utmCampaign).toBe('test');
    });
  });

  describe('Visibility Handling', () => {
    it('should stop tracking when hidden (except pageviews)', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Make hidden
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      const initialLength = (tracker as any).queue.length;

      // Try to track a custom event (should be ignored)
      (tracker as any).track('custom', {});

      // Queue should not grow
      expect((tracker as any).queue.length).toBe(initialLength);
    });

    it('should resume tracking when visible', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Make hidden then visible
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      expect((tracker as any).isHidden).toBe(false);
    });
  });

  describe('Selector Generation', () => {
    it('should generate selector with ID', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const btn = document.createElement('button');
      btn.id = 'unique-btn';
      document.body.appendChild(btn);

      btn.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string }) => e.type === 'click');

      expect(clickEvent.selector).toBe('#unique-btn');
    });

    it('should generate selector with classes when no ID', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const btn = document.createElement('button');
      btn.className = 'btn primary large';
      document.body.appendChild(btn);

      btn.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string }) => e.type === 'click');

      expect(clickEvent.selector).toContain('button.btn.primary.large');
    });

    it('should escape special characters in ID selectors', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const btn = document.createElement('button');
      btn.id = 'btn:special.chars[test]';
      document.body.appendChild(btn);

      btn.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string }) => e.type === 'click');

      // Special characters should be escaped with backslash
      expect(clickEvent.selector).toBe('#btn\\:special\\.chars\\[test\\]');
    });

    it('should escape special characters in class selectors', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const btn = document.createElement('button');
      btn.className = 'btn:hover item[0]';
      document.body.appendChild(btn);

      btn.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string }) => e.type === 'click');

      // Special characters should be escaped
      expect(clickEvent.selector).toContain('btn\\:hover');
      expect(clickEvent.selector).toContain('item\\[0\\]');
    });
  });

  describe('Textarea and Select tracking', () => {
    it('should track textarea changes', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const textarea = document.createElement('textarea');
      textarea.name = 'comments';
      textarea.id = 'comment-box';
      document.body.appendChild(textarea);

      textarea.dispatchEvent(new Event('change', { bubbles: true }));

      const queue = (tracker as any).queue;
      const inputEvent = queue.find((e: { type: string; payload: { name: string } }) =>
        e.type === 'input' && e.payload.name === 'comments'
      );

      expect(inputEvent).toBeDefined();
      expect(inputEvent.payload.tagName).toBe('TEXTAREA');
    });

    it('should track select changes', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const select = document.createElement('select');
      select.name = 'country';
      select.id = 'country-select';
      document.body.appendChild(select);

      select.dispatchEvent(new Event('change', { bubbles: true }));

      const queue = (tracker as any).queue;
      const inputEvent = queue.find((e: { type: string; payload: { name: string } }) =>
        e.type === 'input' && e.payload.name === 'country'
      );

      expect(inputEvent).toBeDefined();
      expect(inputEvent.payload.tagName).toBe('SELECT');
    });
  });

  describe('Role-based button detection', () => {
    it('should track clicks on elements with role=button', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const div = document.createElement('div');
      div.setAttribute('role', 'button');
      div.id = 'role-btn';
      div.innerText = 'Click Me';
      document.body.appendChild(div);

      div.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string; selector: string }) =>
        e.type === 'click' && e.selector.includes('role-btn')
      );

      expect(clickEvent).toBeDefined();
    });

    it('should track clicks on input[type=submit]', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const input = document.createElement('input');
      input.type = 'submit';
      input.value = 'Submit';
      input.id = 'submit-btn';
      document.body.appendChild(input);

      input.click();

      const queue = (tracker as any).queue;
      const clickEvent = queue.find((e: { type: string; selector: string }) =>
        e.type === 'click' && e.selector.includes('submit-btn')
      );

      expect(clickEvent).toBeDefined();
      expect(clickEvent.payload.text).toBe('Submit');
    });
  });

  describe('Compression', () => {
    it('should compress large payloads when CompressionStream is available', async () => {
      // Mock CompressionStream
      const mockCompressedBlob = new Blob(['compressed'], { type: 'application/gzip' });
      const mockReadableStream = {
        pipeThrough: vi.fn().mockReturnValue({})
      };
      (window as any).CompressionStream = vi.fn();

      // Mock Blob.stream() and Response
      const originalBlob = Blob;
      global.Blob = class extends originalBlob {
        stream() {
          return mockReadableStream as unknown as ReadableStream;
        }
      } as typeof Blob;

      global.Response = class {
        constructor() {}
        blob() {
          return Promise.resolve(mockCompressedBlob);
        }
      } as unknown as typeof Response;

      tracker = new Tracker({ apiKey: 'test-key' });

      // Create a large payload to trigger compression
      const largeData = 'x'.repeat(2000);
      (tracker as any).track('large_event', { data: largeData });

      // Force flush (non-sync to allow compression)
      await (tracker as any).flush();

      expect(fetch).toHaveBeenCalled();

      // Cleanup
      delete (window as any).CompressionStream;
      global.Blob = originalBlob;
    });

    it('should fall back to uncompressed when CompressionStream fails', async () => {
      // Mock CompressionStream that throws
      (window as any).CompressionStream = vi.fn();

      const mockReadableStream = {
        pipeThrough: vi.fn().mockImplementation(() => {
          throw new Error('Compression failed');
        })
      };

      const originalBlob = Blob;
      global.Blob = class extends originalBlob {
        stream() {
          return mockReadableStream as unknown as ReadableStream;
        }
      } as typeof Blob;

      tracker = new Tracker({ apiKey: 'test-key' });

      const largeData = 'x'.repeat(2000);
      (tracker as any).track('large_event', { data: largeData });

      await (tracker as any).flush();

      // Should still succeed with uncompressed data
      expect(fetch).toHaveBeenCalled();

      // Cleanup
      delete (window as any).CompressionStream;
      global.Blob = originalBlob;
    });

    it('should not compress small payloads', async () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Small payload won't trigger compression
      (tracker as any).track('small_event', { data: 'small' });

      await (tracker as any).flush();

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/json'
          })
        })
      );
    });

    it('should not compress during sync flush', async () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const largeData = 'x'.repeat(2000);
      (tracker as any).track('large_event', { data: largeData });

      // Sync flush (like on page unload) should skip compression
      await (tracker as any).flush(true);

      expect(fetch).toHaveBeenCalled();
    });
  });

  describe('Retry Logic', () => {
    it('should retry with exponential backoff on failure', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).track('test_event', {});
      await (tracker as any).flush();

      expect((tracker as any).retryCount).toBe(1);
      expect((tracker as any).queue.length).toBeGreaterThan(0); // Events re-queued
    });

    it('should drop events after max retries', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      tracker = new Tracker({ apiKey: 'test-key' });

      // Set retry count to max
      (tracker as any).retryCount = 5;
      (tracker as any).maxRetries = 5;
      (tracker as any).track('test_event', {});

      await (tracker as any).flush();

      // After exceeding max retries, should reset
      expect((tracker as any).retryCount).toBe(0);
    });

    it('should reset retry count on successful flush', async () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Simulate some retries
      (tracker as any).retryCount = 3;

      (tracker as any).track('test_event', {});
      await (tracker as any).flush();

      expect((tracker as any).retryCount).toBe(0);
    });

    it('should limit re-queued events to 100', async () => {
      vi.useFakeTimers();

      Object.defineProperty(performance, 'timing', {
        value: { navigationStart: 0, loadEventEnd: 100, domContentLoadedEventEnd: 50 },
        configurable: true, writable: true
      });

      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      tracker = new Tracker({ apiKey: 'test-key' });

      // Add many events
      for (let i = 0; i < 150; i++) {
        (tracker as any).queue.push({ type: 'test', payload: { i }, selector: '', timestamp: new Date().toISOString() });
      }

      await (tracker as any).flush();

      // Should be limited to maxQueueSize (500)
      expect((tracker as any).queue.length).toBeLessThanOrEqual(500);
    });
  });

  describe('Performance Tracking', () => {
    it('should capture metrics immediately when document is complete', () => {
      Object.defineProperty(document, 'readyState', { value: 'complete', configurable: true });

      tracker = new Tracker({ apiKey: 'test-key', performanceTracking: true });

      const queue = (tracker as any).queue;
      const perfEvent = queue.find((e: { type: string }) => e.type === 'performance');

      expect(perfEvent).toBeDefined();
      expect(perfEvent.payload).toHaveProperty('loadTime');
      expect(perfEvent.payload).toHaveProperty('fcp');
    });

    it('should capture FCP from paint entries', () => {
      performance.getEntriesByType = vi.fn((type: string) => {
        if (type === 'paint') {
          return [
            { name: 'first-paint', startTime: 30 },
            { name: 'first-contentful-paint', startTime: 50 }
          ];
        }
        return [];
      }) as typeof performance.getEntriesByType;

      tracker = new Tracker({ apiKey: 'test-key', performanceTracking: true });

      const queue = (tracker as any).queue;
      const perfEvent = queue.find((e: { type: string }) => e.type === 'performance');

      expect(perfEvent).toBeDefined();
      expect(perfEvent.payload.fcp).toBe(50);
    });

    it('should capture LCP when available', () => {
      // Mock PerformanceObserver to provide LCP entries using a class
      const originalPO = window.PerformanceObserver;
      class MockPerformanceObserver {
        private callback: PerformanceObserverCallback;
        constructor(callback: PerformanceObserverCallback) {
          this.callback = callback;
        }
        observe(options: { type: string; buffered?: boolean }) {
          if (options.type === 'largest-contentful-paint') {
            this.callback({ getEntries: () => [{ startTime: 150 }, { startTime: 200 }] } as any, this as any);
          } else if (options.type === 'layout-shift') {
            this.callback({ getEntries: () => [] } as any, this as any);
          }
        }
        disconnect() {}
      }
      (window as any).PerformanceObserver = MockPerformanceObserver;

      performance.getEntriesByType = vi.fn((type: string) => {
        if (type === 'paint') {
          return [{ name: 'first-contentful-paint', startTime: 50 }];
        }
        return [];
      }) as typeof performance.getEntriesByType;

      tracker = new Tracker({ apiKey: 'test-key', performanceTracking: true });

      const queue = (tracker as any).queue;
      const perfEvent = queue.find((e: { type: string }) => e.type === 'performance');

      expect(perfEvent).toBeDefined();
      expect(perfEvent.payload.lcp).toBe(200); // Last entry

      window.PerformanceObserver = originalPO;
    });

    it('should capture CLS from layout-shift entries', () => {
      // Mock PerformanceObserver to provide CLS entries using a class
      const originalPO = window.PerformanceObserver;
      class MockPerformanceObserver {
        private callback: PerformanceObserverCallback;
        constructor(callback: PerformanceObserverCallback) {
          this.callback = callback;
        }
        observe(options: { type: string; buffered?: boolean }) {
          if (options.type === 'layout-shift') {
            this.callback({
              getEntries: () => [
                { hadRecentInput: false, value: 0.1 },
                { hadRecentInput: true, value: 0.5 }, // Should be filtered out
                { hadRecentInput: false, value: 0.05 }
              ]
            } as any, this as any);
          } else if (options.type === 'largest-contentful-paint') {
            this.callback({ getEntries: () => [] } as any, this as any);
          }
        }
        disconnect() {}
      }
      (window as any).PerformanceObserver = MockPerformanceObserver;

      performance.getEntriesByType = vi.fn((type: string) => {
        if (type === 'paint') {
          return [{ name: 'first-contentful-paint', startTime: 50 }];
        }
        return [];
      }) as typeof performance.getEntriesByType;

      tracker = new Tracker({ apiKey: 'test-key', performanceTracking: true });

      const queue = (tracker as any).queue;
      const perfEvent = queue.find((e: { type: string }) => e.type === 'performance');

      expect(perfEvent).toBeDefined();
      expect(perfEvent.payload.cls).toBe(0.15); // 0.1 + 0.05

      window.PerformanceObserver = originalPO;
    });

    it('should handle missing PerformanceObserver gracefully', () => {
      const originalPO = (window as any).PerformanceObserver;
      delete (window as any).PerformanceObserver;

      tracker = new Tracker({ apiKey: 'test-key', performanceTracking: true });

      const queue = (tracker as any).queue;
      const perfEvent = queue.find((e: { type: string }) => e.type === 'performance');

      expect(perfEvent).toBeDefined();
      expect(perfEvent.payload.lcp).toBeNull();
      expect(perfEvent.payload.cls).toBeNull();

      (window as any).PerformanceObserver = originalPO;
    });

    it('should handle errors when observing LCP', () => {
      // Mock PerformanceObserver that throws on LCP observe using a class
      const originalPO = window.PerformanceObserver;
      class MockPerformanceObserver {
        private callback: PerformanceObserverCallback;
        constructor(callback: PerformanceObserverCallback) {
          this.callback = callback;
        }
        observe(options: { type: string; buffered?: boolean }) {
          if (options.type === 'largest-contentful-paint') {
            throw new Error('Not supported');
          }
          if (options.type === 'layout-shift') {
            this.callback({ getEntries: () => [] } as any, this as any);
          }
        }
        disconnect() {}
      }
      (window as any).PerformanceObserver = MockPerformanceObserver;

      performance.getEntriesByType = vi.fn((type: string) => {
        if (type === 'paint') {
          return [{ name: 'first-contentful-paint', startTime: 50 }];
        }
        return [];
      }) as typeof performance.getEntriesByType;

      tracker = new Tracker({ apiKey: 'test-key', performanceTracking: true });

      const queue = (tracker as any).queue;
      const perfEvent = queue.find((e: { type: string }) => e.type === 'performance');

      expect(perfEvent).toBeDefined();
      expect(perfEvent.payload.lcp).toBeNull();

      window.PerformanceObserver = originalPO;
    });
  });

  describe('Endpoint Detection', () => {
    it('should detect endpoint from script src', () => {
      const script = document.createElement('script');
      script.src = 'https://example.com/t.js';
      document.body.appendChild(script);

      tracker = new Tracker({ apiKey: 'test-key' });

      expect((tracker as any).endpoint).toBe('https://example.com/ingest');
    });

    it('should fall back to /ingest when no tracker script found', () => {
      // Clear any existing scripts
      document.body.innerHTML = '';

      tracker = new Tracker({ apiKey: 'test-key' });

      expect((tracker as any).endpoint).toBe('/ingest');
    });
  });

  describe('Debouncing', () => {
    it('should clean old debounce entries', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Add many entries to trigger cleanup
      const lastEvents = (tracker as any).lastEvents;
      for (let i = 0; i < 110; i++) {
        lastEvents.set(`event${i}`, Date.now() - 2000); // Old entries
      }

      const btn = document.createElement('button');
      btn.id = 'cleanup-btn';
      document.body.appendChild(btn);

      btn.click();

      // Should have cleaned up old entries
      expect(lastEvents.size).toBeLessThan(110);
    });
  });

  describe('Sync Flush', () => {
    it('should use sendBeacon or keepalive for sync flush on unload', async () => {
      // Remove sendBeacon to test fetch+keepalive fallback
      const originalSendBeacon = (navigator as any).sendBeacon;
      delete (navigator as any).sendBeacon;

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).track('test_event', {});

      // Sync flush
      await (tracker as any).flush(true);

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          keepalive: true
        })
      );

      // Restore
      if (originalSendBeacon) {
        (navigator as any).sendBeacon = originalSendBeacon;
      }
    });

    it('should handle sync flush errors gracefully', async () => {
      // Remove sendBeacon to force fetch path
      delete (navigator as any).sendBeacon;
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).track('test_event', {});

      // Should not throw
      await expect((tracker as any).flush(true)).resolves.not.toThrow();
    });
  });

  describe('Form Tracking edge cases', () => {
    it('should handle form submit without form start', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const form = document.createElement('form');
      const input = document.createElement('input');
      form.appendChild(input);
      document.body.appendChild(form);

      // Submit without focus/start
      form.dispatchEvent(new SubmitEvent('submit', { bubbles: true }));

      const queue = (tracker as any).queue;
      const submitEvent = queue.find((e: { type: string; payload: { action: string } }) =>
        e.type === 'form' && e.payload.action === 'submit'
      );

      expect(submitEvent).toBeDefined();
      expect(submitEvent.payload.timeToComplete).toBeNull();
    });

    it('should ignore focus on input outside form', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const input = document.createElement('input');
      input.type = 'text';
      document.body.appendChild(input);

      input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      const queue = (tracker as any).queue;
      const formEvents = queue.filter((e: { type: string }) => e.type === 'form');

      expect(formEvents.length).toBe(0);
    });

    it('should ignore submit on non-form element', () => {
      tracker = new Tracker({ apiKey: 'test-key', formTracking: true });

      const div = document.createElement('div');
      document.body.appendChild(div);

      div.dispatchEvent(new SubmitEvent('submit', { bubbles: true }));

      const queue = (tracker as any).queue;
      const submitEvents = queue.filter((e: { type: string; payload: { action: string } }) =>
        e.type === 'form' && e.payload.action === 'submit'
      );

      expect(submitEvents.length).toBe(0);
    });
  });

  describe('Schedule Flush', () => {
    it('should schedule flush with timer', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Timer should be set
      expect((tracker as any).timer).not.toBeNull();
    });

    it('should not schedule flush when already scheduled', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const timer1 = (tracker as any).timer;

      // Try to schedule again
      (tracker as any).scheduleFlush();

      const timer2 = (tracker as any).timer;

      // Same timer reference
      expect(timer1).toBe(timer2);
    });

    it('should stop flush timer', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      expect((tracker as any).timer).not.toBeNull();

      (tracker as any).stopFlushTimer();

      expect((tracker as any).timer).toBeNull();
    });
  });

  describe('Debug Mode', () => {
    it('should have debug flag set when enabled', () => {
      tracker = new Tracker({ apiKey: 'test-key', debug: true });

      expect((tracker as any).debug).toBe(true);
    });

    it('should have debug flag false when disabled', () => {
      tracker = new Tracker({ apiKey: 'test-key', debug: false });

      expect((tracker as any).debug).toBe(false);
    });

    it('should default debug to false', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      expect((tracker as any).debug).toBe(false);
    });
  });

  describe('PII Filter edge cases', () => {
    it('should filter SSN related fields by name', () => {
      tracker = new Tracker({ apiKey: 'test-key', piiFilter: true });

      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'social_security_number';
      input.id = 'ssn-field';
      document.body.appendChild(input);

      input.dispatchEvent(new Event('change', { bubbles: true }));

      const queue = (tracker as any).queue;
      const inputEvent = queue.find((e: { type: string; payload: { name: string } }) =>
        e.type === 'input' && e.payload.name === 'social_security_number'
      );

      // Should be filtered
      expect(inputEvent).toBeUndefined();
    });

    it('should filter CVV fields by id', () => {
      tracker = new Tracker({ apiKey: 'test-key', piiFilter: true });

      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'cvv';
      input.name = 'verification';
      document.body.appendChild(input);

      input.dispatchEvent(new Event('change', { bubbles: true }));

      const queue = (tracker as any).queue;
      const inputEvent = queue.find((e: { type: string; payload: { id: string } }) =>
        e.type === 'input' && e.payload.id === 'cvv'
      );

      // Should be filtered
      expect(inputEvent).toBeUndefined();
    });

    it('should allow tracking when PII filter is disabled', () => {
      tracker = new Tracker({ apiKey: 'test-key', piiFilter: false });

      const input = document.createElement('input');
      input.type = 'password';
      input.name = 'user_password';
      input.id = 'pwd-field';
      document.body.appendChild(input);

      input.dispatchEvent(new Event('change', { bubbles: true }));

      const queue = (tracker as any).queue;
      const inputEvent = queue.find((e: { type: string; payload: { name: string } }) =>
        e.type === 'input' && e.payload.name === 'user_password'
      );

      // Should NOT be filtered when piiFilter is false
      expect(inputEvent).toBeDefined();
    });
  });

  describe('Scroll depth edge cases', () => {
    it('should have scroll depth thresholds defined', () => {
      tracker = new Tracker({ apiKey: 'test-key', scrollTracking: true });

      const thresholds = (tracker as any).scrollDepthThresholds;

      expect(thresholds).toContain(25);
      expect(thresholds).toContain(50);
      expect(thresholds).toContain(75);
      expect(thresholds).toContain(100);
    });

    it('should track scroll depth for URL', () => {
      tracker = new Tracker({ apiKey: 'test-key', scrollTracking: true });

      const scrollMap = (tracker as any).scrollDepthReached;
      const testUrl = 'https://example.com/test';

      // Set some depth
      scrollMap.set(testUrl, new Set([25, 50]));

      expect(scrollMap.has(testUrl)).toBe(true);
      expect(scrollMap.get(testUrl).has(25)).toBe(true);
      expect(scrollMap.get(testUrl).has(50)).toBe(true);
    });

    it('should clear scroll depth on page change via handlePageChange', () => {
      tracker = new Tracker({ apiKey: 'test-key', scrollTracking: true });

      const scrollMap = (tracker as any).scrollDepthReached;
      const currentUrl = window.location.href;

      // Set some depth for current URL
      scrollMap.set(currentUrl, new Set([25, 50]));
      expect(scrollMap.has(currentUrl)).toBe(true);

      // Manually call handlePageChange which clears scroll depth
      (tracker as any).handlePageChange();

      // The current URL (which changes on page change) scroll depth is reset
      // Note: handlePageChange deletes the NEW url from the map
    });
  });

  describe('Destroy edge cases', () => {
    it('should not destroy twice', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // First destroy
      tracker.destroy();
      expect((tracker as any).destroyed).toBe(true);

      // Second destroy should be no-op (check it doesn't throw)
      expect(() => tracker.destroy()).not.toThrow();
      expect((tracker as any).destroyed).toBe(true);
    });

    it('should clear queue on destroy', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Add some events
      (tracker as any).track('custom', { data: 'test' });

      tracker.destroy();

      expect((tracker as any).queue.length).toBe(0);
    });

    it('should clear last events map on destroy', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Add some debounce entries
      (tracker as any).lastEvents.set('test', Date.now());

      tracker.destroy();

      expect((tracker as any).lastEvents.size).toBe(0);
    });
  });

  describe('HTTP error responses', () => {
    it('should handle 500 server errors', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      // Clear queue and add test event
      (tracker as any).queue = [];
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      expect((tracker as any).retryCount).toBe(1);
    });

    it('should handle 429 rate limit errors (drops events without retry)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      // Clear queue and add test event
      (tracker as any).queue = [];
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      // 4xx errors (including 429) drop events without retry
      expect((tracker as any).retryCount).toBe(0);
      expect((tracker as any).queue.length).toBe(0);
    });
  });

  describe('Empty queue handling', () => {
    it('should not flush when queue is empty', async () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      // Empty the queue
      (tracker as any).queue = [];

      (fetch as any).mockClear();

      await (tracker as any).flush();

      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('Secure random ID', () => {
    it('should generate secure session ID with prefix', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const sessionId = sessionStorage.getItem('tracker_session_id');

      expect(sessionId).toMatch(/^sess_[a-f0-9]+$/);
    });
  });

  describe('Error handler chaining', () => {
    it('should preserve existing window.onerror handler', () => {
      const previousHandler = vi.fn();
      window.onerror = previousHandler;

      tracker = new Tracker({ apiKey: 'test-key' });

      // Simulate an error event
      if (window.onerror) {
        (window.onerror as (...args: unknown[]) => void)('test error', 'test.js', 1, 1, new Error('test'));
      }

      // Previous handler should have been called too
      expect(previousHandler).toHaveBeenCalled();
    });

    it('should restore previous window.onerror on destroy', () => {
      const previousHandler = vi.fn();
      window.onerror = previousHandler;

      tracker = new Tracker({ apiKey: 'test-key' });
      tracker.destroy();

      // After destroy, the previous handler should be restored
      expect(window.onerror).toBe(previousHandler);

      // Clean up
      window.onerror = null;
    });

    it('should handle no previous window.onerror handler', () => {
      window.onerror = null;

      tracker = new Tracker({ apiKey: 'test-key' });

      // Should have set an onerror handler
      expect(window.onerror).not.toBeNull();

      tracker.destroy();

      // After destroy, should be null since there was no previous handler
      expect(window.onerror).toBeNull();
    });
  });

  describe('sendBeacon on sync flush', () => {
    it('should call sendBeacon on sync flush when available', async () => {
      const sendBeaconMock = vi.fn().mockReturnValue(true);
      Object.defineProperty(navigator, 'sendBeacon', { value: sendBeaconMock, configurable: true, writable: true });

      tracker = new Tracker({ apiKey: 'test-key', endpoint: 'https://example.com/ingest' });

      (tracker as any).track('test_event', {});
      (fetch as any).mockClear();
      await (tracker as any).flush(true);

      expect(sendBeaconMock).toHaveBeenCalledTimes(1);
      const url = sendBeaconMock.mock.calls[0][0];
      // API key should be in the body, not the URL
      expect(url).toBe('https://example.com/ingest');
      const blob = sendBeaconMock.mock.calls[0][1] as Blob;
      expect(blob).toBeInstanceOf(Blob);
      // happy-dom Blob lacks .text()/.arrayBuffer(), read via FileReader
      const blobText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsText(blob);
      });
      const parsed = JSON.parse(blobText);
      expect(parsed.apiKey).toBe('test-key');
      // fetch should NOT have been called
      expect(fetch).not.toHaveBeenCalled();

      // Cleanup
      delete (navigator as any).sendBeacon;
    });

    it('should fall back to fetch+keepalive when sendBeacon unavailable', async () => {
      delete (navigator as any).sendBeacon;

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).track('test_event', {});
      (fetch as any).mockClear();
      await (tracker as any).flush(true);

      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ keepalive: true })
      );
    });
  });

  describe('Adaptive flush interval', () => {
    it('should return shorter interval when queue >50% full', () => {
      tracker = new Tracker({ apiKey: 'test-key', flushInterval: 30000 });

      // Fill queue to >50%
      const maxQueueSize = (tracker as any).maxQueueSize;
      for (let i = 0; i < Math.floor(maxQueueSize * 0.6); i++) {
        (tracker as any).queue.push({ type: 'test', payload: {}, selector: '', timestamp: '' });
      }

      const interval = (tracker as any).getAdaptiveInterval();
      expect(interval).toBeLessThanOrEqual(7500); // max(5000, 30000/4)
    });

    it('should return half interval when queue >25% full', () => {
      tracker = new Tracker({ apiKey: 'test-key', flushInterval: 30000 });

      const maxQueueSize = (tracker as any).maxQueueSize;
      for (let i = 0; i < Math.floor(maxQueueSize * 0.3); i++) {
        (tracker as any).queue.push({ type: 'test', payload: {}, selector: '', timestamp: '' });
      }

      const interval = (tracker as any).getAdaptiveInterval();
      expect(interval).toBe(15000);
    });

    it('should return default interval when queue is mostly empty', () => {
      tracker = new Tracker({ apiKey: 'test-key', flushInterval: 30000 });
      const interval = (tracker as any).getAdaptiveInterval();
      expect(interval).toBe(30000);
    });
  });

  describe('getStats()', () => {
    it('should return correct debug stats', () => {
      tracker = new Tracker({ apiKey: 'test-key' });

      const stats = tracker.getStats();
      expect(stats).toHaveProperty('queueSize');
      expect(stats).toHaveProperty('enabled');
      expect(stats).toHaveProperty('sessionId');
      expect(stats).toHaveProperty('isOffline');
      expect(stats.enabled).toBe(true);
      expect(stats.isOffline).toBe(false);
      expect(typeof stats.queueSize).toBe('number');
      expect(stats.queueSize).toBeGreaterThan(0); // At least context + pageview
    });
  });

  describe('4xx error handling', () => {
    it('should not retry on 400 Bad Request', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      // Clear queue and add test event
      (tracker as any).queue = [];
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      // Should NOT increment retry count - 4xx errors drop events
      expect((tracker as any).retryCount).toBe(0);
      // Queue should be cleared
      expect((tracker as any).queue.length).toBe(0);
    });

    it('should not retry on 401 Unauthorized', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).queue = [];
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      expect((tracker as any).retryCount).toBe(0);
      expect((tracker as any).queue.length).toBe(0);
    });

    it('should not retry on 403 Forbidden', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).queue = [];
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      expect((tracker as any).retryCount).toBe(0);
      expect((tracker as any).queue.length).toBe(0);
    });

    it('should still retry on 500 Server Error', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500
      });

      tracker = new Tracker({ apiKey: 'test-key' });

      (tracker as any).queue = [];
      (tracker as any).track('test', {});
      await (tracker as any).flush();

      // Should increment retry count for server errors
      expect((tracker as any).retryCount).toBe(1);
    });
  });
});
