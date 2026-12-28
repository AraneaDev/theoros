import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock redis and settings before importing cache
vi.mock('../redis.js', () => ({
  getRedis: () => null,
}));

vi.mock('../settings.js', () => ({
  getSetting: vi.fn((key: string) => {
    if (key === 'cache_enabled') return true;
    if (key === 'cache_max_entries') return 1000;
    return;
  }),
}));

import { QueryCache } from '../cache.js';

describe('Selective Cache Invalidation', () => {
  let cache: QueryCache;

  beforeEach(() => {
    cache = new QueryCache(100);
    vi.useFakeTimers();
  });

  afterEach(() => {
    cache.shutdown();
    vi.useRealTimers();
  });

  it('should only invalidate endpoints affected by scroll events', async () => {
    await cache.set('stats:proj1:engagement:params', 'engagement-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['scroll']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:engagement:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');
  });

  it('should invalidate overview for click events', async () => {
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:engagement:params', 'engagement-data', 60_000);
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['click']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:engagement:params')).toBe('engagement-data');
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');
  });

  it('should invalidate errors endpoint for error events', async () => {
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:engagement:params', 'engagement-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['error']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:errors:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:engagement:params')).toBe('engagement-data');
  });

  it('should invalidate custom-events for custom event types', async () => {
    await cache.set('stats:proj1:custom-events:params', 'custom-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['custom']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:custom-events:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');
  });

  it('should invalidate overview, pages, and flow for pageview events', async () => {
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:pages:params', 'pages-data', 60_000);
    await cache.set('stats:proj1:flow:params', 'flow-data', 60_000);
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['pageview']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:pages:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:flow:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');
  });

  it('should always invalidate overview regardless of event type', async () => {
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['performance']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
  });

  it('should handle multiple event types in a single call', async () => {
    await cache.set('stats:proj1:engagement:params', 'engagement-data', 60_000);
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['scroll', 'error', 'click']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:engagement:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:errors:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
  });

  it('should debounce selective invalidation (10s)', async () => {
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['error']);

    vi.advanceTimersByTime(5_000);
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');

    cache.scheduleSelectiveInvalidation('proj1', ['error']);
    vi.advanceTimersByTime(5_000);
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');

    vi.advanceTimersByTime(5_001);
    await vi.advanceTimersByTimeAsync(0);
    expect(await cache.get('stats:proj1:errors:params')).toBeUndefined();
  });

  it('should not affect other projects', async () => {
    await cache.set('stats:proj1:overview:params', 'proj1-overview', 60_000);
    await cache.set('stats:proj1:errors:params', 'proj1-errors', 60_000);
    await cache.set('stats:proj2:overview:params', 'proj2-overview', 60_000);
    await cache.set('stats:proj2:errors:params', 'proj2-errors', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['error']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:errors:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj2:overview:params')).toBe('proj2-overview');
    expect(await cache.get('stats:proj2:errors:params')).toBe('proj2-errors');
  });

  it('should invalidate performance endpoint for performance events', async () => {
    await cache.set('stats:proj1:performance:params', 'perf-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:engagement:params', 'engagement-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['performance']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:performance:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:engagement:params')).toBe('engagement-data');
  });

  it('should invalidate engagement for form events', async () => {
    await cache.set('stats:proj1:engagement:params', 'engagement-data', 60_000);
    await cache.set('stats:proj1:overview:params', 'overview-data', 60_000);
    await cache.set('stats:proj1:errors:params', 'errors-data', 60_000);

    cache.scheduleSelectiveInvalidation('proj1', ['form']);

    vi.advanceTimersByTime(10_001);
    await vi.advanceTimersByTimeAsync(0);

    expect(await cache.get('stats:proj1:engagement:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:overview:params')).toBeUndefined();
    expect(await cache.get('stats:proj1:errors:params')).toBe('errors-data');
  });
});

describe('Cache Max Entries Cap', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should cap entries at the configured maxEntries', async () => {
    const { getSetting } = await import('../settings.js');
    vi.mocked(getSetting).mockImplementation((key: string) => {
      if (key === 'cache_max_entries') return 5;
      if (key === 'cache_enabled') return true;
      return;
    });
    const smallCache = new QueryCache(5);
    for (let i = 0; i < 10; i++) {
      await smallCache.set(`key-${i}`, `value-${i}`, 60_000);
    }
    const stats = smallCache.getStats();
    expect(stats.size).toBeLessThanOrEqual(5);
    smallCache.shutdown();
    vi.mocked(getSetting).mockImplementation((key: string) => {
      if (key === 'cache_enabled') return true;
      if (key === 'cache_max_entries') return 1000;
      return;
    });
  });

  it('should evict oldest entries when at capacity', async () => {
    const { getSetting } = await import('../settings.js');
    vi.mocked(getSetting).mockImplementation((key: string) => {
      if (key === 'cache_max_entries') return 3;
      if (key === 'cache_enabled') return true;
      return;
    });
    const smallCache = new QueryCache(3);
    await smallCache.set('a', 'first', 60_000);
    await smallCache.set('b', 'second', 60_000);
    await smallCache.set('c', 'third', 60_000);
    await smallCache.set('d', 'fourth', 60_000);
    expect(await smallCache.get('a')).toBeUndefined();
    expect(await smallCache.get('d')).toBe('fourth');
    smallCache.shutdown();
    vi.mocked(getSetting).mockImplementation((key: string) => {
      if (key === 'cache_enabled') return true;
      if (key === 'cache_max_entries') return 1000;
      return;
    });
  });

  it('should apply absolute max entries cap of 10000', () => {
    const largeCache = new QueryCache(50000);
    const stats = largeCache.getStats();
    expect(stats.maxEntries).toBeLessThanOrEqual(10000);
    largeCache.shutdown();
  });
});
