import { reactive, readonly } from 'vue';

// Re-export shared types so existing imports from '@/api' continue working
export type {
    CountValue, User, Project, ProjectMember, Setting,
    EventPayload, TrackerEvent, Stats, PageStat, Session,
    Pagination, PaginatedResponse,
    WSMessageType, WSServerMessage, WSClientMessage,
    PerformanceData, ErrorData, ErrorListItem, ErrorFilterValues, EngagementData, DataStats,
    FlowData,
    AttributionData,
    ComparisonMetric, ComparisonData,
    StatsFilter, EventDefinition,
    FunnelStep, FunnelDefinition, FunnelStepResult, FunnelResult,
    ClickPatternData, FormAbandonmentData, CampaignPerformanceData,
    VisitorStats, VisitorBehavior, SavedView, SavedViewConfig,
    AnomalyConfig, AnomalyMetric, ReportSchedule, ReportFrequency,
    PipelineHealth,
} from '@shared/types';

export { DASHBOARD_EVENT_TYPES } from '@shared/types';

import type {
    CountValue, User, Project, ProjectMember, Setting,
    EventPayload, TrackerEvent, Stats, PageStat, Session,
    PaginatedResponse,
    PerformanceData, ErrorData, ErrorListItem, EngagementData, DataStats,
    FlowData, AttributionData,
    EventDefinition,
    FunnelStep, FunnelDefinition, FunnelResult,
    ClickPatternData, FormAbandonmentData, CampaignPerformanceData,
} from '@shared/types';
import {
    AppError, UnauthorizedError,
    RateLimitError, InternalServerError, BadRequestError
} from '@shared/errors';

// API base URL - supports both direct access and nginx proxy
// Direct: http://localhost:3000 -> http://localhost:3000/api/v1
// Proxied: /api -> /api/v1
const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
export const API_URL = BASE_URL.startsWith('/') ? `${BASE_URL}/v1` : `${BASE_URL}/api/v1`;

// WebSocket URL - derive from API URL
export const WS_URL = (() => {
    if (BASE_URL.startsWith('/')) {
        // Proxied mode: use current host with ws:// or wss://
        const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${protocol}//${location.host}${BASE_URL.replace('/v1', '')}/ws`;
    }
    // Direct mode: convert http to ws
    return BASE_URL.replace(/^http/, 'ws') + '/ws';
})();

// Demo account constants
export const DEMO_USER_EMAIL = 'demo@example.com';
export const DEMO_PROJECT_NAME = 'Demo Project';

// Dashboard-only types not shared with server
export interface ProjectMembersResponse {
    owner: { user_id: string; email: string; role: string; created_at: string } | null;
    members: Array<{ id: string; user_id: string; email: string; role: string; created_at: string }>;
}

/** Safely parse a count value from an API response into a number. */
export function parseCount(value: CountValue | undefined | null): number {
    if (value === undefined || value === null) return 0;
    if (typeof value === 'number') return value;
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? 0 : parsed;
}

// Query string utility — reduces repeated URLSearchParams boilerplate
function buildQueryString(parts: Record<string, string | number | boolean | undefined | null>): string {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(parts)) {
        if (v != null && v !== '') params.set(k, String(v));
    }
    return params.toString();
}

function appendQuery(url: string, qs: string): string {
    return qs ? `${url}?${qs}` : url;
}

// Reactive Auth State
interface AuthState {
    token: string | null;
    user: User | null;
}

// localStorage persists across tabs and browser restarts — no more re-login per tab.
// 2FA pending tokens stay in sessionStorage (short-lived, tab-scoped by design).
function safeParseUser(): User | null {
    try {
        return JSON.parse(localStorage.getItem('auth_user') || 'null');
    } catch {
        localStorage.removeItem('auth_user');
        return null;
    }
}

const authState = reactive<AuthState>({
    token: localStorage.getItem('auth_token'),
    user: safeParseUser()
});

// Readonly export for components to subscribe to
export const auth = readonly(authState);

// Configurable navigation callback for 401 handling (set by router)
let onUnauthorized: (() => void) | null = null;

/** Register a callback to invoke when the API returns a 401 response. */
export function setUnauthorizedHandler(handler: () => void) {
    onUnauthorized = handler;
}

// --- Token refresh machinery ---

/** Decode JWT payload without signature verification (for reading exp). */
function decodeTokenPayload(token: string): { exp?: number;[key: string]: unknown } | null {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/')));
        return payload;
    } catch {
        return null;
    }
}

let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let refreshPromise: Promise<void> | null = null;

/** Schedule a token refresh 5 minutes before expiry. */
function scheduleTokenRefresh() {
    stopTokenRefresh();
    const token = authState.token;
    if (!token) return;

    const payload = decodeTokenPayload(token);
    if (!payload?.exp) return;

    const msUntilExpiry = payload.exp * 1000 - Date.now();
    // Refresh 5 min before expiry, but at least 10 s from now
    const refreshIn = Math.max(msUntilExpiry - 5 * 60 * 1000, 10_000);

    refreshTimer = setTimeout(() => {
        silentRefresh().catch(() => {
            // If refresh fails, the next API call's 401 handler will retry once
        });
    }, refreshIn);
}

function stopTokenRefresh() {
    if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
    }
    refreshPromise = null;
}

