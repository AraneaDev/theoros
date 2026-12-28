/**
 * Segment & Filter SQL builder.
 *
 * Converts a StatsFilter object into parameterized WHERE clause fragments
 * that can be appended to existing stat queries.
 *
 * All values use $N parameterized placeholders — NEVER string interpolation.
 * Cross-event filters (device, source, entryPage) work via
 * `session_id IN (subquery)` so they compose with any event-level query.
 */
import type { StatsFilter } from '../../../shared/types.js';
import { escapeLikePattern } from './validation.js';

// Search engine domains for source=search
const SEARCH_ENGINES = [
  'google.com', 'google.%', 'bing.com', 'yahoo.com', 'duckduckgo.com',
  'baidu.com', 'yandex.com', 'yandex.ru', 'ecosia.org', 'ask.com',
];

// Social network domains for source=social
const SOCIAL_NETWORKS = [
  'facebook.com', 'twitter.com', 'x.com', 't.co', 'linkedin.com',
  'reddit.com', 'instagram.com', 'youtube.com', 'tiktok.com',
  'pinterest.com', 'tumblr.com', 'mastodon.social',
];

export interface FilterResult {
  filterClause: string;
  filterParams: (string | number)[];
}

export interface DateFilterResult {
  clause: string;
  params: unknown[];
  nextIdx: number;
}

/**
 * Builds a parameterized date-range WHERE clause fragment for created_at (or a custom column).
 *
 * Returns an object with:
 *   - clause: SQL fragment like " AND created_at >= $2 AND created_at < $3" (empty string if no dates)
 *   - params: array of parameter values to append to the query params
 *   - nextIdx: the next available parameter index after the date params
 *
 * @param startDate  - Optional start date (inclusive). Strings are kept as-is; Date objects are converted via toISOString().
 * @param endDate    - Optional end date (exclusive). Same conversion rules as startDate.
 * @param startIdx   - The first $N index available for new parameters.
 * @param column     - Column name to filter on (default: 'created_at').
 */
export function buildDateFilterClause(
  startDate: string | Date | undefined | null,
  endDate: string | Date | undefined | null,
  startIdx: number,
  column = 'created_at',
): DateFilterResult {
  let clause = '';
  const params: unknown[] = [];
  let idx = startIdx;

  if (startDate) {
    const value = startDate instanceof Date ? startDate.toISOString() : startDate;
    clause += ` AND ${column} >= $${idx}`;
    params.push(value);
    idx++;
  }

  if (endDate) {
    const value = endDate instanceof Date ? endDate.toISOString() : endDate;
    clause += ` AND ${column} < $${idx}`;
    params.push(value);
    idx++;
  }

  return { clause, params, nextIdx: idx };
}

/**
 * Parses filter query params from a Fastify request querystring object.
 * Returns a StatsFilter with only the valid, non-empty fields set.
 */
export function parseFilterParams(query: Record<string, unknown>): StatsFilter {
  const filter: StatsFilter = {};

  const device = String(query.device ?? '').toLowerCase();
  if (device === 'desktop' || device === 'tablet' || device === 'mobile') {
    filter.device = device;
  }

  const source = String(query.source ?? '').toLowerCase();
  if (source === 'direct' || source === 'search' || source === 'social' || source === 'referral' || source === 'campaign') {
    filter.source = source;
  }

  const referrer = String(query.referrer ?? '').trim();
  if (referrer.length > 0 && referrer.length <= 500) {
    filter.referrer = referrer;
  }

  const entryPage = String(query.entryPage ?? '').trim();
  if (entryPage.length > 0 && entryPage.length <= 2000) {
    filter.entryPage = entryPage;
  }

  const eventType = String(query.eventType ?? '').trim();
  if (eventType.length > 0 && eventType.length <= 50) {
    filter.eventType = eventType;
  }

  return filter;
}

/**
 * Returns true if the filter object has no active filters.
 */
export function isEmptyFilter(filter: StatsFilter): boolean {
  return !filter.device && !filter.source && !filter.referrer &&
         !filter.entryPage && !filter.eventType;
}

/**
 * Builds parameterized WHERE clause additions from a StatsFilter.
 *
 * @param filter      The StatsFilter object
 * @param startParam  The starting $N parameter index (e.g. if you already have $1..$3, pass 4)
 * @returns { filterClause, filterParams } — clause starts with " AND ..." if non-empty
 */
