/**
 * Event ingestion buffer with Redis backing and in-memory fallback.
 *
 * When Redis is available:
 *   push()  → RPUSH serialised events to `ingest:buffer`
 *   flush() → LPOP a batch, INSERT into Postgres, WAL as crash recovery
 *
 * When Redis is unavailable:
 *   Falls back to the original in-memory array approach.
 *
 * Config (environment variables):
 *   BUFFER_MAX_SIZE          – max events held (default 50 000)
 *   BUFFER_FLUSH_SIZE        – max events per flush batch (default 500)
 *   BUFFER_FLUSH_INTERVAL_MS – auto-flush interval (default 2 000 ms)
 */
import { query } from '../db.js';
import { queryCache } from '../cache.js';
import { getRedis } from '../redis.js';
import { ensureWalDir, writeBatch, removeBatch, recoverPendingEvents, generateBatchId, getWalStats } from './wal.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('ingest-buffer');

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Shape of an event waiting in the ingest buffer. */
export interface BufferedEvent {
  project_id: string;
  session_id: string;
  event_type: string;
  element_selector: string | null;
  payload: Record<string, unknown>;
  created_at: Date | string;
  country_code?: string | null;
  visitor_id?: string | null;
}

/** Runtime statistics snapshot for the ingest buffer. */
export interface BufferStats {
  size: number;
  maxSize: number;
  flushSize: number;
  flushIntervalMs: number;
  totalFlushed: number;
  totalPushed: number;
  flushRate: string;       // e.g. "312/s"
  lastFlushAt: string | null;
  lastFlushError: string | null;
  wal: { fileCount: number; totalSizeBytes: number };
  backend: 'redis' | 'memory';
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

// 50,000 events ~= 25MB in memory; provides ~25s of buffer at 2,000 events/sec ingest rate
const BUFFER_MAX_SIZE = Number.parseInt(process.env.BUFFER_MAX_SIZE || '50000', 10);
const BUFFER_FLUSH_SIZE = Number.parseInt(process.env.BUFFER_FLUSH_SIZE || '500', 10);
const BUFFER_FLUSH_INTERVAL_MS = Number.parseInt(process.env.BUFFER_FLUSH_INTERVAL_MS || '2000', 10);
const REDIS_BUFFER_KEY = 'ingest:buffer';

// Lua script for atomic push: checks length + pushes in one round-trip.
// KEYS[1] = buffer key, ARGV[1] = maxSize, ARGV[2..n] = serialised events
const ATOMIC_PUSH_SCRIPT = `
local currentLen = redis.call('LLEN', KEYS[1])
if currentLen + (#ARGV - 1) > tonumber(ARGV[1]) then
  return 0
end
for i = 2, #ARGV do
  redis.call('RPUSH', KEYS[1], ARGV[i])
end
return 1
`;

// ---------------------------------------------------------------------------
// IngestBuffer class
// ---------------------------------------------------------------------------

/** Batched event ingestion buffer that flushes to Postgres on a timer. */
export class IngestBuffer {
  /** In-memory event queue (fallback when Redis unavailable). */
  private buffer: BufferedEvent[] = [];

  private readonly maxSize: number;
  private readonly flushSize: number;
  private readonly flushIntervalMs: number;

  private flushTimer: ReturnType<typeof setInterval> | null = null;

  /** True while a flush() call is executing — prevents overlapping flushes. */
  private flushing = false;

  // Stats tracking
  private totalFlushed = 0;
  private totalPushed = 0;
  private lastFlushAt: Date | null = null;
  private lastFlushError: string | null = null;
  private flushStartedAt: number = Date.now();

