import type { FastifyInstance } from 'fastify';
import { query } from '../../db.js';
import { authenticate, type AuthRequest } from '../../middleware/auth.js';
import { checkProjectAccess } from '../../middleware/project-access.js';
import { internalError, badRequest } from '../../utils/errors.js';
import { validateDateRange } from '../../utils/validation.js';
import { cacheKey, withCache } from '../../cache.js';
import { parseFilterParams, buildFilterClause, buildDateFilterClause, filterHash } from '../../utils/filters.js';
import { ParamBuilder } from '../../utils/paramBuilder.js';

/**
 * Channel grouping rules (in priority order):
 *   Campaign  → has utm_source
 *   Direct    → no referrer
 *   Organic   → google / bing / duckduckgo / yahoo / baidu
 *   Social    → facebook / twitter / linkedin / reddit / instagram / youtube / tiktok
 *   Referral  → everything else
 */
const SEARCH_ENGINES = ['google', 'bing', 'duckduckgo', 'yahoo', 'baidu'];
const SOCIAL_NETWORKS = ['facebook', 'twitter', 'linkedin', 'reddit', 'instagram', 'youtube', 'tiktok', 't.co', 'x.com'];

/**
 * Build a CTE prefix for first-touch attribution.
 * Maps each visitor to their earliest session_id, then provides attribution
 * data (referrer, UTM params) from that first session.
 * Falls back to per-session attribution for events without a visitor_id.
 */
function firstTouchCTE(dateFilter: string): string {
  return `
    first_visitor_sessions AS (
      SELECT DISTINCT ON (visitor_id)
        visitor_id,
        session_id as first_session_id
      FROM events
      WHERE project_id = $1 AND event_type = 'context'
        AND visitor_id IS NOT NULL AND visitor_id != ''${dateFilter}
      ORDER BY visitor_id, created_at ASC
    ),
    first_touch_context AS (
      SELECT DISTINCT ON (fvs.first_session_id)
        fvs.first_session_id,
        fvs.visitor_id,
        e.payload->>'referrer' as referrer,
        e.payload->>'utmSource' as utm_source,
        e.payload->>'utmMedium' as utm_medium,
        e.payload->>'utmCampaign' as utm_campaign
      FROM first_visitor_sessions fvs
      JOIN events e ON e.session_id = fvs.first_session_id
        AND e.project_id = $1 AND e.event_type = 'context'
      ORDER BY fvs.first_session_id, e.created_at ASC
    )`;
}

