import type { QueryResult } from 'pg';

/**
 * Migration 022: Increase default silence threshold from 120 to 360 minutes
 *
 * Updates existing projects that still have the old default (120) to the
 * new default (360). Also changes the column default for future projects.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE projects ALTER COLUMN silence_threshold_minutes SET DEFAULT 360`);
  await queryFn(`UPDATE projects SET silence_threshold_minutes = 360 WHERE silence_threshold_minutes = 120`);
}
