/**
 * Query cache with Redis backing and in-memory fallback.
 *
 * Keys follow the pattern: `stats:{projectId}:{endpoint}:{paramHash}`
 * Used by stat routes via `withCache()` to avoid repeated heavy DB queries.
 *
 * When Redis is available, data is stored with native TTL (PX).
 * When Redis is unavailable, falls back to a local LRU Map.
 * Debounce timers for invalidation are always process-local.
 */
import { getSetting } from './settings.js';
import { getRedis } from './redis.js';

interface CacheEntry<T = unknown> {
  data: T;
  expiresAt: number;
}

const ABSOLUTE_MAX_ENTRIES = 10000;

/** LRU query cache backed by Redis with in-memory fallback. */
export class QueryCache {
  private cache = new Map<string, CacheEntry>();
  private maxEntries: number;
  private invalidationTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private stats = { hits: 0, misses: 0 };

  constructor(maxEntries = 1000) {
    this.maxEntries = maxEntries;
  }

  // ---- Read / Write ---------------------------------------------------------

  /** Retrieve a cached value by key, checking Redis first then in-memory. */
  async get<T>(key: string): Promise<T | undefined> {
    const redis = getRedis();
    if (redis) {
      try {
        const raw = await redis.get(key);
        if (raw === null) return undefined;
        return JSON.parse(raw) as T;
      } catch {
        // Redis error — fall through to in-memory
      }
    }

    // In-memory fallback
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    // LRU: move to end
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.data as T;
  }

  /** Store a value in the cache with a TTL in milliseconds. */
  async set<T>(key: string, data: T, ttlMs: number): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        await redis.set(key, JSON.stringify(data), 'PX', ttlMs);
        return;
      } catch {
        // Redis error — fall through to in-memory
      }
    }

    // In-memory fallback
    const max = this.getMaxEntries();
    while (this.cache.size >= max) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey === undefined) {
        break;
      } else {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  }

  // ---- Invalidation ---------------------------------------------------------

  /**
   * Schedule cache invalidation for a project.
   * Debounced to 10 seconds so rapid ingestion doesn't thrash the cache.
   */
  scheduleInvalidation(projectId: string): void {
    const existing = this.invalidationTimers.get(projectId);
    if (existing) clearTimeout(existing);

    this.invalidationTimers.set(
      projectId,
      setTimeout(() => {
        void this.invalidateProject(projectId);
        this.invalidationTimers.delete(projectId);
      }, 10_000)
    );
  }

  /**
   * Schedule selective cache invalidation based on ingested event types.
   * Debounced to 10 seconds per project.
   */
  scheduleSelectiveInvalidation(projectId: string, eventTypes: string[]): void {
    const endpoints = this.mapEventTypesToEndpoints(eventTypes);

    const existing = this.invalidationTimers.get(projectId);
    if (existing) clearTimeout(existing);

    this.invalidationTimers.set(
      projectId,
      setTimeout(() => {
        void this.invalidateEndpoints(projectId, endpoints);
        this.invalidationTimers.delete(projectId);
      }, 10_000)
    );
  }

  /** Map event types to the set of cache endpoints they affect. */
  private mapEventTypesToEndpoints(eventTypes: string[]): Set<string> {
    const EVENT_TYPE_TO_ENDPOINTS: Record<string, string[]> = {
      scroll: ['engagement'],
      error: ['errors', 'errors-list'],
      performance: ['performance'],
      form: ['engagement'],
      custom: ['custom-events'],
      pageview: ['overview', 'pages', 'flow'],
      click: ['overview'],
    };

    const endpoints = new Set<string>(['overview']);

    for (const eventType of eventTypes) {
      const mapped = EVENT_TYPE_TO_ENDPOINTS[eventType];
      if (mapped) {
        for (const ep of mapped) {
          endpoints.add(ep);
        }
      }
    }

    return endpoints;
  }

  /** Remove cache entries for a project matching specific endpoints. */
  private async invalidateEndpoints(projectId: string, endpoints: Set<string>): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        for (const ep of endpoints) {
          const pattern = `stats:${projectId}:${ep}:*`;
          await this.deleteByPattern(redis, pattern);
        }
        return;
      } catch {
        // Fall through to in-memory
      }
    }

    const prefix = `stats:${projectId}:`;
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        const rest = key.slice(prefix.length);
        const endpoint = rest.split(':')[0] ?? '';
        if (endpoint && endpoints.has(endpoint)) {
          this.cache.delete(key);
        }
      }
    }
  }

  /** Remove all cache entries for a given project. */
  async invalidateProject(projectId: string): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        await this.deleteByPattern(redis, `stats:${projectId}:*`);
        return;
      } catch {
        // Fall through to in-memory
      }
    }

    for (const key of this.cache.keys()) {
      if (key.startsWith(`stats:${projectId}:`)) {
        this.cache.delete(key);
      }
    }
  }

  /** SCAN + DEL helper — avoids blocking KEYS command. */
  private async deleteByPattern(redis: ReturnType<typeof getRedis> & object, pattern: string): Promise<void> {
    let cursor = '0';
    do {
      const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  }

  /** Clear entire cache. */
  clear(): void {
    this.cache.clear();
    this.stats = { hits: 0, misses: 0 };
  }

  /** Return cache statistics. */
  getStats() {
    // Purge expired entries for an accurate local size count
    const now = Date.now();
    for (const [key, entry] of this.cache) {
      if (now > entry.expiresAt) this.cache.delete(key);
    }

    const total = this.stats.hits + this.stats.misses;
    return {
      size: this.cache.size,
      maxEntries: this.getMaxEntries(),
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate: total > 0 ? Math.round((this.stats.hits / total) * 10000) / 100 : 0,
      backend: getRedis() ? 'redis' : 'memory',
    };
  }

  /** Cancel all pending invalidation timers (for graceful shutdown). */
  shutdown(): void {
    for (const timer of this.invalidationTimers.values()) {
      clearTimeout(timer);
    }
    this.invalidationTimers.clear();
  }

  // -- Internal helpers --

  private getMaxEntries(): number {
    try {
      const configured = getSetting<number>('cache_max_entries');
      return Math.min(configured, ABSOLUTE_MAX_ENTRIES);
    } catch {
      return Math.min(this.maxEntries, ABSOLUTE_MAX_ENTRIES);
    }
  }

  /** Record a hit or miss. Called by `withCache`. */
  recordHit(): void { this.stats.hits++; }
  /** Record a cache miss. Called by `withCache`. */
  recordMiss(): void { this.stats.misses++; }
}