/** Call POST /auth/refresh. Deduplicates concurrent calls. */
async function silentRefresh(): Promise<void> {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
        try {
            const res = await fetch(`${API_URL}/auth/refresh`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${authState.token}`,
                }
            });
            if (!res.ok) throw new Error('Refresh failed');
            const data: { token: string; user: User } = await res.json();
            setAuth(data.token, data.user);
        } finally {
            refreshPromise = null;
        }
    })();

    return refreshPromise;
}

/** Store the authentication token and user, and schedule a token refresh. */
export function setAuth(t: string, u: User) {
    authState.token = t;
    authState.user = u;
    localStorage.setItem('auth_token', t);
    localStorage.setItem('auth_user', JSON.stringify(u));
    scheduleTokenRefresh();
}

/** Clear the authentication token, user data, and stop token refresh. */
export function clearAuth() {
    authState.token = null;
    authState.user = null;
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    stopTokenRefresh();
}

// On module init: schedule refresh if a token already exists in storage
scheduleTokenRefresh();

/** Return the currently authenticated user, or null. */
export function getCurrentUser() {
    return authState.user;
}

/** Check whether the user currently holds a valid auth token. */
export function isAuthenticated() {
    return !!authState.token;
}

// Default request timeout (30 seconds)
const DEFAULT_TIMEOUT = 30000;

// Sanitize error messages to prevent information disclosure.
// Blocklist approach: our server returns clean messages, so trust them by default.
// Only block messages that look like internal errors (stack traces, SQL, paths).
const UNSAFE_ERROR_PATTERNS = [
    /\bat\s+\S+\s+\(/,            // Stack trace lines: "at Function (/path..."
    /\/(usr|home|var|etc|tmp)\//i, // File system paths
    /SELECT\s|INSERT\s|UPDATE\s|DELETE\s.*FROM/i,  // SQL fragments
    /ECONNREFUSED|ENOTFOUND|ETIMEDOUT/,            // Node.js system errors
    /errno|syscall|stackTrace/i,   // Internal error object fields
];

const FALLBACK_ERROR = 'An error occurred. Please try again later.';

function sanitizeErrorMessage(message: string): string {
    if (!message || message.length > 300) return FALLBACK_ERROR;
    for (const pattern of UNSAFE_ERROR_PATTERNS) {
        if (pattern.test(message)) return FALLBACK_ERROR;
    }
    return message;
}

async function request<T = unknown>(path: string, options: RequestInit = {}, timeout = DEFAULT_TIMEOUT): Promise<T> {
    const headers: Record<string, string> = { ...options.headers as Record<string, string> };
    // Only set Content-Type for requests with a body to avoid Fastify's empty JSON body error
    if (options.body) {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    }
    if (authState.token) {
        headers['Authorization'] = `Bearer ${authState.token}`;
    }

    // Create abort controller for timeout (if no signal provided)
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;

    // Use existing signal if provided, otherwise create timeout controller
    const signal = options.signal ?? (() => {
        controller = new AbortController();
        timeoutId = setTimeout(() => controller!.abort(), timeout);
        return controller.signal;
    })();

    try {
        const res = await fetch(`${API_URL}${path}`, { ...options, headers, signal });

        if (res.status === 401) {
            // Attempt one silent refresh + retry before giving up
            if (authState.token) {
                try {
                    await silentRefresh();
                    // Retry the original request with the fresh token
                    const retryHeaders = { ...headers, 'Authorization': `Bearer ${authState.token}` };
                    const retryRes = await fetch(`${API_URL}${path}`, { ...options, headers: retryHeaders, signal });
                    if (retryRes.ok) return retryRes.json();
                } catch {
                    // Refresh failed — fall through to clear auth
                }
            }
            clearAuth();
            if (onUnauthorized) {
                onUnauthorized();
            } else {
                globalThis.location.href = '/login'; // Fallback if handler not set
            }
            throw new UnauthorizedError('Unauthorized');
        }

        if (!res.ok) {
            let errorMessage = res.statusText || 'Request failed';
            try {
                const err = await res.json();
                errorMessage = err.error || err.message || errorMessage;
            } catch {
                // Could not parse error response - use default message
            }
            // Sanitize error message to prevent information disclosure
            const sanitizedMessage = sanitizeErrorMessage(errorMessage);

            // Map generic JS errors to AppError subclasses
            if (res.status === 400) throw new BadRequestError(sanitizedMessage);
            if (res.status === 429) throw new RateLimitError(sanitizedMessage);
            if (res.status >= 500) throw new InternalServerError(sanitizedMessage);

            // Fallback for custom ranges
            throw new AppError(sanitizedMessage, res.status);
        }

        return res.json();
    } catch (error) {
        // Convert AbortError to a more user-friendly timeout error,
        // but only when caused by our internal timeout controller.
        // When the caller provided their own signal (e.g. cancellable requests),
        // preserve the original AbortError so callers can detect and swallow it.
        if (error instanceof Error && error.name === 'AbortError') {
            if (controller) {
                throw new AppError('Request timed out. Please try again.', 408);
            }
            throw error;
        }
        throw error;
    } finally {
        // Clean up timeout
        if (timeoutId) {
            clearTimeout(timeoutId);
        }
    }
}

// Auth API
interface LoginResponse {
    token?: string;
    user: User;
    requires_2fa?: boolean;
    requires_2fa_setup?: boolean;
    pending_token?: string;
}

/** Authenticate a user with email and password, returning a token or 2FA challenge. */
export async function login(email: string, password: string): Promise<LoginResponse> {
    const res = await request<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
    });
    if (res.requires_2fa || res.requires_2fa_setup) {
        if (res.pending_token) {
            sessionStorage.setItem('pending_2fa_token', res.pending_token);
        }
        return res;
    }
    setAuth(res.token!, res.user);
    return res;
}

/** Make a request using the pending 2FA token instead of the normal auth token. */
async function request2FA<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
    const token = sessionStorage.getItem('pending_2fa_token');
    const headers: Record<string, string> = { ...options.headers as Record<string, string> };
    if (options.body) {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    }
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);

    try {
        const res = await fetch(`${API_URL}${path}`, { ...options, headers, signal: controller.signal });
        if (!res.ok) {
            let errorMessage = res.statusText || 'Request failed';
            try {
                const err = await res.json();
                errorMessage = err.error || err.message || errorMessage;
            } catch {
                // Could not parse error response - use default message
            }
            const sanitizedMessage = sanitizeErrorMessage(errorMessage);
            if (res.status === 400) throw new BadRequestError(sanitizedMessage);
            if (res.status === 429) throw new RateLimitError(sanitizedMessage);
            if (res.status >= 500) throw new InternalServerError(sanitizedMessage);

            // Fallback for custom ranges
            throw new AppError(sanitizedMessage, res.status);
        }
        return res.json();
    } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
            throw new AppError('Request timed out. Please try again.', 408);
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
    }
}

/** Fetch the TOTP secret and QR code for initial 2FA setup. */
export async function fetch2FASetup(): Promise<{ secret: string; qr_code: string }> {
    return request2FA('/auth/2fa/setup');
}

/** Verify the TOTP code during initial 2FA setup and return backup codes. */
export async function verify2FASetup(code: string): Promise<{ token: string; user: User; backup_codes: string[] }> {
    const data = await request2FA<{ token: string; user: User; backup_codes: string[] }>('/auth/2fa/verify-setup', {
        method: 'POST',
        body: JSON.stringify({ code })
    });
    sessionStorage.removeItem('pending_2fa_token');
    setAuth(data.token, data.user);
    return data;
}

/** Verify a TOTP code during login and complete authentication. */
export async function verify2FALogin(code: string): Promise<{ token: string; user: User }> {
    const data = await request2FA<{ token: string; user: User }>('/auth/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ code })
    });
    sessionStorage.removeItem('pending_2fa_token');
    setAuth(data.token, data.user);
    return data;
}

/** Reset two-factor authentication for a user (admin action). */
export async function resetUser2FA(userId: string): Promise<{ success: boolean }> {
    return request(`/admin/users/${userId}/reset-2fa`, { method: 'POST' });
}

/** Check whether a demo account already exists on the server. */
export async function checkDemoExists(): Promise<boolean> {
    try {
        const res = await fetch(`${API_URL}/auth/demo-exists`);
        if (!res.ok) return false;
        const data = await res.json();
        return data.exists === true;
    } catch {
        return false;
    }
}

/** Check if open registration is enabled. */
export async function checkRegistrationStatus(): Promise<boolean> {
    try {
        const res = await fetch(`${API_URL}/auth/registration-status`);
        if (!res.ok) return false;
        const data = await res.json();
        return data.open_registration === true;
    } catch {
        return false;
    }
}

/** Register a new user account. Returns login response on success. */
export async function register(email: string, password: string, invite_token?: string): Promise<LoginResponse> {
    const body: Record<string, string> = { email, password };
    if (invite_token) body.invite_token = invite_token;
    const res = await request<LoginResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(body)
    });
    if (res.requires_2fa_setup) {
        if (res.pending_token) {
            sessionStorage.setItem('pending_2fa_token', res.pending_token);
        }
        return res;
    }
    if (res.token && res.user) {
        setAuth(res.token, res.user);
    }
    return res;
}

// Invites API (admin)
export interface InviteToken {
    id: string;
    token: string;
    email: string | null;
    role: string;
    expires_at: string;
    used_at: string | null;
    created_at: string;
    created_by_email: string | null;
    used_by_email: string | null;
    invite_url?: string;
}

/** Fetch all invite tokens (admin only). */
export async function fetchInvites(): Promise<InviteToken[]> {
    const res = await request<{ data: InviteToken[] }>('/admin/invites');
    return res.data;
}

/** Create a new invite token (admin only). */
export async function createInvite(opts: { email?: string; role?: string; expires_in_hours?: number }): Promise<InviteToken> {
    return request<InviteToken>('/admin/invites', {
        method: 'POST',
        body: JSON.stringify(opts)
    });
}

/** Delete an invite token (admin only). */
export async function deleteInvite(id: string): Promise<void> {
    await request('/admin/invites/' + id, { method: 'DELETE' });
}

// Projects API
/** Fetch all projects accessible to the current user. */
export async function fetchProjects(): Promise<Project[]> {
    const res = await request<{ data: Project[] }>('/projects');
    return res.data;
}

/** Create a new project. */
export async function createProject(name: string): Promise<Project> {
    const res = await request<{ data: Project }>('/projects', {
        method: 'POST',
        body: JSON.stringify({ name })
    });
    return res.data;
}

/** Fetch aggregated dashboard statistics for a project. */
export async function fetchStats(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<Stats> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: Stats }>(appendQuery(`/stats/${projectId}`, qs));
    return res.data;
}

// Cancellable request wrapper
export interface CancellableRequest<T> {
    promise: Promise<T>;
    abort: () => void;
}

export interface PaginationParams {
    page?: number;
    limit?: number;
}

export interface PageFilters extends PaginationParams {
    url?: string;
    startDate?: string;
    endDate?: string;
    // Segment filters
    device?: string;
    source?: string;
    referrer?: string;
    browser?: string;
    entryPage?: string;
    eventType?: string;
}

export interface SessionFilters extends PaginationParams {
    url?: string;
    element?: string;
    startDate?: string;
    endDate?: string;
    sort?: string;
    session_id?: string;
    // Segment filters
    device?: string;
    source?: string;
    referrer?: string;
    browser?: string;
    entryPage?: string;
    eventType?: string;
}

/** Fetch paginated page analytics (cancellable). */
export function fetchPagesCancellable(projectId: string, filters?: PageFilters): CancellableRequest<PaginatedResponse<PageStat>> {
    const controller = new AbortController();
    const qs = buildQueryString({ ...filters });
    return {
        promise: request<PaginatedResponse<PageStat>>(appendQuery(`/stats/${projectId}/pages`, qs), { signal: controller.signal }),
        abort: () => controller.abort()
    };
}

/** Fetch paginated session list (cancellable). */
export function fetchSessionsCancellable(projectId: string, filters?: SessionFilters): CancellableRequest<PaginatedResponse<Session>> {
    const controller = new AbortController();
    const qs = buildQueryString({ ...filters });
    return {
        promise: request<PaginatedResponse<Session>>(appendQuery(`/stats/${projectId}/sessions`, qs), { signal: controller.signal }),
        abort: () => controller.abort()
    };
}

// Non-cancellable versions
/** Fetch paginated page analytics. */
export async function fetchPages(projectId: string, filters?: PageFilters): Promise<PaginatedResponse<PageStat>> {
    const qs = buildQueryString({ ...filters });
    return request<PaginatedResponse<PageStat>>(appendQuery(`/stats/${projectId}/pages`, qs));
}

/** Fetch paginated session list. */
export async function fetchSessions(projectId: string, filters?: SessionFilters): Promise<PaginatedResponse<Session>> {
    const qs = buildQueryString({ ...filters });
    return request<PaginatedResponse<Session>>(appendQuery(`/stats/${projectId}/sessions`, qs));
}

export interface SessionDurationDistribution {
    buckets: Array<{
        range: string;
        count: string;
        bounce_rate: string;
    }>;
}

/** Fetch session duration distribution histogram. */
export async function fetchSessionDurationDistribution(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<SessionDurationDistribution> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: SessionDurationDistribution }>(appendQuery(`/stats/${projectId}/sessions/duration-distribution`, qs));
    return res.data;
}

/** Fetch all events for a specific session. */
export async function fetchSessionEvents(projectId: string, sessionId: string): Promise<TrackerEvent[]> {
    const res = await request<{ data: TrackerEvent[] }>(`/stats/${projectId}/sessions/${sessionId}`);
    return res.data;
}

export interface PageDetails {
    stats: { views: string; visitors: string };
    top_clicks: Array<{ element_selector: string; text: string; count: string }>;
    top_inputs: Array<{ element_selector: string; name: string; count: string }>;
    scroll: { avg_depth: string; samples: string } | null;
    performance: { samples: string; avg_load_time: string; avg_fcp: string; avg_lcp: string; avg_cls: string } | null;
    error_count: string;
    avg_session_duration: string | null;
}

/** Fetch detailed stats, top clicks, and top inputs for a specific page URL. */
export async function fetchPageDetails(projectId: string, url: string, dateRange?: Record<string, string>): Promise<PageDetails> {
    const qs = buildQueryString({ url, ...dateRange });
    const res = await request<{ data: PageDetails }>(appendQuery(`/stats/${projectId}/page-details`, qs));
    return res.data;
}

/** Fetch user flow (page-to-page navigation graph). */
export async function fetchFlow(projectId: string, dateRange?: Record<string, string>): Promise<FlowData> {
    const qs = buildQueryString({ ...dateRange });
    const res = await request<{ data: FlowData }>(appendQuery(`/stats/${projectId}/flow`, qs));
    return res.data;
}

/** Delete a project and all its data. */
export async function deleteProject(id: string) {
    return request(`/projects/${id}`, {
        method: 'DELETE'
    });
}

/** Fetch Core Web Vitals and load time analytics. */
export async function fetchPerformance(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<PerformanceData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: PerformanceData }>(appendQuery(`/stats/${projectId}/performance`, qs));
    return res.data;
}

/** Fetch JS error analytics grouped by message, page, and trend. */
export async function fetchErrors(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<ErrorData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: ErrorData }>(appendQuery(`/stats/${projectId}/errors`, qs));
    return res.data;
}

export interface ErrorListFilters extends PaginationParams {
    startDate?: string;
    endDate?: string;
    source?: string;
    search?: string;
    severity?: string;
    httpStatus?: string;
    errorClass?: string;
    runtime?: string;
    url?: string;
    sortBy?: string;
    sortDir?: string;
    // Segment filters
    device?: string;
    referrer?: string;
    browser?: string;
    entryPage?: string;
    eventType?: string;
}

/** Fetch paginated error list (cancellable). */
export function fetchErrorListCancellable(projectId: string, filters?: ErrorListFilters): CancellableRequest<PaginatedResponse<ErrorListItem>> {
    const controller = new AbortController();
    const qs = buildQueryString({ ...filters });
    return {
        promise: request<PaginatedResponse<ErrorListItem>>(appendQuery(`/stats/${projectId}/errors/list`, qs), { signal: controller.signal }),
        abort: () => controller.abort()
    };
}

/** Fetch paginated error list. */
export async function fetchErrorList(projectId: string, filters?: ErrorListFilters): Promise<PaginatedResponse<ErrorListItem>> {
    const qs = buildQueryString({ ...filters });
    return request<PaginatedResponse<ErrorListItem>>(appendQuery(`/stats/${projectId}/errors/list`, qs));
}

/** Session affected by an error. */
export interface ErrorSession {
    session_id: string;
    entry_page: string | null;
    duration_seconds: number;
    error_count: number;
    first_seen: string;
    last_seen: string;
}

/** Fetch sessions affected by a specific error. */
export async function fetchErrorSessions(projectId: string, message: string, filename?: string, dateRange?: Record<string, string>): Promise<ErrorSession[]> {
    const qs = buildQueryString({ message, filename, ...dateRange });
    const res = await request<{ data: ErrorSession[] }>(appendQuery(`/stats/${projectId}/errors/sessions`, qs));
    return res.data;
}

/** Fetch daily error trend for a specific fingerprint or message. */
export async function fetchErrorTrend(projectId: string, fingerprint: string, params: Record<string, string> = {}): Promise<Array<{ date: string; count: string }>> {
    const qs = buildQueryString({ fingerprint, ...params });
    const res = await request<{ data: Array<{ date: string; count: string }> }>(appendQuery(`/stats/${projectId}/errors/trend`, qs));
    return res.data;
}

/** Cohort retention data. */
export interface CohortData {
    cohorts: Array<{
        label: string;
        size: number;
        retention: { week_1: number; week_2: number; week_3: number; week_4: number };
    }>;
    segment: string;
}

/** Fetch visitor cohort retention data. */
export async function fetchCohorts(projectId: string, segment?: string, dateRange?: Record<string, string>): Promise<CohortData> {
    const qs = buildQueryString({ segment, ...dateRange });
    const res = await request<{ data: CohortData }>(appendQuery(`/stats/${projectId}/visitors/cohorts`, qs));
    return res.data;
}

/** Fetch engagement metrics: scroll depth, form completions, and traffic sources. */
export async function fetchEngagement(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<EngagementData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: EngagementData }>(appendQuery(`/stats/${projectId}/engagement`, qs));
    return res.data;
}

/** Fetch traffic attribution: channels, UTM params, and referrer domains.
 *  @param model - Attribution model: "first" (first-touch) or "last" (last-touch, default) */
export async function fetchAttribution(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>, model?: string): Promise<AttributionData> {
    const qs = buildQueryString({ ...dateRange, ...filters, ...(model ? { model } : {}) });
    const res = await request<{ data: AttributionData }>(appendQuery(`/stats/${projectId}/attribution`, qs));
    return res.data;
}

export interface SourceQualityData {
    sources: Array<{
        source: string;
        sessions: string;
        avg_duration: string;
        bounce_rate: string;
        pages_per_session: string;
        quality_score: string;
    }>;
}

/** Fetch traffic source quality ranking. */
export async function fetchSourceQuality(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<SourceQualityData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: SourceQualityData }>(appendQuery(`/stats/${projectId}/attribution/source-quality`, qs));
    return res.data;
}

// Custom Events
export interface CustomEventSummary {
    event_name: string;
    count: string;
}

export interface CustomEventTrend {
    date: string;
    event_name: string;
    count: string;
}

export interface CustomEventAttributeValue {
    value: string;
    count: string;
}

export interface CustomEventAttribute {
    key: string;
    values: CustomEventAttributeValue[];
}

export interface CustomEventsData {
    events: CustomEventSummary[];
    trend: CustomEventTrend[];
    attributes: Record<string, CustomEventAttribute[]>;
}

/** Fetch custom event summaries, trends, and attribute breakdowns. */
export async function fetchCustomEvents(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<CustomEventsData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: CustomEventsData }>(appendQuery(`/stats/${projectId}/custom-events`, qs));
    return res.data;
}

/** Fetch the current API key for a project. */
export async function fetchApiKey(projectId: string): Promise<{ api_key: string }> {
    return request(`/projects/${projectId}/api-key`);
}

/** Rotate the project API key, optionally keeping the old key valid for a grace period. */
export async function rotateApiKey(projectId: string, gracePeriodHours?: number): Promise<{ api_key: string; gracePeriodHours: number }> {
    return request(`/projects/${projectId}/rotate-key`, {
        method: 'POST',
        body: JSON.stringify(gracePeriodHours === undefined ? {} : { gracePeriodHours })
    });
}

/** Immediately revoke the previous API key before its grace period expires. */
export async function revokePreviousKey(projectId: string): Promise<{ success: boolean }> {
    return request(`/projects/${projectId}/revoke-previous-key`, { method: 'DELETE' });
}

/** Fetch the rotation status of the project API key. */
export async function fetchKeyStatus(projectId: string): Promise<{ key_rotated_at: string | null; previous_key_expires_at: string | null; has_previous_key: boolean }> {
    return request(`/projects/${projectId}/key-status`);
}

// Annotations
export interface Annotation {
    id: string;
    project_id: string;
    user_id: string;
    timestamp: string;
    content: string;
    category?: string | null;
    created_at: string;
}

/** Fetch annotations for a project within an optional date range. */
export async function fetchAnnotations(projectId: string, startDate?: string, endDate?: string): Promise<Annotation[]> {
    const qs = buildQueryString({ startDate, endDate });
    const res = await request<{ data: Annotation[] }>(appendQuery(`/annotations/${projectId}`, qs));
    return res.data;
}

/** Create a new annotation on the project timeline. */
export async function createAnnotation(projectId: string, data: { timestamp: string; content: string }): Promise<Annotation> {
    const res = await request<{ data: Annotation }>(`/annotations/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Update an existing annotation's content, timestamp, or category. */
export async function updateAnnotation(projectId: string, annotationId: string, data: { timestamp?: string; content?: string; category?: string | null }): Promise<Annotation> {
    const res = await request<{ data: Annotation }>(`/annotations/${projectId}/${annotationId}`, {
        method: 'PUT',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Delete an annotation from the project. */
export async function deleteAnnotation(projectId: string, annotationId: string): Promise<void> {
    return request(`/annotations/${projectId}/${annotationId}`, { method: 'DELETE' });
}

// Admin API
export interface CreateUserData {
    email: string;
    password: string;
    role: 'admin' | 'user';
}

/** Create a new user account (admin action). */
export async function createUser(data: CreateUserData) {
    return request('/admin/users', {
        method: 'POST',
        body: JSON.stringify(data)
    });
}

/** Delete a user account by ID (admin action). */
export async function deleteUser(id: string) {
    return request(`/admin/users/${id}`, { method: 'DELETE' });
}

/** Fetch storage and event statistics for a project. */
export async function fetchDataStats(projectId: string): Promise<DataStats> {
    return request(`/data/${projectId}/stats`);
}

/** Delete event data for a project, optionally only events older than a threshold. */
export async function wipeProjectData(projectId: string, olderThanDays?: number): Promise<{ deleted: number }> {
    return request(`/data/${projectId}/events`, {
        method: 'DELETE',
        body: JSON.stringify(olderThanDays === undefined ? {} : { olderThanDays })
    });
}

/** Build the URL for downloading a project data export in the given format. */
export function getExportUrl(projectId: string, format: 'json' | 'csv'): string {
    return `${API_URL}/data/${projectId}/export?format=${format}`;
}

// Event Browser Types
export interface EventBrowserFilters extends PaginationParams {
    eventTypes?: string[];
    startDate?: string;
    endDate?: string;
}

export interface BrowsedEvent {
    id: string;
    event_type: string;
    element_selector?: string;
    payload: EventPayload;
    session_id: string;
    created_at: string;
}

/** Fetch a paginated list of raw events for the event browser. */
export async function fetchEvents(projectId: string, filters?: EventBrowserFilters): Promise<PaginatedResponse<BrowsedEvent>> {
    const qs = buildQueryString({
        eventTypes: filters?.eventTypes?.length ? filters.eventTypes.join(',') : undefined,
        startDate: filters?.startDate,
        endDate: filters?.endDate,
        page: filters?.page,
        limit: filters?.limit,
    });
    return request<PaginatedResponse<BrowsedEvent>>(appendQuery(`/data/${projectId}/events`, qs));
}

// Data Metrics Types
export interface DataMetrics {
    eventCount: number;
    payloadSize: string;
    payloadBytes: number;
    estimatedTotalSize: number;
    byType: Array<{ event_type: string; count: string }>;
    dailyTrend: Array<{ date: string; count: string }>;
    avgEventsPerDay: number;
}

/** Fetch data usage metrics including event counts, payload sizes, and daily trends. */
export async function fetchDataMetrics(projectId: string): Promise<DataMetrics> {
    return request(`/data/${projectId}/metrics`);
}

/** Fetch all application settings (admin). */
export async function fetchSettings(): Promise<Setting[]> {
    return request('/admin/settings');
}

/** Update a single application setting by key. */
export async function updateSetting(key: string, value: unknown): Promise<Setting> {
    return request(`/admin/settings/${key}`, {
        method: 'PUT',
        body: JSON.stringify({ value })
    });
}

/** Reset an application setting to its default value. */
export async function resetSetting(key: string): Promise<Setting> {
    return request(`/admin/settings/${key}`, { method: 'DELETE' });
}

// Paginated user management
export interface UserWithDisabled extends User {
    disabled?: boolean;
}

/** Fetch a paginated list of users with optional search and role filters. */
export async function fetchUsersPaginated(params?: { page?: number; limit?: number; search?: string; role?: string }): Promise<PaginatedResponse<UserWithDisabled>> {
    const qs = buildQueryString({ ...params });
    return request<PaginatedResponse<UserWithDisabled>>(appendQuery('/admin/users', qs));
}

/** Update a user's email, role, or disabled status. */
export async function updateUser(id: string, data: { email?: string; role?: string; disabled?: boolean }): Promise<UserWithDisabled> {
    const res = await request<{ data: UserWithDisabled }>(`/admin/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Reset a user's password to a new value (admin action). */
export async function resetUserPassword(id: string, password: string): Promise<{ success: boolean }> {
    return request(`/admin/users/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password })
    });
}

/** Fetch the authenticated user's profile. */
export async function fetchProfile(): Promise<User> {
    const res = await request<{ data: User }>('/account/profile');
    return res.data;
}

/** Change the authenticated user's password. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean }> {
    return request('/account/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword })
    });
}

/** Fetch the owner and members of a project. */
export async function fetchProjectMembers(projectId: string): Promise<ProjectMembersResponse> {
    return request(`/projects/${projectId}/members`);
}

/** Add a new member to a project by email. */
export async function addProjectMember(projectId: string, email: string, role: string): Promise<ProjectMember> {
    return request(`/projects/${projectId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email, role })
    });
}

/** Update the role of an existing project member. */
export async function updateProjectMemberRole(projectId: string, userId: string, role: string): Promise<ProjectMember> {
    const res = await request<{ data: ProjectMember }>(`/projects/${projectId}/members/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ role })
    });
    return res.data;
}

