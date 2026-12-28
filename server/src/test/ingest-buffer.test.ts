import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the database module before importing the buffer
const queryMock = vi.fn();
vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => queryMock(...args),
  default: {},
}));

// Mock cache module
const scheduleSelectiveInvalidationMock = vi.fn();
vi.mock('../cache.js', () => ({
  queryCache: {
    scheduleSelectiveInvalidation: (...args: unknown[]) => scheduleSelectiveInvalidationMock(...args),
  },
}));

// Mock redis module — no Redis in unit tests
vi.mock('../redis.js', () => ({
  getRedis: vi.fn(() => null),
}));

// Mock logger module
const logInfoMock = vi.fn();
const logWarnMock = vi.fn();
const logErrorMock = vi.fn();
vi.mock('../utils/logger.js', () => ({
  createServiceLogger: vi.fn().mockReturnValue({
    info: (...args: unknown[]) => logInfoMock(...args),
    warn: (...args: unknown[]) => logWarnMock(...args),
    error: (...args: unknown[]) => logErrorMock(...args),
  }),
}));

// Mock WAL module
const writeBatchMock = vi.fn();
const removeBatchMock = vi.fn();
const recoverPendingEventsMock = vi.fn().mockReturnValue([]);
const ensureWalDirMock = vi.fn();
const generateBatchIdMock = vi.fn().mockReturnValue('test-batch-1');
const getWalStatsMock = vi.fn().mockReturnValue({ fileCount: 0, totalSizeBytes: 0 });
vi.mock('../services/wal.js', () => ({
  writeBatch: (...args: unknown[]) => writeBatchMock(...args),
  removeBatch: (...args: unknown[]) => removeBatchMock(...args),
  recoverPendingEvents: () => recoverPendingEventsMock(),
  ensureWalDir: () => ensureWalDirMock(),
  generateBatchId: () => generateBatchIdMock(),
  getWalStats: () => getWalStatsMock(),
}));

import { IngestBuffer, type BufferedEvent } from '../services/ingestBuffer.js';

/** Helper: create a minimal buffered event. */
function makeEvent(overrides: Partial<BufferedEvent> = {}): BufferedEvent {
  return {
    project_id: 'proj-1',
    session_id: 'sess-1',
    event_type: 'pageview',
    element_selector: null,
    payload: { url: '/home' },
    created_at: new Date('2026-02-17T00:00:00Z'),
    ...overrides,
  };
}

