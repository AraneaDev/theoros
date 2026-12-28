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

import { QueryCache, cacheKey, withCache, queryCache } from '../cache.js';
import { getSetting } from '../settings.js';

describe('QueryCache', () => {
  let cache: QueryCache;

  beforeEach(() => {
    cache = new QueryCache(5);
    vi.useFakeTimers();
  });

  afterEach(() => {
    cache.shutdown();
    vi.useRealTimers();
  });

  describe('get / set', () => {
    it('returns undefined for unknown key', async () => {
      expect(await cache.get('foo')).toBeUndefined();
    });

    it('stores and retrieves a value', async () => {
      await cache.set('k1', { a: 1 }, 10_000);
      expect(await cache.get('k1')).toEqual({ a: 1 });
    });

    it('returns undefined after TTL expires', async () => {
      await cache.set('k1', 'val', 5000);
      vi.advanceTimersByTime(5001);
      expect(await cache.get('k1')).toBeUndefined();
    });

    it('returns value before TTL expires', async () => {
      await cache.set('k1', 'val', 5000);
      vi.advanceTimersByTime(4999);
      expect(await cache.get('k1')).toBe('val');
    });
  });

  describe('LRU eviction', () => {
    it('evicts oldest entries when capacity reached', async () => {
      // Override getSetting to return 5 (matching constructor) for this test
      vi.mocked(getSetting).mockImplementation((key: string) => {
        if (key === 'cache_max_entries') return 5 as any;
        if (key === 'cache_enabled') return true as any;
        return undefined as any;
      });

      for (let i = 0; i < 5; i++) {
        await cache.set(`key${i}`, i, 60_000);
      }
      // All 5 should exist
      expect(await cache.get('key0')).toBe(0);

      // Adding 6th should evict key1 (key0 was just accessed by get above)
      await cache.set('key5', 5, 60_000);
      expect(await cache.get('key1')).toBeUndefined();
      expect(await cache.get('key5')).toBe(5);
    });
  });

  describe('invalidation', () => {
    it('invalidateProject removes matching entries', async () => {
      await cache.set('stats:proj1:overview:', 'data1', 60_000);
      await cache.set('stats:proj1:errors:', 'data2', 60_000);
      await cache.set('stats:proj2:overview:', 'data3', 60_000);

      await cache.invalidateProject('proj1');

      expect(await cache.get('stats:proj1:overview:')).toBeUndefined();
      expect(await cache.get('stats:proj1:errors:')).toBeUndefined();
      expect(await cache.get('stats:proj2:overview:')).toBe('data3');
    });

    it('scheduleInvalidation debounces to 10s', async () => {
      await cache.set('stats:proj1:overview:', 'data', 60_000);

      cache.scheduleInvalidation('proj1');
      // Still cached at 5s
      vi.advanceTimersByTime(5000);
      expect(await cache.get('stats:proj1:overview:')).toBe('data');

      // Reschedule resets the timer
      cache.scheduleInvalidation('proj1');
      vi.advanceTimersByTime(5000);
      expect(await cache.get('stats:proj1:overview:')).toBe('data');

      // After full 10s from last schedule, invalidated
      vi.advanceTimersByTime(5000);
      // Let the setTimeout callback (which is async) finish
      await vi.advanceTimersByTimeAsync(0);
      expect(await cache.get('stats:proj1:overview:')).toBeUndefined();
    });
  });

  describe('clear', () => {
    it('removes all entries and resets stats', async () => {
      await cache.set('k1', 1, 60_000);
      await cache.set('k2', 2, 60_000);
      cache.clear();
      expect(await cache.get('k1')).toBeUndefined();
      expect(await cache.get('k2')).toBeUndefined();
      const stats = cache.getStats();
      expect(stats.size).toBe(0);
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
    });
  });

  describe('getStats', () => {
    it('tracks hits and misses', () => {
      cache.recordHit();
      cache.recordHit();
      cache.recordMiss();
      const stats = cache.getStats();
      expect(stats.hits).toBe(2);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBeCloseTo(66.67, 1);
    });

    it('returns 0 hit rate when no requests', () => {
      expect(cache.getStats().hitRate).toBe(0);
    });

    it('reports memory backend when Redis is null', () => {
      expect(cache.getStats().backend).toBe('memory');
    });
  });

  describe('shutdown', () => {
    it('cancels pending invalidation timers', async () => {
      await cache.set('stats:proj1:overview:', 'data', 60_000);
      cache.scheduleInvalidation('proj1');
      cache.shutdown();

      // Timer should not fire — data should still be there
      vi.advanceTimersByTime(20_000);
      expect(await cache.get('stats:proj1:overview:')).toBe('data');
    });
  });
});

describe('cacheKey', () => {
  it('builds deterministic key from projectId, endpoint, params', () => {
    const k = cacheKey('p1', 'overview', { startDate: '2024-01-01', endDate: '2024-01-31' });
    expect(k).toBe('stats:p1:overview:endDate=2024-01-31&startDate=2024-01-01');
  });

  it('produces same key regardless of param order', () => {
    const k1 = cacheKey('p1', 'e', { a: '1', b: '2' });
    const k2 = cacheKey('p1', 'e', { b: '2', a: '1' });
    expect(k1).toBe(k2);
  });

  it('ignores undefined and null params', () => {
    const k1 = cacheKey('p1', 'e', { a: '1' });
    const k2 = cacheKey('p1', 'e', { a: '1', b: undefined, c: null });
    expect(k1).toBe(k2);
  });

  it('returns minimal key with no params', () => {
    expect(cacheKey('p1', 'overview')).toBe('stats:p1:overview:');
  });
});

describe('withCache', () => {
  beforeEach(() => {
    queryCache.clear();
    vi.mocked(getSetting).mockImplementation((key: string) => {
      if (key === 'cache_enabled') return true as any;
      if (key === 'cache_max_entries') return 1000 as any;
      return undefined as any;
    });
  });

  it('calls fn on cache miss and returns cacheHit: false', async () => {
    const fn = vi.fn().mockResolvedValue({ total: 42 });
    const result = await withCache('test-key', 5000, fn);

    expect(fn).toHaveBeenCalledOnce();
    expect(result.cacheHit).toBe(false);
    expect(result.data).toEqual({ total: 42 });
  });

  it('returns cached data on cache hit without calling fn', async () => {
    const fn = vi.fn().mockResolvedValue({ total: 42 });
    await withCache('test-key', 60_000, fn);

    const fn2 = vi.fn().mockResolvedValue({ total: 99 });
    const result = await withCache('test-key', 60_000, fn2);

    expect(fn2).not.toHaveBeenCalled();
    expect(result.cacheHit).toBe(true);
    expect(result.data).toEqual({ total: 42 });
  });

  it('bypasses cache when cache_enabled is false', async () => {
    vi.mocked(getSetting).mockImplementation((key: string) => {
      if (key === 'cache_enabled') return false as any;
      return undefined as any;
    });

    const fn = vi.fn().mockResolvedValue('fresh');
    const result = await withCache('test-key', 60_000, fn);

    expect(fn).toHaveBeenCalledOnce();
    expect(result.cacheHit).toBe(false);
    expect(result.data).toBe('fresh');
  });
});