/** Remove a member from a project. */
export async function removeProjectMember(projectId: string, userId: string): Promise<void> {
    return request(`/projects/${projectId}/members/${userId}`, { method: 'DELETE' });
}

// Project Health / Uptime Awareness
export interface ProjectHealthResponse {
    status: 'active' | 'silent' | 'inactive';
    lastEventAt: string | null;
    silentForMinutes: number;
}

/** Fetch the health/uptime status of a single project. */
export async function fetchProjectHealth(projectId: string): Promise<ProjectHealthResponse> {
    return request(`/projects/${projectId}/health`);
}

/** Fetch health/uptime status for all projects. */
export async function fetchAllProjectHealth(): Promise<Record<string, ProjectHealthResponse>> {
    return request('/projects/health');
}

/** Send a synthetic test event to verify project ingestion is working. */
export async function sendTestEvent(projectId: string): Promise<{ success: boolean; message: string }> {
    return request(`/projects/${projectId}/test-event`, { method: 'POST' });
}

/** Update the silence threshold (minutes of inactivity before alerting) for a project. */
export async function updateSilenceThreshold(projectId: string, silenceThresholdMinutes: number): Promise<{ success: boolean; silenceThresholdMinutes: number }> {
    return request(`/projects/${projectId}/silence-threshold`, {
        method: 'PUT',
        body: JSON.stringify({ silenceThresholdMinutes })
    });
}

