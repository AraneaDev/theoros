import { afterEach, describe, expect, it, vi } from 'vitest';
import { Theoros, UsageTracker } from '../src/index.js';

describe('the old class name', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is still a Theoros and warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const config = { apiKey: 'key', endpoint: 'https://example.com/api/v1/events' };
    const trackers = [new UsageTracker(config), new UsageTracker(config)];

    expect(trackers[0]).toBeInstanceOf(Theoros);
    expect(warn).toHaveBeenCalledTimes(1);
    await Promise.all(trackers.map((t) => t.close()));
  });
});
