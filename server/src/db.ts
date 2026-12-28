/**
 * Database connection pool and query utilities.
 *
 * Uses `pg.Pool` with configurable pool size (`DB_POOL_MAX`, default 20),
 * 30s idle timeout, 5s connection timeout, and 30s statement timeout.
 * All queries go through `query()` or the `withTransaction()` helper.
 */
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import dotenv from 'dotenv';
import { createServiceLogger } from './utils/logger.js';

const log = createServiceLogger('db');

dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number.parseInt(process.env.DB_POOL_MAX || '20', 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000, // Kill queries running longer than 30s
});

// Prevent unhandled rejection on idle client errors
pool.on('error', (err) => {
  log.error({ err: err.message }, 'Unexpected pool error');
});

/** Execute a parameterised SQL query against the pool. */
export const query = (text: string, params?: unknown[]) => pool.query(text, params);

/**
 * Run `fn` inside a BEGIN / COMMIT transaction.
 * Automatically rolls back on error and releases the client.
 */
export const withTransaction = async <T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

export default pool;