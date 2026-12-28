import type { QueryResult } from 'pg';

/**
 * Migration 012: Query optimization indexes
 *
 * Adds composite and partial indexes targeting actual query patterns
 * used by the stats routes. Uses IF NOT EXISTS since migration runs
 * inside a transaction at startup.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  // Composite for date-range scans (most common filter pattern)
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_created_at ON events(project_id, created_at)`);

  // Partial indexes for event-type queries
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_scroll ON events(project_id, created_at) WHERE event_type = 'scroll'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_click ON events(project_id, created_at) WHERE event_type = 'click'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_form ON events(project_id, created_at) WHERE event_type = 'form'`);

  // Session-level aggregation
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_session_created ON events(project_id, session_id, created_at)`);

  // Expression index for pageview URL grouping
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_payload_url_project ON events(project_id, (payload->>'url')) WHERE event_type = 'pageview'`);

  // Expression index for referrer queries
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_context_referrer ON events(project_id, (payload->>'referrer')) WHERE event_type = 'context'`);
}
