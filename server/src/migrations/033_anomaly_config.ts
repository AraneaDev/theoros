import type { QueryResult } from 'pg';

/** Create anomaly_config table for detection settings. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS anomaly_config (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      metric VARCHAR(50) NOT NULL,
      enabled BOOLEAN DEFAULT true,
      threshold_pct INTEGER DEFAULT 50,
      cooldown_minutes INTEGER DEFAULT 60,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await queryFn(`CREATE UNIQUE INDEX IF NOT EXISTS idx_anomaly_config_project_metric ON anomaly_config(project_id, metric)`);
}