export interface ProjectSettings {
    name: string;
    silence_threshold_minutes: number;
    created_at: string;
    owner_id: string;
}

/** Fetch the settings for a specific project. */
export async function fetchProjectSettings(projectId: string): Promise<ProjectSettings> {
    const res = await request<{ data: ProjectSettings }>(`/projects/${projectId}/settings`);
    return res.data;
}

/** Rename a project. */
export async function renameProject(projectId: string, name: string): Promise<{ id: string; name: string }> {
    const res = await request<{ data: { id: string; name: string } }>(`/projects/${projectId}/name`, {
        method: 'PUT',
        body: JSON.stringify({ name })
    });
    return res.data;
}

/** Fetch the time-series trend for a specific custom event name. */
export async function fetchCustomEventTrend(
    projectId: string,
    name: string,
    granularity: string = 'day',
    dateRange?: Record<string, string>
): Promise<Array<{ bucket: string; count: string }>> {
    const qs = buildQueryString({ name, granularity, ...dateRange });
    const res = await request<{ data: { trend: Array<{ bucket: string; count: string }> } }>(appendQuery(`/stats/${projectId}/custom-events/trend`, qs));
    return res.data.trend;
}

// Event Definitions (type imported from @shared/types)

/** Fetch all event definitions configured for a project. */
export async function fetchEventDefinitions(projectId: string): Promise<EventDefinition[]> {
    const res = await request<{ data: EventDefinition[] }>(`/event-definitions/${projectId}`);
    return res.data;
}


