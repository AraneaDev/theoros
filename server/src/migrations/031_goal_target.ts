import type { QueryResult } from 'pg';

/**
 * Migration 031: Add optional target to goals
 *
 * Adds a `target` column so goals can optionally define a conversion count
 * that triggers a `goal:completed` webhook when reached. NULL means no target.
 * Also adds `completed_at` to track when the target was first met.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS target INTEGER DEFAULT NULL`);
  await queryFn(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ DEFAULT NULL`);
}
