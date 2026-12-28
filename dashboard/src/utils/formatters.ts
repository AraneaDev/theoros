/**
 * Shared formatting utilities used across dashboard tabs.
 * Extracted from OverviewTab.vue and EngagementTab.vue to eliminate duplication.
 */

/** Format a number with K/M suffixes for compact display. */
export function formatNumber(val: string | number | undefined): string {
    if (val === undefined || val === null) return '0';
    const num = typeof val === 'string' ? Number.parseInt(val, 10) : val;
    if (typeof num !== 'number' || Number.isNaN(num)) return '0';
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
}

/** Extract the pathname from a full URL for display. */
export function formatUrl(url: string): string {
    if (!url) return '/';
    try {
        const u = new URL(url);
        return u.pathname || '/';
    } catch {
        return url.replace(/https?:\/\/[^/]+/, '') || '/';
    }
}

/** Format a duration in seconds as a human-readable string (e.g. "2m 30s"). */
export function formatDuration(seconds: string | null | undefined): string {
    if (!seconds) return '-';
    const s = Number.parseInt(seconds);
    if (Number.isNaN(s)) return '-';
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
    return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

/** Format a referrer URL to its hostname, or "Direct" if empty. */
export function formatReferrer(referrer: string): string {
    if (!referrer) return 'Direct';
    try {
        const url = new URL(referrer);
        return url.hostname.replace(/^www\./, '');
    } catch {
        return referrer.slice(0, 30);
    }
}

/** Format a date string into a short month/day label for chart axes. */
export function formatChartDate(raw: string): string {
    if (!raw) return '';
    // Already short format like "2/17" or "Feb 17"
    if (raw.length <= 5) return raw;
    // Parse YYYY-MM-DD directly to avoid timezone shift
    // (new Date("2025-02-01") is UTC midnight, but getDate() uses local tz)
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${Number.parseInt(match[2]!)}/${Number.parseInt(match[3]!)}`;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/**
 * Fill gaps in a date-keyed series so every day between the first and last
 * entry is present.  Missing days receive `defaults` (merged with the date).
 * Works with any object shape that has a `date` string field.
 */
export function fillDateGaps<T extends { date: string }>(
    data: T[],
    defaults: Omit<T, 'date'>
): T[] {
    if (data.length < 2) return data;
    const dateMap = new Map(data.map(d => [d.date.split('T')[0], d]));
    const filled: T[] = [];
    const start = new Date(data[0]!.date);
    const end = new Date(data[data.length - 1]!.date);
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const key = d.toISOString().split('T')[0]!;
        filled.push(dateMap.get(key) ?? { date: key, ...defaults } as T);
    }
    return filled;
}

/** Format a date string as a relative time label (e.g. "5m ago", "2d ago"). */
export function formatTimeAgo(dateStr: string): string {
    const now = Date.now();
    const then = new Date(dateStr).getTime();
    if (Number.isNaN(then)) return dateStr;
    const diffMs = now - then;
    if (diffMs < 60_000) return 'just now';
    const diffMin = Math.floor(diffMs / 60_000);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return `${diffDay}d ago`;
    return new Date(dateStr).toLocaleDateString();
}

/** Format an outbound link URL as hostname + path for display. */
export function formatOutboundUrl(url: string): string {
    if (!url) return 'outbound link';
    try {
        const u = new URL(url);
        const host = u.hostname.replace(/^www\./, '');
        return host + (u.pathname === '/' ? '' : u.pathname);
    } catch {
        return url.slice(0, 60);
    }
}

/** Format a load time in milliseconds as a human-readable string. */
export function formatLoadTime(ms: string | null | undefined): string {
    if (!ms) return '-';
    const time = Number.parseInt(ms);
    if (Number.isNaN(time)) return '-';
    if (time < 1000) return `${time}ms`;
    return `${(time / 1000).toFixed(1)}s`;
}

/** Return a text color class based on bounce rate severity. */
export function bounceRateColorClass(rate: number): string {
    if (rate > 70) return 'text-error-text'
    if (rate > 50) return 'text-warning-text'
    return 'text-success-text'
}

/** Return background and text color classes for a bounce rate badge. */
export function bounceRateBadgeClass(rate: number): string {
    if (rate > 70) return 'bg-error-bg text-error-text'
    if (rate > 50) return 'bg-warning-bg text-warning-text'
    return 'bg-success-bg text-success-text'
}

/** Return a text color class based on scroll depth percentage. */
export function scrollDepthColorClass(depth: number): string {
    if (depth >= 75) return 'text-success-text'
    if (depth >= 50) return 'text-warning-text'
    return 'text-error-text'
}

/** Return a text color class based on page load time severity. */
export function loadTimeColorClass(timeMs: number): string {
    if (timeMs === 0) return 'text-text-muted'
    if (timeMs < 2000) return 'text-success-text'
    if (timeMs < 4000) return 'text-warning-text'
    return 'text-error-text'
}

/** Return text, dot, and border color classes for an error severity level. */
export function severityColor(severity?: string): { text: string; dot: string; border: string } {
    if (severity === 'fatal' || severity === 'critical') return { text: 'text-error-text', dot: 'bg-red-500', border: 'border-l-red-500' };
    if (severity === 'error') return { text: 'text-caution-text', dot: 'bg-orange-500', border: 'border-l-orange-500' };
    if (severity === 'warning') return { text: 'text-warning-text', dot: 'bg-yellow-500', border: 'border-l-yellow-500' };
    return { text: 'text-caution-text', dot: 'bg-gray-400', border: 'border-l-gray-400' };
}
