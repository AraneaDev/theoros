import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Theoros from './main';

describe('the old global name', () => {
  afterEach(() => vi.restoreAllMocks());

  it('offers the same functions and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const old = (window as unknown as { UsageTracker: typeof Theoros }).UsageTracker;

    expect(old.init).toBe(Theoros.init);
    expect((window as unknown as { UsageTracker: typeof Theoros }).UsageTracker.Tracker).toBe(Theoros.Tracker);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('now called Theoros');
  });
});

describe('track()', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('warns when no tracker was started', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    Theoros.track('signup');
    expect(warn.mock.calls[0]?.[0]).toContain('before the tracker started');
  });

  it('uses the tracker that the script tag started', async () => {
    const script = document.createElement('script');
    script.dataset.key = 'project-key';
    script.src = 'https://analytics.example.com/t.js';
    vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
    vi.resetModules();
    const fresh = await import('./main');
    const send = vi.spyOn(fresh.Tracker.prototype, 'track').mockImplementation(() => {});

    fresh.track('signup', { plan: 'pro' });

    expect(send).toHaveBeenCalledWith('signup', { plan: 'pro' });
  });
});
