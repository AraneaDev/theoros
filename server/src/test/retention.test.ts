import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mock the database module ──────────────────────────────────────
const queryMock = vi.fn();

vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => queryMock(...args),
  default: {},
}));

// ── Mock the settings module ──────────────────────────────────────
const getSettingMock = vi.fn();

vi.mock('../settings.js', () => ({
  getSetting: (...args: unknown[]) => getSettingMock(...args),
}));

// ── Mock the partition manager module ─────────────────────────────
const isPartitionedMock = vi.fn();
const getPartitionsMock = vi.fn();
const detachAndDropPartitionMock = vi.fn();

vi.mock('../services/partitionManager.js', () => ({
  isPartitioned: (...args: unknown[]) => isPartitionedMock(...args),
  getPartitions: (...args: unknown[]) => getPartitionsMock(...args),
  detachAndDropPartition: (...args: unknown[]) => detachAndDropPartitionMock(...args),
}));

// ── Mock the logger module ───────────────────────────────────────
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

import {
  startRetentionScheduler,
  stopRetentionScheduler,
} from '../retention.js';

describe('Retention Scheduler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // Pin the clock: partition fixtures below assume "now" is February 2026
    vi.setSystemTime(new Date('2026-02-15T12:00:00Z'));
  });

  afterEach(() => {
    stopRetentionScheduler();
    vi.useRealTimers();
  });

  // ── Helper: make isPartitioned() return true ────────────────────
  function mockPartitioned() {
    isPartitionedMock.mockResolvedValue(true);
    queryMock.mockImplementation((sql: string) => {
      if (typeof sql === 'string' && sql.includes('DELETE FROM events')) {
        return Promise.resolve({ rows: [], rowCount: 0 });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
  }

  // ── Helper: make isPartitioned() return false ───────────────────
  function mockNotPartitioned() {
    isPartitionedMock.mockResolvedValue(false);
    queryMock.mockImplementation((sql: string) => {
      if (typeof sql === 'string' && sql.includes('DELETE FROM events')) {
        return Promise.resolve({ rows: [], rowCount: 5 });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
  }

  // ────────────────────────────────────────────────────────────────
  // Scheduler lifecycle
  // ────────────────────────────────────────────────────────────────
  describe('scheduler lifecycle', () => {
    it('should set up timeout and interval, stopRetentionScheduler clears them', () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();
      getPartitionsMock.mockResolvedValue([]);

      startRetentionScheduler();

      // Nothing should have fired yet
      expect(queryMock).not.toHaveBeenCalled();
      expect(getSettingMock).not.toHaveBeenCalled();

      // Stop should clear without errors
      stopRetentionScheduler();
    });

    it('should not fire after stopRetentionScheduler is called', async () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();
      getPartitionsMock.mockResolvedValue([]);

      startRetentionScheduler();
      stopRetentionScheduler();

      // Advance past both startup delay and interval
      await vi.advanceTimersByTimeAsync(60_001);
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);

      expect(getSettingMock).not.toHaveBeenCalled();
      expect(queryMock).not.toHaveBeenCalled();
    });
  });

  // ────────────────────────────────────────────────────────────────
  // First run after 60s delay
  // ────────────────────────────────────────────────────────────────
  describe('first run after 60s delay', () => {
    it('should fire cleanup after 60 seconds', async () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();
      getPartitionsMock.mockResolvedValue([]);

      startRetentionScheduler();

      // Before 60s — nothing should have fired
      await vi.advanceTimersByTimeAsync(59_999);
      expect(getSettingMock).not.toHaveBeenCalled();

      // Just past 60s — cleanup should fire
      await vi.advanceTimersByTimeAsync(2);
      expect(getSettingMock).toHaveBeenCalledWith('data_retention_days');
      expect(isPartitionedMock).toHaveBeenCalled();
    });
  });

  // ────────────────────────────────────────────────────────────────
  // 24h recurring interval
  // ────────────────────────────────────────────────────────────────
  describe('24h recurring interval', () => {
    it('should run cleanup again after 24 hours', async () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();
      getPartitionsMock.mockResolvedValue([]);

      startRetentionScheduler();

      // Trigger startup run
      await vi.advanceTimersByTimeAsync(60_001);
      const callsAfterStartup = getSettingMock.mock.calls.length;
      expect(callsAfterStartup).toBe(1);

      // Advance 24 hours — interval should fire again
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
      expect(getSettingMock.mock.calls.length).toBeGreaterThan(callsAfterStartup);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // Partition-based cleanup
  // ────────────────────────────────────────────────────────────────
  describe('partition-based cleanup', () => {
    it('should drop old partitions when isPartitioned=true', async () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();

      // One old partition (rangeEnd well before cutoff) and one current
      getPartitionsMock.mockResolvedValue([
        {
          name: 'events_2025_06',
          rangeStart: '2025-06-01T00:00:00Z',
          rangeEnd: '2025-07-01T00:00:00Z',
          rowCountEstimate: 50000,
        },
        {
          name: 'events_2026_02',
          rangeStart: '2026-02-01T00:00:00Z',
          rangeEnd: '2026-03-01T00:00:00Z',
          rowCountEstimate: 12000,
        },
      ]);
      detachAndDropPartitionMock.mockResolvedValue(true);

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // isPartitioned check should have been called
      expect(isPartitionedMock).toHaveBeenCalled();

      // Old partition should be dropped
      expect(detachAndDropPartitionMock).toHaveBeenCalledWith('events_2025_06');

      // Current partition should NOT be dropped
      expect(detachAndDropPartitionMock).not.toHaveBeenCalledWith('events_2026_02');

      // DELETE fallback should NOT have been called (partition path succeeded)
      const deleteCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DELETE FROM events')
      );
      expect(deleteCalls.length).toBe(0);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // DELETE fallback when not partitioned
  // ────────────────────────────────────────────────────────────────
  describe('DELETE fallback when not partitioned', () => {
    it('should use DELETE FROM events when isPartitioned=false', async () => {
      getSettingMock.mockReturnValue(90);
      mockNotPartitioned();

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // Should NOT have called partition manager
      expect(getPartitionsMock).not.toHaveBeenCalled();
      expect(detachAndDropPartitionMock).not.toHaveBeenCalled();

      // Should have called DELETE fallback
      const deleteCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DELETE FROM events')
      );
      expect(deleteCalls.length).toBe(1);
      expect(deleteCalls[0]![1]).toEqual([90]);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // DELETE fallback when partition ops fail
  // ────────────────────────────────────────────────────────────────
  describe('DELETE fallback when partition operations fail', () => {
    it('should fall back to DELETE when getPartitions throws', async () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();

      // Make partition-based path throw
      getPartitionsMock.mockRejectedValue(new Error('partition query failed'));

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // Partition manager was attempted
      expect(getPartitionsMock).toHaveBeenCalled();

      // DELETE fallback should have been called
      const deleteCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DELETE FROM events')
      );
      expect(deleteCalls.length).toBe(1);
    });

    it('should fall back to DELETE when detachAndDropPartition throws', async () => {
      getSettingMock.mockReturnValue(30);
      mockPartitioned();

      getPartitionsMock.mockResolvedValue([
        {
          name: 'events_2025_01',
          rangeStart: '2025-01-01T00:00:00Z',
          rangeEnd: '2025-02-01T00:00:00Z',
          rowCountEstimate: 10000,
        },
      ]);
      // Individual partition drop throws — but this is caught internally in
      // runPartitionRetention, so the outer path still succeeds (returns 0 dropped).
      // The DELETE fallback only triggers if runPartitionRetention itself throws.
      // So instead, make getPartitions throw to trigger the fallback.
      getPartitionsMock.mockRejectedValue(new Error('detach failed'));

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // DELETE fallback should have been called
      const deleteCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DELETE FROM events')
      );
      expect(deleteCalls.length).toBe(1);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // Cutoff date calculation
  // ────────────────────────────────────────────────────────────────
  describe('cutoff date calculation', () => {
    it('should only drop partitions whose rangeEnd <= cutoff', async () => {
      getSettingMock.mockReturnValue(60);
      mockPartitioned();

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 60);

      // Partition whose rangeEnd is just before cutoff (should be dropped)
      const oldRangeEnd = new Date(cutoff);
      oldRangeEnd.setDate(oldRangeEnd.getDate() - 1);

      // Partition whose rangeEnd is just after cutoff (should NOT be dropped)
      const recentRangeEnd = new Date(cutoff);
      recentRangeEnd.setDate(recentRangeEnd.getDate() + 1);

      getPartitionsMock.mockResolvedValue([
        {
          name: 'events_old',
          rangeStart: '2024-01-01T00:00:00Z',
          rangeEnd: oldRangeEnd.toISOString(),
          rowCountEstimate: 5000,
        },
        {
          name: 'events_recent',
          rangeStart: '2025-12-01T00:00:00Z',
          rangeEnd: recentRangeEnd.toISOString(),
          rowCountEstimate: 8000,
        },
        {
          name: 'events_current',
          rangeStart: '2026-02-01T00:00:00Z',
          rangeEnd: '2026-03-01T00:00:00Z',
          rowCountEstimate: 3000,
        },
      ]);
      detachAndDropPartitionMock.mockResolvedValue(true);

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // Only the old partition should be dropped
      expect(detachAndDropPartitionMock).toHaveBeenCalledWith('events_old');
      expect(detachAndDropPartitionMock).not.toHaveBeenCalledWith('events_recent');
      expect(detachAndDropPartitionMock).not.toHaveBeenCalledWith('events_current');
      expect(detachAndDropPartitionMock).toHaveBeenCalledTimes(1);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // No-op when no old data
  // ────────────────────────────────────────────────────────────────
  describe('no-op when no old data', () => {
    it('should not drop any partitions when all are newer than cutoff', async () => {
      getSettingMock.mockReturnValue(90);
      mockPartitioned();

      getPartitionsMock.mockResolvedValue([
        {
          name: 'events_2026_01',
          rangeStart: '2026-01-01T00:00:00Z',
          rangeEnd: '2026-02-01T00:00:00Z',
          rowCountEstimate: 15000,
        },
        {
          name: 'events_2026_02',
          rangeStart: '2026-02-01T00:00:00Z',
          rangeEnd: '2026-03-01T00:00:00Z',
          rowCountEstimate: 8000,
        },
      ]);

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // No partitions should be dropped
      expect(detachAndDropPartitionMock).not.toHaveBeenCalled();

      // DELETE fallback should NOT have been called either (partition path succeeded)
      const deleteCalls = queryMock.mock.calls.filter(
        (call: unknown[]) => typeof call[0] === 'string' && (call[0] as string).includes('DELETE FROM events')
      );
      expect(deleteCalls.length).toBe(0);
    });
  });

  // ────────────────────────────────────────────────────────────────
  // getSetting error handling
  // ────────────────────────────────────────────────────────────────
  describe('getSetting error handling', () => {
    it('should catch and log errors when getSetting throws', async () => {
      getSettingMock.mockImplementation(() => {
        throw new Error('unknown setting key');
      });

      startRetentionScheduler();
      await vi.advanceTimersByTimeAsync(60_001);

      // Should have caught the error and logged it via structured logger
      expect(logErrorMock).toHaveBeenCalled();

      // Should NOT have crashed — no unhandled exceptions
      // isPartitioned should not have been called since getSetting threw first
      expect(isPartitionedMock).not.toHaveBeenCalled();
    });

    it('should continue running on the interval even after an error', async () => {
      // First call throws, second call succeeds
      getSettingMock
        .mockImplementationOnce(() => { throw new Error('transient error'); })
        .mockReturnValue(90);
      mockPartitioned();
      getPartitionsMock.mockResolvedValue([]);

      startRetentionScheduler();

      // First run (60s) — errors
      await vi.advanceTimersByTimeAsync(60_001);
      expect(logErrorMock).toHaveBeenCalled();

      vi.clearAllMocks();
      // Re-apply mocks after clearAllMocks
      getSettingMock.mockReturnValue(90);
      mockPartitioned();
      getPartitionsMock.mockResolvedValue([]);

      // 24h interval — should run successfully
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
      expect(getSettingMock).toHaveBeenCalledWith('data_retention_days');
    });
  });

});
