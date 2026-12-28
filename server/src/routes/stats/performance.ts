import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash } from '../../utils/filters.js';

/** Register performance analytics routes for Core Web Vitals and load metrics. */
export default async function performanceRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/performance - Core Web Vitals, per-page and per-device load metrics. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { byPage, vitals, byDevice, slowest, trend } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/performance', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);

      let dateFilter = '';
      let dateOnlyFilter = ''; // Date conditions only (no session filters) — safe for JOINed queries
      const dateParams: unknown[] = [projectId];
      let paramIdx = 2;
      if (dateValidation.start) { const c = ` AND created_at >= $${paramIdx}`; dateFilter += c; dateOnlyFilter += c; dateParams.push(dateValidation.start.toISOString()); paramIdx++; }
      if (dateValidation.end) { const c = ` AND created_at < $${paramIdx}`; dateFilter += c; dateOnlyFilter += c; dateParams.push(dateValidation.end.toISOString()); paramIdx++; }

      // Build segment filter
      const { filterClause, filterParams } = buildFilterClause(filters, paramIdx);
      dateParams.push(...filterParams);
      dateFilter += filterClause;
      paramIdx += filterParams.length;

      const trendDateFilter = dateFilter;
      const trendParams = dateParams;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'performance', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 300_000, async () => {
      const [byPage, vitals, byDevice, slowest, trend, crossTab, regressions, slowestDelta] = await Promise.all([
        // Performance by page
        query(`
          SELECT
            payload->>'url' as url,
            COUNT(*) as samples,
            ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time,
            ROUND(AVG((payload->>'fcp')::numeric), 0) as avg_fcp,
            ROUND(AVG((payload->>'lcp')::numeric), 0) as avg_lcp,
            ROUND(AVG((payload->>'cls')::numeric), 3) as avg_cls,
            ROUND(AVG(CASE WHEN payload->>'inp' ~ '^\\d+(\\.\\d+)?$' THEN (payload->>'inp')::numeric END), 0) as avg_inp
          FROM events
          WHERE project_id = $1 AND event_type = 'performance'
            AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'fcp' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'lcp' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'cls' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
          GROUP BY 1
          ORDER BY avg_load_time DESC
        `, dateParams),
        // Core Web Vitals summary
        query(`
          SELECT
            ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time,
            ROUND(AVG((payload->>'fcp')::numeric), 0) as avg_fcp,
            ROUND(AVG((payload->>'lcp')::numeric), 0) as avg_lcp,
            ROUND(AVG((payload->>'cls')::numeric), 3) as avg_cls,
            ROUND(AVG(CASE WHEN payload->>'inp' ~ '^\\d+(\\.\\d+)?$' THEN (payload->>'inp')::numeric END), 0) as avg_inp,
            COUNT(*) as total_samples
          FROM events
          WHERE project_id = $1 AND event_type = 'performance'
            AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'fcp' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'lcp' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'cls' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
        `, dateParams),
        // Performance by device type
        query(`
          WITH session_context AS (
            SELECT DISTINCT ON (session_id)
              session_id,
              (payload->>'screenWidth')::int as screen_width
            FROM events
            WHERE project_id = $1 AND event_type = 'context'
              AND payload->>'screenWidth' ~ '^\\d+$'${dateFilter}
            ORDER BY session_id, created_at ASC
          )
          SELECT
            CASE
              WHEN sc.screen_width >= 1024 THEN 'Desktop'
              WHEN sc.screen_width >= 768 THEN 'Tablet'
              ELSE 'Mobile'
            END as device,
            ROUND(AVG((p.payload->>'loadTime')::numeric), 0) as avg_load_time,
            COUNT(*) as samples
          FROM events p
          JOIN session_context sc ON p.session_id = sc.session_id
          WHERE p.project_id = $1 AND p.event_type = 'performance'
            AND p.payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'${dateOnlyFilter}
          GROUP BY 1
          ORDER BY samples DESC
        `, dateParams),
        // Slowest pages (top 5)
        query(`
          SELECT
            payload->>'url' as url,
            ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time
          FROM events
          WHERE project_id = $1 AND event_type = 'performance'
            AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
          GROUP BY 1
          ORDER BY avg_load_time DESC
          LIMIT 5
        `, dateParams),
        // Performance trend (daily averages for last 14 days or date range)
        query(`
          SELECT
            to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date,
            ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time,
            ROUND(AVG((payload->>'lcp')::numeric), 0) as avg_lcp
          FROM events
          WHERE project_id = $1
            AND event_type = 'performance'${trendDateFilter}
            AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
            AND payload->>'lcp' ~ '^\\d+(\\.\\d+)?$'
          GROUP BY 1
          ORDER BY 1
        `, trendParams),
        // Cross-tabulation: page x device with CWV values
        query(`
          WITH session_context AS (
            SELECT DISTINCT ON (session_id)
              session_id,
              CASE
                WHEN (payload->>'screenWidth')::int >= 1024 THEN 'Desktop'
                WHEN (payload->>'screenWidth')::int >= 768 THEN 'Tablet'
                ELSE 'Mobile'
              END as device
            FROM events
            WHERE project_id = $1 AND event_type = 'context'
              AND payload->>'screenWidth' ~ '^\\d+$'${dateOnlyFilter}
            ORDER BY session_id, created_at ASC
          )
          SELECT
            p.payload->>'url' as url,
            sc.device,
            COUNT(*) as samples,
            ROUND(AVG((p.payload->>'loadTime')::numeric), 0) as avg_load_time,
            ROUND(AVG((p.payload->>'fcp')::numeric), 0) as avg_fcp,
            ROUND(AVG((p.payload->>'lcp')::numeric), 0) as avg_lcp,
            ROUND(AVG((p.payload->>'cls')::numeric), 3) as avg_cls,
            ROUND(AVG(CASE WHEN p.payload->>'inp' ~ '^\\d+(\\.\\d+)?$' THEN (p.payload->>'inp')::numeric END), 0) as avg_inp
          FROM events p
          JOIN session_context sc ON p.session_id = sc.session_id
          WHERE p.project_id = $1 AND p.event_type = 'performance'
            AND p.payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
            AND p.payload->>'fcp' ~ '^\\d+(\\.\\d+)?$'
            AND p.payload->>'lcp' ~ '^\\d+(\\.\\d+)?$'
            AND p.payload->>'cls' ~ '^\\d+(\\.\\d+)?$'${dateOnlyFilter}
          GROUP BY 1, 2
          ORDER BY 1, 2
        `, dateParams),
        // Performance regressions: current CWV vs 7-day baseline
        query(`
          WITH baseline AS (
            SELECT
              ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time,
              ROUND(AVG((payload->>'lcp')::numeric), 0) as avg_lcp,
              ROUND(AVG((payload->>'cls')::numeric), 3) as avg_cls,
              ROUND(AVG((payload->>'fcp')::numeric), 0) as avg_fcp
            FROM events
            WHERE project_id = $1 AND event_type = 'performance'
              AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
              AND payload->>'lcp' ~ '^\\d+(\\.\\d+)?$'
              AND payload->>'cls' ~ '^\\d+(\\.\\d+)?$'
              AND payload->>'fcp' ~ '^\\d+(\\.\\d+)?$'
              AND created_at > NOW() - INTERVAL '7 days'
              AND created_at <= NOW() - INTERVAL '1 day'
          ),
          current_period AS (
            SELECT
              ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time,
              ROUND(AVG((payload->>'lcp')::numeric), 0) as avg_lcp,
              ROUND(AVG((payload->>'cls')::numeric), 3) as avg_cls,
              ROUND(AVG((payload->>'fcp')::numeric), 0) as avg_fcp,
              COUNT(*) as samples
            FROM events
            WHERE project_id = $1 AND event_type = 'performance'
              AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
              AND payload->>'lcp' ~ '^\\d+(\\.\\d+)?$'
              AND payload->>'cls' ~ '^\\d+(\\.\\d+)?$'
              AND payload->>'fcp' ~ '^\\d+(\\.\\d+)?$'
              AND created_at > CURRENT_DATE
          )
          SELECT
            b.avg_load_time as baseline_load_time,
            b.avg_lcp as baseline_lcp,
            b.avg_cls as baseline_cls,
            b.avg_fcp as baseline_fcp,
            c.avg_load_time as current_load_time,
            c.avg_lcp as current_lcp,
            c.avg_cls as current_cls,
            c.avg_fcp as current_fcp,
            c.samples,
            CASE WHEN b.avg_load_time > 0 THEN ROUND((c.avg_load_time - b.avg_load_time)::numeric / b.avg_load_time * 100, 1) ELSE NULL END as load_time_change,
            CASE WHEN b.avg_lcp > 0 THEN ROUND((c.avg_lcp - b.avg_lcp)::numeric / b.avg_lcp * 100, 1) ELSE NULL END as lcp_change,
            CASE WHEN b.avg_cls > 0 THEN ROUND((c.avg_cls - b.avg_cls)::numeric / b.avg_cls * 100, 1) ELSE NULL END as cls_change,
            CASE WHEN b.avg_fcp > 0 THEN ROUND((c.avg_fcp - b.avg_fcp)::numeric / b.avg_fcp * 100, 1) ELSE NULL END as fcp_change
          FROM baseline b, current_period c
        `, [projectId]),
        // Slowest pages with day-over-day delta
        query(`
          WITH today_perf AS (
            SELECT
              payload->>'url' as url,
              ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time
            FROM events
            WHERE project_id = $1 AND event_type = 'performance'
              AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
              AND created_at >= CURRENT_DATE${dateFilter}
            GROUP BY 1
          ),
          yesterday_perf AS (
            SELECT
              payload->>'url' as url,
              ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time
            FROM events
            WHERE project_id = $1 AND event_type = 'performance'
              AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'
              AND created_at >= CURRENT_DATE - INTERVAL '1 day'
              AND created_at < CURRENT_DATE
            GROUP BY 1
          )
          SELECT
            t.url,
            t.avg_load_time,
            y.avg_load_time as prev_avg_load_time,
            CASE WHEN y.avg_load_time > 0
              THEN ROUND((t.avg_load_time - y.avg_load_time)::numeric / y.avg_load_time * 100, 1)
              ELSE NULL
            END as delta_percent
          FROM today_perf t
          LEFT JOIN yesterday_perf y ON t.url = y.url
          ORDER BY t.avg_load_time DESC
          LIMIT 10
        `, dateParams),
      ]);

      return {
        byPage: byPage.rows,
        vitals: vitals.rows[0] ?? null,
        byDevice: byDevice.rows,
        slowest: slowest.rows,
        trend: trend.rows,
        crossTab: crossTab.rows,
        regressions: regressions.rows[0] ?? null,
        slowestDelta: slowestDelta.rows
      };
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching performance data', error);
    }
  });
}