/** Register traffic attribution analytics routes with channel grouping and UTM breakdown. */
export default async function attributionRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /stats/:projectId/attribution - Channel grouping, UTM breakdown, and referrer domains. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @param model - Attribution model: "first" (first-touch) or "last" (last-touch, default)
   * @returns {{ data: { channels, utmSources, utmMediums, utmCampaigns, referrerDomains, totalSessions } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string; model?: string } }>('/stats/:projectId/attribution', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const model = ((request.query as Record<string, unknown>).model === 'first') ? 'first' : 'last';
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
      const key = cacheKey(projectId, 'attribution', { startDate, endDate, model, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        const isFirstTouch = model === 'first';

        // Build queries based on attribution model
        const utmSourcesQuery = isFirstTouch
          ? `WITH ${firstTouchCTE(dateFilter)}
             SELECT ftc.utm_source, COUNT(DISTINCT ftc.visitor_id) as count
             FROM first_touch_context ftc
             WHERE ftc.utm_source IS NOT NULL AND ftc.utm_source != ''
             GROUP BY 1 ORDER BY 2 DESC LIMIT 20`
          : `SELECT payload->>'utmSource' as utm_source, COUNT(DISTINCT session_id) as count
             FROM events
             WHERE project_id = $1 AND event_type = 'context'
               AND payload->>'utmSource' IS NOT NULL AND payload->>'utmSource' != ''${dateFilter}
             GROUP BY 1 ORDER BY 2 DESC LIMIT 20`;

        const utmMediumsQuery = isFirstTouch
          ? `WITH ${firstTouchCTE(dateFilter)}
             SELECT ftc.utm_medium, COUNT(DISTINCT ftc.visitor_id) as count
             FROM first_touch_context ftc
             WHERE ftc.utm_medium IS NOT NULL AND ftc.utm_medium != ''
             GROUP BY 1 ORDER BY 2 DESC LIMIT 20`
          : `SELECT payload->>'utmMedium' as utm_medium, COUNT(DISTINCT session_id) as count
             FROM events
             WHERE project_id = $1 AND event_type = 'context'
               AND payload->>'utmMedium' IS NOT NULL AND payload->>'utmMedium' != ''${dateFilter}
             GROUP BY 1 ORDER BY 2 DESC LIMIT 20`;

        const utmCampaignsQuery = isFirstTouch
          ? `WITH ${firstTouchCTE(dateFilter)}
             SELECT ftc.utm_campaign, COUNT(DISTINCT ftc.visitor_id) as count
             FROM first_touch_context ftc
             WHERE ftc.utm_campaign IS NOT NULL AND ftc.utm_campaign != ''
             GROUP BY 1 ORDER BY 2 DESC LIMIT 20`
          : `SELECT payload->>'utmCampaign' as utm_campaign, COUNT(DISTINCT session_id) as count
             FROM events
             WHERE project_id = $1 AND event_type = 'context'
               AND payload->>'utmCampaign' IS NOT NULL AND payload->>'utmCampaign' != ''${dateFilter}
             GROUP BY 1 ORDER BY 2 DESC LIMIT 20`;

        const referrerDomainsQuery = isFirstTouch
          ? `WITH ${firstTouchCTE(dateFilter)}
             SELECT
               LOWER(regexp_replace(ftc.referrer, '^https?://([^/]+).*$', '\\1')) as domain,
               COUNT(DISTINCT ftc.visitor_id) as count
             FROM first_touch_context ftc
             WHERE ftc.referrer IS NOT NULL AND ftc.referrer != ''
             GROUP BY 1 ORDER BY 2 DESC LIMIT 25`
          : `SELECT
               LOWER(regexp_replace(payload->>'referrer', '^https?://([^/]+).*$', '\\1')) as domain,
               COUNT(DISTINCT session_id) as count
             FROM events
             WHERE project_id = $1 AND event_type = 'context'
               AND payload->>'referrer' IS NOT NULL AND payload->>'referrer' != ''${dateFilter}
             GROUP BY 1 ORDER BY 2 DESC LIMIT 25`;

        const totalSessionsQuery = isFirstTouch
          ? `WITH ${firstTouchCTE(dateFilter)}
             SELECT COUNT(DISTINCT visitor_id) as count FROM first_touch_context`
          : `SELECT COUNT(DISTINCT session_id) as count
             FROM events
             WHERE project_id = $1 AND event_type = 'context'${dateFilter}`;

        const rawChannelQuery = isFirstTouch
          ? `WITH ${firstTouchCTE(dateFilter)}
             SELECT
               ftc.visitor_id as session_id,
               ftc.referrer,
               ftc.utm_source
             FROM first_touch_context ftc`
          : `SELECT DISTINCT ON (session_id)
               session_id,
               payload->>'referrer' as referrer,
               payload->>'utmSource' as utm_source
             FROM events
             WHERE project_id = $1 AND event_type = 'context'${dateFilter}
             ORDER BY session_id, created_at ASC`;

        const [
          utmSourcesResult,
          utmMediumsResult,
          utmCampaignsResult,
          referrerDomainsResult,
          totalSessionsResult,
          rawChannelResult
        ] = await Promise.all([
          query(utmSourcesQuery, dateParams),
          query(utmMediumsQuery, dateParams),
          query(utmCampaignsQuery, dateParams),
          query(referrerDomainsQuery, dateParams),
          query(totalSessionsQuery, dateParams),
          query(rawChannelQuery, dateParams)
        ]);

        // Compute channel grouping in application code
        const channelCounts: Record<string, number> = {
          'Campaign': 0,
          'Direct': 0,
          'Organic Search': 0,
          'Social': 0,
          'Referral': 0,
        };

        for (const row of rawChannelResult.rows) {
          const ref = (row.referrer || '').toLowerCase();
          const utmSource = row.utm_source;

          if (utmSource) {
            channelCounts['Campaign'] = (channelCounts['Campaign'] ?? 0) + 1;
          } else if (!ref || ref === '') {
            channelCounts['Direct'] = (channelCounts['Direct'] ?? 0) + 1;
          } else if (SEARCH_ENGINES.some(e => ref.includes(e))) {
            channelCounts['Organic Search'] = (channelCounts['Organic Search'] ?? 0) + 1;
          } else if (SOCIAL_NETWORKS.some(s => ref.includes(s))) {
            channelCounts['Social'] = (channelCounts['Social'] ?? 0) + 1;
          } else {
            channelCounts['Referral'] = (channelCounts['Referral'] ?? 0) + 1;
          }
        }

        const totalForChannels = rawChannelResult.rows.length || 1;
        const channels = Object.entries(channelCounts)
          .filter(([, count]) => count > 0)
          .map(([channel, count]) => ({
            channel,
            count: String(count),
            percentage: (Math.round((count / totalForChannels) * 10000) / 100).toFixed(1),
          }))
          .sort((a, b) => Number.parseInt(b.count) - Number.parseInt(a.count));

        // Add percentages to referrer domains
        const totalRefSessions = Number.parseInt(totalSessionsResult.rows[0]?.count ?? '0') || 1;
        const referrerDomains = referrerDomainsResult.rows.map((row: { domain: string; count: string }) => ({
          domain: row.domain,
          count: row.count,
          percentage: (Math.round((Number.parseInt(row.count) / totalRefSessions) * 10000) / 100).toFixed(1),
        }));

        return {
          channels,
          utmSources: utmSourcesResult.rows,
          utmMediums: utmMediumsResult.rows,
          utmCampaigns: utmCampaignsResult.rows,
          referrerDomains,
          totalSessions: totalSessionsResult.rows[0]?.count ?? '0',
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching attribution data', error);
    }
  });

  /** GET /stats/:projectId/attribution/source-quality - Traffic source quality ranking with engagement metrics. Auth required.
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { sources: Array<{ source, sessions, avg_duration, bounce_rate, pages_per_session, quality_score }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>('/stats/:projectId/attribution/source-quality', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      const sqFilters = parseFilterParams(request.query as Record<string, unknown>);

      const sqp = new ParamBuilder();
      sqp.add(projectId);
      const { clause: sqDateCl, params: sqDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, sqp.index + 1);
      sqDateP.forEach(v => sqp.add(v));
      let dateFilter = sqDateCl;

      const { filterClause, filterParams: sfp } = buildFilterClause(sqFilters, sqp.index + 1);
      sfp.forEach(v => sqp.add(v));
      dateFilter += filterClause;

      const dateParams = sqp.values;

      const fHash = filterHash(sqFilters);
      const key = cacheKey(projectId, 'source-quality', { startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        const sqResult = await query(`
          WITH session_sources AS (
            SELECT DISTINCT ON (session_id)
              session_id,
              CASE
                WHEN payload->>'utmSource' IS NOT NULL AND payload->>'utmSource' != '' THEN payload->>'utmSource'
                WHEN payload->>'referrer' IS NULL OR payload->>'referrer' = '' THEN 'Direct'
                ELSE LOWER(regexp_replace(payload->>'referrer', '^https?://([^/]+).*$', '\\1'))
              END as source
            FROM events
            WHERE project_id = $1 AND event_type = 'context'${dateFilter}
            ORDER BY session_id, created_at ASC
          ),
          session_metrics AS (
            SELECT
              e.session_id,
              COUNT(*) as event_count,
              COUNT(*) FILTER (WHERE e.event_type = 'pageview') as pageview_count,
              EXTRACT(EPOCH FROM (MAX(e.created_at) - MIN(e.created_at))) as duration
            FROM events e
            WHERE e.project_id = $1${dateFilter}
            GROUP BY e.session_id
          )
          SELECT
            ss.source,
            COUNT(DISTINCT ss.session_id)::text as sessions,
            ROUND(AVG(sm.duration), 0)::text as avg_duration,
            ROUND(COUNT(*) FILTER (WHERE sm.pageview_count <= 1)::numeric / NULLIF(COUNT(*), 0) * 100, 1)::text as bounce_rate,
            ROUND(AVG(sm.pageview_count), 1)::text as pages_per_session,
            ROUND(
              (AVG(sm.duration) / NULLIF(GREATEST(AVG(sm.duration), 1), 0) * 30 +
               (1 - COUNT(*) FILTER (WHERE sm.pageview_count <= 1)::numeric / NULLIF(COUNT(*), 0)) * 40 +
               LEAST(AVG(sm.pageview_count) / 5, 1) * 30),
              0
            )::text as quality_score
          FROM session_sources ss
          JOIN session_metrics sm ON ss.session_id = sm.session_id
          GROUP BY ss.source
          HAVING COUNT(DISTINCT ss.session_id) >= 3
          ORDER BY quality_score DESC
          LIMIT 30
        `, dateParams);

        return { sources: sqResult.rows };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching source quality data', error);
    }
  });

  /** GET /stats/:projectId/attribution/campaigns - UTM campaign performance with optional conversion tracking. Auth required.
   * @param conversionEvent - Optional custom event name to track as conversion
   * @param startDate - ISO date filter start
   * @param endDate - ISO date filter end
   * @returns {{ data: { campaigns: Array<{ utm_source, utm_medium, utm_campaign, sessions, conversions, conversion_rate, avg_session_duration }> } }} */
  fastify.get<{ Params: { projectId: string }; Querystring: { conversionEvent?: string; startDate?: string; endDate?: string } }>('/stats/:projectId/attribution/campaigns', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const { conversionEvent, startDate, endDate } = request.query as { conversionEvent?: string; startDate?: string; endDate?: string };
      const dateValidation = validateDateRange(startDate, endDate);
      if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

      // Parse segment filters
      const filters = parseFilterParams(request.query as Record<string, unknown>);

      const cp = new ParamBuilder();
      cp.add(projectId);
      const { clause: cpDateCl, params: cpDateP } = buildDateFilterClause(dateValidation.start, dateValidation.end, cp.index + 1);
      cpDateP.forEach(v => cp.add(v));
      let dateFilter = cpDateCl;

      // Build segment filter
      const { filterClause: segmentClause, filterParams: segmentParams } = buildFilterClause(filters, cp.index + 1);
      segmentParams.forEach(v => cp.add(v));
      dateFilter += segmentClause;

      const dateParams = cp.values;

      const fHash = filterHash(filters);
      const key = cacheKey(projectId, 'campaign-performance', { conversionEvent, startDate, endDate, ...(fHash ? { filters: fHash } : {}) });
      const { data: result, cacheHit } = await withCache(key, 120_000, async () => {
        // Build the conversion filter
        let conversionFilter = '';
        if (conversionEvent) {
          conversionFilter = ` AND payload->>'name' = ${cp.add(conversionEvent)}`;
        }

        const campaignResult = await query(`
          WITH campaign_sessions AS (
            SELECT DISTINCT
              session_id,
              payload->>'utmSource' as utm_source,
              payload->>'utmMedium' as utm_medium,
              payload->>'utmCampaign' as utm_campaign,
              MIN(created_at) as session_start
            FROM events
            WHERE project_id = $1 AND event_type = 'context'
              AND payload->>'utmCampaign' IS NOT NULL AND payload->>'utmCampaign' != ''${dateFilter}
            GROUP BY session_id, payload->>'utmSource', payload->>'utmMedium', payload->>'utmCampaign'
          ),
          conversion_sessions AS (
            SELECT DISTINCT session_id
            FROM events
            WHERE project_id = $1 AND event_type = 'custom'${dateFilter}${conversionFilter}
          ),
          session_durations AS (
            SELECT
              session_id,
              EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) as duration
            FROM events
            WHERE project_id = $1${dateFilter}
            GROUP BY session_id
          )
          SELECT
            cs.utm_source,
            cs.utm_medium,
            cs.utm_campaign,
            COUNT(DISTINCT cs.session_id) as sessions,
            COUNT(DISTINCT cvs.session_id) as conversions,
            ROUND(
              COUNT(DISTINCT cvs.session_id)::numeric / NULLIF(COUNT(DISTINCT cs.session_id), 0) * 100,
              2
            ) as conversion_rate,
            ROUND(AVG(sd.duration), 0) as avg_session_duration
          FROM campaign_sessions cs
          LEFT JOIN conversion_sessions cvs ON cs.session_id = cvs.session_id
          LEFT JOIN session_durations sd ON cs.session_id = sd.session_id
          GROUP BY cs.utm_source, cs.utm_medium, cs.utm_campaign
          ORDER BY sessions DESC
          LIMIT 50
        `, dateParams);

        return {
          campaigns: campaignResult.rows,
        };
      });

      reply.header('X-Cache', cacheHit ? 'HIT' : 'MISS');
      return { data: result };
    } catch (error) {
      return internalError(request, reply, 'Error fetching campaign performance data', error);
    }
  });
}
