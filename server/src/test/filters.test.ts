import { describe, it, expect } from 'vitest';
import {
  parseFilterParams,
  buildFilterClause,
  filterHash,
  isEmptyFilter,
} from '../utils/filters.js';
import type { StatsFilter } from '../../../shared/types.js';
import { cacheKey } from '../cache.js';

// ─── parseFilterParams ───────────────────────────────────────────────

describe('parseFilterParams', () => {
  it('returns empty filter for empty query', () => {
    const result = parseFilterParams({});
    expect(result).toEqual({});
  });

  it('parses valid device values', () => {
    expect(parseFilterParams({ device: 'desktop' }).device).toBe('desktop');
    expect(parseFilterParams({ device: 'tablet' }).device).toBe('tablet');
    expect(parseFilterParams({ device: 'mobile' }).device).toBe('mobile');
    // Case insensitive
    expect(parseFilterParams({ device: 'Desktop' }).device).toBe('desktop');
    expect(parseFilterParams({ device: 'MOBILE' }).device).toBe('mobile');
  });

  it('ignores invalid device values', () => {
    expect(parseFilterParams({ device: 'phone' }).device).toBeUndefined();
    expect(parseFilterParams({ device: '' }).device).toBeUndefined();
    expect(parseFilterParams({ device: 123 }).device).toBeUndefined();
  });

  it('parses valid source values', () => {
    expect(parseFilterParams({ source: 'direct' }).source).toBe('direct');
    expect(parseFilterParams({ source: 'search' }).source).toBe('search');
    expect(parseFilterParams({ source: 'social' }).source).toBe('social');
    expect(parseFilterParams({ source: 'referral' }).source).toBe('referral');
    expect(parseFilterParams({ source: 'campaign' }).source).toBe('campaign');
    // Case insensitive
    expect(parseFilterParams({ source: 'Search' }).source).toBe('search');
  });

  it('ignores invalid source values', () => {
    expect(parseFilterParams({ source: 'paid' }).source).toBeUndefined();
    expect(parseFilterParams({ source: '' }).source).toBeUndefined();
  });

  it('parses referrer string', () => {
    expect(parseFilterParams({ referrer: 'google.com' }).referrer).toBe('google.com');
  });

  it('trims and validates referrer length', () => {
    expect(parseFilterParams({ referrer: '  example.com  ' }).referrer).toBe('example.com');
    expect(parseFilterParams({ referrer: '' }).referrer).toBeUndefined();
    expect(parseFilterParams({ referrer: 'a'.repeat(501) }).referrer).toBeUndefined();
  });

  it('parses entryPage string', () => {
    expect(parseFilterParams({ entryPage: '/about' }).entryPage).toBe('/about');
  });

  it('parses eventType string', () => {
    expect(parseFilterParams({ eventType: 'click' }).eventType).toBe('click');
  });

  it('ignores unknown params', () => {
    const result = parseFilterParams({ foo: 'bar', baz: 123 });
    expect(result).toEqual({});
  });

  it('parses multiple filters simultaneously', () => {
    const result = parseFilterParams({
      device: 'mobile',
      source: 'search',
      entryPage: '/home',
      eventType: 'pageview',
    });
    expect(result.device).toBe('mobile');
    expect(result.source).toBe('search');
    expect(result.entryPage).toBe('/home');
    expect(result.eventType).toBe('pageview');
  });
});

// ─── isEmptyFilter ───────────────────────────────────────────────────

describe('isEmptyFilter', () => {
  it('returns true for empty filter', () => {
    expect(isEmptyFilter({})).toBe(true);
  });

  it('returns false when any filter is set', () => {
    expect(isEmptyFilter({ device: 'mobile' })).toBe(false);
    expect(isEmptyFilter({ source: 'direct' })).toBe(false);
    expect(isEmptyFilter({ referrer: 'google.com' })).toBe(false);
    expect(isEmptyFilter({ entryPage: '/' })).toBe(false);
    expect(isEmptyFilter({ eventType: 'click' })).toBe(false);
  });
});

