/**
 * Partition Manager for the events table.
 *
 * Ensures monthly partitions exist for the events table (range-partitioned
 * by created_at). On startup it verifies current + next month partitions
 * exist, and runs a daily check to create upcoming partitions.
 *
 * Partition naming convention: events_YYYY_MM (e.g., events_2026_02).
 */
import { query } from '../db.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('partitions');

const DAILY_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STARTUP_DELAY_MS = 30 * 1000; // 30 seconds after startup

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

export interface PartitionInfo {
  name: string;
  /** ISO string of partition range start */
  rangeStart: string;
  /** ISO string of partition range end */
  rangeEnd: string;
  /** Approximate row count (from pg_stat_user_tables) */
  rowCountEstimate: number;
}

/**
 * Check whether the events table is actually partitioned.
 * Returns false if events is a regular table (pre-migration).
 */
export async function isPartitioned(): Promise<boolean> {
  const result = await query(`
    SELECT c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'events' AND n.nspname = 'public'
  `);
  return result.rows.length > 0 && result.rows[0]!.relkind === 'p';
}

/** Strict pattern for partition names: events_YYYY_MM */
const PARTITION_NAME_RE = /^events_\d{4}_\d{2}$/;

/**
 * Build the partition table name for a given year and month.
 */
function partitionName(year: number, month: number): string {
  return `events_${year}_${String(month).padStart(2, '0')}`;
}

/**
 * Quote a partition name as a SQL identifier after validating it matches
 * the expected `events_YYYY_MM` pattern. Prevents SQL injection even
 * though names are internally generated.
 */
function safePartitionId(name: string): string {
  if (!PARTITION_NAME_RE.test(name)) {
    throw new Error(`Invalid partition name: ${name}`);
  }
  // Double-quote as a SQL identifier for safety
  return `"${name}"`;
}

/**
 * Create a single monthly partition if it doesn't already exist.
 */
async function createPartition(year: number, month: number): Promise<boolean> {
  const name = partitionName(year, month);

  // Check existence
  const exists = await query(
    `SELECT 1 FROM pg_class WHERE relname = $1`,
    [name]
  );

  if (exists.rows.length > 0) {
    return false; // Already exists
  }

  // Partition bounds must be literal values — PostgreSQL does not support
  // parameterized values ($1, $2) in DDL partition bound expressions.
  // These values are safe: year/month are validated integers.
  const startStr = `${year}-${String(month).padStart(2, '0')}-01 00:00:00+00`;
  const endMonth = month === 12 ? 1 : month + 1;
  const endYear = month === 12 ? year + 1 : year;
  const endStr = `${endYear}-${String(endMonth).padStart(2, '0')}-01 00:00:00+00`;

  await query(
    `CREATE TABLE ${safePartitionId(name)} PARTITION OF events
    FOR VALUES FROM ('${startStr}') TO ('${endStr}')`
  );

  log.info({ partition: name }, 'Created partition');
  return true;
}

/**
 * Ensure partitions exist for the current month and the next month.
 * Also creates the month after next as a buffer.
 */
export async function ensurePartitions(): Promise<void> {
  if (!(await isPartitioned())) {
    // Events table is not partitioned yet — nothing to do
    return;
  }

  const now = new Date();
  const months = [
    { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 }, // current
  ];

  // Next month
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  months.push({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1 });

  // Month after next (buffer so we never hit a missing partition)
  const afterNext = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1));
  months.push({ year: afterNext.getUTCFullYear(), month: afterNext.getUTCMonth() + 1 });

  for (const { year, month } of months) {
    try {
      await createPartition(year, month);
    } catch (error) {
      log.error({ year, month, err: error }, 'Failed to create partition');
    }
  }
}

/**
 * Ensure a partition exists for every month between two dates (inclusive).
 * Needed when inserting backdated events, e.g. seeding demo history.
 */
export async function ensurePartitionsForRange(from: Date, to: Date): Promise<void> {
  if (!(await isPartitioned())) return;

  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (cursor <= to) {
    await createPartition(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
}

/**
 * List all existing partitions of the events table with approximate row counts.
 */
export async function getPartitions(): Promise<PartitionInfo[]> {
  if (!(await isPartitioned())) {
    return [];
  }

  const result = await query(`
    SELECT
      c.relname AS name,
      pg_get_expr(c.relpartbound, c.oid) AS bound_expr,
      COALESCE(s.n_live_tup, 0) AS row_count_estimate
    FROM pg_inherits i
    JOIN pg_class c ON c.oid = i.inhrelid
    JOIN pg_class parent ON parent.oid = i.inhparent
    JOIN pg_namespace n ON n.oid = parent.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relname = c.relname
    WHERE parent.relname = 'events' AND n.nspname = 'public'
    ORDER BY c.relname
  `);

  return result.rows.map((row: { name: string; bound_expr: string; row_count_estimate: number }) => {
    // Parse bound expression like: FOR VALUES FROM ('2026-01-01 00:00:00+00') TO ('2026-02-01 00:00:00+00')
    const match = row.bound_expr.match(/FROM \('([^']+)'\) TO \('([^']+)'\)/);
    return {
      name: row.name,
      rangeStart: match ? match[1]! : '',
      rangeEnd: match ? match[2]! : '',
      rowCountEstimate: Number(row.row_count_estimate),
    };
  });
}

/**
 * Detach and drop a specific partition by name.
 * Used by retention to instantly remove old months of data.
 *
 * @returns true if the partition was detached and dropped, false if it didn't exist.
 */
export async function detachAndDropPartition(name: string): Promise<boolean> {
  // Verify partition exists
  const exists = await query(
    `SELECT 1 FROM pg_class WHERE relname = $1`,
    [name]
  );

  if (exists.rows.length === 0) {
    return false;
  }

  // DETACH first (makes it a standalone table), then DROP
  const quoted = safePartitionId(name);
  await query(`ALTER TABLE events DETACH PARTITION ${quoted}`);
  await query(`DROP TABLE ${quoted}`);

  log.info({ partition: name }, 'Detached and dropped partition');
  return true;
}

/**
 * Run the daily partition maintenance check.
 */
async function runDailyCheck(): Promise<void> {
  try {
    await ensurePartitions();
    serviceHealth.report('partitionManager');
  } catch (error) {
    serviceHealth.reportError('partitionManager', error);
    log.error({ err: error }, 'Daily partition check failed');
  }
}

/**
 * Start the partition manager: run initial check after a delay, then daily.
 */
export function startPartitionManager(): void {
  startupTimeoutId = setTimeout(() => {
    runDailyCheck();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  intervalId = setInterval(runDailyCheck, DAILY_CHECK_INTERVAL_MS);

  log.info({}, 'Manager started (runs daily, first run in 30s)');
}

/**
 * Stop the partition manager and clear all timers.
 */
export function stopPartitionManager(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
