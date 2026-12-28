import type { QueryResult } from 'pg';

/**
 * Migration 024: Create invite_tokens table
 *
 * Supports admin-generated invite links for user registration.
 * Tokens are time-limited and optionally locked to a specific email.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  await queryFn(`
    CREATE TABLE IF NOT EXISTS invite_tokens (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      token VARCHAR(64) NOT NULL UNIQUE,
      email VARCHAR(255),
      role VARCHAR(50) NOT NULL DEFAULT 'user',
      created_by UUID REFERENCES users(id),
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      used_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await queryFn(`CREATE INDEX IF NOT EXISTS idx_invite_tokens_token ON invite_tokens(token)`);
  await queryFn(`CREATE INDEX IF NOT EXISTS idx_invite_tokens_expires ON invite_tokens(expires_at) WHERE used_at IS NULL`);
}
