import type { QueryResult } from 'pg';

/** Add error_filename column to bug_reports for consistent session queries. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE bug_reports ADD COLUMN IF NOT EXISTS error_filename TEXT`);
}
