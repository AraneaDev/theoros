import type { QueryResult } from 'pg';

/** Add country_code column to events table. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  // ALTER TABLE on partitioned parent propagates to all partitions
  await queryFn(`ALTER TABLE events ADD COLUMN IF NOT EXISTS country_code VARCHAR(2)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_country_code ON events (project_id, country_code) WHERE country_code IS NOT NULL`);
}