export function buildFilterClause(filter: StatsFilter, startParam: number): FilterResult {
  if (isEmptyFilter(filter)) {
    return { filterClause: '', filterParams: [] };
  }

  const clauses: string[] = [];
  const params: (string | number)[] = [];
  let idx = startParam;

  // --- Event type filter (direct on events table) ---
  if (filter.eventType) {
    clauses.push(`event_type = $${idx}`);
    params.push(filter.eventType);
    idx++;
  }

  // --- Device filter: match viewport width from click events (payload->>'w')
  //     OR screen width from context events (payload->>'screenWidth') ---
  const sessionSubqueries: string[] = [];

  if (filter.device) {
    let clickCondition: string;
    let contextCondition: string;
    if (filter.device === 'desktop') {
      clickCondition = `(payload->>'w')::int >= 1024`;
      contextCondition = `(payload->>'screenWidth')::int >= 1024`;
    } else if (filter.device === 'tablet') {
      clickCondition = `(payload->>'w')::int >= 768 AND (payload->>'w')::int < 1024`;
      contextCondition = `(payload->>'screenWidth')::int >= 768 AND (payload->>'screenWidth')::int < 1024`;
    } else {
      // mobile
      clickCondition = `(payload->>'w')::int < 768`;
      contextCondition = `(payload->>'screenWidth')::int < 768`;
    }

    sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
      WHERE project_id = $1 AND (
        (payload->>'w' IS NOT NULL AND payload->>'w' ~ '^\\d+$' AND ${clickCondition})
        OR
        (event_type = 'context' AND payload->>'screenWidth' IS NOT NULL AND payload->>'screenWidth' ~ '^\\d+$' AND ${contextCondition})
      )`);
  }

  // --- Source filter: categorize from context events referrer ---
  if (filter.source) {
    switch (filter.source) {
    case 'direct': {
      sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
        WHERE project_id = $1 AND event_type = 'context'
          AND (payload->>'referrer' IS NULL OR payload->>'referrer' = '')`);
    
    break;
    }
    case 'search': {
      const searchConditions = SEARCH_ENGINES
        .map(() => `payload->>'referrer' ILIKE $${idx++}`)
        .join(' OR ');
      params.push(...SEARCH_ENGINES.map(d => `%${d}%`));
      sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
        WHERE project_id = $1 AND event_type = 'context'
          AND (${searchConditions})`);
    
    break;
    }
    case 'social': {
      const socialConditions = SOCIAL_NETWORKS
        .map(() => `payload->>'referrer' ILIKE $${idx++}`)
        .join(' OR ');
      params.push(...SOCIAL_NETWORKS.map(d => `%${d}%`));
      sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
        WHERE project_id = $1 AND event_type = 'context'
          AND (${socialConditions})`);
    
    break;
    }
    case 'campaign': {
      sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
        WHERE project_id = $1 AND event_type = 'pageview'
          AND (payload->>'url' LIKE '%utm_source=%'
            OR payload->>'url' LIKE '%utm_medium=%'
            OR payload->>'url' LIKE '%utm_campaign=%')`);
    
    break;
    }
    default: {
      // referral: has referrer but not search, social, or campaign
      sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
        WHERE project_id = $1 AND event_type = 'context'
          AND payload->>'referrer' IS NOT NULL
          AND payload->>'referrer' != ''`);
    }
    }
  }

  // --- Referrer filter: LIKE match on referrer domain ---
  if (filter.referrer) {
    sessionSubqueries.push(`SELECT DISTINCT session_id FROM events
      WHERE project_id = $1 AND event_type = 'context'
        AND LOWER(payload->>'referrer') LIKE $${idx}`);
    params.push(`%${escapeLikePattern(filter.referrer.toLowerCase())}%`);
    idx++;
  }

  // --- Entry page filter: first pageview URL in session ---
  if (filter.entryPage) {
    sessionSubqueries.push(`SELECT session_id FROM (
        SELECT DISTINCT ON (session_id)
          session_id,
          payload->>'url' as url
        FROM events
        WHERE project_id = $1 AND event_type = 'pageview'
        ORDER BY session_id, created_at ASC
      ) first_pages
      WHERE url LIKE $${idx}`);
    params.push(`%${escapeLikePattern(filter.entryPage)}%`);
    idx++;
  }

  // Combine session-level subqueries with INTERSECT for a single session_id IN (...)
  if (sessionSubqueries.length > 0) {
    if (sessionSubqueries.length === 1) {
      clauses.push(`session_id IN (${sessionSubqueries[0]})`);
    } else {
      clauses.push(`session_id IN (${sessionSubqueries.join('\n      INTERSECT\n      ')})`);
    }
  }

  const filterClause = clauses.length > 0
    ? ' AND ' + clauses.join(' AND ')
    : '';

  return { filterClause, filterParams: params };
}

/**
 * Creates a deterministic string hash of active filters for use in cache keys.
 * Returns an empty string if no filters are active.
 */
export function filterHash(filter: StatsFilter): string {
  if (isEmptyFilter(filter)) return '';

  const parts: string[] = [];
  if (filter.device) parts.push(`d=${filter.device}`);
  if (filter.source) parts.push(`s=${filter.source}`);
  if (filter.referrer) parts.push(`r=${filter.referrer}`);
  if (filter.entryPage) parts.push(`ep=${filter.entryPage}`);
  if (filter.eventType) parts.push(`et=${filter.eventType}`);

  return parts.sort().join('&');
}
