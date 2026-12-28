import type { QueryResult } from 'pg';

/**
 * Migration 016: Create daily_aggregates table and add performance indexes
 *
 * Daily aggregates pre-compute event counts per project/date/type for fast
 * historical queries. Additional indexes improve custom event, session,
 * and timezone-based queries.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS daily_aggregates (
      id BIGSERIAL PRIMARY KEY,
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      event_type VARCHAR(50) NOT NULL,
      event_count INT NOT NULL DEFAULT 0,
      unique_sessions INT NOT NULL DEFAULT 0,
      unique_urls INT NOT NULL DEFAULT 0,
      top_urls JSONB,
      event_name_counts JSONB,
      computed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(project_id, date, event_type)
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_daily_agg_project_date ON daily_aggregates(project_id, date)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_daily_agg_project_type_date ON daily_aggregates(project_id, event_type, date)`);

  // Performance indexes (not CONCURRENTLY since we're in a transaction)
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_custom_payload_gin ON events USING gin(payload jsonb_path_ops) WHERE event_type = 'custom'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_session_type_created ON events(session_id, event_type, created_at)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_context_timezone ON events(project_id, (payload->>'timezone')) WHERE event_type = 'context' AND payload->>'timezone' IS NOT NULL`);
}
