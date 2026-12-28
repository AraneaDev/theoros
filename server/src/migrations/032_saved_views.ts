import type { QueryResult } from 'pg';

/** Create saved_views table for persisted dashboard filters. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS saved_views (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name VARCHAR(100) NOT NULL,
      config JSONB NOT NULL,
      is_default BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_saved_views_user_project ON saved_views(user_id, project_id)`);
}
