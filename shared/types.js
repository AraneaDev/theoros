/**
 * Shared type definitions used by both the server and dashboard.
 *
 * PostgreSQL returns COUNT/SUM as strings — CountValue reflects that.
 * The dashboard re-exports these from `dashboard/src/api.ts` so existing
 * imports continue to work unchanged.
 */
// ─── Event Types ────────────────────────────────────────────────────
export const EVENT_TYPES = [
    'pageview', 'click', 'scroll', 'form', 'input', 'change',
    'focus', 'blur', 'submit', 'error', 'custom', 'unknown',
    'context', 'performance', 'outbound',
];
/** Subset of event types shown in the dashboard data filter dropdown. */
export const DASHBOARD_EVENT_TYPES = [
    'pageview', 'click', 'input', 'scroll', 'error', 'performance', 'form', 'context',
];
//# sourceMappingURL=types.js.map