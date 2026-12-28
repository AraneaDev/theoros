import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  await queryFn(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ
  `);
};
