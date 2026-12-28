import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  await queryFn(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_valid_after TIMESTAMPTZ DEFAULT NULL`);
};
