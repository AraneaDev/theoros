import type { QueryResult } from 'pg';

/** Add visitor_id column to events table. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE events ADD COLUMN IF NOT EXISTS visitor_id VARCHAR(64)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_visitor_id ON events (project_id, visitor_id) WHERE visitor_id IS NOT NULL`);
}
