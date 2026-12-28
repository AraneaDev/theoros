/**
 * Shared type definitions used by both the server and dashboard.
 *
 * PostgreSQL returns COUNT/SUM as strings — CountValue reflects that.
 * The dashboard re-exports these from `dashboard/src/api.ts` so existing
 * imports continue to work unchanged.
 */

// ─── Primitives ──────────────────────────────────────────────────────
/** PostgreSQL COUNT/SUM always returns strings. Use parseCount() in the dashboard to convert to number. */
export type CountValue = string;

// ─── Core Entities ───────────────────────────────────────────────────
export interface User {
  id: string;
  email: string;
  role: string;
  created_at?: string;
  totp_enabled?: boolean;
}

export interface Project {
  id: string;
  name: string;
  api_key: string;
  created_at: string;
  owner_id?: string;
  user_role?: 'owner' | 'editor' | 'viewer' | 'admin';
}

export interface ProjectMember {
  id: string;
  user_id: string;
  email: string;
  role: string;
  created_at: string;
}

export interface Setting {
  key: string;
  value: unknown;
  default: unknown;
  type: string;
  category: string;
  label: string;
  description: string;
  requiresRestart: boolean;
  isDefault: boolean;
  updatedAt?: string;
}

// ─── Event Types ────────────────────────────────────────────────────
export const EVENT_TYPES = [
  'pageview', 'click', 'scroll', 'form', 'input', 'change',
  'focus', 'blur', 'submit', 'error', 'custom', 'unknown',
  'context', 'performance', 'outbound',
] as const;

export type EventType = typeof EVENT_TYPES[number];

/** Subset of event types shown in the dashboard data filter dropdown. */
export const DASHBOARD_EVENT_TYPES: EventType[] = [
  'pageview', 'click', 'input', 'scroll', 'error', 'performance', 'form', 'context',
];

// ─── Events ──────────────────────────────────────────────────────────
export interface EventPayload {
  url?: string;
  tagName?: string;
  id?: string;
  className?: string;
  text?: string;
  name?: string;
  type?: string;
  [key: string]: unknown;
}

export interface TrackerEvent {
  id: string;
  event_type: string;
  payload: EventPayload;
  element_selector?: string;
  session_id?: string;
  created_at: string;
}

// ─── Segments & Filters ─────────────────────────────────────────────
export interface StatsFilter {
  device?: 'desktop' | 'tablet' | 'mobile';
  source?: 'direct' | 'search' | 'social' | 'referral' | 'campaign';
  referrer?: string;
  entryPage?: string;
  eventType?: string;
}

// ─── Comparison ─────────────────────────────────────────────────────
export interface ComparisonMetric {
  current: number;
  prior: number;
  change_percent: number | null;
}

export interface ComparisonData {
  periodDays: number;
  pageviews: ComparisonMetric;
  sessions: ComparisonMetric;
  visitors: ComparisonMetric;
  bounceRate: ComparisonMetric;
  avgDuration: ComparisonMetric;
  errors: ComparisonMetric;
}

// ─── Stats ───────────────────────────────────────────────────────────
/** Aggregated dashboard statistics. String-typed numeric fields (e.g. `total`, `count`) come from PostgreSQL COUNT/SUM which returns strings. */
export interface Stats {
  total: CountValue;
  byType: Array<{ event_type: string; count: CountValue }>;
  recent: TrackerEvent[];
  chartData?: Array<{ date: string; count: CountValue }>;
  uniqueVisitors?: CountValue;
  newVisitors?: CountValue;
  returningVisitors?: CountValue;
  uniqueSessions?: CountValue;
  uniquePages?: CountValue;
  todayEvents?: CountValue;
  topPages?: Array<{ url: string; views: CountValue }>;
  hourlyActivity?: Array<{ hour: number; count: CountValue }>;
  bounceRate?: string | null;
  avgEventsPerSession?: string | null;
  avgSessionDuration?: string | null;
  deviceBreakdown?: Array<{ device: string; count: string }>;
  exitPages?: Array<{ url: string; exits: string }>;
  dayOfWeekActivity?: Array<{ day: number; count: string }>;
  topClickedElements?: Array<{ text: string; clicks: string }>;
  entryPages?: Array<{ url: string; entries: string }>;
  topReferrers?: Array<{ referrer: string; count: string }>;
  avgScrollDepth?: string | null;
  errorCount?: string;
  avgLoadTime?: string | null;
  topCountries?: Array<{ country_code: string; sessions: string; percentage: string }>;
  topOutbound?: Array<{ url: string; clicks: string }>;
  comparison?: ComparisonData | null;
}