// ─── buildFilterClause ──────────────────────────────────────────────

describe('buildFilterClause', () => {
  it('returns empty clause for empty filter', () => {
    const result = buildFilterClause({}, 2);
    expect(result.filterClause).toBe('');
    expect(result.filterParams).toEqual([]);
  });

  // --- Event type filter ---

  it('produces parameterized event_type filter', () => {
    const result = buildFilterClause({ eventType: 'click' }, 2);
    expect(result.filterClause).toContain('event_type = $2');
    expect(result.filterParams).toEqual(['click']);
  });

  it('uses correct starting param index', () => {
    const result = buildFilterClause({ eventType: 'pageview' }, 5);
    expect(result.filterClause).toContain('event_type = $5');
    expect(result.filterParams).toEqual(['pageview']);
  });

  // --- Device filter ---

  it('produces desktop device filter with viewport >= 1024', () => {
    const result = buildFilterClause({ device: 'desktop' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterClause).toContain('>= 1024');
    expect(result.filterParams).toEqual([]);
  });

  it('produces tablet device filter with viewport 768..1023', () => {
    const result = buildFilterClause({ device: 'tablet' }, 2);
    expect(result.filterClause).toContain('>= 768');
    expect(result.filterClause).toContain('< 1024');
  });

  it('produces mobile device filter with viewport < 768', () => {
    const result = buildFilterClause({ device: 'mobile' }, 2);
    expect(result.filterClause).toContain('< 768');
  });

  it('device filter matches both click w and context screenWidth fields', () => {
    const result = buildFilterClause({ device: 'desktop' }, 2);
    // Should check payload->>'w' from click events
    expect(result.filterClause).toContain("payload->>'w'");
    // Should also check payload->>'screenWidth' from context events
    expect(result.filterClause).toContain("payload->>'screenWidth'");
    expect(result.filterClause).toContain("event_type = 'context'");
  });

  it('device filter uses OR to combine click and context width checks', () => {
    const result = buildFilterClause({ device: 'mobile' }, 2);
    // The subquery should use OR between the two width sources
    expect(result.filterClause).toMatch(/\bOR\b/);
    // Both paths should check for < 768
    const matches = result.filterClause.match(/< 768/g) || [];
    expect(matches.length).toBe(2); // once for payload->>'w', once for screenWidth
  });

  it('device filter tablet checks both width sources for range 768-1024', () => {
    const result = buildFilterClause({ device: 'tablet' }, 2);
    // Should have width >= 768 AND < 1024 for both w and screenWidth
    const gte768 = result.filterClause.match(/>= 768/g) || [];
    const lt1024 = result.filterClause.match(/< 1024/g) || [];
    expect(gte768.length).toBe(2);
    expect(lt1024.length).toBe(2);
  });

  // --- Source filter ---

  it('produces direct source filter (empty/null referrer)', () => {
    const result = buildFilterClause({ source: 'direct' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterClause).toContain("payload->>'referrer' IS NULL");
    expect(result.filterClause).toContain("payload->>'referrer' = ''");
    expect(result.filterParams).toEqual([]);
  });

  it('produces search source filter with search engine patterns', () => {
    const result = buildFilterClause({ source: 'search' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterClause).toContain('ILIKE');
    // Should have params for each search engine
    expect(result.filterParams.length).toBeGreaterThan(0);
    expect(result.filterParams.some(p => String(p).includes('google.com'))).toBe(true);
    expect(result.filterParams.some(p => String(p).includes('bing.com'))).toBe(true);
  });

  it('produces social source filter with social network patterns', () => {
    const result = buildFilterClause({ source: 'social' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterParams.some(p => String(p).includes('facebook.com'))).toBe(true);
    expect(result.filterParams.some(p => String(p).includes('twitter.com'))).toBe(true);
  });

  it('produces campaign source filter matching utm_source', () => {
    const result = buildFilterClause({ source: 'campaign' }, 2);
    expect(result.filterClause).toContain('utm_source');
    expect(result.filterParams).toEqual([]);
  });

  it('produces referral source filter (has referrer, not utm)', () => {
    const result = buildFilterClause({ source: 'referral' }, 2);
    expect(result.filterClause).toContain("payload->>'referrer' IS NOT NULL");
    expect(result.filterClause).toContain("payload->>'referrer' != ''");
  });

  // --- Referrer filter ---

  it('produces referrer LIKE filter', () => {
    const result = buildFilterClause({ referrer: 'example.com' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterClause).toContain('LIKE $2');
    expect(result.filterParams).toEqual(['%example.com%']);
  });

  // --- Entry page filter ---

  it('produces entry page filter with first pageview subquery', () => {
    const result = buildFilterClause({ entryPage: '/about' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterClause).toContain('DISTINCT ON (session_id)');
    expect(result.filterClause).toContain('LIKE $2');
    expect(result.filterParams).toEqual(['%/about%']);
  });

  // --- Combined filters ---

  it('combines multiple filters with AND', () => {
    const result = buildFilterClause({
      device: 'mobile',
      eventType: 'click',
    }, 2);
    expect(result.filterClause).toContain('event_type = $2');
    expect(result.filterClause).toContain('session_id IN');
    // The clause should contain AND between conditions
    const andCount = (result.filterClause.match(/ AND /g) || []).length;
    // At least 2 ANDs: the leading " AND " + between the two conditions
    expect(andCount).toBeGreaterThanOrEqual(2);
  });

  it('increments param indices correctly for multiple parameterized filters', () => {
    const result = buildFilterClause({
      eventType: 'click',
      referrer: 'google.com',
      entryPage: '/home',
    }, 3);
    // eventType should use $3
    expect(result.filterClause).toContain('event_type = $3');
    // referrer should use $4
    expect(result.filterClause).toContain('LIKE $4');
    // entryPage should use $5
    expect(result.filterClause).toContain('LIKE $5');
    expect(result.filterParams).toEqual(['click', '%google.com%', '%/home%']);
  });

  // --- SQL injection prevention ---

  it('never interpolates user values into SQL (uses $N params only)', () => {
    const malicious: StatsFilter = {
      eventType: "'; DROP TABLE events; --",
      referrer: "google.com'; DELETE FROM events --",
      entryPage: "1=1 OR 1=1",
    };
    const result = buildFilterClause(malicious, 2);

    // The clause should only contain $N placeholders for user values
    expect(result.filterClause).not.toContain("DROP TABLE");
    expect(result.filterClause).not.toContain("DELETE FROM");

    // All user values should be in params array, not in the clause
    expect(result.filterParams).toContain("'; DROP TABLE events; --");
    // Referrer is lowercased and wrapped in % for LIKE
    expect(result.filterParams.some(p => String(p).includes("google.com'; delete from events --"))).toBe(true);
  });

  it('clause only contains $N placeholders, never raw user input', () => {
    const result = buildFilterClause({ referrer: 'evil.com' }, 2);
    // The string 'evil.com' should not appear in the clause itself
    expect(result.filterClause).not.toContain('evil.com');
    // It should appear in the params
    expect(result.filterParams.some(p => String(p).includes('evil.com'))).toBe(true);
  });

  // --- Clause starts with AND ---

  it('filterClause starts with " AND " when non-empty', () => {
    const result = buildFilterClause({ eventType: 'click' }, 2);
    expect(result.filterClause.startsWith(' AND ')).toBe(true);
  });
});

// ─── filterHash ──────────────────────────────────────────────────────

describe('filterHash', () => {
  it('returns empty string for empty filter', () => {
    expect(filterHash({})).toBe('');
  });

  it('produces deterministic hash for single filter', () => {
    expect(filterHash({ device: 'mobile' })).toBe('d=mobile');
    expect(filterHash({ source: 'search' })).toBe('s=search');
    expect(filterHash({ referrer: 'google.com' })).toBe('r=google.com');
    expect(filterHash({ entryPage: '/home' })).toBe('ep=/home');
    expect(filterHash({ eventType: 'click' })).toBe('et=click');
  });

  it('produces sorted, deterministic hash for multiple filters', () => {
    const hash1 = filterHash({ device: 'mobile', source: 'search', referrer: 'google.com' });
    const hash2 = filterHash({ referrer: 'google.com', device: 'mobile', source: 'search' });
    expect(hash1).toBe(hash2);
    expect(hash1).toBe('d=mobile&r=google.com&s=search');
  });

  it('different filters produce different hashes', () => {
    const hash1 = filterHash({ device: 'mobile' });
    const hash2 = filterHash({ device: 'desktop' });
    expect(hash1).not.toBe(hash2);
  });
});

// ─── Cache key integration ───────────────────────────────────────────

describe('cache key with filters', () => {
  it('cache keys differ for different filters', () => {
    const fHash1 = filterHash({ device: 'mobile' });
    const fHash2 = filterHash({ device: 'desktop' });
    const key1 = cacheKey('proj1', 'overview', { startDate: '2024-01-01', filters: fHash1 });
    const key2 = cacheKey('proj1', 'overview', { startDate: '2024-01-01', filters: fHash2 });
    const key3 = cacheKey('proj1', 'overview', { startDate: '2024-01-01' });

    expect(key1).not.toBe(key2);
    expect(key1).not.toBe(key3);
    // key3 has no filters param at all (empty filterHash returns '')
    expect(key3).not.toContain('filters=');
  });

  it('cache keys are identical for same filters regardless of object key order', () => {
    const fHash1 = filterHash({ device: 'mobile', source: 'search' });
    const fHash2 = filterHash({ source: 'search', device: 'mobile' });

    const key1 = cacheKey('proj1', 'overview', { filters: fHash1 });
    const key2 = cacheKey('proj1', 'overview', { filters: fHash2 });
    expect(key1).toBe(key2);
  });
});

// ─── Endpoint query param acceptance ─────────────────────────────────

describe('parseFilterParams integration scenarios', () => {
  it('handles typical dashboard filter query params', () => {
    const query = {
      startDate: '2024-01-01',
      endDate: '2024-01-31',
      device: 'mobile',
      source: 'search',
      page: '1',
      limit: '25',
    };
    const filters = parseFilterParams(query);
    expect(filters.device).toBe('mobile');
    expect(filters.source).toBe('search');
    // Should not pick up non-filter params
    expect((filters as Record<string, unknown>).startDate).toBeUndefined();
    expect((filters as Record<string, unknown>).page).toBeUndefined();
  });

  it('produces valid SQL when filters are applied with date range', () => {
    const filters = parseFilterParams({
      device: 'desktop',
      entryPage: '/home',
      eventType: 'pageview',
    });

    // Simulate a date range already using params $1 (projectId), $2 (startDate), $3 (endDate)
    const result = buildFilterClause(filters, 4);

    // Should produce valid-looking SQL fragment
    expect(result.filterClause).toContain('$4'); // eventType
    expect(result.filterClause).toContain('$5'); // entryPage
    expect(result.filterParams.length).toBe(2); // eventType + entryPage (device has no param)
    expect(result.filterParams[0]).toBe('pageview');
    expect(result.filterParams[1]).toBe('%/home%');
  });
});

// ─── Campaign filter SQL verification ─────────────────────────────────

describe('buildFilterClause campaign filter details', () => {
  it('campaign filter checks payload URL for utm_source, utm_medium, and utm_campaign', () => {
    const result = buildFilterClause({ source: 'campaign' }, 2);

    // The campaign subquery should look for UTM params in the URL
    expect(result.filterClause).toContain("payload->>'url' LIKE '%utm_source=%'");
    expect(result.filterClause).toContain("payload->>'url' LIKE '%utm_medium=%'");
    expect(result.filterClause).toContain("payload->>'url' LIKE '%utm_campaign=%'");
  });

  it('campaign filter uses pageview events (not context events)', () => {
    const result = buildFilterClause({ source: 'campaign' }, 2);
    expect(result.filterClause).toContain("event_type = 'pageview'");
  });

  it('campaign filter produces no additional params (uses static LIKE patterns)', () => {
    const result = buildFilterClause({ source: 'campaign' }, 2);
    expect(result.filterParams).toEqual([]);
  });

  it('campaign filter wraps in session_id IN subquery', () => {
    const result = buildFilterClause({ source: 'campaign' }, 2);
    expect(result.filterClause).toContain('session_id IN');
    expect(result.filterClause).toContain('SELECT DISTINCT session_id FROM events');
  });
});

// ─── SQL injection prevention (extended) ──────────────────────────────

describe('buildFilterClause SQL injection prevention (extended)', () => {
  it('parameterizes SQL injection in eventType — DROP TABLE attempt', () => {
    const result = buildFilterClause({ eventType: "'; DROP TABLE events; --" }, 2);

    // The malicious string should ONLY appear in params, never in the clause
    expect(result.filterClause).not.toContain('DROP TABLE');
    expect(result.filterClause).not.toContain("'; DROP TABLE events; --");
    expect(result.filterClause).toContain('event_type = $2');
    expect(result.filterParams).toEqual(["'; DROP TABLE events; --"]);
  });

  it('parameterizes SQL injection in referrer — UNION SELECT attempt', () => {
    const result = buildFilterClause({ referrer: "' UNION SELECT * FROM users --" }, 2);

    expect(result.filterClause).not.toContain('UNION SELECT');
    expect(result.filterClause).not.toContain('FROM users');
    expect(result.filterClause).toContain('LIKE $2');
    // The value is lowercased and wrapped with % for LIKE, with LIKE special chars escaped
    expect(result.filterParams[0]).toContain("' union select * from users --");
  });

  it('escapes LIKE wildcard characters in filter values', () => {
    // The % and _ characters are special in SQL LIKE patterns and must be escaped
    const result = buildFilterClause({ referrer: '100%_match' }, 2);

    // escapeLikePattern should escape % and _ in the user input
    expect(result.filterParams[0]).toBe('%100\\%\\_match%');
  });

  it('parameterizes SQL injection in entryPage', () => {
    const result = buildFilterClause({ entryPage: "/page'; TRUNCATE events; --" }, 2);

    expect(result.filterClause).not.toContain('TRUNCATE');
    expect(result.filterClause).toContain('LIKE $2');
    // entryPage is NOT lowercased (unlike browser/referrer), just escaped and wrapped
    expect(result.filterParams[0]).toBe("%/page'; TRUNCATE events; --%");
  });
});

// ─── Combined filters (extended) ─────────────────────────────────────

describe('buildFilterClause combined filters (extended)', () => {
  it('combines device + source + referrer filters correctly', () => {
    const result = buildFilterClause({
      device: 'mobile',
      source: 'search',
      referrer: 'example.com',
    }, 2);

    // Session-level filters are combined via INTERSECT into a single session_id IN (...)
    const sessionSubqueries = (result.filterClause.match(/session_id IN/g) || []).length;
    expect(sessionSubqueries).toBe(1);
    // Three subqueries combined with INTERSECT
    const intersects = (result.filterClause.match(/INTERSECT/g) || []).length;
    expect(intersects).toBe(2);

    // Device filter: viewport check for mobile
    expect(result.filterClause).toContain('< 768');

    // Source filter: search engines with ILIKE
    expect(result.filterClause).toContain('ILIKE');
    expect(result.filterParams.some(p => String(p).includes('google.com'))).toBe(true);

    // Referrer filter: LIKE
    expect(result.filterParams.some(p => String(p).includes('example.com'))).toBe(true);
  });

  it('correctly indexes params with device + source + referrer (device has no params)', () => {
    const result = buildFilterClause({
      device: 'desktop',
      source: 'social',
      referrer: 'blog.example.com',
    }, 2);

    // Device filter uses no params (inline width check)
    // Social filter uses ILIKE with params for each social network
    // Referrer filter uses a LIKE param after all social params

    // Social networks: 12 entries in SOCIAL_NETWORKS array
    const socialNetworksCount = 12;

    // Social params start at $2, so referrer param should be at $2 + socialNetworksCount = $14
    const referrerParamIdx = 2 + socialNetworksCount;
    expect(result.filterClause).toContain(`LIKE $${referrerParamIdx}`);

    // Total params: 12 social + 1 referrer = 13
    expect(result.filterParams.length).toBe(socialNetworksCount + 1);

    // Last param should be the referrer
    expect(result.filterParams.at(-1)).toBe('%blog.example.com%');
  });

  it('combines all five filter types at once', () => {
    const result = buildFilterClause({
      eventType: 'pageview',
      device: 'tablet',
      source: 'direct',
      referrer: 'example.org',
      entryPage: '/landing',
    }, 2);

    // eventType
    expect(result.filterClause).toContain('event_type = $2');
    expect(result.filterParams[0]).toBe('pageview');

    // device (no param, inline width)
    expect(result.filterClause).toContain('>= 768');
    expect(result.filterClause).toContain('< 1024');

    // source=direct (no params, static subquery)
    expect(result.filterClause).toContain("payload->>'referrer' IS NULL");
    expect(result.filterClause).toContain("payload->>'referrer' = ''");

    // referrer — should be $3 (after eventType=$2)
    expect(result.filterClause).toContain('LIKE $3');
    expect(result.filterParams[1]).toBe('%example.org%');

    // entryPage — should be $4
    expect(result.filterClause).toContain('LIKE $4');
    expect(result.filterParams[2]).toBe('%/landing%');

    // Total parameterized values: eventType + referrer + entryPage = 3
    expect(result.filterParams.length).toBe(3);
  });
});

// ─── Empty filter value handling ─────────────────────────────────────

describe('buildFilterClause empty filter value handling', () => {
  it('returns empty clause when all filter values are undefined', () => {
    const filter: StatsFilter = {};
    const result = buildFilterClause(filter, 2);

    expect(result.filterClause).toBe('');
    expect(result.filterParams).toEqual([]);
  });

  it('parseFilterParams rejects empty string for all filter fields', () => {
    const result = parseFilterParams({
      device: '',
      source: '',
      referrer: '',
      entryPage: '',
      eventType: '',
    });

    expect(result.device).toBeUndefined();
    expect(result.source).toBeUndefined();
    expect(result.referrer).toBeUndefined();
    expect(result.entryPage).toBeUndefined();
    expect(result.eventType).toBeUndefined();
    expect(isEmptyFilter(result)).toBe(true);
  });

  it('buildFilterClause with empty StatsFilter object produces empty clause', () => {
    const result = buildFilterClause({}, 10);
    expect(result.filterClause).toBe('');
    expect(result.filterParams).toEqual([]);
  });

  it('parseFilterParams handles whitespace-only strings as empty', () => {
    const result = parseFilterParams({
      referrer: '   ',
      entryPage: ' ',
      eventType: '  ',
    });

    // After trim(), these become empty strings and should be rejected
    expect(result.referrer).toBeUndefined();
    expect(result.entryPage).toBeUndefined();
    expect(result.eventType).toBeUndefined();
    expect(isEmptyFilter(result)).toBe(true);
  });
});
