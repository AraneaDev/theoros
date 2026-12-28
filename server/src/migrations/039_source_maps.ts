import type { QueryResult } from 'pg';

/** Create the source_maps table for storing uploaded source maps. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS source_maps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      filename VARCHAR(500) NOT NULL,
      version VARCHAR(100),
      source_map JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(project_id, filename, version)
    )
  `);

  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_source_maps_lookup
      ON source_maps(project_id, filename)
  `);
}