// ─── Pages & Sessions ────────────────────────────────────────────────
export interface PageStat {
  url: string;
  views: string;
  visitors: string;
  bounce_rate?: string;
  entry_count?: string;
  exit_count?: string;
}

export interface Session {
  session_id: string;
  start_time: string;
  last_active: string;
  event_count: string;
  viewport?: string;
  referrer?: string;
  quality_score?: number;
  error_count?: number;
  rage_click_count?: number;
  dead_click_count?: number;
  form_abandon_count?: number;
  slow_load_count?: number;
}

// ─── Pagination ──────────────────────────────────────────────────────
export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: Pagination;
}

// ─── WebSocket Messages ──────────────────────────────────────────────
export type WSMessageType =
  | 'event:new'
  | 'stats:update'
  | 'stats:quick'
  | 'stats:metrics'
  | 'stats:breakdown'
  | 'session:active'
  | 'session:inactive'
  | 'session:update'
  | 'error:new'
  | 'uptime:status'
  | 'pong'
  | 'error'
  | 'subscribed'
  | 'unsubscribed'
  | 'authenticated';

export interface WSServerMessage {
  type: WSMessageType;
  projectId?: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface WSClientMessage {
  type: 'subscribe' | 'unsubscribe' | 'ping' | 'authenticate';
  projectId?: string;
  token?: string;
}

// ─── Performance ─────────────────────────────────────────────────────
/** Core Web Vitals and load timing, grouped by page and device. String numeric fields from PostgreSQL AVG. */
export interface PerformanceData {
  byPage: Array<{
    url: string;
    samples: string;
    avg_load_time: string;
    avg_fcp: string;
    avg_lcp: string;
    avg_cls: string;
    avg_inp: string;
  }>;
  vitals: {
    avg_load_time: string;
    avg_fcp: string;
    avg_lcp: string;
    avg_cls: string;
    avg_inp: string;
    total_samples: string;
  } | null;
  byDevice: Array<{
    device: string;
    avg_load_time: string;
    samples: string;
  }>;
  slowest: Array<{
    url: string;
    avg_load_time: string;
  }>;
  trend: Array<{
    date: string;
    avg_load_time: string;
    avg_lcp: string;
  }>;
  crossTab?: Array<{
    url: string;
    device: string;
    samples: string;
    avg_load_time: string;
    avg_fcp: string;
    avg_lcp: string;
    avg_cls: string;
    avg_inp: string;
  }>;
  slowestDelta?: Array<{
    url: string;
    avg_load_time: string;
    prev_avg_load_time: string | null;
    delta_percent: string | null;
  }>;
  regressions?: {
    baseline_load_time: string; current_load_time: string; load_time_change: string | null;
    baseline_lcp: string; current_lcp: string; lcp_change: string | null;
    baseline_cls: string; current_cls: string; cls_change: string | null;
    baseline_fcp: string; current_fcp: string; fcp_change: string | null;
    samples: string;
  } | null;
}

// ─── Errors ──────────────────────────────────────────────────────────
/** A single error occurrence with full detail fields. */
export interface ErrorListItem {
  message: string;
  filename: string;
  line: string;
  column?: string;
  url: string;
  stack?: string;
  session_id: string;
  created_at: string;
  source?: string;
  runtime?: string;
  endpoint?: string;
  http_status?: string;
  severity?: string;
  request_id?: string;
  error_class?: string;
}

/** Distinct filter values available in the current error dataset. */
export interface ErrorFilterValues {
  severities: string[];
  errorClasses: string[];
  runtimes: string[];
  httpStatuses: string[];
}

/** JS error analytics: totals, grouped by message/page, trend over time. */
export interface ErrorData {
  total: string;
  totalClient?: string;
  totalServer?: string;
  priorTotal?: string;
  distinctAffectedSessions?: string;
  byMessage: Array<{
    message: string;
    filename: string;
    lineno?: string;
    count: string;
    affected_sessions: string;
    affected_visitors?: string;
    first_seen: string;
    last_seen: string;
    source: string;
  }>;
  byPage: Array<{
    url: string;
    count: string;
    pageviews?: string;
    error_rate?: string;
  }>;
  byEndpoint?: Array<{
    endpoint: string;
    count: string;
  }>;
  trend: Array<{
    date: string;
    count: string;
    client_count?: string;
    server_count?: string;
  }>;
  errorSessionRate?: {
    error_sessions: string;
    total_sessions: string;
  };
  filterValues?: ErrorFilterValues;
}

// ─── Engagement ──────────────────────────────────────────────────────
/** Scroll depth, form completion rates, and traffic source breakdown. String counts from PostgreSQL. */
export interface EngagementData {
  scroll: {
    byPage: Array<{
      url: string;
      avg_depth: string;
      samples: string;
    }>;
    distribution: Array<{
      depth_range: string;
      count: string;
    }>;
    avgDepth: number | null;
  };
  forms: {
    stats: Array<{
      form_name: string;
      action: string;
      count: string;
    }>;
    completion: Array<{
      form_name: string;
      starts: string;
      submits: string;
      completion_rate: string;
    }>;
    timing: Array<{
      form_name: string;
      avg_seconds: string;
    }>;
  };
  traffic: {
    referrers: Array<{
      referrer: string;
      count: string;
    }>;
    sources: Array<{
      source_type: string;
      count: string;
    }>;
  };
}

// ─── Attribution ─────────────────────────────────────────────────
/** Attribution model: first-touch uses the visitor's first session, last-touch uses the converting/latest session. */
export type AttributionModel = 'first' | 'last';

/** Traffic attribution: channel breakdown, UTM params, and referrer domains. String counts from PostgreSQL. */
export interface AttributionData {
  channels: Array<{
    channel: string;
    count: string;
    percentage: string;
  }>;
  utmSources: Array<{ utm_source: string; count: string }>;
  utmMediums: Array<{ utm_medium: string; count: string }>;
  utmCampaigns: Array<{ utm_campaign: string; count: string }>;
  referrerDomains: Array<{ domain: string; count: string; percentage: string }>;
  totalSessions: string;
}

// ─── Data Management ─────────────────────────────────────────────────
export interface DataStats {
  totalEvents: number;
  eventsByAge: {
    last7Days: number;
    last30Days: number;
    last90Days: number;
    older: number;
  };
}

// ─── Click Patterns ─────────────────────────────────────────────────
/** UX issue detection: rage clicks, dead clicks, and quick successive clicks. String counts from PostgreSQL. */
export interface ClickPatternData {
  rageClicks: Array<{ element_selector: string; url: string; rage_click_count: string; affected_sessions: string }>;
  deadClicks: Array<{ element_selector: string; url: string; tag: string; click_count: string }>;
  quickClicks: Array<{ url: string; affected_sessions: string; total_quick_clicks: string }>;
}

// ─── Form Abandonment ───────────────────────────────────────────────
export interface FormAbandonmentData {
  fields: Array<{ field_name: string; field_type: string; abandonment_count: string }>;
}

// ─── Campaign Performance ───────────────────────────────────────────
/** UTM campaign metrics: sessions, conversions, and conversion rates per campaign. */
export interface CampaignPerformanceData {
  campaigns: Array<{
    utm_source: string; utm_medium: string; utm_campaign: string;
    sessions: string; conversions: string; conversion_rate: string;
    avg_session_duration?: string;
  }>;
}

// ─── Event Definitions ──────────────────────────────────────────────
export interface EventDefinition {
  id: string;
  project_id: string;
  name: string;
  display_name?: string;
  description?: string;
  category?: string;
  color?: string;
  expected_attributes?: Array<{ key: string; type: string }>;
  is_conversion: boolean;
  created_at: string;
  updated_at: string;
}

// ─── Funnels ────────────────────────────────────────────────────────
export interface FunnelStep {
  type: 'pageview' | 'click' | 'custom' | 'form';
  match: string;
  matchMode?: 'exact' | 'contains';
  label?: string;
}

export interface FunnelDefinition {
  id: string;
  project_id: string;
  name: string;
  description?: string;
  steps: FunnelStep[];
  time_window_seconds: number;
  strict_order?: boolean;
  created_by?: string;
  created_at: string;
  updated_at?: string;
}

export interface FunnelStepResult {
  name: string;
  count: number;
  rate: number;
  dropoff: number;
}

/** Result of a funnel analysis: per-step counts/rates, overall conversion, and timing between steps. */
export interface FunnelResult {
  totalSessions: number;
  steps: FunnelStepResult[];
  overallConversion: number;
  medianTimeToConvert: number | null;
  timeBetweenSteps: (number | null)[];
}

// ─── Flow ────────────────────────────────────────────────────────────
export interface FlowData {
  nodes: Array<{ id: string; name: string }>;
  links: Array<{ source: string; target: string; value: number }>;
}

// ─── Visitor Analytics ──────────────────────────────────────────
export interface VisitorBehavior {
  avgSessionDuration: number;
  avgPagesPerSession: number;
  bounceRate: number;
}

export interface VisitorStats {
  summary: {
    totalVisitors: number;
    newVisitors: number;
    returningVisitors: number;
    returnRate: number;
  };
  trend: Array<{
    date: string;
    newVisitors: number;
    returningVisitors: number;
  }>;
  frequencyDistribution: Array<{
    visits: string;
    count: number;
  }>;
  behaviorComparison: {
    new: VisitorBehavior;
    returning: VisitorBehavior;
  };
}

// ─── Saved Views ────────────────────────────────────────────────
export interface SavedViewConfig {
  tab: string;
  datePreset?: string;
  customStart?: string;
  customEnd?: string;
  filters?: Record<string, string>;
}

export interface SavedView {
  id: string;
  name: string;
  config: SavedViewConfig;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

// ─── Anomaly Detection ─────────────────────────────────────────
export type AnomalyMetric = 'traffic' | 'conversion' | 'performance';

export interface AnomalyConfig {
  metric: AnomalyMetric;
  enabled: boolean;
  threshold_pct: number;
  cooldown_minutes: number;
}

// ─── Report Schedules ──────────────────────────────────────────
export type ReportFrequency = 'daily' | 'weekly' | 'monthly';

export interface ReportSchedule {
  id: string;
  project_id: string;
  webhook_id: string;
  frequency: ReportFrequency;
  day_of_week?: number | null;
  day_of_month?: number | null;
  hour_utc: number;
  enabled: boolean;
  last_sent_at: string | null;
  created_at: string;
  webhook_url?: string;
  webhook_type?: string;
}

// ─── Server-Side Events ────────────────────────────────────────
export interface ServerEvent {
  type: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
  session_id?: string;
  visitor_id?: string;
  user_ip?: string;
  user_agent?: string;
}

export interface ServerEventBatch {
  events: ServerEvent[];
}

// ─── Pipeline Health ───────────────────────────────────────────
export interface PipelineHealth {
  status: 'ok' | 'unhealthy';
  database: 'connected' | 'disconnected';
  redis: 'connected' | 'unavailable' | 'disabled' | 'unknown';
  buffer: {
    size: number;
    max: number;
    flushRate: string;
  };
}
