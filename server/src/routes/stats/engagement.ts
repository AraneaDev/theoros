import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, buildDateFilterClause, filterHash } from '../../utils/filters.js';
import { ParamBuilder } from '../../utils/paramBuilder.js';

// Constants
const TRANSITION_DELIMITER = '|||';

/** Register engagement analytics routes for scroll depth, forms, and traffic sources. */
export default async function engagementRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/engagement - Scroll depth, form analytics, and traffic source breakdown. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { scroll: { byPage, distribution, avgDepth }, forms: { stats, completion, timing }, traffic: { referrers, sources } } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/engagement', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);

      const p = new ParamBuilder();
      p.add(projectId);
      const { clause: dateCl, params: dateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, p.index + 1);
      dateP.forEach(v => p.add(v));
      let dateFilter = dateCl;

      // Build segment filter
      const { filterClause, filterParams } = buildFilterClause(filters, p.index + 1);
      filterParams.forEach(v => p.add(v));
      dateFilter += filterClause;

      const dateParams = p.values;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'engagement', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
      // Scroll depth by page
      const scrollByPage = await query(`
        SELECT
          payload->>'url' as url,
          ROUND(AVG((payload->>'depth')::numeric), 0) as avg_depth,
          COUNT(*) as samples
        FROM events
        WHERE project_id = $1 AND event_type = 'scroll'
          AND payload->>'depth' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
        GROUP BY 1
        ORDER BY avg_depth DESC
      `, dateParams);

      // Scroll depth distribution (thresholds)
      const scrollDistribution = await query(`
        SELECT
          CASE
            WHEN (payload->>'depth')::int <= 25 THEN '0-25%'
            WHEN (payload->>'depth')::int <= 50 THEN '26-50%'
            WHEN (payload->>'depth')::int <= 75 THEN '51-75%'
            ELSE '76-100%'
          END as depth_range,
          COUNT(*) as count
        FROM events
        WHERE project_id = $1 AND event_type = 'scroll'
          AND payload->>'depth' ~ '^\\d+$'${dateFilter}
        GROUP BY 1
        ORDER BY depth_range
      `, dateParams);

      // Form analytics
      const formStats = await query(`
        SELECT
          payload->>'formName' as form_name,
          payload->>'action' as action,
          COUNT(*) as count
        FROM events
        WHERE project_id = $1 AND event_type = 'form'${dateFilter}
        GROUP BY 1, 2
        ORDER BY form_name, action
      `, dateParams);

      // Form completion rate
      const formCompletion = await query(`
        WITH form_sessions AS (
          SELECT
            payload->>'formName' as form_name,
            session_id,
            MAX(CASE WHEN payload->>'action' = 'start' THEN 1 ELSE 0 END) as started,
            MAX(CASE WHEN payload->>'action' = 'submit' THEN 1 ELSE 0 END) as submitted
          FROM events
          WHERE project_id = $1 AND event_type = 'form'${dateFilter}
          GROUP BY 1, 2
        )
        SELECT
          form_name,
          SUM(started) as starts,
          SUM(submitted) as submits,
          ROUND(SUM(submitted)::numeric / NULLIF(SUM(started), 0) * 100, 1) as completion_rate
        FROM form_sessions
        GROUP BY form_name
      `, dateParams);

      // Average time to complete forms
      const formTiming = await query(`
        SELECT
          payload->>'formName' as form_name,
          ROUND(AVG((payload->>'timeToComplete')::numeric / 1000), 1) as avg_seconds
        FROM events
        WHERE project_id = $1
          AND event_type = 'form'
          AND payload->>'action' = 'submit'
          AND payload->>'timeToComplete' IS NOT NULL
          AND payload->>'timeToComplete' ~ '^\\d+(\\.\\d+)?$'${dateFilter}
        GROUP BY 1
      `, dateParams);

      // Referrers breakdown (more detailed than overview, normalized to domain)
      const referrers = await query(`
        SELECT
          CASE
            WHEN payload->>'referrer' IS NULL OR payload->>'referrer' = '' THEN 'Direct'
            ELSE LOWER(regexp_replace(payload->>'referrer', '^https?://([^/]+).*$', '\\1'))
          END as referrer,
          COUNT(*) as count
        FROM events
        WHERE project_id = $1 AND event_type = 'context'${dateFilter}
        GROUP BY 1
        ORDER BY count DESC
        LIMIT 20
      `, dateParams);

      // Traffic by source type
      const trafficSources = await query(`
        SELECT
          CASE
            WHEN payload->>'referrer' IS NULL OR payload->>'referrer' = '' THEN 'Direct'
            WHEN payload->>'referrer' ILIKE '%google%' OR payload->>'referrer' ILIKE '%bing%' OR payload->>'referrer' ILIKE '%duckduckgo%' THEN 'Search'
            WHEN payload->>'referrer' ILIKE '%facebook%' OR payload->>'referrer' ILIKE '%twitter%' OR payload->>'referrer' ILIKE '%linkedin%' OR payload->>'referrer' ILIKE '%reddit%' THEN 'Social'
            ELSE 'Referral'
          END as source_type,
          COUNT(*) as count
        FROM events
        WHERE project_id = $1 AND event_type = 'context'${dateFilter}
        GROUP BY 1
        ORDER BY count DESC
      `, dateParams);

      return {
        scroll: {
          byPage: scrollByPage.rows,
          distribution: scrollDistribution.rows,
          avgDepth: scrollByPage.rows.length > 0
            ? Math.round(scrollByPage.rows.reduce((acc: number, r: { avg_depth?: string }) => acc + Number.parseFloat(r.avg_depth || '0'), 0) / scrollByPage.rows.length)
            : null
        },
        forms: {
          stats: formStats.rows,
          completion: formCompletion.rows,
          timing: formTiming.rows
        },
        traffic: {
          referrers: referrers.rows,
          sources: trafficSources.rows
        }
      };
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching engagement data', error);
    }
  });

  /** GET /stats/:projectId/flow - User journey flow graph (Sankey nodes and links). Auth required. Rate limited.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { nodes: Array<{ id, name }>, links: Array<{ source, target, value }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/flow', {
    config: {
      rateLimit: {
        max: 20,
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

      const fp = new ParamBuilder();
      fp.add(projectId);
      const { clause: flowDateCl, params: flowDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, fp.index + 1);
      flowDateP.forEach(v => fp.add(v));
      const dateFilter = flowDateCl;

      const maxSessions = 10000; // Limit total sessions processed
      fp.add(maxSessions);
      const maxSessionsIdx = fp.index;
      const flowParams = fp.values;

      const flowKey = cacheKey(projectId, 'flow', { startDate, endDate });
      const { data: flowResult, cacheHit } = await withCache(flowKey, 300_000, async () => {
      // Get pageview events for recent sessions only
      const result = await query(
        `SELECT session_id, payload->>'url' as url, created_at
         FROM events
         WHERE project_id = $1
           AND event_type = 'pageview'${dateFilter}
           AND session_id IN (
             SELECT DISTINCT session_id FROM events
             WHERE project_id = $1 AND event_type = 'pageview'${dateFilter}
             LIMIT $${maxSessionsIdx}
           )
         ORDER BY session_id, created_at ASC`,
        flowParams
      );

      const transitions: Record<string, number> = {};
      const sessions: Record<string, string[]> = {};

      result.rows.forEach((row: { session_id: string; url: string }) => {
        if (!row.url) return; // Skip rows with no URL
        if (!sessions[row.session_id]) sessions[row.session_id] = [];
        const sessionPath = sessions[row.session_id]!;

        // Normalize URL: strip trailing slash and query params
        let normalizedUrl = row.url.split('?')[0]?.replace(/\/$/, '') ?? '';
        if (normalizedUrl === '') normalizedUrl = '/';

        const lastUrl = sessionPath.at(-1);
        if (lastUrl !== normalizedUrl) {
          sessionPath.push(normalizedUrl);
        }
      });

      Object.values(sessions).forEach(path => {
        for (let i = 0; i < path.length - 1; i++) {
          const key = `${path[i]}${TRANSITION_DELIMITER}${path[i + 1]}`;
          transitions[key] = (transitions[key] || 0) + 1;
        }
      });

      const nodesSet = new Set<string>();
      const links = Object.entries(transitions).map(([key, value]) => {
        const parts = key.split(TRANSITION_DELIMITER);
        if (parts.length !== 2) return null;
        const [source, target] = parts;
        if (source) nodesSet.add(source);
        if (target) nodesSet.add(target);
        return { source: source ?? '', target: target ?? '', value };
      }).filter((link): link is { source: string; target: string; value: number } =>
        link !== null && link.source !== '' && link.target !== ''
      );

      const nodes = [...nodesSet].map(url => ({ id: url, name: url }));

      return { nodes, links };
      }); // end withCache

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: flowResult };
    } catch (error) {
      return internalError(request, reply, 'Error fetching flow data', error);
    }
  });

  /** GET /stats/:projectId/engagement/form-abandonment - Fields where users abandon forms. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { fields: Array<{ field_name, field_type, abandonment_count }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/engagement/form-abandonment', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Parse segment filters
      const abandFilters = parseFilterParams(request.query as Record<string, unknown>);

      const ap = new ParamBuilder();
      ap.add(projectId);
      const { clause: abandDateCl, params: abandDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, ap.index + 1);
      abandDateP.forEach(v => ap.add(v));
      let dateFilter = abandDateCl;
      const dateOnlyFilter = abandDateCl; // Date conditions only — safe for JOINed queries (avoids ambiguous session_id)

      // Build segment filter
      const { filterClause: abandFilterClause, filterParams: abandFilterParams } = buildFilterClause(abandFilters, ap.index + 1);
      abandFilterParams.forEach(v => ap.add(v));
      dateFilter += abandFilterClause;

      const dateParams = ap.values;

      const abandFHash = filterHash(abandFilters);
      const key = cacheKey(projectId, 'form-abandonment', { startDate, endDate, ...(abandFHash ? { filters: abandFHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        // Find abandoned form sessions: sessions with input events but no form submit
        // Identify the last input field interacted with before abandonment
        const abandonmentResult = await query(`
          WITH form_sessions AS (
            SELECT
              session_id,
              MAX(CASE WHEN event_type = 'form' AND payload->>'action' = 'submit' THEN 1 ELSE 0 END) as submitted
            FROM events
            WHERE project_id = $1
              AND (event_type = 'input' OR (event_type = 'form' AND payload->>'action' = 'submit'))${dateFilter}
            GROUP BY session_id
          ),
          abandoned AS (
            SELECT session_id FROM form_sessions WHERE submitted = 0
          ),
          last_inputs AS (
            SELECT DISTINCT ON (e.session_id)
              e.session_id,
              COALESCE(e.payload->>'name', e.payload->>'id', 'unknown') as field_name,
              COALESCE(e.payload->>'type', 'text') as field_type
            FROM events e
            JOIN abandoned a ON e.session_id = a.session_id
            WHERE e.project_id = $1 AND e.event_type = 'input'${dateOnlyFilter}
            ORDER BY e.session_id, e.created_at DESC
          )
          SELECT
            field_name,
            field_type,
            COUNT(*) as abandonment_count
          FROM last_inputs
          GROUP BY field_name, field_type
          ORDER BY abandonment_count DESC
          LIMIT 50
        `, dateParams);

        return {
          fields: abandonmentResult.rows,
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching form abandonment data', error);
    }
  });

  /** GET /stats/:projectId/engagement/form-fields - Per-field abandonment funnel. Auth required.
   * Shows interaction counts per field, completion rate, and drop-off ranking.
   * Only shows fields with >= 10 interactions.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { fields: Array<{ field_name, interactions, completions, abandonment_rate }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/engagement/form-fields', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const ffFilters = parseFilterParams(request.query as Record<string, unknown>);

      const ffp = new ParamBuilder();
      ffp.add(projectId);
      const { clause: ffDateCl, params: ffDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, ffp.index + 1);
      ffDateP.forEach(v => ffp.add(v));
      let dateFilter = ffDateCl;

      const { filterClause, filterParams: ffSegParams } = buildFilterClause(ffFilters, ffp.index + 1);
      ffSegParams.forEach(v => ffp.add(v));
      dateFilter += filterClause;

      const dateParams = ffp.values;

      const ffHash = filterHash(ffFilters);
      const key = cacheKey(projectId, 'form-fields', { startDate, endDate, ...(ffHash ? { filters: ffHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        const fieldsResult = await query(`
          WITH field_interactions AS (
            SELECT
              COALESCE(e.payload->>'name', e.payload->>'id', 'unknown') as field_name,
              e.session_id
            FROM events e
            WHERE e.project_id = $1
              AND e.event_type IN ('input', 'focus', 'blur', 'change')${dateFilter}
          ),
          session_submits AS (
            SELECT DISTINCT session_id
            FROM events
            WHERE project_id = $1
              AND event_type = 'form'
              AND payload->>'action' = 'submit'${dateFilter}
          ),
          field_stats AS (
            SELECT
              fi.field_name,
              COUNT(DISTINCT fi.session_id) as interactions,
              COUNT(DISTINCT CASE WHEN ss.session_id IS NOT NULL THEN fi.session_id END) as completions
            FROM field_interactions fi
            LEFT JOIN session_submits ss ON fi.session_id = ss.session_id
            GROUP BY fi.field_name
            HAVING COUNT(DISTINCT fi.session_id) >= 10
          )
          SELECT
            field_name,
            interactions::text,
            completions::text,
            ROUND((1.0 - completions::numeric / NULLIF(interactions, 0)) * 100, 1)::text as abandonment_rate
          FROM field_stats
          ORDER BY (interactions - completions) DESC
          LIMIT 30
        `, dateParams);

        return { fields: fieldsResult.rows };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching form field analysis', error);
    }
  });
}
