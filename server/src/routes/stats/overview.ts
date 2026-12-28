import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange, validateTimezone } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash, isEmptyFilter } from '../../utils/filters.js';

// Limit concurrent overview requests to prevent connection pool exhaustion.
// Each overview request issues ~8 parallel DB queries (consolidated via CTEs);
// capping concurrency keeps total DB connections bounded.
const MAX_CONCURRENT_OVERVIEW = 3;
const MAX_QUEUE = 50;
const TIMEOUT_MS = 10_000;
let activeOverviewRequests = 0;
const overviewQueue: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];

async function acquireOverviewSlot(): Promise<void> {
  if (activeOverviewRequests < MAX_CONCURRENT_OVERVIEW) {
    activeOverviewRequests++;
    return;
  }
  if (overviewQueue.length >= MAX_QUEUE) {
    throw new Error('overloaded');
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = overviewQueue.findIndex(e => e.resolve === resolve);
      if (idx !== -1) overviewQueue.splice(idx, 1);
      reject(new Error('timeout'));
    }, TIMEOUT_MS);
    overviewQueue.push({
      resolve: () => { clearTimeout(timer); resolve(); },
      reject
    });
  });
}

function releaseOverviewSlot(): void {
  const next = overviewQueue.shift();
  if (next) {
    next.resolve();
  } else {
    activeOverviewRequests--;
  }
}

