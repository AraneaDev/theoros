import type { QueryResult } from 'pg';

/** Create report_schedules table for automated reports. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS report_schedules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      webhook_id UUID NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
      frequency VARCHAR(20) NOT NULL,
      day_of_week INTEGER,
      day_of_month INTEGER,
      hour_utc INTEGER DEFAULT 9,
      enabled BOOLEAN DEFAULT true,
      last_sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_report_schedules_project ON report_schedules(project_id)`);
}