  constructor(
    maxSize: number = BUFFER_MAX_SIZE,
    flushSize: number = BUFFER_FLUSH_SIZE,
    flushIntervalMs: number = BUFFER_FLUSH_INTERVAL_MS,
  ) {
    this.maxSize = maxSize;
    this.flushSize = flushSize;
    this.flushIntervalMs = flushIntervalMs;
    this.flushStartedAt = Date.now();
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /**
   * Add events to the buffer.
   *
   * @returns `true` if all events were accepted.
   *          `false` if the buffer is full (caller should respond 503).
   */
  async push(events: BufferedEvent[]): Promise<boolean> {
    const redis = getRedis();
    if (redis) {
      try {
        const serialised = events.map(e => JSON.stringify(e));
        const result = await redis.eval(
          ATOMIC_PUSH_SCRIPT,
          1,
          REDIS_BUFFER_KEY,
          String(this.maxSize),
          ...serialised
        );
        if (result === 0) return false;
        this.totalPushed += events.length;
        return true;
      } catch (error) {
        log.warn({ err: error }, 'Redis push failed, falling back to in-memory');
      }
    }

    if (this.buffer.length + events.length > this.maxSize) {
      return false;
    }
    this.buffer.push(...events);
    this.totalPushed += events.length;
    return true;
  }

  /**
   * Flush up to `flushSize` events from the buffer into Postgres.
   */
  async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;

    const currentSize = await this.currentSize();
    if (currentSize === 0) {
      this.flushing = false;
      serviceHealth.report('ingestBuffer');
      return;
    }

    const redis = getRedis();
    let batch: BufferedEvent[];

    if (redis) {
      try {
        // Atomically pop up to flushSize items from the Redis list
        const raw = await this.redisLpopBatch(redis, this.flushSize);
        if (raw.length === 0) {
          this.flushing = false;
          return;
        }
        batch = raw.map(s => JSON.parse(s) as BufferedEvent);
      } catch (error) {
        log.warn({ err: error }, 'Redis pop failed, falling back to in-memory');
        batch = this.buffer.splice(0, this.flushSize);
        if (batch.length === 0) {
          this.flushing = false;
          return;
        }
      }
    } else {
      batch = this.buffer.splice(0, this.flushSize);
      if (batch.length === 0) {
        this.flushing = false;
        return;
      }
    }

    const batchId = generateBatchId();

    try {
      // Persist to WAL before INSERT for crash recovery
      await writeBatch(batchId, batch);
    } catch (error) {
      // WAL write failed — re-queue and continue without WAL for this batch
      await this.requeueBatch(batch);
      const message = error instanceof Error ? error.message : String(error);
      this.lastFlushError = `WAL write failed: ${message}`;
      log.error({ error: message }, 'WAL write failed, events re-queued');
      this.flushing = false;
      return;
    }

    try {
      await this.insertBatch(batch);

      // INSERT succeeded — remove WAL file
      removeBatch(batchId);

      this.totalFlushed += batch.length;
      this.lastFlushAt = new Date();
      this.lastFlushError = null;
      serviceHealth.report('ingestBuffer');

      // Trigger selective cache invalidation for each affected project.
      this.invalidateCaches(batch);
    } catch (error: unknown) {
      // Re-queue the events so they are retried next cycle.
      await this.requeueBatch(batch);

      const message = error instanceof Error ? error.message : String(error);
      this.lastFlushError = message;
      serviceHealth.reportError('ingestBuffer', error);
      log.error({ error: message }, 'Flush failed, events re-queued (WAL preserved)');
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Start the automatic flush timer.
   */
  start(): void {
    this.stop();
    this.flushStartedAt = Date.now();

    // Recover any events from WAL files left by a previous crash
    try {
      ensureWalDir();
      const recovered = recoverPendingEvents();
      if (recovered.length > 0) {
        // Push recovered events — prefer Redis if available
        void this.push(recovered).then(() => {
          log.info({ count: recovered.length }, 'Recovered events from WAL');
          return;
        });
      }
    } catch (error) {
      log.error({ err: error }, 'WAL recovery failed');
    }

    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    log.info({ maxSize: this.maxSize, flushSize: this.flushSize, interval: this.flushIntervalMs, backend: getRedis() ? 'redis' : 'memory' }, 'Started');
  }

  /** Stop the automatic flush timer. */
  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  /**
   * Graceful shutdown: stop the timer and flush all remaining events.
   */
  async shutdown(): Promise<void> {
    this.stop();
    const remaining = await this.currentSize();
    log.info({ remaining }, 'Shutting down');

    while ((await this.currentSize()) > 0) {
      const sizeBefore = await this.currentSize();
      await this.flush();

      if ((await this.currentSize()) >= sizeBefore) {
        const left = await this.currentSize();
        log.error({ remaining: left }, 'Shutdown flush stalled, events preserved in WAL');
        break;
      }
    }

    log.info({}, 'Shutdown complete');
  }

  /** Return current buffer statistics. */
  async getStats(): Promise<BufferStats> {
    const uptimeSeconds = Math.max(1, (Date.now() - this.flushStartedAt) / 1000);
    const rate = this.totalFlushed / uptimeSeconds;

    return {
      size: await this.currentSize(),
      maxSize: this.maxSize,
      flushSize: this.flushSize,
      flushIntervalMs: this.flushIntervalMs,
      totalFlushed: this.totalFlushed,
      totalPushed: this.totalPushed,
      flushRate: `${Math.round(rate)}/s`,
      lastFlushAt: this.lastFlushAt?.toISOString() ?? null,
      lastFlushError: this.lastFlushError,
      wal: getWalStats(),
      backend: getRedis() ? 'redis' : 'memory',
    };
  }

  /** Current number of events waiting in the buffer. */
  async currentSize(): Promise<number> {
    const redis = getRedis();
    if (redis) {
      try {
        return await redis.llen(REDIS_BUFFER_KEY);
      } catch {
        // Fall through
      }
    }
    return this.buffer.length;
  }

  /** Synchronous size from in-memory buffer only (for backward compat). */
  get size(): number {
    return this.buffer.length;
  }

  // -----------------------------------------------------------------------
  // Internal helpers
  // -----------------------------------------------------------------------

  /** Pop up to `count` items from the left of the Redis list. */
  private async redisLpopBatch(redis: NonNullable<ReturnType<typeof getRedis>>, count: number): Promise<string[]> {
    // Redis 6.2+ supports LPOP with count
    const results = await redis.lpop(REDIS_BUFFER_KEY, count);
    if (results === null) return [];
    if (typeof results === 'string') return [results];
    return results;
  }

  /** Re-queue events to the front of the buffer on failure. */
  private async requeueBatch(batch: BufferedEvent[]): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        // LPUSH to put them back at the front
        const serialised = batch.map(e => JSON.stringify(e));
        await redis.lpush(REDIS_BUFFER_KEY, ...serialised);
        return;
      } catch (error) {
        log.warn({ err: error }, 'Redis requeue failed, falling back to in-memory');
      }
    }
    this.buffer = batch.concat(this.buffer);
  }

