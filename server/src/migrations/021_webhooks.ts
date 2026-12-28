import type { QueryResult } from 'pg';

/**
 * Migration 021: Create webhooks table for alerting
 *
 * Webhooks allow project owners to receive HTTP notifications when
 * certain events occur (uptime silence, error spikes, goal completions).
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS webhooks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      secret VARCHAR(255),
      events TEXT[] NOT NULL,
      enabled BOOLEAN DEFAULT true,
      consecutive_failures INT DEFAULT 0,
      last_failure_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_webhooks_project ON webhooks(project_id)`);
}