/** Fetch all saved funnel definitions for a project. */
export async function fetchFunnels(projectId: string): Promise<FunnelDefinition[]> {
    const res = await request<{ data: FunnelDefinition[] }>(`/stats/${projectId}/funnels`);
    return res.data;
}

/** Create a new funnel definition with the given steps and time window. */
export async function createFunnel(
    projectId: string,
    data: { name: string; steps: FunnelStep[]; time_window_seconds: number; description?: string }
): Promise<FunnelDefinition> {
    const res = await request<{ data: FunnelDefinition }>(`/stats/${projectId}/funnels`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Delete a saved funnel definition. */
export async function deleteFunnel(projectId: string, funnelId: string): Promise<void> {
    return request(`/stats/${projectId}/funnels/${funnelId}`, { method: 'DELETE' });
}

/** Run an ad-hoc funnel analysis with the given steps and filters. */
export async function analyzeFunnel(
    projectId: string,
    data: { steps: FunnelStep[]; timeWindowSeconds: number; startDate?: string; endDate?: string },
    filters?: Record<string, string>
): Promise<FunnelResult> {
    const res = await request<{ data: FunnelResult }>(`/stats/${projectId}/funnels/analyze`, {
        method: 'POST',
        body: JSON.stringify({ ...data, ...filters })
    });
    return res.data;
}

/** Fetch the computed results for a saved funnel within a date range. */
export async function fetchFunnelResults(
    projectId: string,
    funnelId: string,
    dateRange?: Record<string, string>,
    filters?: Record<string, string>
): Promise<FunnelResult> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: FunnelResult }>(appendQuery(`/stats/${projectId}/funnels/${funnelId}/results`, qs));
    return res.data;
}

