import type { QueryResult } from 'pg';

/** Create annotations table for dashboard event markers. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS annotations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      timestamp TIMESTAMPTZ NOT NULL,
      content TEXT NOT NULL CHECK(length(content) <= 500),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_annotations_project_timestamp
    ON annotations (project_id, timestamp)
  `);
}