/** Register dashboard overview routes with aggregated metrics and prior-period comparison. */
export default async function overviewRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId - Dashboard overview with aggregates, charts, and prior-period comparison. Auth required.
   * @param startDate - ISO date filter start (defaults to last 30 days)
   * @param endDate - ISO date filter end
   * @param filter[*] - Segment filter params (device, browser, etc.)
   * @returns {{ data: { total, byType, chartData, recent, uniqueSessions, uniquePages, comparison, ... } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string; tz?: string } }>('/stats/:projectId', {
    config: {
      rateLimit: {
        max: 30,
        timeWindow: '1 minute',
        keyGenerator: (request) => {
          const user = (request as AuthRequest).user;
          return user?.id || request.ip;
        }
      }
    }
  }, async (request, reply) => {
    try {
      await acquireOverviewSlot();
    } catch (error: unknown) {
      if (error instanceof Error && (error.message === 'overloaded' || error.message === 'timeout')) {
        return reply.status(503).header('Retry-After', '5').send({ error: 'Service temporarily overloaded, please retry' });
      }
      throw error;
    }
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate, tz } = request.query as { startDate?: string; endDate?: string; tz?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Validate timezone (defaults to UTC)
      const timezone = validateTimezone(tz) || 'UTC';

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);

      // Default to last 30 days when no date range is specified
      const hasDateRange = dateValidation.start || dateValidation.end;
      let dateFilter = '';
      const dateParams: unknown[] = [projectId];
      let paramIdx = 2;

      if (hasDateRange) {
        if (dateValidation.start) { dateFilter += ` AND created_at >= $${paramIdx}`; dateParams.push(dateValidation.start.toISOString()); paramIdx++; }
        if (dateValidation.end) { dateFilter += ` AND created_at < $${paramIdx}`; dateParams.push(dateValidation.end.toISOString()); paramIdx++; }
      } else {
        dateFilter = '';
      }

      // Build segment filter clause
      const { filterClause, filterParams } = buildFilterClause(filters, paramIdx);
      dateParams.push(...filterParams);
      dateFilter += filterClause;
      paramIdx += filterParams.length;

      // Build prior-period date filter for comparison
      let priorDateFilter = '';
      const priorParams: unknown[] = [projectId];
      let periodDays = 30; // default comparison window

      if (hasDateRange && dateValidation.start && dateValidation.end) {
        const durationMs = dateValidation.end.getTime() - dateValidation.start.getTime();
        periodDays = Math.round(durationMs / (1000 * 60 * 60 * 24));
        const priorStart = new Date(dateValidation.start.getTime() - durationMs);
        const priorEnd = dateValidation.start;
        let priorIdx = 2;
        priorDateFilter = ` AND created_at >= $${priorIdx} AND created_at < $${priorIdx + 1}`;
        priorParams.push(priorStart.toISOString(), priorEnd.toISOString());
        priorIdx += 2;
        // Apply same segment filters to prior period
        if (!isEmptyFilter(filters)) {
          const priorFilterResult = buildFilterClause(filters, priorIdx);
          priorDateFilter += priorFilterResult.filterClause;
          priorParams.push(...priorFilterResult.filterParams);
        }
      } else {
        priorDateFilter = ` AND created_at > NOW() - INTERVAL '60 days' AND created_at <= NOW() - INTERVAL '30 days'`;
        // Apply segment filters to prior period default range too
        if (!isEmptyFilter(filters)) {
          const priorFilterResult = buildFilterClause(filters, 2);
          priorDateFilter += priorFilterResult.filterClause;
          priorParams.push(...priorFilterResult.filterParams);
        }
      }

      // Chart queries need timezone param appended
      const chartParams = [...dateParams, timezone];
      const chartTzIdx = chartParams.length;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'overview', { startDate, endDate, tz: timezone, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 60_000, async () => {
        const [
          aggregates, chartData, recent, activityBreakdowns,
          sessionMetrics, entryExitPages,
          priorCombined,
          visitorBreakdown
        ] = await Promise.all([
          // 1. Combined aggregates — totalEvents, byType, uniqueSessions, uniquePages,
          //    todayEvents, topPages, avgScrollDepth, errorCount, avgLoadTime in one query
          query(`
            WITH
              counts AS (
                SELECT
                  COUNT(*) as total,
                  COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE) as today
                FROM events
                WHERE project_id = $1${dateFilter}
              ),
              by_type AS (
                SELECT event_type, COUNT(*) as count
                FROM events
                WHERE project_id = $1${dateFilter}
                GROUP BY event_type
              ),
              sessions AS (
                SELECT COUNT(DISTINCT session_id) as count
                FROM events WHERE project_id = $1${dateFilter}
              ),
              visitors AS (
                SELECT COUNT(DISTINCT visitor_id) as count
                FROM events WHERE project_id = $1 AND visitor_id IS NOT NULL${dateFilter}
              ),
              pages AS (
                SELECT COUNT(DISTINCT payload->>'url') as count
                FROM events
                WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}
              ),
              top_pages AS (
                SELECT payload->>'url' as url, COUNT(*) as views
                FROM events
                WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}
                GROUP BY 1 ORDER BY 2 DESC LIMIT 25
              ),
              scroll_avg AS (
                SELECT ROUND(AVG((payload->>'depth')::numeric), 0) as avg_depth
                FROM events
                WHERE project_id = $1 AND event_type = 'scroll' AND payload->>'depth' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
              ),
              errors AS (
                SELECT COUNT(*) as error_count
                FROM events
                WHERE project_id = $1 AND event_type = 'error'${dateFilter}
              ),
              perf AS (
                SELECT ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load
                FROM events
                WHERE project_id = $1 AND event_type = 'performance' AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
              ),
              referrers AS (
                SELECT
                  LOWER(regexp_replace(payload->>'referrer', '^https?://([^/]+).*$', '\\1')) as referrer,
                  COUNT(*) as count
                FROM events
                WHERE project_id = $1 AND event_type = 'context'
                  AND payload->>'referrer' IS NOT NULL
                  AND payload->>'referrer' != ''${dateFilter}
                GROUP BY 1 ORDER BY 2 DESC LIMIT 10
              )
            SELECT
              json_build_object(
                'total', (SELECT total FROM counts),
                'today', (SELECT today FROM counts),
                'byType', (SELECT COALESCE(json_agg(json_build_object('event_type', event_type, 'count', count)), '[]'::json) FROM by_type),
                'uniqueVisitors', (SELECT count FROM visitors),
                'uniqueSessions', (SELECT count FROM sessions),
                'uniquePages', (SELECT count FROM pages),
                'topPages', (SELECT COALESCE(json_agg(json_build_object('url', url, 'views', views)), '[]'::json) FROM top_pages),
                'avgScrollDepth', (SELECT avg_depth FROM scroll_avg),
                'errorCount', (SELECT error_count FROM errors),
                'avgLoadTime', (SELECT avg_load FROM perf),
                'topReferrers', (SELECT COALESCE(json_agg(json_build_object('referrer', referrer, 'count', count)), '[]'::json) FROM referrers)
              ) as data
          `, dateParams),
          // 2. Chart Data (30 days default or date range) — timezone-aware
          query(
            `SELECT to_char(date_trunc('day', created_at AT TIME ZONE $${chartTzIdx}), 'YYYY-MM-DD') as date, count(*) as count
             FROM events
             WHERE project_id = $1${dateFilter}
             GROUP BY 1 ORDER BY 1 ASC`,
            chartParams
          ),
          // 3. Recent events
          query(`SELECT id, event_type, element_selector, session_id, payload, created_at FROM events WHERE project_id = $1${dateFilter} ORDER BY created_at DESC LIMIT 50`, dateParams),
          // 4. Activity breakdowns CTE: hourly, day-of-week, device, country, top clicked, outbound
          query(`
            WITH
              hourly AS (
                SELECT EXTRACT(HOUR FROM created_at)::int as hour, COUNT(*) as count
                FROM events WHERE project_id = $1${dateFilter}
                GROUP BY 1 ORDER BY 1
              ),
              dow AS (
                SELECT EXTRACT(DOW FROM created_at)::int as day, COUNT(*) as count
                FROM events WHERE project_id = $1${dateFilter}
                GROUP BY 1 ORDER BY 1
              ),
              devices AS (
                SELECT
                  CASE WHEN (payload->>'w')::int >= 1024 THEN 'Desktop'
                       WHEN (payload->>'w')::int >= 768 THEN 'Tablet'
                       ELSE 'Mobile' END as device,
                  COUNT(*) as count
                FROM events
                WHERE project_id = $1 AND payload->>'w' IS NOT NULL AND payload->>'w' ~ '^\\d+$'${dateFilter}
                GROUP BY 1 ORDER BY 2 DESC
              ),
              countries AS (
                SELECT country_code, COUNT(DISTINCT session_id) as sessions
                FROM events WHERE project_id = $1 AND country_code IS NOT NULL${dateFilter}
                GROUP BY country_code ORDER BY sessions DESC LIMIT 20
              ),
              top_clicks AS (
                SELECT payload->>'text' as text, COUNT(*) as clicks
                FROM events
                WHERE project_id = $1 AND event_type = 'click'
                  AND payload->>'text' IS NOT NULL AND payload->>'text' != ''${dateFilter}
                GROUP BY 1 ORDER BY 2 DESC LIMIT 10
              ),
              outbound AS (
                SELECT payload->>'url' as url, COUNT(*) as clicks
                FROM events WHERE project_id = $1 AND event_type = 'outbound'${dateFilter}
                GROUP BY 1 ORDER BY 2 DESC LIMIT 10
              )
            SELECT json_build_object(
              'hourly', (SELECT COALESCE(json_agg(json_build_object('hour', hour, 'count', count)), '[]'::json) FROM hourly),
              'dow', (SELECT COALESCE(json_agg(json_build_object('day', day, 'count', count)), '[]'::json) FROM dow),
              'devices', (SELECT COALESCE(json_agg(json_build_object('device', device, 'count', count)), '[]'::json) FROM devices),
              'countries', (SELECT COALESCE(json_agg(json_build_object('country_code', country_code, 'sessions', sessions)), '[]'::json) FROM countries),
              'topClicks', (SELECT COALESCE(json_agg(json_build_object('text', text, 'clicks', clicks)), '[]'::json) FROM top_clicks),
              'outbound', (SELECT COALESCE(json_agg(json_build_object('url', url, 'clicks', clicks)), '[]'::json) FROM outbound)
            ) as data
          `, dateParams),
          // 5. Bounce Rate & Session Quality
          query(`
            WITH session_pages AS (
              SELECT
                session_id,
                COUNT(*) FILTER (WHERE event_type = 'pageview') as pageview_count
              FROM events
              WHERE project_id = $1${dateFilter}
              GROUP BY session_id
            ),
            session_times AS (
              SELECT
                session_id,
                COUNT(*) as event_count,
                MIN(created_at) as start_time,
                MAX(created_at) as end_time
              FROM events
              WHERE project_id = $1${dateFilter}
              GROUP BY session_id
            )
            SELECT
              ROUND(COUNT(*) FILTER (WHERE sp.pageview_count = 1)::numeric / NULLIF(COUNT(*), 0) * 100, 1) as bounce_rate,
              ROUND(AVG(st.event_count), 1) as avg_events_per_session,
              ROUND(AVG(EXTRACT(EPOCH FROM (st.end_time - st.start_time))), 0) as avg_session_duration_seconds
            FROM session_times st
            JOIN session_pages sp USING (session_id)
          `, dateParams),
          // 6. Entry & Exit Pages CTE
          query(`
            WITH
              first_pages AS (
                SELECT DISTINCT ON (session_id) session_id, payload->>'url' as url
                FROM events WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}
                ORDER BY session_id, created_at ASC
              ),
              last_pages AS (
                SELECT DISTINCT ON (session_id) session_id, payload->>'url' as url
                FROM events WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}
                ORDER BY session_id, created_at DESC
              ),
              entry_agg AS (
                SELECT url, COUNT(*) as entries FROM first_pages WHERE url IS NOT NULL GROUP BY url ORDER BY entries DESC LIMIT 10
              ),
              exit_agg AS (
                SELECT url, COUNT(*) as exits FROM last_pages WHERE url IS NOT NULL GROUP BY url ORDER BY exits DESC LIMIT 10
              )
            SELECT json_build_object(
              'entries', (SELECT COALESCE(json_agg(json_build_object('url', url, 'entries', entries)), '[]'::json) FROM entry_agg),
              'exits', (SELECT COALESCE(json_agg(json_build_object('url', url, 'exits', exits)), '[]'::json) FROM exit_agg)
            ) as data
          `, dateParams),
          // 7. Prior-period combined: aggregates + session metrics in one CTE query
          query(`
            WITH
              prior_pageviews AS (
                SELECT COUNT(*) as count
                FROM events
                WHERE project_id = $1 AND event_type = 'pageview'${priorDateFilter}
              ),
              prior_sessions AS (
                SELECT COUNT(DISTINCT session_id) as count
                FROM events WHERE project_id = $1${priorDateFilter}
              ),
              prior_visitors AS (
                SELECT COUNT(DISTINCT visitor_id) as count
                FROM events WHERE project_id = $1 AND visitor_id IS NOT NULL${priorDateFilter}
              ),
              prior_errors AS (
                SELECT COUNT(*) as error_count
                FROM events
                WHERE project_id = $1 AND event_type = 'error'${priorDateFilter}
              ),
              prior_session_pages AS (
                SELECT
                  session_id,
                  COUNT(*) FILTER (WHERE event_type = 'pageview') as pageview_count
                FROM events
                WHERE project_id = $1${priorDateFilter}
                GROUP BY session_id
              ),
              prior_session_times AS (
                SELECT
                  session_id,
                  MIN(created_at) as start_time,
                  MAX(created_at) as end_time
                FROM events
                WHERE project_id = $1${priorDateFilter}
                GROUP BY session_id
              ),
              prior_session_metrics AS (
                SELECT
                  ROUND(COUNT(*) FILTER (WHERE psp.pageview_count = 1)::numeric / NULLIF(COUNT(*), 0) * 100, 1) as bounce_rate,
                  ROUND(AVG(EXTRACT(EPOCH FROM (pst.end_time - pst.start_time))), 0) as avg_session_duration_seconds
                FROM prior_session_times pst
                JOIN prior_session_pages psp USING (session_id)
              )
            SELECT
              json_build_object(
                'pageviews', (SELECT count FROM prior_pageviews),
                'sessions', (SELECT count FROM prior_sessions),
                'visitors', (SELECT count FROM prior_visitors),
                'errorCount', (SELECT error_count FROM prior_errors),
                'bounceRate', (SELECT bounce_rate FROM prior_session_metrics),
                'avgSessionDuration', (SELECT avg_session_duration_seconds FROM prior_session_metrics)
              ) as data
          `, priorParams),
          // 9. New vs returning visitor breakdown
          query(`
            WITH period_visitors AS (
              SELECT DISTINCT visitor_id
              FROM events
              WHERE project_id = $1 AND visitor_id IS NOT NULL${dateFilter}
            ),
            first_seen AS (
              SELECT visitor_id, MIN(created_at) as first_event
              FROM events
              WHERE project_id = $1 AND visitor_id IS NOT NULL
                AND visitor_id IN (SELECT visitor_id FROM period_visitors)
              GROUP BY visitor_id
            )
            SELECT
              COUNT(*) FILTER (WHERE first_event >= ${dateValidation.start ? `$${paramIdx}` : `NOW() - INTERVAL '30 days'`}) as new_visitors,
              COUNT(*) FILTER (WHERE first_event < ${dateValidation.start ? `$${paramIdx}` : `NOW() - INTERVAL '30 days'`}) as returning_visitors
            FROM first_seen
          `, dateValidation.start ? [...dateParams, dateValidation.start.toISOString()] : dateParams),
        ]);

        // Extract combined aggregates
        const agg = aggregates.rows[0]?.data ?? {};
        const activity = activityBreakdowns.rows[0]?.data ?? {};
        const entryExit = entryExitPages.rows[0]?.data ?? {};

        // Extract current-period pageview count from byType for comparison
        const currentPageviews = (agg.byType ?? [])
          .find((t: { event_type: string; count: string }) => t.event_type === 'pageview')?.count ?? '0';

        // Extract prior-period aggregates (combined query)
        const priorAgg = priorCombined.rows[0]?.data ?? {};

        // Helper to compute change percent
        function changePercent(current: number, prior: number): number | null {
          if (prior === 0 && current === 0) return 0;
          if (prior === 0) return null;
          return Math.round(((current - prior) / prior) * 100 * 10) / 10;
        }

        const curPageviews = Number.parseFloat(currentPageviews) || 0;
        const curSessions = Number.parseFloat(agg.uniqueSessions ?? '0') || 0;
        const curVisitors = Number.parseFloat(agg.uniqueVisitors ?? '0') || 0;
        const curBounceRate = Number.parseFloat(sessionMetrics.rows[0]?.bounce_rate ?? '0') || 0;
        const curAvgDuration = Number.parseFloat(sessionMetrics.rows[0]?.avg_session_duration_seconds ?? '0') || 0;
        const curErrors = Number.parseFloat(agg.errorCount ?? '0') || 0;

        const priPageviews = Number.parseFloat(priorAgg.pageviews ?? '0') || 0;
        const priSessions = Number.parseFloat(priorAgg.sessions ?? '0') || 0;
        const priVisitors = Number.parseFloat(priorAgg.visitors ?? '0') || 0;
        const priBounceRate = Number.parseFloat(priorAgg.bounceRate ?? '0') || 0;
        const priAvgDuration = Number.parseFloat(priorAgg.avgSessionDuration ?? '0') || 0;
        const priErrors = Number.parseFloat(priorAgg.errorCount ?? '0') || 0;

        // Determine if prior period had any data
        const hasPriorData = priPageviews > 0 || priSessions > 0;

        const comparison = hasPriorData ? {
          periodDays,
          pageviews: {
            current: curPageviews,
            prior: priPageviews,
            change_percent: changePercent(curPageviews, priPageviews)
          },
          sessions: {
            current: curSessions,
            prior: priSessions,
            change_percent: changePercent(curSessions, priSessions)
          },
          visitors: {
            current: curVisitors,
            prior: priVisitors,
            change_percent: changePercent(curVisitors, priVisitors)
          },
          bounceRate: {
            current: curBounceRate,
            prior: priBounceRate,
            change_percent: changePercent(curBounceRate, priBounceRate)
          },
          avgDuration: {
            current: curAvgDuration,
            prior: priAvgDuration,
            change_percent: changePercent(curAvgDuration, priAvgDuration)
          },
          errors: {
            current: curErrors,
            prior: priErrors,
            change_percent: changePercent(curErrors, priErrors)
          }
        } : null;

        // Build topCountries with percentage
        const countryRows = (activity.countries ?? []) as Array<{ country_code: string; sessions: string }>;
        const totalCountrySessions = countryRows.reduce((sum: number, r: { sessions: string }) => sum + Number.parseInt(r.sessions, 10), 0);
        const topCountries = countryRows.map((r: { country_code: string; sessions: string }) => ({
          country_code: r.country_code,
          sessions: r.sessions,
          percentage: totalCountrySessions > 0
            ? (Number.parseInt(r.sessions, 10) / totalCountrySessions * 100).toFixed(1)
            : '0',
        }));

        // Extract new/returning visitor counts
        const vb = visitorBreakdown.rows[0] ?? {};

        return {
          total: agg.total ?? '0',
          byType: agg.byType ?? [],
          chartData: chartData.rows,
          recent: recent.rows,
          uniqueVisitors: agg.uniqueVisitors ?? '0',
          newVisitors: vb.new_visitors ?? '0',
          returningVisitors: vb.returning_visitors ?? '0',
          uniqueSessions: agg.uniqueSessions ?? '0',
          uniquePages: agg.uniquePages ?? '0',
          todayEvents: agg.today ?? '0',
          topPages: agg.topPages ?? [],
          hourlyActivity: activity.hourly ?? [],
          bounceRate: sessionMetrics.rows[0]?.bounce_rate ?? null,
          avgEventsPerSession: sessionMetrics.rows[0]?.avg_events_per_session ?? null,
          avgSessionDuration: sessionMetrics.rows[0]?.avg_session_duration_seconds ?? null,
          deviceBreakdown: activity.devices ?? [],
          exitPages: entryExit.exits ?? [],
          dayOfWeekActivity: activity.dow ?? [],
          topClickedElements: activity.topClicks ?? [],
          entryPages: entryExit.entries ?? [],
          topReferrers: agg.topReferrers ?? [],
          avgScrollDepth: agg.avgScrollDepth ?? null,
          errorCount: agg.errorCount ?? '0',
          avgLoadTime: agg.avgLoadTime ?? null,
          topCountries,
          topOutbound: activity.outbound ?? [],
          comparison
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching stats', error);
    } finally {
      releaseOverviewSlot();
    }
  });
}
