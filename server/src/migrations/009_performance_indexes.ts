import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  // Composite index for the most common query pattern: filtering by project + event type
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_event_type ON events(project_id, event_type)`);

  // Partial indexes for expensive stats queries on specific event types
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_pageview ON events(project_id, created_at) WHERE event_type = 'pageview'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_performance ON events(project_id, created_at) WHERE event_type = 'performance'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_context ON events(project_id, session_id) WHERE event_type = 'context'`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_events_project_error ON events(project_id, created_at) WHERE event_type = 'error'`);
};
