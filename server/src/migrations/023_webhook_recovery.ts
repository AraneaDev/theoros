import type { QueryResult } from 'pg';

/**
 * Migration 023: Add webhook recovery columns
 *
 * Adds disabled_at and recovery_attempts to support automatic
 * re-probing of circuit-breaker-disabled webhooks.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE webhooks ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ`);
  await queryFn(`ALTER TABLE webhooks ADD COLUMN IF NOT EXISTS recovery_attempts INT DEFAULT 0`);

  // Backfill already-disabled webhooks
  await queryFn(`
    UPDATE webhooks SET disabled_at = COALESCE(last_failure_at, NOW())
    WHERE enabled = false AND disabled_at IS NULL
  `);
}
