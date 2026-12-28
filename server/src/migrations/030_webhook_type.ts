import type { QueryResult } from 'pg';

/**
 * Migration 030: Add webhook platform type column
 *
 * Adds a `type` column to webhooks to distinguish platform-specific
 * integrations (Slack, Discord, Teams, Google Chat) from generic webhooks.
 * Existing webhooks default to 'generic' (backwards-compatible).
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`ALTER TABLE webhooks ADD COLUMN IF NOT EXISTS type VARCHAR(20) NOT NULL DEFAULT 'generic'`);
}
