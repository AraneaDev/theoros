import type { QueryResult } from 'pg';

/**
 * Migration 015: Create funnels and event_definitions tables
 *
 * Funnels store multi-step conversion funnels with configurable time windows.
 * Event definitions provide a registry of custom event types per project.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS funnels (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      description TEXT,
      steps JSONB NOT NULL,
      time_window_seconds INT DEFAULT 1800,
      strict_order BOOLEAN DEFAULT true,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_funnels_project ON funnels(project_id)`);

  await queryFn(`
    CREATE TABLE IF NOT EXISTS event_definitions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      display_name VARCHAR(255),
      description TEXT,
      category VARCHAR(100),
      color VARCHAR(7),
      expected_attributes JSONB,
      is_conversion BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(project_id, name)
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_event_definitions_project ON event_definitions(project_id)`);
}