  /**
   * Multi-row INSERT using parameterized query.
   */
  private async insertBatch(events: BufferedEvent[]): Promise<void> {
    if (events.length === 0) return;

    const COLS_PER_ROW = 8;
    const values: unknown[] = [];
    const placeholders: string[] = [];

    for (const [i, event] of events.entries()) {
      const base = i * COLS_PER_ROW;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`,
      );
      const e = event!;
      values.push(
        e.project_id,
        e.session_id,
        e.event_type,
        e.element_selector,
        e.payload,
        e.created_at,
        e.country_code || null,
        e.visitor_id || null,
      );
    }

    const sql = `
      INSERT INTO events (project_id, session_id, event_type, element_selector, payload, created_at, country_code, visitor_id)
      VALUES ${placeholders.join(', ')}
    `;

    await query(sql, values);
  }

  /**
   * Trigger selective cache invalidation for all projects present in a batch.
   */
  private invalidateCaches(events: BufferedEvent[]): void {
    const projectEventTypes = new Map<string, Set<string>>();
    for (const e of events) {
      let types = projectEventTypes.get(e.project_id);
      if (!types) {
        types = new Set();
        projectEventTypes.set(e.project_id, types);
      }
      types.add(e.event_type);
    }

    for (const [projectId, types] of projectEventTypes) {
      queryCache.scheduleSelectiveInvalidation(projectId, [...types]);
    }
  }
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

/** Singleton ingest buffer instance shared across the application. */
export const ingestBuffer = new IngestBuffer();
