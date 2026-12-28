/**
 * Integration test: Full auth flow with real PostgreSQL.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupDatabase, teardownDatabase, testQuery, truncateAll } from './setup.js';
import bcrypt from 'bcryptjs';

describe('Auth Integration', () => {
  beforeAll(async () => {
    await setupDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await truncateAll();
  });

  it('should create a user and verify password', async () => {
    const password = 'securePassword123!';
    const hash = await bcrypt.hash(password, 4); // Lower rounds for test speed

    await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
      ['user@example.com', hash, 'user']
    );

    const result = await testQuery('SELECT * FROM users WHERE email = $1', ['user@example.com']);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].role).toBe('user');

    const match = await bcrypt.compare(password, result.rows[0].password_hash);
    expect(match).toBe(true);
  });

  it('should enforce email uniqueness', async () => {
    const hash = await bcrypt.hash('password123!', 4);

    await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
      ['unique@example.com', hash, 'user']
    );

    await expect(testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
      ['unique@example.com', hash, 'user']
    )).rejects.toThrow(/duplicate key|unique/i);
  });

  it('should support token_valid_after for JWT revocation', async () => {
    const hash = await bcrypt.hash('password123!', 4);

    const result = await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, token_valid_after',
      ['revoke@example.com', hash, 'user']
    );

    // Initially null
    expect(result.rows[0].token_valid_after).toBeNull();

    // Set token_valid_after (simulating password change)
    await testQuery(
      'UPDATE users SET token_valid_after = NOW() WHERE id = $1',
      [result.rows[0].id]
    );

    const updated = await testQuery(
      'SELECT token_valid_after FROM users WHERE id = $1',
      [result.rows[0].id]
    );
    expect(updated.rows[0].token_valid_after).not.toBeNull();
  });

  it('should support user disable/enable flow', async () => {
    const hash = await bcrypt.hash('password123!', 4);

    const result = await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['disable@example.com', hash, 'user']
    );
    const userId = result.rows[0].id;

    // Disable user
    await testQuery('UPDATE users SET disabled = TRUE WHERE id = $1', [userId]);
    const disabled = await testQuery('SELECT disabled FROM users WHERE id = $1', [userId]);
    expect(disabled.rows[0].disabled).toBe(true);

    // Re-enable
    await testQuery('UPDATE users SET disabled = FALSE WHERE id = $1', [userId]);
    const enabled = await testQuery('SELECT disabled FROM users WHERE id = $1', [userId]);
    expect(enabled.rows[0].disabled).toBe(false);
  });

  it('should support project ownership and access', async () => {
    const hash = await bcrypt.hash('password123!', 4);

    // Create two users
    const owner = await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['owner@example.com', hash, 'user']
    );
    const member = await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member@example.com', hash, 'user']
    );

    const ownerId = owner.rows[0].id;
    const memberId = member.rows[0].id;

    // Create project
    const project = await testQuery(
      'INSERT INTO projects (name, api_key, owner_id) VALUES ($1, $2, $3) RETURNING id',
      ['Shared Project', 'api-key-shared', ownerId]
    );
    const projectId = project.rows[0].id;

    // Add member
    await testQuery(
      'INSERT INTO project_members (project_id, user_id, role, invited_by) VALUES ($1, $2, $3, $4)',
      [projectId, memberId, 'editor', ownerId]
    );

    // Verify access query works
    const accessResult = await testQuery(
      `SELECT p.id FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = $2
       WHERE p.id = $1 AND (p.owner_id = $2 OR pm.user_id = $2)`,
      [projectId, memberId]
    );
    expect(accessResult.rows).toHaveLength(1);

    // Verify non-member has no access
    const noAccessResult = await testQuery(
      `SELECT p.id FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = $2
       WHERE p.id = $1 AND (p.owner_id = $2 OR pm.user_id = $2)`,
      [projectId, '00000000-0000-0000-0000-000000000001']
    );
    expect(noAccessResult.rows).toHaveLength(0);
  });
});
