import type { QueryResult } from 'pg';

/**
 * Migration 017: Create funnel_results cache table
 *
 * Stores pre-computed funnel analysis results to avoid recalculating
 * conversion rates on every request.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS funnel_results (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      funnel_id UUID NOT NULL REFERENCES funnels(id) ON DELETE CASCADE,
      date_range_start DATE NOT NULL,
      date_range_end DATE NOT NULL,
      step_results JSONB NOT NULL,
      total_sessions INT NOT NULL,
      converted_sessions INT NOT NULL,
      overall_conversion_rate NUMERIC(5,2),
      avg_time_to_convert_seconds INT,
      computed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(funnel_id, date_range_start, date_range_end)
    )
  `);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_funnel_results_funnel ON funnel_results(funnel_id)`);
}
