import type { QueryResult } from 'pg';

/** Add indexes on error payload fields for faster error queries. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  // Index for filtering errors by source and severity
  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_events_error_source_severity
      ON events (project_id, (payload->>'source'), (payload->>'severity'))
      WHERE event_type = 'error'
  `);

  // Index for grouping/filtering errors by fingerprint
  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_events_error_fingerprint
      ON events (project_id, (payload->>'fingerprint'))
      WHERE event_type = 'error' AND payload->>'fingerprint' IS NOT NULL
  `);
}