describe('IngestBuffer', () => {
  let buffer: IngestBuffer;

  beforeEach(() => {
    vi.resetAllMocks();
    queryMock.mockResolvedValue({ rowCount: 0, rows: [] });
    generateBatchIdMock.mockReturnValue('test-batch-1');
    recoverPendingEventsMock.mockReturnValue([]);
    getWalStatsMock.mockReturnValue({ fileCount: 0, totalSizeBytes: 0 });
    // Default: small buffer for tests (max 10, flush 3, interval 100ms)
    buffer = new IngestBuffer(10, 3, 100);
  });

  afterEach(() => {
    buffer.stop();
  });

  // -----------------------------------------------------------------------
  // push()
  // -----------------------------------------------------------------------
  describe('push()', () => {
    it('accepts events and returns true when buffer has space', async () => {
      const result = await buffer.push([makeEvent(), makeEvent()]);
      expect(result).toBe(true);
      expect(buffer.size).toBe(2);
    });

    it('returns false when the buffer would overflow', async () => {
      // Fill to capacity (10)
      await buffer.push(Array.from({ length: 10 }, () => makeEvent()));
      expect(buffer.size).toBe(10);

      // One more should be rejected
      const result = await buffer.push([makeEvent()]);
      expect(result).toBe(false);
      // Buffer size unchanged
      expect(buffer.size).toBe(10);
    });

    it('returns false when adding a batch that would exceed capacity', async () => {
      await buffer.push(Array.from({ length: 8 }, () => makeEvent()));
      // Trying to add 4 more (8+4=12 > 10) should fail
      const result = await buffer.push(Array.from({ length: 4 }, () => makeEvent()));
      expect(result).toBe(false);
      expect(buffer.size).toBe(8);
    });

    it('tracks totalPushed in stats', async () => {
      await buffer.push([makeEvent(), makeEvent()]);
      await buffer.push([makeEvent()]);
      expect((await buffer.getStats()).totalPushed).toBe(3);
    });
  });

  // -----------------------------------------------------------------------
  // flush()
  // -----------------------------------------------------------------------
  describe('flush()', () => {
    it('flushes up to flushSize events per call', async () => {
      await buffer.push(Array.from({ length: 7 }, () => makeEvent()));
      expect(buffer.size).toBe(7);

      await buffer.flush();
      // flushSize is 3, so 3 events flushed, 4 remain
      expect(buffer.size).toBe(4);
      expect(queryMock).toHaveBeenCalledTimes(1);

      // Verify parameterized query was built correctly (3 rows x 8 cols = 24 params)
      const sql: string = queryMock.mock.calls[0]![0];
      expect(sql).toContain('INSERT INTO events');
      expect(sql).toContain('visitor_id');
      const params: unknown[] = queryMock.mock.calls[0]![1];
      expect(params).toHaveLength(24);
    });

    it('does nothing when buffer is empty', async () => {
      await buffer.flush();
      expect(queryMock).not.toHaveBeenCalled();
    });

    it('updates stats after successful flush', async () => {
      await buffer.push([makeEvent(), makeEvent()]);
      await buffer.flush();

      const stats = await buffer.getStats();
      expect(stats.totalFlushed).toBe(2);
      expect(stats.lastFlushAt).not.toBeNull();
      expect(stats.lastFlushError).toBeNull();
    });

    it('keeps events in buffer on DB error (retry on next cycle)', async () => {
      queryMock.mockRejectedValueOnce(new Error('connection refused'));

      await buffer.push([makeEvent(), makeEvent()]);
      await buffer.flush();

      // Events should still be in the buffer for retry
      expect(buffer.size).toBe(2);

      const stats = await buffer.getStats();
      expect(stats.totalFlushed).toBe(0);
      expect(stats.lastFlushError).toBe('connection refused');
    });

    it('successfully flushes on retry after DB error', async () => {
      queryMock.mockRejectedValueOnce(new Error('connection refused'));

      await buffer.push([makeEvent()]);

      // First flush fails
      await buffer.flush();
      expect(buffer.size).toBe(1);

      // Second flush succeeds
      queryMock.mockResolvedValueOnce({ rowCount: 1, rows: [] });
      await buffer.flush();
      expect(buffer.size).toBe(0);
      expect((await buffer.getStats()).totalFlushed).toBe(1);
    });

    it('prevents overlapping flushes', async () => {
      // Make the first flush slow — use a signalling pattern so we know
      // when flush1 has actually reached the blocking query.
      let resolveQuery!: () => void;
      const queryReached = new Promise<void>(resolveReached => {
        queryMock.mockImplementationOnce(() => new Promise<void>(resolve => {
          resolveQuery = resolve;
          resolveReached();
        }));
      });

      await buffer.push(Array.from({ length: 5 }, () => makeEvent()));

      // Start first flush (will block on the query)
      const flush1 = buffer.flush();

      // Wait until flush1 has actually called the query mock
      await queryReached;

      // Second flush should be a no-op because flushing flag is set
      const flush2 = buffer.flush();

      resolveQuery();
      await flush1;
      await flush2;

      // Only one query should have been executed
      expect(queryMock).toHaveBeenCalledTimes(1);
    });
  });

  // -----------------------------------------------------------------------
  // flush batching — multiple projects in one flush
  // -----------------------------------------------------------------------
  describe('flush batching with multiple projects', () => {
    it('inserts events from multiple projects in a single batch query', async () => {
      await buffer.push([
        makeEvent({ project_id: 'proj-A', event_type: 'pageview' }),
        makeEvent({ project_id: 'proj-B', event_type: 'click' }),
        makeEvent({ project_id: 'proj-A', event_type: 'error' }),
      ]);

      await buffer.flush();

      expect(queryMock).toHaveBeenCalledTimes(1);
      const params: unknown[] = queryMock.mock.calls[0]![1];
      // 3 events x 8 cols = 24 params
      expect(params).toHaveLength(24);

      // Verify project IDs in the params (positions 0, 8, 16)
      expect(params[0]).toBe('proj-A');
      expect(params[8]).toBe('proj-B');
      expect(params[16]).toBe('proj-A');
    });

    it('triggers cache invalidation per project with correct event types', async () => {
      await buffer.push([
        makeEvent({ project_id: 'proj-A', event_type: 'pageview' }),
        makeEvent({ project_id: 'proj-B', event_type: 'click' }),
        makeEvent({ project_id: 'proj-A', event_type: 'error' }),
      ]);

      await buffer.flush();

      // Should have been called twice (once per project)
      expect(scheduleSelectiveInvalidationMock).toHaveBeenCalledTimes(2);

      // Find calls by project ID
      const calls = scheduleSelectiveInvalidationMock.mock.calls;
      const projACalls = calls.filter((c: unknown[]) => c[0] === 'proj-A');
      const projBCalls = calls.filter((c: unknown[]) => c[0] === 'proj-B');

      expect(projACalls).toHaveLength(1);
      expect(projBCalls).toHaveLength(1);

      // proj-A should have pageview and error
      const projATypes: string[] = projACalls[0]![1];
      expect(projATypes.sort()).toEqual(['error', 'pageview']);

      // proj-B should have click
      const projBTypes: string[] = projBCalls[0]![1];
      expect(projBTypes).toEqual(['click']);
    });
  });

  // -----------------------------------------------------------------------
  // Auto-flush timer
  // -----------------------------------------------------------------------
  describe('auto-flush timer', () => {
    it('start() begins periodic flushing', async () => {
      vi.useFakeTimers();
      try {
        await buffer.push([makeEvent(), makeEvent()]);
        buffer.start();

        // Advance past one interval
        await vi.advanceTimersByTimeAsync(150);

        expect(queryMock).toHaveBeenCalledTimes(1);
        expect(buffer.size).toBe(0);
      } finally {
        buffer.stop();
        vi.useRealTimers();
      }
    });

    it('stop() halts periodic flushing', async () => {
      vi.useFakeTimers();
      try {
        await buffer.push([makeEvent()]);
        buffer.start();
        buffer.stop();

        await vi.advanceTimersByTimeAsync(200);
        expect(queryMock).not.toHaveBeenCalled();
        expect(buffer.size).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // -----------------------------------------------------------------------
  // shutdown()
  // -----------------------------------------------------------------------
  describe('shutdown()', () => {
    it('flushes all remaining events in batches', async () => {
      await buffer.push(Array.from({ length: 7 }, () => makeEvent()));
      expect(buffer.size).toBe(7);

      await buffer.shutdown();

      // flushSize is 3, so it should take 3 batches: 3+3+1
      expect(queryMock).toHaveBeenCalledTimes(3);
      expect(buffer.size).toBe(0);
    });

    it('stops the timer', async () => {
      vi.useFakeTimers();
      try {
        buffer.start();
        await buffer.shutdown();

        await buffer.push([makeEvent()]);
        await vi.advanceTimersByTimeAsync(200);
        // Timer was stopped, so no flush should have occurred
        expect(queryMock).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('handles empty buffer gracefully', async () => {
      await buffer.shutdown();
      expect(queryMock).not.toHaveBeenCalled();
    });

    it('breaks out of flush loop on persistent DB error', async () => {
      queryMock.mockRejectedValue(new Error('DB permanently down'));

      await buffer.push([makeEvent(), makeEvent()]);

      // shutdown should not loop forever — it breaks when progress stalls
      await buffer.shutdown();

      // Events remain in buffer (could not be flushed)
      expect(buffer.size).toBe(2);
    });
  });

  // -----------------------------------------------------------------------
  // getStats()
  // -----------------------------------------------------------------------
  describe('getStats()', () => {
    it('returns correct initial stats', async () => {
      const stats = await buffer.getStats();
      expect(stats.size).toBe(0);
      expect(stats.maxSize).toBe(10);
      expect(stats.flushSize).toBe(3);
      expect(stats.flushIntervalMs).toBe(100);
      expect(stats.totalFlushed).toBe(0);
      expect(stats.totalPushed).toBe(0);
      expect(stats.lastFlushAt).toBeNull();
      expect(stats.lastFlushError).toBeNull();
      expect(stats.flushRate).toMatch(/^\d+\/s$/);
      expect(stats.backend).toBe('memory');
    });

    it('reflects current state after operations', async () => {
      await buffer.push(Array.from({ length: 5 }, () => makeEvent()));
      await buffer.flush(); // flushes 3

      const stats = await buffer.getStats();
      expect(stats.size).toBe(2);
      expect(stats.totalPushed).toBe(5);
      expect(stats.totalFlushed).toBe(3);
      expect(stats.lastFlushAt).not.toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // DB error handling (events stay in buffer)
  // -----------------------------------------------------------------------
  describe('DB error handling', () => {
    it('events are preserved in original order after failed flush', async () => {
      queryMock.mockRejectedValueOnce(new Error('timeout'));

      const events = [
        makeEvent({ event_type: 'click' }),
        makeEvent({ event_type: 'pageview' }),
        makeEvent({ event_type: 'scroll' }),
      ];
      await buffer.push(events);

      await buffer.flush();

      // All 3 events should still be in the buffer
      expect(buffer.size).toBe(3);

      // Flush again successfully — check the params to verify order
      queryMock.mockResolvedValueOnce({ rowCount: 3, rows: [] });
      await buffer.flush();

      expect(buffer.size).toBe(0);
      const params: unknown[] = queryMock.mock.calls[1]![1];
      // event_type is at index 2, 10, 18 (0-indexed: col 2 of each 8-col row)
      expect(params[2]).toBe('click');
      expect(params[10]).toBe('pageview');
      expect(params[18]).toBe('scroll');
    });

    it('logs error message', async () => {
      queryMock.mockRejectedValueOnce(new Error('connection reset'));

      await buffer.push([makeEvent()]);
      await buffer.flush();

      expect(logErrorMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'connection reset' }),
        expect.any(String),
      );
    });
  });

  // -----------------------------------------------------------------------
  // WAL integration
  // -----------------------------------------------------------------------
  describe('WAL integration', () => {
    it('calls writeBatch before insertBatch on flush', async () => {
      await buffer.push([makeEvent()]);

      const callOrder: string[] = [];
      writeBatchMock.mockImplementation(() => { callOrder.push('writeBatch'); });
      queryMock.mockImplementation(() => { callOrder.push('insertBatch'); return Promise.resolve({ rowCount: 1, rows: [] }); });

      await buffer.flush();

      expect(callOrder[0]).toBe('writeBatch');
      expect(callOrder[1]).toBe('insertBatch');
    });

    it('calls removeBatch after successful flush', async () => {
      await buffer.push([makeEvent()]);
      await buffer.flush();

      expect(removeBatchMock).toHaveBeenCalledTimes(1);
      expect(removeBatchMock).toHaveBeenCalledWith('test-batch-1');
    });

    it('does NOT call removeBatch on flush failure', async () => {
      queryMock.mockRejectedValueOnce(new Error('DB down'));
      await buffer.push([makeEvent()]);
      await buffer.flush();

      expect(writeBatchMock).toHaveBeenCalledTimes(1);
      expect(removeBatchMock).not.toHaveBeenCalled();
    });

    it('re-queues events when WAL write fails', async () => {
      writeBatchMock.mockImplementation(() => { throw new Error('disk full'); });
      await buffer.push([makeEvent(), makeEvent()]);
      await buffer.flush();

      // Events should still be in the buffer
      expect(buffer.size).toBe(2);
      expect(queryMock).not.toHaveBeenCalled();
    });

    it('start() calls recoverPendingEvents', async () => {
      const recovered = [makeEvent({ event_type: 'recovered' })];
      recoverPendingEventsMock.mockReturnValueOnce(recovered);

      buffer.start();

      expect(ensureWalDirMock).toHaveBeenCalled();
      expect(recoverPendingEventsMock).toHaveBeenCalled();
      // Recovery is async via push(), wait a tick
      await new Promise(r => setTimeout(r, 10));
      expect(buffer.size).toBe(1);

      buffer.stop();
    });

    it('getStats() includes WAL stats', async () => {
      getWalStatsMock.mockReturnValue({ fileCount: 2, totalSizeBytes: 1024 });
      const stats = await buffer.getStats();
      expect(stats.wal).toEqual({ fileCount: 2, totalSizeBytes: 1024 });
    });
  });

  // -----------------------------------------------------------------------
  // Parameterized query correctness
  // -----------------------------------------------------------------------
  describe('parameterized query', () => {
    it('builds correct placeholders and values for a single event', async () => {
      const event = makeEvent({
        project_id: 'p1',
        session_id: 's1',
        event_type: 'click',
        element_selector: '#btn',
        payload: { url: '/about' },
        created_at: new Date('2026-01-01T12:00:00Z'),
      });
      await buffer.push([event]);
      await buffer.flush();

      const sql: string = queryMock.mock.calls[0]![0];
      const params: unknown[] = queryMock.mock.calls[0]![1];

      expect(sql).toContain('($1, $2, $3, $4, $5, $6, $7, $8)');
      expect(params).toEqual([
        'p1',
        's1',
        'click',
        '#btn',
        { url: '/about' },
        new Date('2026-01-01T12:00:00Z'),
        null,
        null,
      ]);
    });
  });
});