/** Singleton instance shared by all routes. */
export const queryCache = new QueryCache();

/** In-flight promises for single-flight coalescing (prevents cache stampede). */
const pending = new Map<string, Promise<any>>();

/** Race a promise against a timeout. Rejects with an error if the timeout fires first. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Cache computation timed out after ${ms}ms`)), ms)
    ),
  ]);
}

/**
 * Build a deterministic cache key.
 *
 * @param projectId  Project UUID
 * @param endpoint   Route name (e.g. "overview", "engagement")
 * @param params     Query parameters that affect the result (e.g. date range)
 */
export function cacheKey(projectId: string, endpoint: string, params: Record<string, unknown> = {}): string {
  const sorted = Object.keys(params)
    .sort()
    .filter(k => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map(k => `${k}=${String(params[k])}`)
    .join('&');

  return `stats:${projectId}:${endpoint}:${sorted}`;
}

/**
 * Cache-through helper. Returns cached data on HIT, or runs `fn` on MISS.
 *
 * @returns `{ data, cacheHit }` so routes can set X-Cache header.
 */
export async function withCache<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<{ data: T; cacheHit: boolean }> {
  let enabled = true;
  try {
    enabled = getSetting<boolean>('cache_enabled');
  } catch {
    // Setting not registered yet (e.g. during tests) — default to enabled
  }

  if (!enabled) {
    const data = await fn();
    return { data, cacheHit: false };
  }

  const cached = await queryCache.get<T>(key);
  if (cached !== undefined) {
    queryCache.recordHit();
    return { data: cached, cacheHit: true };
  }

  queryCache.recordMiss();

  // Single-flight: if another request is already computing this key, reuse its promise
  if (pending.has(key)) {
    const data = await pending.get(key)!;
    return { data, cacheHit: false };
  }

  const promise = withTimeout(fn(), 30_000).then(async (result) => {
    await queryCache.set(key, result, ttlMs);
    return result;
  }).finally(() => pending.delete(key));
  pending.set(key, promise);

  const data = await promise;
  return { data, cacheHit: false };
}
