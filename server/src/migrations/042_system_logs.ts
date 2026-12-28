import type { QueryResult } from 'pg';

/** Create system_logs table for centralized application logging. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS system_logs (
      id BIGSERIAL PRIMARY KEY,
      level TEXT NOT NULL DEFAULT 'info',
      service TEXT NOT NULL DEFAULT 'server',
      message TEXT,
      meta JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await queryFn(`CREATE INDEX IF NOT EXISTS idx_system_logs_created_at ON system_logs (created_at DESC)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_system_logs_level ON system_logs (level)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_system_logs_service ON system_logs (service)`);
}
