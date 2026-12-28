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
  container = await new PostgreSqlContainer('postgres:15-alpine')
    .withDatabase('tracker_test')
    .withUsername('test')
    .withPassword('test')
    .start();

  const connectionString = container.getConnectionUri();
  process.env.DATABASE_URL = connectionString;

  pool = new pg.Pool({ connectionString });

  // Run all migrations by importing them directly
  const { up: up001 } = await import('../../migrations/001_initial_schema.js');
  const { up: up003 } = await import('../../migrations/003_settings.js');
  const { up: up004 } = await import('../../migrations/004_project_members.js');
  const { up: up005 } = await import('../../migrations/005_user_columns.js');
  const { up: up006 } = await import('../../migrations/006_jwt_revocation.js');

  const queryFn = async (text: string, params?: unknown[]) => {
    return pool.query(text, params);
  };

  await up001(queryFn);
  await up003(queryFn);
  await up004(queryFn);
  await up005(queryFn);
  await up006(queryFn);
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
  }
  if (container) {
    await container.stop();
  }
}
