import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateUrlParam, escapeLikePattern, validateDateRange } from '../../utils/validation.js';
import { parsePagination, createPaginatedResponse, type PaginationQuery } from '../../utils/pagination.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash } from '../../utils/filters.js';
import { rowsToCsv, sendCsv } from '../../utils/csv.js';
import { ParamBuilder } from '../../utils/paramBuilder.js';

/** Register page analytics routes with bounce rate, entry/exit counts, and CSV export. */
export default async function pagesRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/pages - Paginated page analytics with bounce rate, entry/exit counts. Auth required.
   * @param url - Optional URL filter (ILIKE match)
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @param page - Page number for pagination
   * @param limit - Results per page
   * @returns {{ data: PaginatedResponse<{ url, views, visitors, bounce_rate, entry_count, exit_count }> }} */
  fastify.get<{ Params: { projectId: string }, Querystring: { url?: string; startDate?: string; endDate?: string } & PaginationQuery }>('/stats/:projectId/pages', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      // Validate URL parameter
      const urlValidation = validateUrlParam(request.query.url);
      if (!urlValidation.valid) {
        return badRequest(reply, urlValidation.error);
      }
      const url = urlValidation.value;

      // Validate date range
      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const { page, limit, offset } = parsePagination(request.query);

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);
      const fHash = filterHash(filters);

      const key = cacheKey(projectId, 'pages', { url, page, limit, startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: pageResult, cacheHit } = await withCache(key, 120_000, async () => {
      const p = new ParamBuilder();
      const projectPlaceholder = p.add(projectId);
      let urlFilter = '';
      let dateFilter = '';

      if (url) {
        urlFilter = ` AND payload->>'url' ILIKE ${p.add(`%${escapeLikePattern(url)}%`)}`;
      }

      if (dateValidation.start) {
        dateFilter += ` AND created_at >= ${p.add(dateValidation.start.toISOString())}`;
      }
      if (dateValidation.end) {
        dateFilter += ` AND created_at < ${p.add(dateValidation.end.toISOString())}`;
      }

      // Build segment filter
      const { filterClause: segmentFilter, filterParams: segmentParams } = buildFilterClause(filters, p.index + 1);
      dateFilter += segmentFilter;

      // Get total count for pagination
      const countParams = [...p.values, ...segmentParams];
      const countResult = await query(
        `SELECT COUNT(DISTINCT payload->>'url') as total
         FROM events
         WHERE project_id = ${projectPlaceholder} AND event_type = 'pageview'${urlFilter}${dateFilter}`,
        countParams
      );
      const total = Number.parseInt(countResult.rows[0]?.total || '0', 10);

      // Single-pass query: compute entry/exit/bounce via window functions in one scan,
      // then join with the paginated page_stats CTE.
      const limitIdx = p.index + segmentParams.length + 1;
      const allParams = [...p.values, ...segmentParams, limit, offset];
      const pages = await query(
        `WITH page_stats AS (
          SELECT
            payload->>'url' as url,
            count(*) as views,
            count(distinct visitor_id) as visitors
          FROM events
          WHERE project_id = ${projectPlaceholder} AND event_type = 'pageview'${urlFilter}${dateFilter}
          GROUP BY 1
          ORDER BY 2 DESC
          LIMIT $${limitIdx} OFFSET $${limitIdx + 1}
        ),
        session_pages AS (
          SELECT
            session_id,
            payload->>'url' as url,
            ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC) as rn_asc,
            ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at DESC) as rn_desc,
            COUNT(*) OVER (PARTITION BY session_id) as session_pv_count
          FROM events
          WHERE project_id = ${projectPlaceholder} AND event_type = 'pageview'${dateFilter}
        ),
        session_metrics AS (
          SELECT
            url,
            COUNT(*) FILTER (WHERE rn_asc = 1) as entry_count,
            COUNT(*) FILTER (WHERE rn_desc = 1) as exit_count,
            COUNT(DISTINCT session_id) FILTER (WHERE session_pv_count = 1) as bounced_sessions,
            COUNT(DISTINCT session_id) as total_sessions
          FROM session_pages
          GROUP BY url
        )
        SELECT
          p.url,
          p.views,
          p.visitors,
          COALESCE(ROUND(m.bounced_sessions::numeric / NULLIF(m.total_sessions, 0) * 100, 1), 0) as bounce_rate,
          COALESCE(m.entry_count, 0) as entry_count,
          COALESCE(m.exit_count, 0) as exit_count
        FROM page_stats p
        LEFT JOIN session_metrics m ON p.url = m.url
        ORDER BY p.views DESC`,
        allParams
      );

      return createPaginatedResponse(pages.rows, total, page, limit);
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return pageResult;
    } catch (error) {
      return internalError(request, reply, 'Error fetching pages', error);
    }
  });

  /** GET /stats/:projectId/pages/export - Export page analytics as CSV. Auth required. */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { startDate?: string; endDate?: string };
  }>('/stats/:projectId/pages/export', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const p = new ParamBuilder();
      p.add(projectId); // $1
      let dateFilter = '';

      if (dateValidation.start) { dateFilter += ` AND created_at >= ${p.add(dateValidation.start.toISOString())}`; }
      if (dateValidation.end) { dateFilter += ` AND created_at < ${p.add(dateValidation.end.toISOString())}`; }

      const segFilters = parseFilterParams(request.query as Record<string, unknown>);
      const { filterClause, filterParams: segParams } = buildFilterClause(segFilters, p.index + 1);
      dateFilter += filterClause;
      const params = [...p.values, ...segParams];

      const result = await query(`
        SELECT
          payload->>'url' as url,
          COUNT(*) as views,
          COUNT(DISTINCT visitor_id) as visitors
        FROM events
        WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}
        GROUP BY 1
        ORDER BY views DESC
        LIMIT 10000
      `, params);

      const csv = rowsToCsv(result.rows, [
        { key: 'url', label: 'URL' },
        { key: 'views', label: 'Views' },
        { key: 'visitors', label: 'Unique Visitors' },
      ]);
      sendCsv(reply, csv, `pages-${projectId}.csv`);
    } catch (error) {
      return internalError(request, reply, 'Error exporting pages CSV', error);
    }
  });

  /** GET /stats/:projectId/page-details - Detailed stats for a single page including top clicks and inputs. Auth required.
   * @param url - Required URL to get details for (exact match)
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { stats: { views, visitors }, top_clicks, top_inputs } }} */
  fastify.get<{ Params: { projectId: string }, Querystring: { url: string; startDate?: string; endDate?: string } }>('/stats/:projectId/page-details', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      // Validate URL parameter (required)
      if (!request.query.url) {
        return badRequest(reply, 'URL is required');
      }
      const urlValidation = validateUrlParam(request.query.url);
      if (!urlValidation.valid) {
        return badRequest(reply, urlValidation.error);
      }
      const url = urlValidation.value!

      // Validate date range
      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Build date filter
      const p = new ParamBuilder();
      p.add(projectId); // $1
      p.add(url);       // $2
      let dateFilter = '';
      if (dateValidation.start) {
        dateFilter += ` AND created_at >= ${p.add(dateValidation.start.toISOString())}`;
      }
      if (dateValidation.end) {
        dateFilter += ` AND created_at < ${p.add(dateValidation.end.toISOString())}`;
      }
      const baseParams = p.values;

      const [stats, clicks, inputs, scroll, perf, errors, sessions] = await Promise.all([
        // Total stats for this page
        query(
          `SELECT count(*) as views, count(distinct visitor_id) as visitors
           FROM events
           WHERE project_id = $1 AND event_type = 'pageview' AND payload->>'url' = $2${dateFilter}`,
          baseParams
        ),
        // Top Clicks
        query(
          `SELECT
              element_selector,
              payload->>'text' as text,
              count(*) as count
           FROM events
           WHERE project_id = $1 AND event_type = 'click' AND payload->>'url' = $2${dateFilter}
           GROUP BY 1, 2
           ORDER BY 3 DESC
           LIMIT 10`,
          baseParams
        ),
        // Top Inputs
        query(
          `SELECT
              element_selector,
              payload->>'name' as name,
              count(*) as count
           FROM events
           WHERE project_id = $1 AND event_type = 'input' AND payload->>'url' = $2${dateFilter}
           GROUP BY 1, 2
           ORDER BY 3 DESC
           LIMIT 10`,
          baseParams
        ),
        // Scroll depth for this page
        query(
          `SELECT ROUND(AVG((payload->>'depth')::numeric), 0) as avg_depth,
                  COUNT(*) as samples
           FROM events
           WHERE project_id = $1 AND event_type = 'scroll' AND payload->>'url' = $2${dateFilter}`,
          baseParams
        ),
        // Performance metrics for this page
        query(
          `SELECT
              COUNT(*) as samples,
              ROUND(AVG((payload->>'loadTime')::numeric), 0) as avg_load_time,
              ROUND(AVG((payload->>'fcp')::numeric), 0) as avg_fcp,
              ROUND(AVG((payload->>'lcp')::numeric), 0) as avg_lcp,
              ROUND(AVG((payload->>'cls')::numeric), 3) as avg_cls
           FROM events
           WHERE project_id = $1 AND event_type = 'performance' AND payload->>'url' = $2${dateFilter}`,
          baseParams
        ),
        // Error count for this page
        query(
          `SELECT COUNT(*) as count
           FROM events
           WHERE project_id = $1 AND event_type = 'error' AND payload->>'url' = $2${dateFilter}`,
          baseParams
        ),
        // Avg session duration for sessions that visited this page
        query(
          `SELECT ROUND(AVG(duration), 0) as avg_duration
           FROM (
             SELECT session_id,
                    EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) as duration
             FROM events
             WHERE project_id = $1
               AND session_id IN (
                 SELECT DISTINCT session_id FROM events
                 WHERE project_id = $1 AND event_type = 'pageview' AND payload->>'url' = $2${dateFilter}
               )
             GROUP BY session_id
             HAVING COUNT(*) > 1
           ) s`,
          baseParams
        ),
      ]);

      const scrollRow = scroll.rows[0];
      const perfRow = perf.rows[0];

      return { data: {
        stats: stats.rows[0] ?? { views: '0', visitors: '0' },
        top_clicks: clicks.rows,
        top_inputs: inputs.rows,
        scroll: scrollRow && Number.parseInt(scrollRow.samples) > 0 ? scrollRow : null,
        performance: perfRow && Number.parseInt(perfRow.samples) > 0 ? perfRow : null,
        error_count: errors.rows[0]?.count ?? '0',
        avg_session_duration: sessions.rows[0]?.avg_duration ?? null,
      } };
    } catch (error) {
      return internalError(request, reply, 'Error fetching page details', error);
    }
  });

}
