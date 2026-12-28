import type { QueryResult } from 'pg';

/**
 * Migration 027: Drop unused daily_aggregates table
 *
 * The aggregation scheduler was disabled and never imported.
 * All 13 overview queries hit the events table directly.
 * Monthly partitioning handles performance; pre-aggregation
 * should only be built when query latency is a measured problem.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`DROP INDEX IF EXISTS idx_daily_agg_project_date`);
  await queryFn(`DROP INDEX IF EXISTS idx_daily_agg_project_type_date`);
  await queryFn(`DROP TABLE IF EXISTS daily_aggregates`);
}
