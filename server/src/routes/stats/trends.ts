import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange, validateTimezone } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash } from '../../utils/filters.js';

const VALID_METRICS = ['pageviews', 'sessions', 'errors', 'performance', 'outbound'] as const;
const VALID_GRANULARITIES = ['day', 'week', 'month'] as const;

type Metric = typeof VALID_METRICS[number];
type Granularity = typeof VALID_GRANULARITIES[number];

/** Register time-series trend routes with configurable metric and granularity. */
export default async function trendsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/trends - Time-series trend for a metric with prior-period comparison. Auth required.
   * @param metric - Required: pageviews, sessions, errors, or performance
   * @param granularity - Required: day, week, or month
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { trend: Array<{ date, count }>, summary: { total, average, change_percent } } }} */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { metric?: string; granularity?: string; startDate?: string; endDate?: string; tz?: string };
  }>('/stats/:projectId/trends', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { metric, granularity, startDate, endDate, tz } = request.query;

      if (!metric || !VALID_METRICS.includes(metric as Metric)) {
        return badRequest(reply, `Invalid metric. Must be one of: ${VALID_METRICS.join(', ')}`);
      }
      if (!granularity || !VALID_GRANULARITIES.includes(granularity as Granularity)) {
        return badRequest(reply, `Invalid granularity. Must be one of: ${VALID_GRANULARITIES.join(', ')}`);
      }

      const validatedMetric = metric as Metric;
      const validatedGranularity = granularity as Granularity;

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const timezone = validateTimezone(tz) || 'UTC';

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);

      const hasDateRange = dateValidation.start || dateValidation.end;

      // Build date filter for current period
      let dateFilter = '';
      const dateParams: unknown[] = [projectId];
      let paramIdx = 2;

      if (hasDateRange) {
        if (dateValidation.start) { dateFilter += ` AND created_at >= $${paramIdx}`; dateParams.push(dateValidation.start.toISOString()); paramIdx++; }
        if (dateValidation.end) { dateFilter += ` AND created_at < $${paramIdx}`; dateParams.push(dateValidation.end.toISOString()); paramIdx++; }
      } else {
        dateFilter = '';
      }

      // Build segment filter
      const { filterClause, filterParams: segmentParams } = buildFilterClause(filters, paramIdx);
      dateParams.push(...segmentParams);
      dateFilter += filterClause;
      paramIdx += segmentParams.length;

      // Build prior period filter for change_percent calculation
      let priorDateFilter = '';
      const priorParams: unknown[] = [projectId];
      let priorIdx = 2;

      if (hasDateRange && dateValidation.start && dateValidation.end) {
        const duration = dateValidation.end.getTime() - dateValidation.start.getTime();
        const priorStart = new Date(dateValidation.start.getTime() - duration);
        const priorEnd = dateValidation.start;
        priorDateFilter = ` AND created_at >= $${priorIdx} AND created_at < $${priorIdx + 1}`;
        priorParams.push(priorStart.toISOString(), priorEnd.toISOString());
        priorIdx += 2;
      } else {
        priorDateFilter = ` AND created_at > NOW() - INTERVAL '60 days' AND created_at <= NOW() - INTERVAL '30 days'`;
      }

      // Apply segment filters to prior period too
      const { filterClause: priorFilterClause, filterParams: priorSegmentParams } = buildFilterClause(filters, priorIdx);
      priorParams.push(...priorSegmentParams);
      priorDateFilter += priorFilterClause;

      const granMap: Record<string, number> = { day: 1, week: 2, month: 3 };
      const granIdx = granMap[validatedGranularity] ?? 1;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'trends', { metric, granularity, startDate, endDate, tz: timezone, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 60_000, async () => {
        // Build SQL based on metric — granularity is parameterized via CASE expression
        const trendParams = [...dateParams, granIdx, timezone];
        const granParamIdx = trendParams.length - 1; // granIdx position
        const tzParamIdx = trendParams.length; // timezone position
        const trendSql = buildTrendQuery(validatedMetric, granParamIdx, tzParamIdx, dateFilter);
        const priorSql = buildPriorQuery(validatedMetric, priorDateFilter);

        const [trendResult, priorResult] = await Promise.all([
          query(trendSql, trendParams),
          query(priorSql, priorParams),
        ]);

        const trend = trendResult.rows;

        // Compute summary
        const total = trend.reduce((sum: number, row: { count: string }) => sum + (Number.parseFloat(row.count) || 0), 0);
        const average = trend.length > 0 ? Math.round(total / trend.length) : 0;

        // Compute change percent
        const priorTotal = priorResult.rows[0]?.total ? Number.parseFloat(priorResult.rows[0].total) : null;
        let change_percent: number | null = null;
        if (priorTotal !== null && priorTotal > 0) {
          change_percent = Math.round(((total - priorTotal) / priorTotal) * 100 * 10) / 10;
        }

        return {
          trend,
          summary: { total: Math.round(total), average, change_percent },
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching trends', error);
    }
  });
}

