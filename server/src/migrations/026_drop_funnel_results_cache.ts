import type { QueryResult } from 'pg';

/**
 * Migration 026: Drop unused funnel_results table
 *
 * This table was created in migration 017 but never queried anywhere.
 * Funnel analytics use Redis caching (withCache() in funnels.ts).
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`DROP TABLE IF EXISTS funnel_results`);
}
