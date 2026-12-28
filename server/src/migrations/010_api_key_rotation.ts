import type { QueryResult } from 'pg';

/** Add API key rotation columns to users table. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    ALTER TABLE projects
      ADD COLUMN IF NOT EXISTS previous_api_key VARCHAR(255),
      ADD COLUMN IF NOT EXISTS previous_key_expires_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS key_rotated_at TIMESTAMPTZ
  `);

  // Partial index for lookups on previous_api_key (only when not null)
  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_projects_previous_api_key
    ON projects (previous_api_key)
    WHERE previous_api_key IS NOT NULL
  `);
}