function dateTruncExpr(granParamIdx: number, tzParamIdx: number): string {
  return `date_trunc(CASE $${granParamIdx}::int WHEN 1 THEN 'day' WHEN 2 THEN 'week' WHEN 3 THEN 'month' END, created_at AT TIME ZONE $${tzParamIdx})`;
}

function buildTrendQuery(metric: Metric, granParamIdx: number, tzParamIdx: number, dateFilter: string): string {
  const dt = dateTruncExpr(granParamIdx, tzParamIdx);
  switch (metric) {
    case 'pageviews': {
      return `SELECT to_char(${dt}, 'YYYY-MM-DD') as date, count(*) as count FROM events WHERE project_id = $1 AND event_type = 'pageview'${dateFilter} GROUP BY 1 ORDER BY 1`;
    }
    case 'sessions': {
      return `SELECT to_char(${dt}, 'YYYY-MM-DD') as date, count(distinct session_id) as count FROM events WHERE project_id = $1${dateFilter} GROUP BY 1 ORDER BY 1`;
    }
    case 'errors': {
      return `SELECT to_char(${dt}, 'YYYY-MM-DD') as date, count(*) as count FROM events WHERE project_id = $1 AND event_type = 'error'${dateFilter} GROUP BY 1 ORDER BY 1`;
    }
    case 'performance': {
      return `SELECT to_char(${dt}, 'YYYY-MM-DD') as date, ROUND(AVG((payload->>'loadTime')::numeric), 0) as count FROM events WHERE project_id = $1 AND event_type = 'performance' AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'${dateFilter} GROUP BY 1 ORDER BY 1`;
    }
    case 'outbound': {
      return `SELECT to_char(${dt}, 'YYYY-MM-DD') as date, count(*) as count FROM events WHERE project_id = $1 AND event_type = 'outbound'${dateFilter} GROUP BY 1 ORDER BY 1`;
    }
  }
}

function buildPriorQuery(metric: Metric, dateFilter: string): string {
  switch (metric) {
    case 'pageviews': {
      return `SELECT count(*) as total FROM events WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}`;
    }
    case 'sessions': {
      return `SELECT count(distinct session_id) as total FROM events WHERE project_id = $1${dateFilter}`;
    }
    case 'errors': {
      return `SELECT count(*) as total FROM events WHERE project_id = $1 AND event_type = 'error'${dateFilter}`;
    }
    case 'performance': {
      return `SELECT ROUND(AVG((payload->>'loadTime')::numeric), 0) as total FROM events WHERE project_id = $1 AND event_type = 'performance' AND payload->>'loadTime' ~ '^\\d+(\\.\\d+)?$'${dateFilter}`;
    }
    case 'outbound': {
      return `SELECT count(*) as total FROM events WHERE project_id = $1 AND event_type = 'outbound'${dateFilter}`;
    }
  }
}
