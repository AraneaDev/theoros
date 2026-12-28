import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  await queryFn(`ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled BOOLEAN DEFAULT FALSE`);
  await queryFn(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret VARCHAR(255) DEFAULT NULL`);
  await queryFn(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN DEFAULT FALSE`);
  await queryFn(`ALTER TABLE users ADD COLUMN IF NOT EXISTS backup_codes TEXT DEFAULT NULL`);
};
