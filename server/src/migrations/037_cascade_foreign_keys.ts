import type { QueryResult } from 'pg';

/**
 * Migration 037: Add CASCADE / SET NULL to foreign keys referencing users(id)
 *
 * - projects.owner_id -> users(id) ON DELETE CASCADE
 *   (cascades to all project children that already have ON DELETE CASCADE on project_id)
 * - settings.updated_by -> users(id) ON DELETE SET NULL
 * - funnels.created_by -> users(id) ON DELETE SET NULL
 * - invite_tokens.created_by -> users(id) ON DELETE SET NULL
 * - invite_tokens.used_by -> users(id) ON DELETE SET NULL
 * - project_members.invited_by -> users(id) ON DELETE SET NULL
 *
 * Note: events.project_id FK on partitioned table cannot easily use CASCADE — kept as explicit DELETE.
 */
export async function up(queryFn: (text: string, params?: unknown[]) => Promise<QueryResult>): Promise<void> {
  // Helper: drop a FK constraint if it exists, then re-add with the desired ON DELETE action.
  // PostgreSQL auto-names inline FK constraints as "<table>_<column>_fkey".
  const replaceFk = async (
    table: string,
    column: string,
    refTable: string,
    refColumn: string,
    onDelete: 'CASCADE' | 'SET NULL',
    constraintName?: string
  ) => {
    const name = constraintName ?? `${table}_${column}_fkey`;
    await queryFn(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${name}`);
    await queryFn(
      `ALTER TABLE ${table} ADD CONSTRAINT ${name} FOREIGN KEY (${column}) REFERENCES ${refTable}(${refColumn}) ON DELETE ${onDelete}`
    );
  };

  await replaceFk('projects', 'owner_id', 'users', 'id', 'CASCADE');
  await replaceFk('settings', 'updated_by', 'users', 'id', 'SET NULL');
  await replaceFk('funnels', 'created_by', 'users', 'id', 'SET NULL');
  await replaceFk('invite_tokens', 'created_by', 'users', 'id', 'SET NULL');
  await replaceFk('invite_tokens', 'used_by', 'users', 'id', 'SET NULL');
  await replaceFk('project_members', 'invited_by', 'users', 'id', 'SET NULL');
}
