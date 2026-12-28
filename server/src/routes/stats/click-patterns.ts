import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, buildDateFilterClause, filterHash } from '../../utils/filters.js';
import { ParamBuilder } from '../../utils/paramBuilder.js';

/** Register click pattern analytics routes for rage, dead, and quick clicks. */
export default async function clickPatternsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/click-patterns - Rage clicks, dead clicks, and quick-click anomalies. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { rageClicks, deadClicks, quickClicks } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/click-patterns', async (request, reply) => {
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
      const key = cacheKey(projectId, 'click-patterns', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        const [rageClicksResult, deadClicksResult, quickClicksResult] = await Promise.all([
          // Rage clicks: 3+ clicks on same selector within 2 seconds
          query(`
            WITH click_gaps AS (
              SELECT
                session_id,
                element_selector,
                payload->>'url' as url,
                created_at,
                LAG(created_at) OVER (PARTITION BY session_id, element_selector ORDER BY created_at) as prev_click_at,
                LEAD(created_at) OVER (PARTITION BY session_id, element_selector ORDER BY created_at) as next_click_at
              FROM events
              WHERE project_id = $1 AND event_type = 'click'
                AND element_selector IS NOT NULL${dateFilter}
            ),
            rage_sessions AS (
              SELECT
                session_id,
                element_selector,
                url
              FROM click_gaps
              WHERE prev_click_at IS NOT NULL
                AND EXTRACT(EPOCH FROM (created_at - prev_click_at)) < 2
              GROUP BY session_id, element_selector, url
              HAVING COUNT(*) >= 2
            )
            SELECT
              element_selector,
              url,
              COUNT(*) as rage_click_count,
              COUNT(DISTINCT session_id) as affected_sessions
            FROM rage_sessions
            GROUP BY element_selector, url
            ORDER BY rage_click_count DESC
            LIMIT 50
          `, dateParams),

          // Dead clicks: clicks on non-interactive elements
          query(`
            SELECT
              element_selector,
              payload->>'url' as url,
              payload->>'tagName' as tag,
              COUNT(*) as click_count
            FROM events
            WHERE project_id = $1 AND event_type = 'click'
              AND element_selector IS NOT NULL
              AND payload->>'tagName' NOT IN ('A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'LABEL')
              AND element_selector NOT LIKE '%a %' AND element_selector NOT LIKE '%button %'${dateFilter}
            GROUP BY element_selector, payload->>'url', payload->>'tagName'
            ORDER BY click_count DESC
            LIMIT 50
          `, dateParams),

          // Quick clicks: 3+ rapid clicks on DIFFERENT elements within 1.5s each, per session
          query(`
            WITH click_sequence AS (
              SELECT
                session_id,
                element_selector,
                payload->>'url' as url,
                created_at,
                LAG(created_at) OVER (PARTITION BY session_id ORDER BY created_at) as prev_click_at,
                LAG(element_selector) OVER (PARTITION BY session_id ORDER BY created_at) as prev_selector
              FROM events
              WHERE project_id = $1 AND event_type = 'click'
                AND element_selector IS NOT NULL${dateFilter}
            ),
            rapid_different AS (
              SELECT
                session_id,
                url,
                created_at
              FROM click_sequence
              WHERE prev_click_at IS NOT NULL
                AND EXTRACT(EPOCH FROM (created_at - prev_click_at)) <= 1.5
                AND element_selector <> prev_selector
            ),
            quick_sessions AS (
              SELECT
                session_id,
                url,
                COUNT(*) + 1 as click_count
              FROM rapid_different
              GROUP BY session_id, url
              HAVING COUNT(*) >= 2
            )
            SELECT
              url,
              COUNT(DISTINCT session_id) as affected_sessions,
              SUM(click_count) as total_quick_clicks
            FROM quick_sessions
            GROUP BY url
            ORDER BY total_quick_clicks DESC
            LIMIT 50
          `, dateParams),
        ]);

        return {
          rageClicks: rageClicksResult.rows,
          deadClicks: deadClicksResult.rows,
          quickClicks: quickClicksResult.rows,
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching click patterns', error);
    }
  });
}
