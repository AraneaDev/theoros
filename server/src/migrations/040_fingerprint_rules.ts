import type { QueryResult } from 'pg';

/** Create the fingerprint_rules table for custom error grouping rules. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS fingerprint_rules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      pattern VARCHAR(500) NOT NULL,
      group_name VARCHAR(200) NOT NULL,
      priority INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_fingerprint_rules_project
      ON fingerprint_rules(project_id)
  `);
}