export interface FunnelComparisonResult {
    segmentA: FunnelResult;
    segmentB: FunnelResult;
}

/** Compare funnel performance between two user segments. */
export async function compareFunnel(
    projectId: string,
    funnelId: string,
    segmentA: Record<string, string>,
    segmentB: Record<string, string>,
    dateRange?: Record<string, string>
): Promise<FunnelComparisonResult> {
    const res = await request<{ data: FunnelComparisonResult }>(`/stats/${projectId}/funnels/${funnelId}/compare`, {
        method: 'POST',
        body: JSON.stringify({ segmentA, segmentB, ...dateRange })
    });
    return res.data;
}

// Click Patterns API
/** Fetch UX click patterns: rage clicks, dead clicks, and quick clicks. */
export async function fetchClickPatterns(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<ClickPatternData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: ClickPatternData }>(appendQuery(`/stats/${projectId}/click-patterns`, qs));
    return res.data;
}

// Form Abandonment API
/** Fetch form field abandonment data. */
export async function fetchFormAbandonment(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<FormAbandonmentData> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: FormAbandonmentData }>(appendQuery(`/stats/${projectId}/engagement/form-abandonment`, qs));
    return res.data;
}

export interface FormFieldAnalysis {
    fields: Array<{
        field_name: string;
        interactions: string;
        completions: string;
        abandonment_rate: string;
    }>;
}

/** Fetch per-field form abandonment funnel analysis. */
export async function fetchFormFieldAnalysis(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<FormFieldAnalysis> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: FormFieldAnalysis }>(appendQuery(`/stats/${projectId}/engagement/form-fields`, qs));
    return res.data;
}

// Campaign Performance API
/** Fetch UTM campaign conversion performance. */
export async function fetchCampaignPerformance(
    projectId: string,
    conversionEvent: string,
    dateRange?: Record<string, string>,
    filters?: Record<string, string>
): Promise<CampaignPerformanceData> {
    const qs = buildQueryString({ conversionEvent, ...dateRange, ...filters });
    const res = await request<{ data: CampaignPerformanceData }>(appendQuery(`/stats/${projectId}/attribution/campaigns`, qs));
    return res.data;
}

// Trends
export interface TrendPoint {
    date: string;
    count: CountValue;
}

export interface TrendSummary {
    total: number;
    average: number;
    change_percent: number | null;
}

export interface TrendsResponse {
    trend: TrendPoint[];
    summary: TrendSummary;
}

/** Fetch time-series trend data for a given metric and granularity. */
export async function fetchTrends(
    projectId: string,
    metric: string,
    granularity: string,
    startDate?: string,
    endDate?: string,
    filters?: Record<string, string>
): Promise<TrendsResponse> {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const qs = buildQueryString({ metric, granularity, startDate, endDate, tz, ...filters });
    const res = await request<{ data: TrendsResponse }>(appendQuery(`/stats/${projectId}/trends`, qs));
    return res.data;
}

// Goals API
export interface GoalTrendPoint {
    date: string;
    count: number;
}

export interface Goal {
    id: string;
    project_id: string;
    name: string;
    goal_type: 'pageview' | 'click' | 'custom_event';
    match_pattern: string;
    match_mode: 'exact' | 'contains' | 'regex';
    target: number | null;
    completed_at: string | null;
    created_at: string;
    conversions: number;
    conversion_rate: number;
    trend: GoalTrendPoint[];
}

export type GoalsResponse = Goal[];

