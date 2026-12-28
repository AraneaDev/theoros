/**
 * Automated data retention scheduler.
 *
 * Runs a cleanup job every 24 hours, deleting events older than
 * the configured `data_retention_days` setting. Also runs once
 * 60 seconds after startup.
 *
 * If the events table is partitioned, retention uses fast partition drops
 * (DETACH PARTITION + DROP TABLE) instead of slow row-level DELETEs.
 * Falls back to DELETE-based cleanup if partition operations fail.
 */
import { query } from './db.js';
import { getSetting } from './settings.js';
import { isPartitioned, getPartitions, detachAndDropPartition } from './services/partitionManager.js';
import { createServiceLogger } from './utils/logger.js';
import * as serviceHealth from './services/serviceHealth.js';

const log = createServiceLogger('retention');

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STARTUP_DELAY_MS = 60 * 1000; // 60 seconds after startup

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

/**
 * Partition-based retention: detach and drop partitions whose entire date
 * range falls before the retention cutoff.
 *
 * @returns number of partitions dropped, or -1 if not applicable.
 */
async function runPartitionRetention(retentionDays: number): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - retentionDays);

  const partitions = await getPartitions();
  let dropped = 0;

  for (const partition of partitions) {
    // Only drop partitions whose entire range is before the cutoff.
    // rangeEnd is the exclusive upper bound, so if rangeEnd <= cutoff,
    // all data in that partition is older than the retention period.
    const rangeEnd = new Date(partition.rangeEnd);
    if (rangeEnd <= cutoff) {
      try {
        const success = await detachAndDropPartition(partition.name);
        if (success) {
          dropped++;
          log.info({ partition: partition.name, rangeEnd: partition.rangeEnd }, 'Dropped old partition');
        }
      } catch (error) {
        log.error({ partition: partition.name, err: error }, 'Failed to drop partition');
      }
    }
  }

  return dropped;
}

/**
 * Row-level DELETE fallback for non-partitioned tables or when partition
 * operations fail.
 */
async function runDeleteRetention(retentionDays: number): Promise<number> {
  const result = await query(
    `DELETE FROM events WHERE created_at < NOW() - INTERVAL '1 day' * $1`,
    [retentionDays]
  );
  return result.rowCount ?? 0;
}

async function runCleanup(): Promise<void> {
  try {
    const retentionDays = getSetting<number>('data_retention_days');
    const partitioned = await isPartitioned();

    if (partitioned) {
      // Try partition-based retention first
      try {
        const dropped = await runPartitionRetention(retentionDays);
        if (dropped > 0) {
          log.info({ dropped, retentionDays }, 'Partition-based cleanup complete');
        }
        return; // Success — skip DELETE fallback
      } catch (error) {
        log.error({ err: error }, 'Partition-based cleanup failed, falling back to DELETE');
      }
    }

    // Fallback: row-level DELETE (for non-partitioned table or partition failure)
    const deleted = await runDeleteRetention(retentionDays);
    if (deleted > 0) {
      log.info({ deleted, retentionDays }, 'Delete-based cleanup complete');
    }
    serviceHealth.report('retentionScheduler');
  } catch (error) {
    serviceHealth.reportError('retentionScheduler', error);
    log.error({ err: error }, 'Cleanup failed');
  }

  // Log retention — independent of event cleanup
  try {
    const logRetentionDays = getSetting<number>('log_retention_days');
    const logResult = await query(
      `DELETE FROM system_logs WHERE created_at < NOW() - INTERVAL '1 day' * $1`,
      [logRetentionDays]
    );
    const logsDeleted = logResult.rowCount ?? 0;
    if (logsDeleted > 0) {
      log.info({ deleted: logsDeleted, retentionDays: logRetentionDays }, 'Log cleanup complete');
    }
  } catch (error) {
    log.error({ err: error }, 'Log cleanup failed');
  }

}

/** Start the periodic data retention cleanup scheduler. */
export function startRetentionScheduler(): void {
  // Run once after startup delay
  startupTimeoutId = setTimeout(() => {
    runCleanup();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  // Run on a recurring schedule
  intervalId = setInterval(runCleanup, CLEANUP_INTERVAL_MS);

  log.info({}, 'Scheduler started (runs every 24h, first run in 60s)');
}

/** Stop the data retention cleanup scheduler and cancel pending timers. */
export function stopRetentionScheduler(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
