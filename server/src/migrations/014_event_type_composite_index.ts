import type { QueryResult } from 'pg';

/**
 * Migration 014: Add composite index on (project_id, event_type, created_at)
 *
 * Improves performance for the many stats queries that filter by both
 * project_id and event_type with date ranges (overview, pages, engagement, etc.).
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_type_created ON events(project_id, event_type, created_at)`);
}
