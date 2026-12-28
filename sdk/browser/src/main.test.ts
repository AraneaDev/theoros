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
