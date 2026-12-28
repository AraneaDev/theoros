import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { withCache } from '../../cache.js';
import overviewRoutes from './overview.js';
import pagesRoutes from './pages.js';
import sessionsRoutes from './sessions.js';
import performanceRoutes from './performance.js';
import errorsRoutes from './errors.js';
import engagementRoutes from './engagement.js';
import attributionRoutes from './attribution.js';
import customEventsRoutes from './custom-events.js';
import clickPatternsRoutes from './click-patterns.js';
import funnelsRoutes from './funnels.js';
import trendsRoutes from './trends.js';
import visitorsRoutes from './visitors.js';

/**
 * Quick stats for WebSocket broadcasts (2 s debounce tier).
 * Returns totals, today's events, unique sessions, and unique pages.
 */
export async function computeQuickStats(projectId: string) {
  const { data } = await withCache(`ws:quick:${projectId}`, 15_000, async () => {
    const [totalResult, todayResult, sessionsResult, pagesResult] = await Promise.all([
      query(`SELECT count(*) as count FROM events WHERE project_id = $1 AND created_at > NOW() - INTERVAL '90 days'`, [projectId]),
      query('SELECT count(*) as count FROM events WHERE project_id = $1 AND created_at >= CURRENT_DATE', [projectId]),
      query(`SELECT count(distinct session_id) as count FROM events WHERE project_id = $1 AND created_at > NOW() - INTERVAL '30 days'`, [projectId]),
      query(`SELECT count(distinct payload->>'url') as count FROM events WHERE project_id = $1 AND event_type = 'pageview' AND created_at > NOW() - INTERVAL '30 days'`, [projectId])
    ]);

    return {
      total: totalResult.rows[0]?.count ?? '0',
      todayEvents: todayResult.rows[0]?.count ?? '0',
      uniqueSessions: sessionsResult.rows[0]?.count ?? '0',
      uniquePages: pagesResult.rows[0]?.count ?? '0'
    };
  });
  return data;
}

/**
 * Session metrics for WebSocket broadcasts (5 s debounce tier).
 * Returns bounce rate, avg events per session, and avg session duration.
 */
export async function computeSessionMetrics(projectId: string) {
  const { data } = await withCache(`ws:sessions:${projectId}`, 30_000, async () => {
    const result = await query(`
      WITH session_pages AS (
        SELECT
          session_id,
          COUNT(*) FILTER (WHERE event_type = 'pageview') as pageview_count
        FROM events
        WHERE project_id = $1 AND created_at > NOW() - INTERVAL '30 days'
        GROUP BY session_id
      ),
      session_times AS (
        SELECT
          session_id,
          COUNT(*) as event_count,
          MIN(created_at) as start_time,
          MAX(created_at) as end_time
        FROM events
        WHERE project_id = $1 AND created_at > NOW() - INTERVAL '30 days'
        GROUP BY session_id
      )
      SELECT
        ROUND(COUNT(*) FILTER (WHERE sp.pageview_count = 1)::numeric / NULLIF(COUNT(*), 0) * 100, 1) as bounce_rate,
        ROUND(AVG(st.event_count), 1) as avg_events_per_session,
        ROUND(AVG(EXTRACT(EPOCH FROM (st.end_time - st.start_time))), 0) as avg_session_duration_seconds
      FROM session_times st
      JOIN session_pages sp USING (session_id)
    `, [projectId]);

    const row = result.rows[0] || {};
    return {
      bounceRate: row.bounce_rate ?? 0,
      avgEventsPerSession: row.avg_events_per_session ?? 0,
      avgSessionDuration: row.avg_session_duration_seconds ?? 0
    };
  });
  return data;
}

/**
 * Breakdown data for WebSocket broadcasts (10 s debounce tier).
 * Returns device breakdown, top 5 pages, top 5 referrers, and top 5 entry pages.
 */
export async function computeBreakdowns(projectId: string) {
  const { data } = await withCache(`ws:breakdowns:${projectId}`, 15_000, async () => {
  const [deviceResult, topPagesResult, referrersResult, entryPagesResult] = await Promise.all([
    // Device breakdown
    query(`
      SELECT
        CASE
          WHEN (payload->>'w')::int >= 1024 THEN 'Desktop'
          WHEN (payload->>'w')::int >= 768 THEN 'Tablet'
          ELSE 'Mobile'
        END as device,
        COUNT(*) as count
      FROM events
      WHERE project_id = $1 AND payload->>'w' IS NOT NULL AND payload->>'w' ~ '^\\d+$'
        AND created_at > NOW() - INTERVAL '30 days'
      GROUP BY 1
      ORDER BY 2 DESC
    `, [projectId]),

    // Top 5 pages
    query(`
      SELECT payload->>'url' as url, count(*) as views
      FROM events
      WHERE project_id = $1 AND event_type = 'pageview'
        AND created_at > NOW() - INTERVAL '30 days'
      GROUP BY 1 ORDER BY 2 DESC LIMIT 5
    `, [projectId]),

    // Top 5 referrers (normalized to domain)
    query(`
      SELECT
        LOWER(regexp_replace(payload->>'referrer', '^https?://([^/]+).*$', '\\1')) as referrer,
        COUNT(*) as count
      FROM events
      WHERE project_id = $1 AND event_type = 'context' AND payload->>'referrer' IS NOT NULL AND payload->>'referrer' != ''
        AND created_at > NOW() - INTERVAL '30 days'
      GROUP BY 1
      ORDER BY 2 DESC
      LIMIT 5
    `, [projectId]),

    // Entry pages (first page per session)
    query(`
      WITH first_pages AS (
        SELECT DISTINCT ON (session_id)
          session_id,
          payload->>'url' as url
        FROM events
        WHERE project_id = $1 AND event_type = 'pageview'
          AND created_at > NOW() - INTERVAL '30 days'
        ORDER BY session_id, created_at ASC
      )
      SELECT url, COUNT(*) as entries
      FROM first_pages
      WHERE url IS NOT NULL
      GROUP BY url
      ORDER BY entries DESC
      LIMIT 5
    `, [projectId])
  ]);

  return {
    devices: deviceResult.rows,
    topPages: topPagesResult.rows,
    referrers: referrersResult.rows,
    entryPages: entryPagesResult.rows
  };
  });
  return data;
}

/** Register all stats sub-routes (overview, pages, sessions, performance, etc.). */
export default async function statsRoutes(fastify: FastifyInstance) {
  fastify.register(overviewRoutes);
  fastify.register(pagesRoutes);
  fastify.register(sessionsRoutes);
  fastify.register(performanceRoutes);
  fastify.register(errorsRoutes);
  fastify.register(engagementRoutes);
  fastify.register(attributionRoutes);
  fastify.register(customEventsRoutes);
  fastify.register(clickPatternsRoutes);
  fastify.register(funnelsRoutes);
  fastify.register(trendsRoutes);
  fastify.register(visitorsRoutes);
}
