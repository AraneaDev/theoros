import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange, escapeLikePattern } from '../../utils/validation.js';
import { parsePagination, createPaginatedResponse, type PaginationQuery } from '../../utils/pagination.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, filterHash } from '../../utils/filters.js';
import { rowsToCsv, sendCsv } from '../../utils/csv.js';

/** Register error analytics routes with grouping, trends, and filtering. */
export default async function errorsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/errors - Error analytics grouped by message, page, and trend. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @param source - 'client', 'server', or omitted for all
   * @returns {{ data: { total, totalClient, totalServer, byMessage, byPage, byEndpoint, trend, distinctAffectedSessions, priorTotal } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string; source?: string } }>('/stats/:projectId/errors', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate, source, url, session_id } = request.query as { startDate?: string; endDate?: string; source?: string; url?: string; session_id?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Validate source parameter
      if (source && source !== 'client' && source !== 'server') {
        return badRequest(reply, 'source must be "client" or "server"');
      }

      // Build source filter clause
      let sourceClause = '';
      if (source === 'client') {
        sourceClause = ` AND (payload->>'source' = 'client' OR payload->>'source' IS NULL)`;
      } else if (source === 'server') {
        sourceClause = ` AND payload->>'source' = 'server'`;
      }

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);

      let dateFilter = '';
      const dateParams: unknown[] = [projectId];
      let paramIdx = 2;

      // URL filter (filter errors by page URL) — included in dateFilter so all queries using dateParams get it
      if (url && typeof url === 'string' && url.length <= 2000) {
        dateFilter += ` AND payload->>'url' = $${paramIdx}`;
        dateParams.push(url);
        paramIdx++;
      }
      // Session filter (filter errors by session ID)
      if (session_id && typeof session_id === 'string' && session_id.length <= 200) {
        dateFilter += ` AND session_id = $${paramIdx}`;
        dateParams.push(session_id);
        paramIdx++;
      }
      if (dateValidation.start) { dateFilter += ` AND created_at >= $${paramIdx}`; dateParams.push(dateValidation.start.toISOString()); paramIdx++; }
      if (dateValidation.end) { dateFilter += ` AND created_at < $${paramIdx}`; dateParams.push(dateValidation.end.toISOString()); paramIdx++; }

      // Build segment filter
      const { filterClause, filterParams } = buildFilterClause(filters, paramIdx);
      dateParams.push(...filterParams);
      dateFilter += filterClause;
      paramIdx += filterParams.length;

      const trendDateFilter = dateFilter;
      const trendParams = dateParams;

      // Build prior-period date filter for delta comparison
      let priorDateFilter = '';
      const priorParams: unknown[] = [projectId];
      if (dateValidation.start && dateValidation.end) {
        const durationMs = dateValidation.end.getTime() - dateValidation.start.getTime();
        const priorStart = new Date(dateValidation.start.getTime() - durationMs);
        const priorEnd = dateValidation.start;
        let priorIdx = 2;
        if (url && typeof url === 'string' && url.length <= 2000) {
          priorDateFilter += ` AND payload->>'url' = $${priorIdx}`;
          priorParams.push(url);
          priorIdx++;
        }
        if (session_id && typeof session_id === 'string' && session_id.length <= 200) {
          priorDateFilter += ` AND session_id = $${priorIdx}`;
          priorParams.push(session_id);
          priorIdx++;
        }
        priorDateFilter += ` AND created_at >= $${priorIdx} AND created_at < $${priorIdx + 1}`;
        priorParams.push(priorStart.toISOString(), priorEnd.toISOString());
        priorIdx += 2;
        const priorFilterResult = buildFilterClause(filters, priorIdx);
        priorDateFilter += priorFilterResult.filterClause;
        priorParams.push(...priorFilterResult.filterParams);
      } else {
        let priorIdx = 2;
        if (url && typeof url === 'string' && url.length <= 2000) {
          priorDateFilter += ` AND payload->>'url' = $${priorIdx}`;
          priorParams.push(url);
          priorIdx++;
        }
        if (session_id && typeof session_id === 'string' && session_id.length <= 200) {
          priorDateFilter += ` AND session_id = $${priorIdx}`;
          priorParams.push(session_id);
          priorIdx++;
        }
        priorDateFilter += ` AND created_at > NOW() - INTERVAL '60 days' AND created_at <= NOW() - INTERVAL '30 days'`;
        const priorFilterResult = buildFilterClause(filters, priorIdx);
        priorDateFilter += priorFilterResult.filterClause;
        priorParams.push(...priorFilterResult.filterParams);
      }

      const priorSourceClause = sourceClause;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'errors', { startDate, endDate, ...(source ? { source } : {}), ...(url ? { url } : {}), ...(session_id ? { session_id } : {}), ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 60_000, async () => {
      const [byMessage, byPage, trend, total, byEndpoint, filterValuesResult, distinctSessions, priorTotalResult, errorSessionRateResult] = await Promise.all([
        // Errors grouped by message (with source) — improved grouping by error_class + normalized message
        query(`
          SELECT
            COALESCE(payload->>'fingerprint',
              COALESCE(payload->>'error_class',
                REGEXP_REPLACE(payload->>'message', '(\\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', '*', 'gi')
              )
            ) as group_key,
            (array_agg(payload->>'message' ORDER BY created_at DESC))[1] as message,
            payload->>'filename' as filename,
            payload->>'lineno' as lineno,
            COUNT(*) as count,
            COUNT(DISTINCT session_id) as affected_sessions,
            COUNT(DISTINCT visitor_id) as affected_visitors,
            MIN(created_at) as first_seen,
            MAX(created_at) as last_seen,
            COALESCE(payload->>'source', 'client') as source
          FROM events
          WHERE project_id = $1 AND event_type = 'error'${dateFilter}${sourceClause}          GROUP BY group_key, payload->>'filename', payload->>'lineno', COALESCE(payload->>'source', 'client')
          ORDER BY count DESC
          LIMIT 50
        `, dateParams),
        // Errors by page — exclude server errors whose 'url' is actually an endpoint
        query(`
          SELECT
            payload->>'url' as url,
            COUNT(*) as count,
            pv.pageviews,
            CASE WHEN pv.pageviews > 0 THEN ROUND(COUNT(*)::numeric / pv.pageviews * 100, 2) ELSE 0 END as error_rate
          FROM events e
          LEFT JOIN LATERAL (
            SELECT COUNT(*) as pageviews FROM events
            WHERE project_id = $1 AND event_type = 'pageview' AND payload->>'url' = e.payload->>'url'${dateFilter}
          ) pv ON true
          WHERE e.project_id = $1 AND e.event_type = 'error'${dateFilter}${sourceClause}
            AND payload->>'url' LIKE 'http%'
          GROUP BY 1, pv.pageviews
          ORDER BY count DESC
          LIMIT 10
        `, dateParams),
        // Error trend (daily counts with client/server split)
        query(`
          SELECT
            to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date,
            COUNT(*) as count,
            COUNT(*) FILTER (WHERE payload->>'source' = 'client' OR payload->>'source' IS NULL) as client_count,
            COUNT(*) FILTER (WHERE payload->>'source' = 'server') as server_count
          FROM events
          WHERE project_id = $1
            AND event_type = 'error'${trendDateFilter}${sourceClause}          GROUP BY 1
          ORDER BY 1
        `, trendParams),
        // Total count with client/server split
        query(`
          SELECT
            COUNT(*) as count,
            COUNT(*) FILTER (WHERE payload->>'source' = 'client' OR payload->>'source' IS NULL) as client_count,
            COUNT(*) FILTER (WHERE payload->>'source' = 'server') as server_count
          FROM events
          WHERE project_id = $1 AND event_type = 'error'${dateFilter}${sourceClause}        `, dateParams),
        // Errors by endpoint (server errors only)
        query(`
          SELECT payload->>'endpoint' as endpoint, COUNT(*) as count
          FROM events
          WHERE project_id = $1 AND event_type = 'error'
            AND payload->>'source' = 'server'${dateFilter}${sourceClause}          GROUP BY 1 ORDER BY count DESC LIMIT 20
        `, dateParams),
        // Distinct filter values for dropdowns
        query(`
          SELECT
            ARRAY_AGG(DISTINCT payload->>'severity') FILTER (WHERE payload->>'severity' IS NOT NULL) AS severities,
            ARRAY_AGG(DISTINCT payload->>'error_class') FILTER (WHERE payload->>'error_class' IS NOT NULL) AS error_classes,
            ARRAY_AGG(DISTINCT payload->>'runtime') FILTER (WHERE payload->>'runtime' IS NOT NULL) AS runtimes,
            ARRAY_AGG(DISTINCT payload->>'http_status') FILTER (WHERE payload->>'http_status' IS NOT NULL) AS http_statuses
          FROM events
          WHERE project_id = $1 AND event_type = 'error'${dateFilter}${sourceClause}        `, dateParams),
        // Distinct affected sessions count
        query(`
          SELECT COUNT(DISTINCT session_id) as count
          FROM events WHERE project_id = $1 AND event_type = 'error'${dateFilter}${sourceClause}        `, dateParams),
        // Prior period total for delta comparison
        query(`
          SELECT COUNT(*) as count
          FROM events WHERE project_id = $1 AND event_type = 'error'${priorDateFilter}${priorSourceClause}
        `, priorParams),
        // Error session rate (% sessions with errors)
        query(`
          SELECT COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'error') as error_sessions,
                 COUNT(DISTINCT session_id) as total_sessions
          FROM events WHERE project_id = $1${dateFilter}
        `, dateParams),
      ]);

      const fv = filterValuesResult.rows[0];
      return {
        total: total.rows[0]?.count ?? '0',
        totalClient: total.rows[0]?.client_count ?? '0',
        totalServer: total.rows[0]?.server_count ?? '0',
        byMessage: byMessage.rows,
        byPage: byPage.rows,
        byEndpoint: byEndpoint.rows,
        trend: trend.rows,
        distinctAffectedSessions: distinctSessions.rows[0]?.count ?? '0',
        priorTotal: priorTotalResult.rows[0]?.count ?? '0',
        errorSessionRate: {
          error_sessions: errorSessionRateResult.rows[0]?.error_sessions ?? '0',
          total_sessions: errorSessionRateResult.rows[0]?.total_sessions ?? '0',
        },
        filterValues: {
          severities: fv?.severities ?? [],
          errorClasses: fv?.error_classes ?? [],
          runtimes: fv?.runtimes ?? [],
          httpStatuses: fv?.http_statuses ?? [],
        },
      };
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching error data', error);
    }
  });

  /** GET /stats/:projectId/errors/list - Paginated, filterable, sortable error list. Auth required. */
  fastify.get<{
    Params: { projectId: string };
    Querystring: {
      startDate?: string; endDate?: string; source?: string;
      search?: string; severity?: string; httpStatus?: string;
      errorClass?: string; runtime?: string; url?: string;
      sortBy?: string; sortDir?: string;
    } & PaginationQuery;
  }>('/stats/:projectId/errors/list', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate, source, search, severity, httpStatus, errorClass, runtime, url, sortBy, sortDir } = request.query as Record<string, string | undefined>;

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      if (source && source !== 'client' && source !== 'server') {
        return badRequest(reply, 'source must be "client" or "server"');
      }

      const { page, limit, offset } = parsePagination(request.query);
      const segFilters = parseFilterParams(request.query as Record<string, unknown>);
      const fHash = filterHash(segFilters);

      // Validate and whitelist sort
      const SORT_COLUMNS: Record<string, string> = { created_at: 'created_at', message: "payload->>'message'", severity: "CASE COALESCE(payload->>'severity','error') WHEN 'fatal' THEN 0 WHEN 'critical' THEN 1 WHEN 'error' THEN 2 WHEN 'warning' THEN 3 WHEN 'info' THEN 4 WHEN 'debug' THEN 5 ELSE 6 END" };
      const sortColumn = SORT_COLUMNS[sortBy ?? ''] ?? 'created_at';
      const sortDirection = sortDir === 'asc' ? 'ASC' : 'DESC';

      const session_id = (request.query as Record<string, string | undefined>).session_id;
      const listKey = cacheKey(projectId, 'errors-list', {
        startDate, endDate, source, search, severity, httpStatus, errorClass, runtime, url,
        ...(session_id ? { session_id } : {}),
        sortBy: sortBy ?? 'created_at', sortDir: sortDir ?? 'desc',
        page, limit,
        ...(fHash ? { filters: fHash } : {}),
      });

      const { data: listResult, cacheHit } = await withCache(listKey, 30_000, async () => {
        const conditions = ["project_id = $1", "event_type = 'error'"];
        const params: unknown[] = [projectId];
        let paramIdx = 2;

        // Date filters
        if (dateValidation.start) {
          conditions.push(`created_at >= $${paramIdx}`);
          params.push(dateValidation.start.toISOString());
          paramIdx++;
        }
        if (dateValidation.end) {
          conditions.push(`created_at < $${paramIdx}`);
          params.push(dateValidation.end.toISOString());
          paramIdx++;
        }

        // Source filter
        if (source === 'client') {
          conditions.push(`(payload->>'source' = 'client' OR payload->>'source' IS NULL)`);
        } else if (source === 'server') {
          conditions.push(`payload->>'source' = 'server'`);
        }

        // Search
        if (search && search.trim()) {
          conditions.push(`payload->>'message' ILIKE $${paramIdx}`);
          params.push(`%${escapeLikePattern(search.trim())}%`);
          paramIdx++;
        }

        // Exact-match filters
        if (severity) {
          conditions.push(`payload->>'severity' = $${paramIdx}`);
          params.push(severity);
          paramIdx++;
        }
        if (httpStatus) {
          conditions.push(`payload->>'http_status' = $${paramIdx}`);
          params.push(httpStatus);
          paramIdx++;
        }
        if (errorClass) {
          conditions.push(`payload->>'error_class' = $${paramIdx}`);
          params.push(errorClass);
          paramIdx++;
        }
        if (runtime) {
          conditions.push(`payload->>'runtime' = $${paramIdx}`);
          params.push(runtime);
          paramIdx++;
        }
        if (url) {
          conditions.push(`payload->>'url' = $${paramIdx}`);
          params.push(url);
          paramIdx++;
        }

        // Session ID filter
        const session_id = (request.query as Record<string, string | undefined>).session_id;
        if (session_id && typeof session_id === 'string' && session_id.length <= 200) {
          conditions.push(`session_id = $${paramIdx}`);
          params.push(session_id);
          paramIdx++;
        }

        // Segment filters
        const { filterClause: segClause, filterParams: segParams } = buildFilterClause(segFilters, paramIdx);
        if (segClause) {
          const trimmed = segClause.replace(/^ AND /, '');
          conditions.push(trimmed);
          params.push(...segParams);
          paramIdx += segParams.length;
        }

        const where = conditions.join(' AND ');

        const [countResult, dataResult] = await Promise.all([
          query(`SELECT COUNT(*) as total FROM events WHERE ${where}`, params),
          query(`
            SELECT
              payload->>'message' as message,
              payload->>'filename' as filename,
              payload->>'lineno' as line,
              payload->>'colno' as column,
              payload->>'url' as url,
              payload->>'stack' as stack,
              COALESCE(payload->>'source', 'client') as source,
              payload->>'runtime' as runtime,
              payload->>'endpoint' as endpoint,
              payload->>'http_status' as http_status,
              payload->>'severity' as severity,
              payload->>'request_id' as request_id,
              payload->>'error_class' as error_class,
              session_id,
              created_at
            FROM events
            WHERE ${where}
            ORDER BY ${sortColumn} ${sortDirection}
            LIMIT $${paramIdx} OFFSET $${paramIdx + 1}
          `, [...params, limit, offset]),
        ]);

        const total = Number.parseInt(countResult.rows[0]?.total || '0', 10);
        return createPaginatedResponse(dataResult.rows, total, page, limit);
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return listResult;
    } catch (error) {
      return internalError(request, reply, 'Error fetching error list', error);
    }
  });

  /** GET /stats/:projectId/errors/trend - Daily error counts for a specific fingerprint. Auth required.
   * @param fingerprint - Error fingerprint (required)
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: Array<{ date, count }> }} */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { fingerprint?: string; startDate?: string; endDate?: string };
  }>('/stats/:projectId/errors/trend', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { fingerprint, startDate, endDate } = request.query as Record<string, string | undefined>;
      if (!fingerprint) return badRequest(reply, 'fingerprint parameter is required');

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const conditions = ["project_id = $1", "event_type = 'error'", "payload->>'fingerprint' = $2"];
      const params: unknown[] = [projectId, fingerprint];
      let paramIdx = 3;

      if (dateValidation.start) {
        conditions.push(`created_at >= $${paramIdx}`);
        params.push(dateValidation.start.toISOString());
        paramIdx++;
      }
      if (dateValidation.end) {
        conditions.push(`created_at < $${paramIdx}`);
        params.push(dateValidation.end.toISOString());
        paramIdx++;
      }

      const where = conditions.join(' AND ');

      const trendKey = cacheKey(projectId, 'error-trend', { fingerprint, startDate, endDate });
      const { data: trend, cacheHit } = await withCache(trendKey, 60_000, async () => {
        const result = await query(`
          SELECT
            to_char(DATE(created_at), 'YYYY-MM-DD') as date,
            COUNT(*) as count
          FROM events
          WHERE ${where}
          GROUP BY DATE(created_at)
          ORDER BY date
        `, params);
        return result.rows;
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: trend };
    } catch (error) {
      return internalError(request, reply, 'Error fetching error trend', error);
    }
  });

  /** GET /stats/:projectId/errors/sessions - Sessions affected by a specific error. Auth required.
   * @param message - Error message to match
   * @param filename - Optional filename to narrow match
   * @returns {{ data: Array<{ session_id, entry_page, device, duration_seconds, error_count, first_seen, last_seen }> }} */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { message?: string; filename?: string; startDate?: string; endDate?: string };
  }>('/stats/:projectId/errors/sessions', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { message, filename, startDate, endDate } = request.query as Record<string, string | undefined>;
      if (!message) return badRequest(reply, 'message parameter is required');

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const conditions = ["e.project_id = $1", "e.event_type = 'error'", "e.payload->>'message' = $2"];
      const params: unknown[] = [projectId, message];
      let paramIdx = 3;

      if (filename) {
        conditions.push(`e.payload->>'filename' = $${paramIdx}`);
        params.push(filename);
        paramIdx++;
      }
      if (dateValidation.start) {
        conditions.push(`e.created_at >= $${paramIdx}`);
        params.push(dateValidation.start.toISOString());
        paramIdx++;
      }
      if (dateValidation.end) {
        conditions.push(`e.created_at < $${paramIdx}`);
        params.push(dateValidation.end.toISOString());
        paramIdx++;
      }

      const where = conditions.join(' AND ');

      const sessKey = cacheKey(projectId, 'error-sessions', { message, filename, startDate, endDate });
      const { data: sessions, cacheHit } = await withCache(sessKey, 60_000, async () => {
        const result = await query(`
          SELECT
            e.session_id,
            MIN(e.created_at) as first_seen,
            MAX(e.created_at) as last_seen,
            COUNT(*) as error_count,
            (SELECT payload->>'url' FROM events WHERE session_id = e.session_id AND project_id = $1 AND event_type = 'pageview' ORDER BY created_at ASC LIMIT 1) as entry_page,
            (SELECT EXTRACT(EPOCH FROM MAX(created_at) - MIN(created_at))::int FROM events WHERE session_id = e.session_id AND project_id = $1) as duration_seconds
          FROM events e
          WHERE ${where}
          GROUP BY e.session_id
          ORDER BY error_count DESC
          LIMIT 50
        `, params);
        return result.rows;
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: sessions };
    } catch (error) {
      return internalError(request, reply, 'Error fetching error sessions', error);
    }
  });

  /** GET /stats/:projectId/errors/export - Export errors as CSV. Auth required. */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { startDate?: string; endDate?: string; source?: string };
  }>('/stats/:projectId/errors/export', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate, source } = request.query as Record<string, string | undefined>;
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      if (source && source !== 'client' && source !== 'server') {
        return badRequest(reply, 'source must be "client" or "server"');
      }

      const conditions = ["project_id = $1", "event_type = 'error'"];
      const params: unknown[] = [projectId];
      let paramIdx = 2;

      if (dateValidation.start) { conditions.push(`created_at >= $${paramIdx}`); params.push(dateValidation.start.toISOString()); paramIdx++; }
      if (dateValidation.end) { conditions.push(`created_at < $${paramIdx}`); params.push(dateValidation.end.toISOString()); paramIdx++; }
      if (source === 'client') conditions.push(`(payload->>'source' = 'client' OR payload->>'source' IS NULL)`);
      else if (source === 'server') conditions.push(`payload->>'source' = 'server'`);

      const segFilters = parseFilterParams(request.query as Record<string, unknown>);
      const { filterClause, filterParams: segParams } = buildFilterClause(segFilters, paramIdx);
      if (filterClause) { conditions.push(filterClause.replace(/^ AND /, '')); params.push(...segParams); }

      const where = conditions.join(' AND ');
      const result = await query(`
        SELECT
          payload->>'message' as message,
          payload->>'filename' as filename,
          payload->>'lineno' as line,
          payload->>'colno' as column,
          payload->>'url' as url,
          COALESCE(payload->>'source', 'client') as source,
          payload->>'severity' as severity,
          payload->>'error_class' as error_class,
          payload->>'runtime' as runtime,
          payload->>'endpoint' as endpoint,
          payload->>'http_status' as http_status,
          session_id,
          created_at
        FROM events
        WHERE ${where}
        ORDER BY created_at DESC
        LIMIT 10000
      `, params);

      const csv = rowsToCsv(result.rows, [
        { key: 'created_at', label: 'Timestamp' },
        { key: 'message', label: 'Message' },
        { key: 'filename', label: 'File' },
        { key: 'line', label: 'Line' },
        { key: 'column', label: 'Column' },
        { key: 'url', label: 'URL' },
        { key: 'source', label: 'Source' },
        { key: 'severity', label: 'Severity' },
        { key: 'error_class', label: 'Error Class' },
        { key: 'runtime', label: 'Runtime' },
        { key: 'endpoint', label: 'Endpoint' },
        { key: 'http_status', label: 'HTTP Status' },
        { key: 'session_id', label: 'Session ID' },
      ]);
      sendCsv(reply, csv, `errors-${projectId}.csv`);
    } catch (error) {
      return internalError(request, reply, 'Error exporting errors CSV', error);
    }
  });
}
