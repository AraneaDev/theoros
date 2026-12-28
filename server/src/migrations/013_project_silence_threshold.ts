import type { QueryResult } from 'pg';

/**
 * Migration 013: Add silence threshold column to projects
 *
 * Supports per-project configuration of the uptime checker's
 * silence detection threshold (default 360 minutes = 6 hours).
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS silence_threshold_minutes INT NOT NULL DEFAULT 360
  `);
}
