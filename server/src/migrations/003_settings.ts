import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS settings (
      key VARCHAR(100) PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_by UUID REFERENCES users(id)
    );
  `);
};
