import type { QueryResult } from 'pg';

/**
 * Migration 025: Add composite indexes to improve filter subquery performance.
 *
 * The session-level filters in filters.ts use subqueries like:
 *   session_id IN (SELECT DISTINCT session_id FROM events WHERE project_id = $1 AND ...)
 *
 * These composite indexes allow Postgres to satisfy those subqueries via
 * index-only scans instead of sequential scans on partitions.
 */
export async function up(
  queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>
): Promise<void> {
  // Composite index for session-level filter subqueries (device, source, browser)
  // Covers: WHERE project_id = ? AND event_type = ? → SELECT DISTINCT session_id
  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_events_project_type_session
    ON events (project_id, event_type, session_id)
  `);

  // Composite index for session ordering (entry/exit page calculations)
  // Covers: DISTINCT ON (session_id) ... ORDER BY session_id, created_at
  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_events_project_session_created
    ON events (project_id, session_id, created_at)
  `);
}
