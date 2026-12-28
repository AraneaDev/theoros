/**
 * Integration test: Ingest -> Retrieval round-trip with real PostgreSQL.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupDatabase, teardownDatabase, testQuery, truncateAll } from './setup.js';
import bcrypt from 'bcryptjs';

describe('Ingest Integration', () => {
  let projectId: string;
  let apiKey: string;

  beforeAll(async () => {
    await setupDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await truncateAll();

    // Create a test user
    const hash = await bcrypt.hash('testpassword123!', 4);
    const userResult = await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['test@example.com', hash, 'admin']
    );
    const userId = userResult.rows[0].id;

    // Create a test project
    apiKey = 'test-api-key-' + Date.now();
    const projectResult = await testQuery(
      'INSERT INTO projects (name, api_key, owner_id) VALUES ($1, $2, $3) RETURNING id',
      ['Test Project', apiKey, userId]
    );
    projectId = projectResult.rows[0].id;
  });

  it('should store and retrieve pageview events', async () => {
    // Insert events directly (simulating ingest)
    await testQuery(
      `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
      [projectId, 'session-1', 'pageview', JSON.stringify({ url: 'https://example.com/home' })]
    );
    await testQuery(
      `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
      [projectId, 'session-1', 'pageview', JSON.stringify({ url: 'https://example.com/about' })]
    );

    // Query events back
    const result = await testQuery(
      'SELECT * FROM events WHERE project_id = $1 ORDER BY created_at',
      [projectId]
    );

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].event_type).toBe('pageview');
    expect(result.rows[0].payload.url).toBe('https://example.com/home');
    expect(result.rows[1].payload.url).toBe('https://example.com/about');
  });

  it('should compute correct stats from real data', async () => {
    // Insert varied events
    const events = [
      { session: 's1', type: 'pageview', payload: { url: 'https://example.com/' } },
      { session: 's1', type: 'click', payload: { url: 'https://example.com/', tagName: 'button' } },
      { session: 's2', type: 'pageview', payload: { url: 'https://example.com/about' } },
      { session: 's2', type: 'pageview', payload: { url: 'https://example.com/contact' } },
      { session: 's3', type: 'pageview', payload: { url: 'https://example.com/' } },
    ];

    for (const e of events) {
      await testQuery(
        `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
        [projectId, e.session, e.type, JSON.stringify(e.payload)]
      );
    }

    // Verify total events
    const totalResult = await testQuery(
      'SELECT COUNT(*) as total FROM events WHERE project_id = $1',
      [projectId]
    );
    expect(Number.parseInt(totalResult.rows[0].total)).toBe(5);

    // Verify unique sessions
    const sessionResult = await testQuery(
      'SELECT COUNT(DISTINCT session_id) as sessions FROM events WHERE project_id = $1',
      [projectId]
    );
    expect(Number.parseInt(sessionResult.rows[0].sessions)).toBe(3);

    // Verify unique pages (pageview event type)
    const pageResult = await testQuery(
      `SELECT COUNT(DISTINCT payload->>'url') as pages FROM events WHERE project_id = $1 AND event_type = 'pageview'`,
      [projectId]
    );
    expect(Number.parseInt(pageResult.rows[0].pages)).toBe(3);
  });

  it('should handle JSONB payload queries correctly', async () => {
    await testQuery(
      `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
      [projectId, 's1', 'click', JSON.stringify({ url: 'https://example.com/', x: 100, y: 200, tagName: 'button', text: 'Submit' })]
    );

    // Query using JSONB operators
    const result = await testQuery(
      `SELECT payload->>'text' as text, (payload->>'x')::int as x FROM events WHERE project_id = $1 AND event_type = 'click'`,
      [projectId]
    );

    expect(result.rows[0].text).toBe('Submit');
    expect(result.rows[0].x).toBe(100);
  });

  it('should enforce project foreign key constraint', async () => {
    const fakeProjectId = '00000000-0000-0000-0000-000000000000';
    await expect(testQuery(
      `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
      [fakeProjectId, 's1', 'pageview', JSON.stringify({ url: 'https://example.com/' })]
    )).rejects.toThrow();
  });

  it('should support data retention cleanup queries', async () => {
    // Insert an old event. Migrations only create partitions for this month and the next.
    await testQuery(
      `CREATE TABLE events_2000 PARTITION OF events FOR VALUES FROM ('2000-01-01') TO ('2001-01-01')`
    );
    await testQuery(
      `INSERT INTO events (project_id, session_id, event_type, payload, created_at)
       VALUES ($1, $2, $3, $4, '2000-06-01')`,
      [projectId, 's-old', 'pageview', JSON.stringify({ url: 'https://example.com/old' })]
    );

    // Insert a recent event
    await testQuery(
      `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
      [projectId, 's-new', 'pageview', JSON.stringify({ url: 'https://example.com/new' })]
    );

    // Delete events older than 7 days
    const deleteResult = await testQuery(
      `DELETE FROM events WHERE created_at < NOW() - INTERVAL '7 days'`
    );
    expect(deleteResult.rowCount).toBe(1);

    // Verify only the recent event remains
    const remaining = await testQuery('SELECT * FROM events WHERE project_id = $1', [projectId]);
    expect(remaining.rows).toHaveLength(1);
    expect(remaining.rows[0].payload.url).toBe('https://example.com/new');
  });
});