/** Fetch all goals with conversion counts and trends. */
export async function fetchGoals(projectId: string, startDate?: string, endDate?: string, filters?: Record<string, string>): Promise<GoalsResponse> {
    const qs = buildQueryString({ startDate, endDate, ...filters });
    const res = await request<{ data: GoalsResponse }>(appendQuery(`/goals/${projectId}`, qs));
    return res.data as GoalsResponse;
}

/** Create a new conversion goal for a project. */
export async function createGoal(
    projectId: string,
    goal: { name: string; goal_type: string; match_pattern: string; match_mode?: string; target?: number }
): Promise<Goal> {
    const res = await request<{ data: Goal }>(`/goals/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(goal)
    });
    return res.data;
}

/** Delete a conversion goal. */
export async function deleteGoal(projectId: string, goalId: string): Promise<void> {
    return request(`/goals/${projectId}/${goalId}`, { method: 'DELETE' });
}

// Webhooks API
export type WebhookType = 'slack' | 'discord' | 'teams' | 'google_chat' | 'generic';

export interface Webhook {
    id: string;
    project_id: string;
    url: string;
    events: string[];
    enabled: boolean;
    consecutive_failures: number;
    last_failure_at: string | null;
    disabled_at: string | null;
    recovery_attempts: number;
    type: WebhookType;
    created_at: string;
}

/** Fetch all webhooks configured for a project. */
export async function fetchWebhooks(projectId: string): Promise<Webhook[]> {
    const res = await request<{ data: Webhook[] }>(`/webhooks/${projectId}`);
    return res.data;
}

/** Create a new webhook subscription for a project. */
export async function createWebhook(
    projectId: string,
    data: { url: string; secret?: string; events: string[]; type?: WebhookType }
): Promise<Webhook> {
    const res = await request<{ data: Webhook }>(`/webhooks/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Delete a webhook subscription. */
export async function deleteWebhook(projectId: string, webhookId: string): Promise<void> {
    return request(`/webhooks/${projectId}/${webhookId}`, { method: 'DELETE' });
}

/** Send a test payload to a webhook endpoint to verify connectivity. */
export async function testWebhook(projectId: string, webhookId: string): Promise<{ success: boolean; message: string }> {
    return request(`/webhooks/${projectId}/${webhookId}/test`, { method: 'POST' });
}

/** Re-enable a webhook that was auto-disabled due to consecutive failures. */
export async function reEnableWebhook(projectId: string, webhookId: string): Promise<{ success: boolean; message: string }> {
    return request(`/webhooks/${projectId}/${webhookId}/enable`, { method: 'PATCH' });
}

// ─── Visitor Analytics ──────────────────────────────────────────

import type { VisitorStats, SavedView, SavedViewConfig, AnomalyConfig, ReportSchedule, PipelineHealth } from '@shared/types';

/** Fetch visitor-level analytics: new/returning breakdown, frequency, behavior comparison. */
export async function fetchVisitorStats(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<VisitorStats> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const res = await request<{ data: VisitorStats }>(appendQuery(`/stats/${projectId}/visitors`, qs));
    return res.data;
}

// ─── Saved Views ────────────────────────────────────────────────

/** Fetch all saved views for the current user within a project. */
export async function fetchSavedViews(projectId: string): Promise<SavedView[]> {
    const res = await request<{ data: SavedView[] }>(`/saved-views/${projectId}`);
    return res.data;
}

/** Create a new saved view. */
export async function createSavedView(projectId: string, data: { name: string; config: SavedViewConfig; is_default?: boolean }): Promise<SavedView> {
    const res = await request<{ data: SavedView }>(`/saved-views/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Update an existing saved view. */
export async function updateSavedView(viewId: string, data: { name?: string; config?: SavedViewConfig; is_default?: boolean }): Promise<SavedView> {
    const res = await request<{ data: SavedView }>(`/saved-views/${viewId}`, {
        method: 'PUT',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Delete a saved view. */
export async function deleteSavedView(viewId: string): Promise<void> {
    await request(`/saved-views/${viewId}`, { method: 'DELETE' });
}

// ─── Anomaly Detection Config ───────────────────────────────────

/** Fetch anomaly detection configuration for a project. */
export async function fetchAnomalyConfig(projectId: string): Promise<AnomalyConfig[]> {
    const res = await request<{ data: AnomalyConfig[] }>(`/anomaly-config/${projectId}`);
    return res.data;
}

/** Update anomaly detection configuration for a project. */
export async function updateAnomalyConfig(projectId: string, configs: AnomalyConfig[]): Promise<AnomalyConfig[]> {
    const res = await request<{ data: AnomalyConfig[] }>(`/anomaly-config/${projectId}`, {
        method: 'PUT',
        body: JSON.stringify({ configs })
    });
    return res.data;
}

// ─── Report Schedules ───────────────────────────────────────────

/** Fetch all report schedules for a project. */
export async function fetchReportSchedules(projectId: string): Promise<ReportSchedule[]> {
    const res = await request<{ data: ReportSchedule[] }>(`/report-schedules/${projectId}`);
    return res.data;
}

/** Create a new report schedule. */
export async function createReportSchedule(projectId: string, data: {
    webhook_id: string;
    frequency: string;
    day_of_week?: number;
    day_of_month?: number;
    hour_utc?: number;
}): Promise<ReportSchedule> {
    const res = await request<{ data: ReportSchedule }>(`/report-schedules/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(data)
    });
    return res.data;
}

/** Delete a report schedule. */
export async function deleteReportSchedule(scheduleId: string): Promise<void> {
    await request(`/report-schedules/${scheduleId}`, { method: 'DELETE' });
}

// ─── Pipeline Health ────────────────────────────────────────────

/** Fetch system health status (public /health endpoint at server root). */
export async function fetchHealthStatus(): Promise<PipelineHealth> {
    const baseUrl = API_URL.replace(/\/api\/v1$/, '').replace(/\/v1$/, '');
    const res = await fetch(`${baseUrl}/health`);
    if (!res.ok) throw new Error('Health check failed');
    return res.json();
}

/** Fetch detailed ingest buffer stats (admin). */
export async function fetchBufferStats(): Promise<{
    size: number; maxSize: number; flushSize: number; flushIntervalMs: number;
    totalFlushed: number; totalPushed: number; flushRate: string;
    lastFlushAt: string | null; lastFlushError: string | null;
    wal: { fileCount: number; totalSizeBytes: number };
    backend: 'redis' | 'memory';
}> {
    return request('/admin/buffer-stats');
}

// ─── Cache Admin ────────────────────────────────────────────────

export interface CacheStats {
    hits: number;
    misses: number;
    size: number;
    maxEntries: number;
    hitRate: number;
    backend: 'redis' | 'memory';
}

/** Fetch query cache statistics (admin). */
export async function fetchCacheStats(): Promise<CacheStats> {
    return request('/admin/cache/stats');
}

/** Clear the entire query cache (admin). */
export async function clearCache(): Promise<{ success: boolean; message: string }> {
    return request('/admin/cache/clear', { method: 'POST' });
}

// ─── Admin Logs ─────────────────────────────────────────────────

export interface SystemLogEntry {
    id: number;
    level: string;
    service: string;
    message: string | null;
    meta: Record<string, unknown>;
    created_at: string;
}

export interface LogFilters {
    level?: string;
    service?: string;
    search?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
}

/** Fetch paginated system logs (admin). */
export async function fetchSystemLogs(filters: LogFilters = {}): Promise<PaginatedResponse<SystemLogEntry>> {
    const qs = buildQueryString({
        level: filters.level,
        service: filters.service,
        search: filters.search,
        from: filters.from,
        to: filters.to,
        page: filters.page,
        limit: filters.limit,
    });
    return request(appendQuery('/admin/logs', qs));
}

/** Fetch distinct service names for log filter dropdown (admin). */
export async function fetchLogServices(): Promise<string[]> {
    return request('/admin/logs/services');
}

// ─── SRI ────────────────────────────────────────────────────────

/** Fetch the SRI hash for the SDK bundle. */
export async function fetchSdkSri(): Promise<{ hash: string }> {
    return request('/sdk/sri');
}

// ─── CSV Export ─────────────────────────────────────────────────

/** Download a CSV export file from the given API path. Triggers browser file download. */
export async function downloadCsvExport(path: string, filename: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<void> {
    const qs = buildQueryString({ ...dateRange, ...filters });
    const url = appendQuery(path, qs);
    const headers: Record<string, string> = {};
    if (authState.token) headers['Authorization'] = `Bearer ${authState.token}`;

    const res = await fetch(`${API_URL}${url}`, { headers });
    if (!res.ok) throw new Error(`Export failed: ${res.status}`);

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);
}

/** Export errors as CSV. */
export function exportErrorsCsv(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<void> {
    return downloadCsvExport(`/stats/${projectId}/errors/export`, `errors-${projectId}.csv`, dateRange, filters);
}

/** Export sessions as CSV. */
export function exportSessionsCsv(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<void> {
    return downloadCsvExport(`/stats/${projectId}/sessions/export`, `sessions-${projectId}.csv`, dateRange, filters);
}

/** Export pages as CSV. */
export function exportPagesCsv(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<void> {
    return downloadCsvExport(`/stats/${projectId}/pages/export`, `pages-${projectId}.csv`, dateRange, filters);
}

/** Export custom events as CSV. */
export function exportCustomEventsCsv(projectId: string, dateRange?: Record<string, string>, filters?: Record<string, string>): Promise<void> {
    return downloadCsvExport(`/stats/${projectId}/custom-events/export`, `custom-events-${projectId}.csv`, dateRange, filters);
}

// ─── Bug Reports ────────────────────────────────────────────────

export interface BugReport {
    id: string;
    project_id: string;
    user_id: string;
    title: string;
    markdown: string;
    error_fingerprint?: string;
    error_message?: string;
    error_filename?: string;
    status: 'open' | 'in_progress' | 'resolved' | 'wont_fix';
    created_at: string;
    updated_at: string;
}

/** Fetch bug reports for a project, optionally filtered by status or fingerprint. */
export async function fetchBugReports(projectId: string, filters?: { status?: string; fingerprint?: string }): Promise<BugReport[]> {
    const qs = buildQueryString({ ...filters });
    const res = await request<{ data: BugReport[] }>(appendQuery(`/bug-reports/${projectId}`, qs));
    return res.data;
}

/** Save a new bug report for a project. */
export async function saveBugReport(projectId: string, report: {
    title: string;
    markdown: string;
    error_fingerprint?: string;
    error_message?: string;
    error_filename?: string;
}): Promise<BugReport> {
    const res = await request<{ data: BugReport }>(`/bug-reports/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(report),
    });
    return res.data;
}

/** Update a bug report's status. */
export async function updateBugReport(projectId: string, id: string, updates: { status: string }): Promise<BugReport> {
    const res = await request<{ data: BugReport }>(`/bug-reports/${projectId}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
    });
    return res.data;
}

/** Delete a bug report. */
export async function deleteBugReport(projectId: string, id: string): Promise<void> {
    await request(`/bug-reports/${projectId}/${id}`, { method: 'DELETE' });
}

// ─── Source Maps ────────────────────────────────────────────────

export interface SourceMap {
    id: string;
    project_id: string;
    filename: string;
    version: string | null;
    created_at: string;
}

export interface ResolvedFrame {
    originalFrame: { file: string; line: number; column: number };
    sourceMapFound: boolean;
}

/** Fetch uploaded source maps for a project. */
export async function fetchSourceMaps(projectId: string): Promise<SourceMap[]> {
    const res = await request<{ data: SourceMap[] }>(`/source-maps/${projectId}`);
    return res.data;
}

/** Upload a source map for a project. */
export async function uploadSourceMap(projectId: string, data: {
    filename: string;
    version?: string;
    source_map: object;
}): Promise<SourceMap> {
    const res = await request<{ data: SourceMap }>(`/source-maps/${projectId}/upload`, {
        method: 'POST',
        body: JSON.stringify(data),
    });
    return res.data;
}

/** Resolve stack frames against uploaded source maps. */
export async function resolveStackFrames(projectId: string, frames: Array<{ file: string; line: number; column: number }>): Promise<Array<ResolvedFrame | null>> {
    const res = await request<{ data: Array<ResolvedFrame | null> }>(`/source-maps/${projectId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ frames }),
    });
    return res.data;
}

/** Delete an uploaded source map. */
export async function deleteSourceMap(projectId: string, id: string): Promise<void> {
    await request(`/source-maps/${projectId}/${id}`, { method: 'DELETE' });
}

// ─── Fingerprint Rules ──────────────────────────────────────────

export interface FingerprintRule {
    id: string;
    project_id: string;
    pattern: string;
    group_name: string;
    priority: number;
    created_at: string;
}

/** Fetch fingerprint rules for a project. */
export async function fetchFingerprintRules(projectId: string): Promise<FingerprintRule[]> {
    const res = await request<{ data: FingerprintRule[] }>(`/fingerprint-rules/${projectId}`);
    return res.data;
}

/** Create a new fingerprint rule. */
export async function createFingerprintRule(projectId: string, data: {
    pattern: string;
    group_name: string;
    priority?: number;
}): Promise<FingerprintRule> {
    const res = await request<{ data: FingerprintRule }>(`/fingerprint-rules/${projectId}`, {
        method: 'POST',
        body: JSON.stringify(data),
    });
    return res.data;
}

/** Delete a fingerprint rule. */
export async function deleteFingerprintRule(projectId: string, id: string): Promise<void> {
    await request(`/fingerprint-rules/${projectId}/${id}`, { method: 'DELETE' });
}