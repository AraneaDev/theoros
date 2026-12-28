import type { QueryResult } from 'pg';

/** Add category column to annotations table. */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    ALTER TABLE annotations
    ADD COLUMN IF NOT EXISTS category TEXT DEFAULT NULL
  `);
}
