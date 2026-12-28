import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateSessionId, validateUrlParam, validateElementParam, escapeLikePattern, validateDateRange } from '../../utils/validation.js';
import { parsePagination, createPaginatedResponse, type PaginationQuery } from '../../utils/pagination.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash, isEmptyFilter } from '../../utils/filters.js';
import { rowsToCsv, sendCsv } from '../../utils/csv.js';
import { ParamBuilder } from '../../utils/paramBuilder.js';

/** Register session analytics routes with pagination and event timelines. */
export default async function sessionsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/sessions - Paginated session list. Auth required.
   * @param url - Optional URL filter (ILIKE match)
   * @param element - Optional element selector/name/text filter
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @param page - Page number for pagination
   * @returns {{ data: PaginatedResponse<{ session_id, start_time, last_active, event_count, viewport, referrer }> }} */
  fastify.get<{ Params: { projectId: string }, Querystring: { url?: string, element?: string, startDate?: string, endDate?: string, sort?: string, session_id?: string } & PaginationQuery }>('/stats/:projectId/sessions', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      // Validate session_id filter if provided
      const sessionIdFilter = request.query.session_id;
      if (sessionIdFilter && !validateSessionId(sessionIdFilter)) {
        return badRequest(reply, 'Invalid session_id format');
      }

      // Validate URL and element parameters
      const urlValidation = validateUrlParam(request.query.url);
      if (!urlValidation.valid) {
        return badRequest(reply, urlValidation.error);
      }
      const url = urlValidation.value;

      const elementValidation = validateElementParam(request.query.element);
      if (!elementValidation.valid) {
        return badRequest(reply, elementValidation.error);
      }
      const element = elementValidation.value;

      // Validate date range
      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const { page, limit, offset } = parsePagination(request.query);
      const sortByQuality = request.query.sort === 'quality';

      // Parse segment filters
      const segFilters = parseFilterParams(request.query as Record<string, unknown>);
      const fHash = filterHash(segFilters);

      const sessKey = cacheKey(projectId, 'sessions', { url, element, page, limit, startDate, endDate, sort: sortByQuality ? 'quality' : undefined, ...(sessionIdFilter ? { session_id: sessionIdFilter } : {}), ...(fHash ? { filters: fHash } : {}) });
      const { data: sessResult, cacheHit } = await withCache(sessKey, 120_000, async () => {
      // Build filter conditions using ParamBuilder for safe parameter tracking
      const p = new ParamBuilder();
      const projectPlaceholder = p.add(projectId);
      const conditions = [`project_id = ${projectPlaceholder}`];

      // Build date filter (skip when looking up a specific session by ID)
      let dateFilter = '';
      if (!sessionIdFilter) {
        if (dateValidation.start) {
          const ph = p.add(dateValidation.start.toISOString());
          dateFilter += ` AND created_at >= ${ph}`;
          conditions.push(`created_at >= ${ph}`);
        }
        if (dateValidation.end) {
          const ph = p.add(dateValidation.end.toISOString());
          dateFilter += ` AND created_at < ${ph}`;
          conditions.push(`created_at < ${ph}`);
        }
      }

      // Build segment filter
      if (!isEmptyFilter(segFilters)) {
        const { filterClause: segClause, filterParams: segParams } = buildFilterClause(segFilters, p.index + 1);
        if (segClause) {
          const trimmedClause = segClause.replace(/^ AND /, '');
          conditions.push(trimmedClause);
          for (const sp of segParams) p.add(sp);
        }
      }

      // Filter by specific session_id if provided
      if (sessionIdFilter) {
        conditions.push(`session_id = ${p.add(sessionIdFilter)}`);
      }

      // If filtering, find matching session IDs first
      if (url || element) {
        const filterConditions = [];
        if (url) {
          filterConditions.push(`payload->>'url' ILIKE ${p.add(`%${escapeLikePattern(url)}%`)}`);
        }
        if (element) {
          const ph = p.add(`%${escapeLikePattern(element)}%`);
          filterConditions.push(`(element_selector ILIKE ${ph} OR payload->>'name' ILIKE ${ph} OR payload->>'text' ILIKE ${ph})`);
        }

        const filterQuery = `
            SELECT DISTINCT session_id FROM events
            WHERE project_id = ${projectPlaceholder}${dateFilter} AND (${filterConditions.join(' OR ')})
        `;
        const filteredSessions = await query(filterQuery, p.values);

        if (filteredSessions.rows.length === 0) {
          return createPaginatedResponse([], 0, page, limit);
        }

        const sessionIds = filteredSessions.rows.map((r: { session_id: string }) => r.session_id);
        conditions.push(`session_id = ANY(${p.add(sessionIds)})`);
      }

      // Get total count for pagination
      const countResult = await query(
        `SELECT COUNT(DISTINCT session_id) as total
         FROM events
         WHERE ${conditions.join(' AND ')}`,
        p.values
      );
      const total = Number.parseInt(countResult.rows[0]?.total || '0', 10);

      // Get paginated data with quality signals
      const limitPh = p.add(limit);
      const offsetPh = p.add(offset);
      const qualityExpr = `GREATEST(0, 100
            - LEAST(count(*) FILTER (WHERE event_type = 'error')::int * 20, 40)
            - LEAST(count(*) FILTER (WHERE event_type = 'click' AND (payload->>'rageClick')::boolean = true)::int * 15, 30)
            - LEAST(count(*) FILTER (WHERE event_type = 'click' AND (payload->>'deadClick')::boolean = true)::int * 10, 20)
            - LEAST(count(*) FILTER (WHERE event_type = 'form' AND payload->>'action' = 'abandon')::int * 15, 30)
            - LEAST(count(*) FILTER (WHERE event_type = 'performance' AND (payload->>'loadTime')::numeric > 3000)::int * 10, 20)
          )`;
      const orderBy = sortByQuality
        ? `${qualityExpr} ASC, start_time DESC`
        : 'start_time DESC';
      const finalOrderBy = sortByQuality ? 's.quality_score ASC, s.start_time DESC' : 's.start_time DESC';

      const sessions = await query(
        `WITH session_stats AS (
          SELECT
            session_id,
            min(created_at) as start_time,
            max(created_at) as last_active,
            count(*) as event_count,
            count(*) FILTER (WHERE event_type = 'error') as error_count,
            count(*) FILTER (WHERE event_type = 'click' AND (payload->>'rageClick')::boolean = true) as rage_click_count,
            count(*) FILTER (WHERE event_type = 'click' AND (payload->>'deadClick')::boolean = true) as dead_click_count,
            count(*) FILTER (WHERE event_type = 'form' AND payload->>'action' = 'abandon') as form_abandon_count,
            count(*) FILTER (WHERE event_type = 'performance' AND (payload->>'loadTime')::numeric > 3000) as slow_load_count,
            ${qualityExpr} as quality_score
          FROM events
          WHERE ${conditions.join(' AND ')}
          GROUP BY session_id
          ORDER BY ${orderBy}
          LIMIT ${limitPh} OFFSET ${offsetPh}
        ),
        session_context AS (
          SELECT DISTINCT ON (session_id)
            session_id,
            payload->>'viewport' as viewport,
            payload->>'referrer' as referrer
          FROM events
          WHERE project_id = $1 AND event_type IN ('pageview', 'context')
            AND session_id IN (SELECT session_id FROM session_stats)
          ORDER BY session_id, created_at ASC
        )
        SELECT
          s.session_id,
          s.start_time,
          s.last_active,
          s.event_count,
          c.viewport,
          c.referrer,
          s.error_count,
          s.rage_click_count,
          s.dead_click_count,
          s.form_abandon_count,
          s.slow_load_count,
          s.quality_score
        FROM session_stats s
        LEFT JOIN session_context c ON s.session_id = c.session_id
        ORDER BY ${finalOrderBy}`,
        p.values
      );

      return createPaginatedResponse(sessions.rows, total, page, limit);
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return sessResult;
    } catch (error) {
      return internalError(request, reply, 'Error fetching sessions', error);
    }
  });

  /** GET /stats/:projectId/sessions/duration-distribution - Session duration distribution histogram. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { buckets: Array<{ range, count, bounce_rate }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/sessions/duration-distribution', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const segFilters = parseFilterParams(request.query as Record<string, unknown>);

      let dateFilter = '';
      const dateParams: unknown[] = [projectId];
      let paramIdx = 2;
      if (dateValidation.start) { dateFilter += ` AND created_at >= $${paramIdx}`; dateParams.push(dateValidation.start.toISOString()); paramIdx++; }
      if (dateValidation.end) { dateFilter += ` AND created_at < $${paramIdx}`; dateParams.push(dateValidation.end.toISOString()); paramIdx++; }

      const { filterClause, filterParams: sfp } = buildFilterClause(segFilters, paramIdx);
      dateParams.push(...sfp);
      dateFilter += filterClause;

      const fHash = filterHash(segFilters);
      const key = cacheKey(projectId, 'session-duration-dist', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        const distResult = await query(`
          WITH session_data AS (
            SELECT
              session_id,
              EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) as duration_seconds,
              COUNT(*) FILTER (WHERE event_type = 'pageview') as pageview_count
            FROM events
            WHERE project_id = $1${dateFilter}
            GROUP BY session_id
          ),
          bucketed AS (
            SELECT
              CASE
                WHEN duration_seconds < 10 THEN '<10s'
                WHEN duration_seconds < 30 THEN '10-30s'
                WHEN duration_seconds < 120 THEN '30s-2m'
                WHEN duration_seconds < 300 THEN '2-5m'
                WHEN duration_seconds < 900 THEN '5-15m'
                ELSE '15m+'
              END as range,
              CASE
                WHEN duration_seconds < 10 THEN 1
                WHEN duration_seconds < 30 THEN 2
                WHEN duration_seconds < 120 THEN 3
                WHEN duration_seconds < 300 THEN 4
                WHEN duration_seconds < 900 THEN 5
                ELSE 6
              END as sort_order,
              pageview_count
            FROM session_data
          )
          SELECT
            range,
            COUNT(*)::text as count,
            ROUND(COUNT(*) FILTER (WHERE pageview_count <= 1)::numeric / NULLIF(COUNT(*), 0) * 100, 1)::text as bounce_rate
          FROM bucketed
          GROUP BY range, sort_order
          ORDER BY sort_order
        `, dateParams);

        return { buckets: distResult.rows };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching session duration distribution', error);
    }
  });

  /** GET /stats/:projectId/sessions/export - Export sessions as CSV. Auth required. */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { startDate?: string; endDate?: string };
  }>('/stats/:projectId/sessions/export', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const conditions = ['project_id = $1'];
      const params: unknown[] = [projectId];
      let paramIdx = 2;
      let dateFilter = '';

      if (dateValidation.start) { dateFilter += ` AND created_at >= $${paramIdx}`; params.push(dateValidation.start.toISOString()); paramIdx++; }
      if (dateValidation.end) { dateFilter += ` AND created_at < $${paramIdx}`; params.push(dateValidation.end.toISOString()); paramIdx++; }

      const segFilters = parseFilterParams(request.query as Record<string, unknown>);
      const { filterClause, filterParams: segParams } = buildFilterClause(segFilters, paramIdx);
      params.push(...segParams);
      dateFilter += filterClause;

      const result = await query(`
        SELECT
          session_id,
          MIN(created_at) as start_time,
          MAX(created_at) as last_active,
          COUNT(*) as event_count,
          EXTRACT(EPOCH FROM MAX(created_at) - MIN(created_at))::int as duration_seconds,
          (SELECT payload->>'referrer' FROM events WHERE session_id = e.session_id AND project_id = $1 AND event_type = 'context' LIMIT 1) as referrer
        FROM events e
        WHERE ${conditions[0]}${dateFilter}
        GROUP BY session_id
        ORDER BY start_time DESC
        LIMIT 10000
      `, params);

      const csv = rowsToCsv(result.rows, [
        { key: 'session_id', label: 'Session ID' },
        { key: 'start_time', label: 'Start Time' },
        { key: 'last_active', label: 'Last Active' },
        { key: 'event_count', label: 'Event Count' },
        { key: 'duration_seconds', label: 'Duration (seconds)' },
        { key: 'referrer', label: 'Referrer' },
      ]);
      sendCsv(reply, csv, `sessions-${projectId}.csv`);
    } catch (error) {
      return internalError(request, reply, 'Error exporting sessions CSV', error);
    }
  });

  /** GET /stats/:projectId/sessions/:sessionId - All events for a single session in chronological order. Auth required.
   * @returns {{ data: Event[] }} */
  fastify.get<{ Params: { projectId: string; sessionId: string } }>('/stats/:projectId/sessions/:sessionId', async (request, reply) => {
    try {
      const { projectId, sessionId } = request.params;
      const user = (request as AuthRequest).user!;

      // Validate session ID format (accepts both sess_xxx and UUID formats)
      if (!validateSessionId(sessionId)) {
        return badRequest(reply, 'Invalid session ID format');
      }

      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const events = await query(
        'SELECT id, event_type, element_selector, session_id, payload, created_at FROM events WHERE project_id = $1 AND session_id = $2 ORDER BY created_at ASC',
        [projectId, sessionId]
      );
      return { data: events.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching session detail', error);
    }
  });
}
