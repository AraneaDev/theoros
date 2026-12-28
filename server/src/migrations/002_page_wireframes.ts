import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS page_wireframes (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      viewport_width INT NOT NULL,
      viewport_height INT NOT NULL,
      page_height INT NOT NULL,
      elements JSONB NOT NULL,
      captured_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(project_id, url)
    );

    CREATE INDEX IF NOT EXISTS idx_wireframes_project_url ON page_wireframes(project_id, url);

    CREATE INDEX IF NOT EXISTS idx_events_context ON events(project_id, session_id) WHERE event_type IN ('pageview', 'context');
    CREATE INDEX IF NOT EXISTS idx_events_scroll ON events(project_id, (payload->>'url')) WHERE event_type = 'scroll';
    CREATE INDEX IF NOT EXISTS idx_events_form ON events(project_id, session_id) WHERE event_type = 'form';
    CREATE INDEX IF NOT EXISTS idx_events_referrer ON events(project_id) WHERE event_type = 'context';
  `);
};
