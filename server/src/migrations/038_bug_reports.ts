import type { QueryResult } from 'pg';

/** Create the bug_reports table for saving generated bug reports. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS bug_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      markdown TEXT NOT NULL,
      error_fingerprint VARCHAR(255),
      error_message TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_bug_reports_project
      ON bug_reports(project_id, created_at DESC)
  `);

  await queryFn(`
    CREATE INDEX IF NOT EXISTS idx_bug_reports_fingerprint
      ON bug_reports(project_id, error_fingerprint)
  `);
}
