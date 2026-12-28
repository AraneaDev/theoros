import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash } from '../../utils/filters.js';

/** Register visitor analytics routes with new/returning breakdown and behavior comparison. */
export default async function visitorsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/visitors - Visitor-level analytics with new/returning breakdown, frequency, and behavior. Auth required.
   * @param startDate - ISO date filter start (defaults to last 30 days)
   * @param endDate - ISO date filter end
   * @param filter[*] - Segment filter params (device, browser, etc.)
   * @returns {{ data: { summary, trend, frequencyDistribution, behaviorComparison } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/visitors', {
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
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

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
        dateFilter = ` AND created_at > NOW() - INTERVAL '30 days'`;
      }

      // Build segment filter clause
      const { filterClause, filterParams } = buildFilterClause(filters, paramIdx);
      dateParams.push(...filterParams);
      dateFilter += filterClause;
      paramIdx += filterParams.length;

      // Determine the boundary date for new vs returning classification
      // New visitors: first event in events table falls within the date range
      // Returning visitors: first event is BEFORE the start date but has events within the range
      const boundaryDate = dateValidation.start
        ? `$${paramIdx}`
        : `NOW() - INTERVAL '30 days'`;
      const boundaryParams = [...dateParams];
      if (dateValidation.start) {
        boundaryParams.push(dateValidation.start.toISOString());
        paramIdx++;
      }

      // Determine date series range for trend query
      const seriesStart = dateValidation.start
        ? `$${paramIdx}::timestamptz`
        : `NOW() - INTERVAL '30 days'`;
      const seriesStartParams = [...boundaryParams];
      if (dateValidation.start) {
        seriesStartParams.push(dateValidation.start.toISOString());
        paramIdx++;
      }

      const seriesEnd = dateValidation.end
        ? `$${paramIdx}::timestamptz`
        : `NOW()`;
      const seriesEndParams = [...seriesStartParams];
      if (dateValidation.end) {
        seriesEndParams.push(dateValidation.end.toISOString());
        paramIdx++;
      }

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'visitors', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 60_000, async () => {
        const [summaryResult, trendResult, frequencyResult, behaviorResult] = await Promise.all([
          // 1. Summary: totalVisitors, newVisitors, returningVisitors, returnRate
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
              COUNT(*) as total_visitors,
              COUNT(*) FILTER (WHERE first_event >= ${boundaryDate}) as new_visitors,
              COUNT(*) FILTER (WHERE first_event < ${boundaryDate}) as returning_visitors
            FROM first_seen
          `, boundaryParams),

          // 2. Trend: daily new vs returning visitors
          query(`
            WITH date_series AS (
              SELECT generate_series(
                date_trunc('day', ${seriesStart}),
                date_trunc('day', ${seriesEnd} - INTERVAL '1 second'),
                '1 day'::interval
              )::date as date
            ),
            period_visitors AS (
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
            ),
            daily_activity AS (
              SELECT
                date_trunc('day', e.created_at)::date as date,
                e.visitor_id,
                fs.first_event
              FROM events e
              JOIN first_seen fs ON e.visitor_id = fs.visitor_id
              WHERE e.project_id = $1 AND e.visitor_id IS NOT NULL${dateFilter}
            ),
            daily_counts AS (
              SELECT
                date,
                COUNT(DISTINCT visitor_id) FILTER (WHERE first_event >= ${boundaryDate} AND date_trunc('day', first_event)::date = date) as new_visitors,
                COUNT(DISTINCT visitor_id) FILTER (WHERE first_event < ${boundaryDate}) as returning_visitors
              FROM daily_activity
              GROUP BY date
            )
            SELECT
              to_char(ds.date, 'YYYY-MM-DD') as date,
              COALESCE(dc.new_visitors, 0) as new_visitors,
              COALESCE(dc.returning_visitors, 0) as returning_visitors
            FROM date_series ds
            LEFT JOIN daily_counts dc ON ds.date = dc.date
            ORDER BY ds.date ASC
          `, seriesEndParams),

          // 3. Frequency distribution: sessions per visitor bucketed
          query(`
            WITH visitor_sessions AS (
              SELECT
                visitor_id,
                COUNT(DISTINCT session_id) as session_count
              FROM events
              WHERE project_id = $1 AND visitor_id IS NOT NULL${dateFilter}
              GROUP BY visitor_id
            ),
            bucketed AS (
              SELECT
                CASE
                  WHEN session_count = 1 THEN '1'
                  WHEN session_count = 2 THEN '2'
                  WHEN session_count BETWEEN 3 AND 5 THEN '3-5'
                  WHEN session_count BETWEEN 6 AND 10 THEN '6-10'
                  ELSE '11+'
                END as visits,
                CASE
                  WHEN session_count = 1 THEN 1
                  WHEN session_count = 2 THEN 2
                  WHEN session_count BETWEEN 3 AND 5 THEN 3
                  WHEN session_count BETWEEN 6 AND 10 THEN 4
                  ELSE 5
                END as sort_order
              FROM visitor_sessions
            )
            SELECT visits, COUNT(*) as count, MIN(sort_order) as sort_order
            FROM bucketed
            GROUP BY visits
            ORDER BY MIN(sort_order)
          `, dateParams),

          // 4. Behavior comparison: new vs returning session metrics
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
            ),
            visitor_type AS (
              SELECT
                visitor_id,
                CASE WHEN first_event >= ${boundaryDate} THEN 'new' ELSE 'returning' END as vtype
              FROM first_seen
            ),
            session_metrics AS (
              SELECT
                e.session_id,
                vt.vtype,
                COUNT(*) FILTER (WHERE e.event_type = 'pageview') as pageview_count,
                EXTRACT(EPOCH FROM (MAX(e.created_at) - MIN(e.created_at))) as duration_seconds
              FROM events e
              JOIN visitor_type vt ON e.visitor_id = vt.visitor_id
              WHERE e.project_id = $1 AND e.visitor_id IS NOT NULL${dateFilter}
              GROUP BY e.session_id, vt.vtype
            )
            SELECT
              vtype,
              ROUND(AVG(duration_seconds), 0) as avg_session_duration,
              ROUND(AVG(pageview_count), 1) as avg_pages_per_session,
              ROUND(
                COUNT(*) FILTER (WHERE pageview_count <= 1)::numeric
                / NULLIF(COUNT(*), 0) * 100, 1
              ) as bounce_rate
            FROM session_metrics
            GROUP BY vtype
          `, boundaryParams),
        ]);

        // Parse summary
        const summaryRow = summaryResult.rows[0] ?? {};
        const totalVisitors = Number.parseInt(summaryRow.total_visitors ?? '0', 10);
        const newVisitors = Number.parseInt(summaryRow.new_visitors ?? '0', 10);
        const returningVisitors = Number.parseInt(summaryRow.returning_visitors ?? '0', 10);
        const returnRate = totalVisitors > 0
          ? Math.round((returningVisitors / totalVisitors) * 100 * 10) / 10
          : 0;

        // Parse trend
        const trend = trendResult.rows.map((row: { date: string; new_visitors: string; returning_visitors: string }) => ({
          date: row.date,
          newVisitors: Number.parseInt(row.new_visitors ?? '0', 10),
          returningVisitors: Number.parseInt(row.returning_visitors ?? '0', 10),
        }));

        // Parse frequency distribution
        const frequencyDistribution = frequencyResult.rows.map((row: { visits: string; count: string }) => ({
          visits: row.visits,
          count: Number.parseInt(row.count ?? '0', 10),
        }));

        // Parse behavior comparison
        const newBehavior = behaviorResult.rows.find((r: { vtype: string }) => r.vtype === 'new');
        const returningBehavior = behaviorResult.rows.find((r: { vtype: string }) => r.vtype === 'returning');

        const behaviorComparison = {
          new: {
            avgSessionDuration: Number.parseFloat(newBehavior?.avg_session_duration ?? '0') || 0,
            avgPagesPerSession: Number.parseFloat(newBehavior?.avg_pages_per_session ?? '0') || 0,
            bounceRate: Number.parseFloat(newBehavior?.bounce_rate ?? '0') || 0,
          },
          returning: {
            avgSessionDuration: Number.parseFloat(returningBehavior?.avg_session_duration ?? '0') || 0,
            avgPagesPerSession: Number.parseFloat(returningBehavior?.avg_pages_per_session ?? '0') || 0,
            bounceRate: Number.parseFloat(returningBehavior?.bounce_rate ?? '0') || 0,
          },
        };

        return {
          summary: { totalVisitors, newVisitors, returningVisitors, returnRate },
          trend,
          frequencyDistribution,
          behaviorComparison,
        };
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching visitor analytics', error);
    }
  });

  /** GET /stats/:projectId/visitors/cohorts - Cohort retention analysis. Auth required.
   * @param segment - 'week' (default), 'source', 'device'
   * @param startDate - ISO date filter start (defaults to last 12 weeks)
   * @param endDate - ISO date filter end
   * @returns {{ data: { cohorts: Array<{ label, size, retention: { week_1, week_2, week_3, week_4 } }> } }} */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { segment?: string; startDate?: string; endDate?: string };
  }>('/stats/:projectId/visitors/cohorts', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { segment, startDate, endDate } = request.query as Record<string, string | undefined>;
      const segType = segment || 'week';
      if (!['week', 'source', 'device'].includes(segType)) {
        return badRequest(reply, 'segment must be "week", "source", or "device"');
      }

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const MIN_COHORT_SIZE = 3;

      const cohortKey = cacheKey(projectId, 'visitor-cohorts', { segment: segType, startDate, endDate });
      const { data: cohortResult, cacheHit } = await withCache(cohortKey, 120_000, async () => {
        // Build date range (default: last 12 weeks)
        let dateClause = `AND e.created_at > NOW() - INTERVAL '84 days'`;
        const params: unknown[] = [projectId];
        let paramIdx = 2;

        if (dateValidation.start) {
          dateClause = `AND e.created_at >= $${paramIdx}`;
          params.push(dateValidation.start.toISOString());
          paramIdx++;
        }
        if (dateValidation.end) {
          dateClause += ` AND e.created_at < $${paramIdx}`;
          params.push(dateValidation.end.toISOString());
          paramIdx++;
        }

        // Determine cohort label expression
        let cohortExpr: string;
        if (segType === 'source') {
          cohortExpr = `COALESCE(
            LOWER(regexp_replace(ctx.referrer, '^https?://([^/]+).*$', '\\1')),
            'direct'
          )`;
        } else if (segType === 'device') {
          cohortExpr = `CASE
            WHEN (ctx.w)::int >= 1024 THEN 'Desktop'
            WHEN (ctx.w)::int >= 768 THEN 'Tablet'
            ELSE 'Mobile'
          END`;
        } else {
          // week: acquisition week
          cohortExpr = `to_char(date_trunc('week', first_event), 'YYYY-MM-DD')`;
        }

        let cohortQuery: string;

        if (segType === 'week') {
          // Week-based cohort: group visitors by the week they first appeared
          cohortQuery = `
            WITH visitor_first AS (
              SELECT
                visitor_id,
                MIN(created_at) as first_event
              FROM events e
              WHERE e.project_id = $1 AND e.visitor_id IS NOT NULL ${dateClause}
              GROUP BY visitor_id
            ),
            visitor_activity AS (
              SELECT
                vf.visitor_id,
                ${cohortExpr} as cohort_label,
                vf.first_event,
                e.created_at
              FROM visitor_first vf
              JOIN events e ON e.visitor_id = vf.visitor_id AND e.project_id = $1
              WHERE e.created_at >= vf.first_event
            ),
            cohort_sizes AS (
              SELECT cohort_label, COUNT(DISTINCT visitor_id) as cohort_size
              FROM visitor_activity
              GROUP BY cohort_label
              HAVING COUNT(DISTINCT visitor_id) >= ${MIN_COHORT_SIZE}
            ),
            retention AS (
              SELECT
                va.cohort_label,
                COUNT(DISTINCT va.visitor_id) FILTER (
                  WHERE va.created_at >= va.first_event + INTERVAL '7 days'
                    AND va.created_at < va.first_event + INTERVAL '14 days'
                ) as week_1,
                COUNT(DISTINCT va.visitor_id) FILTER (
                  WHERE va.created_at >= va.first_event + INTERVAL '14 days'
                    AND va.created_at < va.first_event + INTERVAL '21 days'
                ) as week_2,
                COUNT(DISTINCT va.visitor_id) FILTER (
                  WHERE va.created_at >= va.first_event + INTERVAL '21 days'
                    AND va.created_at < va.first_event + INTERVAL '28 days'
                ) as week_3,
                COUNT(DISTINCT va.visitor_id) FILTER (
                  WHERE va.created_at >= va.first_event + INTERVAL '28 days'
                ) as week_4
              FROM visitor_activity va
              JOIN cohort_sizes cs ON va.cohort_label = cs.cohort_label
              GROUP BY va.cohort_label
            )
            SELECT
              cs.cohort_label as label,
              cs.cohort_size as size,
              COALESCE(r.week_1, 0) as week_1,
              COALESCE(r.week_2, 0) as week_2,
              COALESCE(r.week_3, 0) as week_3,
              COALESCE(r.week_4, 0) as week_4
            FROM cohort_sizes cs
            LEFT JOIN retention r ON cs.cohort_label = r.cohort_label
            ORDER BY cs.cohort_label ASC
            LIMIT 12
          `;
        } else {
          // Source or device segmentation
          // Source or device segmentation uses different payload fields
          cohortQuery = `
            WITH visitor_context AS (
              SELECT DISTINCT ON (e.visitor_id)
                e.visitor_id,
                ${segType === 'source'
                  ? `COALESCE(LOWER(regexp_replace(e.payload->>'referrer', '^https?://([^/]+).*$', '\\1')), 'direct')`
                  : `CASE WHEN (e.payload->>'w')::int >= 1024 THEN 'Desktop' WHEN (e.payload->>'w')::int >= 768 THEN 'Tablet' ELSE 'Mobile' END`
                } as cohort_label,
                e.created_at as first_event
              FROM events e
              WHERE e.project_id = $1 AND e.visitor_id IS NOT NULL ${dateClause}
                ${segType === 'source' ? '' : `AND e.payload->>'w' IS NOT NULL AND e.payload->>'w' ~ '^\\d+$'`}
              ORDER BY e.visitor_id, e.created_at ASC
            ),
            cohort_sizes AS (
              SELECT cohort_label, COUNT(*) as cohort_size
              FROM visitor_context
              GROUP BY cohort_label
              HAVING COUNT(*) >= ${MIN_COHORT_SIZE}
            ),
            retention AS (
              SELECT
                vc.cohort_label,
                COUNT(DISTINCT vc.visitor_id) FILTER (
                  WHERE e.created_at >= vc.first_event + INTERVAL '7 days'
                    AND e.created_at < vc.first_event + INTERVAL '14 days'
                ) as week_1,
                COUNT(DISTINCT vc.visitor_id) FILTER (
                  WHERE e.created_at >= vc.first_event + INTERVAL '14 days'
                    AND e.created_at < vc.first_event + INTERVAL '21 days'
                ) as week_2,
                COUNT(DISTINCT vc.visitor_id) FILTER (
                  WHERE e.created_at >= vc.first_event + INTERVAL '21 days'
                    AND e.created_at < vc.first_event + INTERVAL '28 days'
                ) as week_3,
                COUNT(DISTINCT vc.visitor_id) FILTER (
                  WHERE e.created_at >= vc.first_event + INTERVAL '28 days'
                ) as week_4
              FROM visitor_context vc
              JOIN cohort_sizes cs ON vc.cohort_label = cs.cohort_label
              JOIN events e ON e.visitor_id = vc.visitor_id AND e.project_id = $1
              GROUP BY vc.cohort_label
            )
            SELECT
              cs.cohort_label as label,
              cs.cohort_size as size,
              COALESCE(r.week_1, 0) as week_1,
              COALESCE(r.week_2, 0) as week_2,
              COALESCE(r.week_3, 0) as week_3,
              COALESCE(r.week_4, 0) as week_4
            FROM cohort_sizes cs
            LEFT JOIN retention r ON cs.cohort_label = r.cohort_label
            ORDER BY cs.cohort_size DESC
            LIMIT 20
          `;
        }

        const result = await query(cohortQuery, params);

        const cohorts = result.rows.map((row: Record<string, string>) => ({
          label: row.label,
          size: Number.parseInt(row.size || '0', 10),
          retention: {
            week_1: Number.parseInt(row.week_1 || '0', 10),
            week_2: Number.parseInt(row.week_2 || '0', 10),
            week_3: Number.parseInt(row.week_3 || '0', 10),
            week_4: Number.parseInt(row.week_4 || '0', 10),
          },
        }));

        return { cohorts, segment: segType };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: cohortResult };
    } catch (error) {
      return internalError(request, reply, 'Error fetching cohort data', error);
    }
  });
}
