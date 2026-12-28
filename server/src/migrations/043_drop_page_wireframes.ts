import type { MigrationFn } from '../migrate.js';

export const up: MigrationFn = async (queryFn) => {
  await queryFn(`DROP TABLE IF EXISTS page_wireframes`);
};
