import type { QueryResult } from 'pg';

/**
 * Migration 019: Create goals table for simple one-step conversion tracking
 *
 * Goals are simpler than funnels — they track a single matching condition
 * (pageview URL, click selector, or custom event name) and compute
 * conversion counts against total sessions.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS goals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      goal_type VARCHAR(50) NOT NULL,
      match_pattern TEXT NOT NULL,
      match_mode VARCHAR(20) DEFAULT 'contains',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_goals_project ON goals(project_id)`);
}
