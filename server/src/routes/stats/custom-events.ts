import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, buildDateFilterClause, filterHash } from '../../utils/filters.js';
import { ParamBuilder } from '../../utils/paramBuilder.js';
import { rowsToCsv, sendCsv } from '../../utils/csv.js';

/** Register custom event analytics routes with trends and attribute breakdowns. */
export default async function customEventsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/custom-events - Custom event names, daily trends, and attribute breakdowns. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { events, trend, attributes } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/custom-events', async (request, reply) => {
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
      const paramIdx = p.index + 1;

      const dateParams = p.values;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'custom-events', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        const [eventsResult, trendResult] = await Promise.all([
          // Custom event names with counts
          query(`
            SELECT payload->>'name' as event_name, COUNT(*) as count
            FROM events
            WHERE project_id = $1 AND event_type = 'custom'
              AND payload->>'name' IS NOT NULL${dateFilter}
            GROUP BY 1
            ORDER BY 2 DESC
            LIMIT 50
          `, dateParams),

          // Daily trend per event name (top 10 events only)
          query(`
            SELECT
              to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date,
              payload->>'name' as event_name,
              COUNT(*) as count
            FROM events
            WHERE project_id = $1 AND event_type = 'custom'
              AND payload->>'name' IS NOT NULL${dateFilter}
              AND payload->>'name' IN (
                SELECT payload->>'name'
                FROM events
                WHERE project_id = $1 AND event_type = 'custom'
                  AND payload->>'name' IS NOT NULL${dateFilter}
                GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 10
              )
            GROUP BY 1, 2
            ORDER BY 1
          `, dateParams),
        ]);

        // Get attribute breakdown for top events
        const topEventNames = eventsResult.rows.slice(0, 10).map((r: { event_name: string }) => r.event_name);
        const attributeBreakdown: Record<string, Array<{ key: string; values: Array<{ value: string; count: string }> }>> = {};

        if (topEventNames.length > 0) {
          // Get unique attribute keys and top values for each event name
          const attrResult = await query(`
            SELECT
              payload->>'name' as event_name,
              key,
              value,
              COUNT(*) as count
            FROM events,
              LATERAL jsonb_each_text(payload - 'name' - 'synthetic') AS kv(key, value)
            WHERE project_id = $1 AND event_type = 'custom'
              AND payload->>'name' = ANY($${paramIdx})${dateFilter}
            GROUP BY 1, 2, 3
            ORDER BY 1, 2, 4 DESC
          `, [...dateParams, topEventNames]);

          // Group by event name and key
          for (const row of attrResult.rows) {
            const eventName: string = row.event_name;
            if (!attributeBreakdown[eventName]) {
              attributeBreakdown[eventName] = [];
            }
            let keyEntry = attributeBreakdown[eventName].find(e => e.key === row.key);
            if (!keyEntry) {
              keyEntry = { key: row.key, values: [] };
              attributeBreakdown[eventName].push(keyEntry);
            }
            if (keyEntry.values.length < 10) {
              keyEntry.values.push({ value: row.value, count: row.count });
            }
          }
        }

        return {
          events: eventsResult.rows,
          trend: trendResult.rows,
          attributes: attributeBreakdown,
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching custom events', error);
    }
  });

  /** GET /stats/:projectId/custom-events/trend - Time-series trend for a single custom event. Auth required.
   * @param name - Required custom event name
   * @param granularity - Bucket size: hour, day, week, or month (default: day)
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { trend: Array<{ bucket, count }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { name?: string; granularity?: string; startDate?: string; endDate?: string } }>('/stats/:projectId/custom-events/trend', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { name, granularity, startDate, endDate } = request.query as { name?: string; granularity?: string; startDate?: string; endDate?: string };
      if (!name) return badRequest(reply, 'name query parameter is required');
      if (name.length > 255) return badRequest(reply, 'name must be 255 characters or less');

      const validGranularities = ['hour', 'day', 'week', 'month'];
      const gran = validGranularities.includes(granularity || '') ? granularity! : 'day';

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Parse segment filters
      const trendFilters = parseFilterParams(request.query as Record<string, unknown>);

      const tp = new ParamBuilder();
      tp.add(projectId);
      tp.add(name);
      const { clause: trendDateCl, params: trendDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, tp.index + 1);
      trendDateP.forEach(v => tp.add(v));
      let dateFilter = trendDateCl;

      // Build segment filter
      const { filterClause: trendFilterClause, filterParams: trendFilterParams } = buildFilterClause(trendFilters, tp.index + 1);
      trendFilterParams.forEach(v => tp.add(v));
      dateFilter += trendFilterClause;

      const dateParams = tp.values;

      const granMap: Record<string, number> = { hour: 1, day: 2, week: 3, month: 4 };
      const granIdx = granMap[gran] ?? 2;

      const trendFHash = filterHash(trendFilters);
      const key = cacheKey(projectId, 'custom-events-trend', { name, granularity: gran, startDate, endDate, ...(trendFHash ? { filters: trendFHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        dateParams.push(granIdx);
        const granParamIdx = tp.index + 1;
        const trendResult = await query(`
          SELECT to_char(date_trunc(
            CASE $${granParamIdx}::int WHEN 1 THEN 'hour' WHEN 2 THEN 'day' WHEN 3 THEN 'week' WHEN 4 THEN 'month' END,
            created_at
          ), CASE $${granParamIdx}::int WHEN 1 THEN 'YYYY-MM-DD HH24:00' ELSE 'YYYY-MM-DD' END) AS bucket, COUNT(*) as count
          FROM events
          WHERE project_id = $1 AND event_type = 'custom'
            AND payload->>'name' = $2${dateFilter}
          GROUP BY 1
          ORDER BY 1
        `, dateParams);

        return { trend: trendResult.rows };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching custom event trend', error);
    }
  });

  /** GET /stats/:projectId/custom-events/correlation - Co-occurrence rate of multiple custom events in sessions. Auth required.
   * @param events - Required comma-separated event names (2-10)
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { events, coOccurrenceCount, totalSessions, coOccurrenceRate } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { events?: string; startDate?: string; endDate?: string } }>('/stats/:projectId/custom-events/correlation', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { events: eventsParam, startDate, endDate } = request.query as { events?: string; startDate?: string; endDate?: string };
      if (!eventsParam) return badRequest(reply, 'events query parameter is required (comma-separated)');

      const eventNames = eventsParam.split(',').map(e => e.trim()).filter(Boolean);
      if (eventNames.length < 2) return badRequest(reply, 'At least two event names are required');
      if (eventNames.length > 10) return badRequest(reply, 'Maximum of 10 event names');
      if (eventNames.some(n => n.length > 255)) return badRequest(reply, 'Event names must be 255 characters or less');

      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Parse segment filters
      const corrFilters = parseFilterParams(request.query as Record<string, unknown>);

      const crp = new ParamBuilder();
      crp.add(projectId);
      crp.add(eventNames);
      const { clause: corrDateCl, params: corrDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, crp.index + 1);
      corrDateP.forEach(v => crp.add(v));
      let dateFilter = corrDateCl;

      // Build segment filter
      const { filterClause: corrFilterClause, filterParams: corrFilterParams } = buildFilterClause(corrFilters, crp.index + 1);
      corrFilterParams.forEach(v => crp.add(v));
      dateFilter += corrFilterClause;

      const dateParams = crp.values;

      const corrFHash = filterHash(corrFilters);
      const key = cacheKey(projectId, 'custom-events-correlation', { events: eventsParam, startDate, endDate, ...(corrFHash ? { filters: corrFHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        // Find sessions that have ALL specified events
        dateParams.push(eventNames.length);
        const eventCountParamIdx = crp.index + 1;
        const correlationResult = await query(`
          WITH session_events AS (
            SELECT session_id, payload->>'name' as event_name
            FROM events
            WHERE project_id = $1 AND event_type = 'custom'
              AND payload->>'name' = ANY($2)${dateFilter}
            GROUP BY session_id, payload->>'name'
          ),
          co_occurring AS (
            SELECT session_id
            FROM session_events
            GROUP BY session_id
            HAVING COUNT(DISTINCT event_name) = $${eventCountParamIdx}
          ),
          total_sessions AS (
            SELECT COUNT(DISTINCT session_id) as total
            FROM events
            WHERE project_id = $1 AND event_type = 'custom'
              AND payload->>'name' = ANY($2)${dateFilter}
          )
          SELECT
            (SELECT COUNT(*) FROM co_occurring) as co_occurrence_count,
            (SELECT total FROM total_sessions) as total_sessions
        `, dateParams);

        const row = correlationResult.rows[0] || {};
        const coCount = Number.parseInt(row.co_occurrence_count || '0');
        const totalSessions = Number.parseInt(row.total_sessions || '0');

        return {
          events: eventNames,
          coOccurrenceCount: coCount,
          totalSessions,
          coOccurrenceRate: totalSessions > 0 ? Math.round((coCount / totalSessions) * 10000) / 100 : 0,
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching custom event correlation', error);
    }
  });

  /** GET /stats/:projectId/custom-events/export - Export custom events as CSV. Auth required. */
  fastify.get<{
    Params: { projectId: string };
    Querystring: { startDate?: string; endDate?: string };
  }>('/stats/:projectId/custom-events/export', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const ep = new ParamBuilder();
      ep.add(projectId);
      const { clause: epDateCl, params: epDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, ep.index + 1);
      epDateP.forEach(v => ep.add(v));
      let dateFilter = epDateCl;

      const segFilters = parseFilterParams(request.query as Record<string, unknown>);
      const { filterClause, filterParams: segParams } = buildFilterClause(segFilters, ep.index + 1);
      segParams.forEach(v => ep.add(v));
      dateFilter += filterClause;

      const params = ep.values;

      const result = await query(`
        SELECT
          payload->>'name' as event_name,
          session_id,
          payload::text as payload,
          created_at
        FROM events
        WHERE project_id = $1 AND event_type = 'custom'
          AND payload->>'name' IS NOT NULL${dateFilter}
        ORDER BY created_at DESC
        LIMIT 10000
      `, params);

      const csv = rowsToCsv(result.rows, [
        { key: 'created_at', label: 'Timestamp' },
        { key: 'event_name', label: 'Event Name' },
        { key: 'session_id', label: 'Session ID' },
        { key: 'payload', label: 'Payload' },
      ]);
      sendCsv(reply, csv, `custom-events-${projectId}.csv`);
    } catch (error) {
      return internalError(request, reply, 'Error exporting custom events CSV', error);
    }
  });
}
