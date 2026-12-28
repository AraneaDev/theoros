/**
 * Integration test: Stats queries with real PostgreSQL.
 * Validates the complex SQL queries return correct aggregations.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { setupDatabase, teardownDatabase, testQuery, truncateAll } from './setup.js';
import bcrypt from 'bcryptjs';

describe('Stats Integration', () => {
  let projectId: string;

  beforeAll(async () => {
    await setupDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await truncateAll();

    const hash = await bcrypt.hash('testpassword123!', 4);
    const userResult = await testQuery(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['stats@example.com', hash, 'admin']
    );
    const userId = userResult.rows[0].id;

    const projectResult = await testQuery(
      'INSERT INTO projects (name, api_key, owner_id) VALUES ($1, $2, $3) RETURNING id',
      ['Stats Project', 'stats-api-key', userId]
    );
    projectId = projectResult.rows[0].id;
  });

  it('should aggregate event counts by type correctly', async () => {
    const events = [
      { type: 'pageview', count: 10 },
      { type: 'click', count: 5 },
      { type: 'scroll', count: 3 },
    ];

    for (const e of events) {
      for (let i = 0; i < e.count; i++) {
        await testQuery(
          `INSERT INTO events (project_id, session_id, event_type, payload) VALUES ($1, $2, $3, $4)`,
          [projectId, `session-${i}`, e.type, JSON.stringify({ url: 'https://example.com/' })]
        );
      }
    }

    const result = await testQuery(
      `SELECT event_type, COUNT(*) as count FROM events WHERE project_id = $1 GROUP BY event_type ORDER BY count DESC`,
      [projectId]
    );

    expect(result.rows).toHaveLength(3);
    expect(result.rows[0].event_type).toBe('pageview');
    expect(Number.parseInt(result.rows[0].count)).toBe(10);
    expect(result.rows[1].event_type).toBe('click');
    expect(Number.parseInt(result.rows[1].count)).toBe(5);
  });

  it('should compute page views with visitor counts', async () => {
    // Multiple sessions visiting same pages
    const visits = [
      { session: 's1', url: 'https://example.com/' },
      { session: 's1', url: 'https://example.com/about' },
      { session: 's2', url: 'https://example.com/' },
      { session: 's3', url: 'https://example.com/' },
      { session: 's3', url: 'https://example.com/contact' },
    ];

    for (const v of visits) {
      await testQuery(
        `INSERT INTO events (project_id, session_id, visitor_id, event_type, payload) VALUES ($1, $2, $3, $4, $5)`,
        [projectId, v.session, `visitor-${v.session}`, 'pageview', JSON.stringify({ url: v.url })]
      );
    }

    const result = await testQuery(
      `SELECT payload->>'url' as url, COUNT(*) as views, COUNT(DISTINCT visitor_id) as visitors
       FROM events WHERE project_id = $1 AND event_type = 'pageview'
       GROUP BY payload->>'url' ORDER BY views DESC`,
      [projectId]
    );

    expect(result.rows).toHaveLength(3);
    // Homepage: 3 views, 3 visitors
    expect(result.rows[0].url).toBe('https://example.com/');
    expect(Number.parseInt(result.rows[0].views)).toBe(3);
    expect(Number.parseInt(result.rows[0].visitors)).toBe(3);
  });

  it('should compute chart data grouped by date', async () => {
    // Insert events across multiple days
    for (let daysAgo = 0; daysAgo < 7; daysAgo++) {
      const numEvents = daysAgo + 1;
      for (let i = 0; i < numEvents; i++) {
        await testQuery(
          `INSERT INTO events (project_id, session_id, event_type, payload, created_at)
           VALUES ($1, $2, $3, $4, NOW() - INTERVAL '${daysAgo} days')`,
          [projectId, `s-${daysAgo}-${i}`, 'pageview', JSON.stringify({ url: 'https://example.com/' })]
        );
      }
    }

    const result = await testQuery(
      `SELECT DATE(created_at) as date, COUNT(*) as count
       FROM events WHERE project_id = $1
       GROUP BY DATE(created_at) ORDER BY date DESC`,
      [projectId]
    );

    expect(result.rows.length).toBeGreaterThanOrEqual(7);
    // Today should have 1 event (daysAgo=0, numEvents=1)
    expect(Number.parseInt(result.rows[0].count)).toBe(1);
  });

  it('should compute session-level metrics', async () => {
    // Create sessions with different durations
    const now = new Date();
    const sessions = [
      { id: 's1', events: 5, durationMs: 120000 }, // 2 min
      { id: 's2', events: 1, durationMs: 0 },       // bounce (1 event)
      { id: 's3', events: 10, durationMs: 600000 }, // 10 min
    ];

    for (const s of sessions) {
      for (let i = 0; i < s.events; i++) {
        const timestamp = new Date(now.getTime() - s.durationMs + (i * (s.durationMs / Math.max(s.events - 1, 1))));
        await testQuery(
          `INSERT INTO events (project_id, session_id, event_type, payload, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [projectId, s.id, 'pageview', JSON.stringify({ url: 'https://example.com/' }), timestamp.toISOString()]
        );
      }
    }

    // Bounce rate (sessions with only 1 event)
    const bounceResult = await testQuery(
      `SELECT
         COUNT(DISTINCT session_id) as total_sessions,
         COUNT(DISTINCT session_id) FILTER (WHERE cnt = 1) as bounces
       FROM (
         SELECT session_id, COUNT(*) as cnt
         FROM events WHERE project_id = $1
         GROUP BY session_id
       ) sub`,
      [projectId]
    );
    expect(Number.parseInt(bounceResult.rows[0].total_sessions)).toBe(3);
    expect(Number.parseInt(bounceResult.rows[0].bounces)).toBe(1);
  });

});
