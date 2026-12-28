/**
 * Integration test setup: spins up a real PostgreSQL container using testcontainers
 * and runs migrations against it. Exports helpers for tests to use.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

/** Start the PostgreSQL container and run migrations. */
export async function setupDatabase(): Promise<void> {
  container = await new PostgreSqlContainer('postgres:18-alpine')
    .withDatabase('tracker_test')
    .withUsername('test')
    .withPassword('test')
    .start();

  const connectionString = container.getConnectionUri();
  process.env.DATABASE_URL = connectionString;
  process.env.JWT_SECRET = 'integration-tests-only-secret-0123456789';

  pool = new pg.Pool({ connectionString });

  // The real migration runner. Imported here because it reads DATABASE_URL on load.
  const { default: runMigrations } = await import('../../migrate.js');
  await runMigrations();
}

/** Get the test database pool. */
export function getPool(): pg.Pool {
  return pool;
}

/** Query helper for tests. */
export async function testQuery(text: string, params?: unknown[]) {
  return pool.query(text, params);
}

/** Truncate all data tables (not schema). */
export async function truncateAll(): Promise<void> {
  await pool.query('TRUNCATE events, project_members, settings, projects, users RESTART IDENTITY CASCADE');
}

/** Clean up: close pool and stop container. */
export async function teardownDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    const { default: appPool } = await import('../../db.js');
    await appPool.end();
  }
  if (container) {
    await container.stop();
  }
}
