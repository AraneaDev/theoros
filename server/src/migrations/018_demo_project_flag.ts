import type { QueryResult } from 'pg';

/**
 * Migration 018: Add is_demo flag to projects table
 *
 * Replaces name-based demo project detection with a reliable DB flag.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT FALSE`);

  // Set existing demo project(s) by name
  await queryFn(`UPDATE projects SET is_demo = TRUE WHERE name = 'Demo Project'`);
}
