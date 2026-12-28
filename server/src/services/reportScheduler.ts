/**
 * Report Scheduler — background periodic checker.
 *
 * Runs every 15 minutes, checks for report schedules that are due,
 * generates digest payloads, and delivers via configured webhooks.
 */
import crypto from 'node:crypto';
import { query } from '../db.js';
import { decrypt, isEncrypted } from '../crypto.js';
import { formatPayload, type WebhookType } from './webhookFormatter.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('report-scheduler');

const CHECK_INTERVAL_MS = 15 * 60 * 1000;  // 15 minutes
const STARTUP_DELAY_MS = 45 * 1000;         // 45s after startup

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Safely decrypt a webhook secret. Returns the plaintext secret, or the
 * original value if it doesn't look encrypted (backwards compatibility).
 */
function decryptSecret(secret: string | null): string | null {
  if (!secret) return null;
  if (!isEncrypted(secret)) return secret;
  try {
    return decrypt(secret);
  } catch {
    log.error({}, 'Failed to decrypt webhook secret');
    return null;
  }
}

/**
 * Compute percentage change between previous and current values.
 * Returns null if the previous value is 0 (no meaningful comparison).
 */
function computeDelta(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

/**
 * Map frequency to a human-readable label.
 */
function frequencyLabel(frequency: string): string {
  switch (frequency) {
    case 'daily': { return 'Daily';
    }
    case 'weekly': { return 'Weekly';
    }
    case 'monthly': { return 'Monthly';
    }
    default: { return frequency;
    }
  }
}

/**
 * Map frequency to the number of days for the current period.
 */
function frequencyDays(frequency: string): number {
  switch (frequency) {
    case 'daily': { return 1;
    }
    case 'weekly': { return 7;
    }
    case 'monthly': { return 30;
    }
    default: { return 1;
    }
  }
}

// ---------------------------------------------------------------------------
// Direct delivery (bypasses webhookDispatcher lookup by event type)
// ---------------------------------------------------------------------------

async function deliverReport(
  url: string,
  body: string,
  secret: string | null,
  _webhookType: string
): Promise<boolean> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret) {
    const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
    headers['X-Signature-256'] = `sha256=${sig}`;
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok || res.status < 500) return res.ok;
    } catch {
      // retry
    }
    if (attempt < 2) await new Promise(r => setTimeout(r, [1000, 5000][attempt]));
  }
  return false;
}

// ---------------------------------------------------------------------------
// Stats queries
// ---------------------------------------------------------------------------

interface ScheduleRow {
  id: string;
  project_id: string;
  webhook_id: string;
  frequency: string;
  hour_utc: number;
  day_of_week: number | null;
  day_of_month: number | null;
  enabled: boolean;
  last_sent_at: string | null;
  project_name: string;
  url: string;
  secret: string | null;
  webhook_type: string;
}

interface PageRow {
  url: string;
  views: string;
}

async function fetchPeriodStats(projectId: string, days: number) {
  const [sessionsResult, visitorsResult, topPagesResult, errorsResult] = await Promise.all([
    query(
      `SELECT COUNT(DISTINCT session_id) as sessions FROM events WHERE project_id = $1 AND created_at > NOW() - INTERVAL '1 day' * $2`,
      [projectId, days]
    ),
    query(
      `SELECT COUNT(DISTINCT visitor_id) as visitors FROM events WHERE project_id = $1 AND visitor_id IS NOT NULL AND created_at > NOW() - INTERVAL '1 day' * $2`,
      [projectId, days]
    ),
    query(
      `SELECT payload->>'url' as url, COUNT(*) as views FROM events WHERE project_id = $1 AND event_type = 'pageview' AND created_at > NOW() - INTERVAL '1 day' * $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
      [projectId, days]
    ),
    query(
      `SELECT COUNT(*) as errors FROM events WHERE project_id = $1 AND event_type = 'error' AND created_at > NOW() - INTERVAL '1 day' * $2`,
      [projectId, days]
    ),
  ]);

  return {
    sessions: Number(sessionsResult.rows[0]?.sessions ?? 0),
    visitors: Number(visitorsResult.rows[0]?.visitors ?? 0),
    topPages: topPagesResult.rows.map((r: PageRow) => ({ url: r.url, views: Number(r.views) })),
    errors: Number(errorsResult.rows[0]?.errors ?? 0),
  };
}

async function fetchPreviousPeriodStats(projectId: string, days: number) {
  // Previous period: from 2x days ago to 1x days ago
  const doubleDays = days * 2;

  const [sessionsResult, visitorsResult, errorsResult] = await Promise.all([
    query(
      `SELECT COUNT(DISTINCT session_id) as sessions FROM events WHERE project_id = $1 AND created_at > NOW() - INTERVAL '1 day' * $2 AND created_at <= NOW() - INTERVAL '1 day' * $3`,
      [projectId, doubleDays, days]
    ),
    query(
      `SELECT COUNT(DISTINCT visitor_id) as visitors FROM events WHERE project_id = $1 AND visitor_id IS NOT NULL AND created_at > NOW() - INTERVAL '1 day' * $2 AND created_at <= NOW() - INTERVAL '1 day' * $3`,
      [projectId, doubleDays, days]
    ),
    query(
      `SELECT COUNT(*) as errors FROM events WHERE project_id = $1 AND event_type = 'error' AND created_at > NOW() - INTERVAL '1 day' * $2 AND created_at <= NOW() - INTERVAL '1 day' * $3`,
      [projectId, doubleDays, days]
    ),
  ]);

  return {
    sessions: Number(sessionsResult.rows[0]?.sessions ?? 0),
    visitors: Number(visitorsResult.rows[0]?.visitors ?? 0),
    errors: Number(errorsResult.rows[0]?.errors ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Core check
// ---------------------------------------------------------------------------

async function checkDueReports(): Promise<void> {
  try {
    const result = await query(`
      SELECT rs.*, p.name as project_name, w.url, w.secret, w.type as webhook_type
      FROM report_schedules rs
      JOIN projects p ON rs.project_id = p.id
      JOIN webhooks w ON rs.webhook_id = w.id
      WHERE rs.enabled = true
        AND w.enabled = true
        AND (
          rs.last_sent_at IS NULL
          OR (rs.frequency = 'daily' AND rs.last_sent_at < NOW() - INTERVAL '23 hours')
          OR (rs.frequency = 'weekly' AND rs.last_sent_at < NOW() - INTERVAL '6 days 23 hours')
          OR (rs.frequency = 'monthly' AND rs.last_sent_at < NOW() - INTERVAL '27 days')
        )
        AND EXTRACT(HOUR FROM NOW() AT TIME ZONE 'UTC') >= rs.hour_utc
        AND (rs.day_of_week IS NULL OR EXTRACT(DOW FROM NOW()) = rs.day_of_week)
        AND (rs.day_of_month IS NULL OR EXTRACT(DAY FROM NOW()) = rs.day_of_month)
    `);

    const schedules: ScheduleRow[] = result.rows;
    if (schedules.length === 0) {
      serviceHealth.report('reportScheduler');
      return;
    }

    log.info({ count: schedules.length }, 'Due report schedules found');

    for (const schedule of schedules) {
      try {
        const days = frequencyDays(schedule.frequency);

        // Fetch current and previous period stats
        const current = await fetchPeriodStats(schedule.project_id, days);
        const previous = await fetchPreviousPeriodStats(schedule.project_id, days);

        // Compute period start
        const periodMs = schedule.frequency === 'daily' ? 86400000
          : (schedule.frequency === 'weekly' ? 604800000
          : 2592000000); // ~30 days
        const periodStart = new Date(Date.now() - periodMs);

        const payload = {
          event: 'report:digest' as const,
          project: { id: schedule.project_id, name: schedule.project_name },
          message: `${frequencyLabel(schedule.frequency)} report for ${schedule.project_name}`,
          timestamp: new Date().toISOString(),
          details: {
            frequency: schedule.frequency,
            period: { start: periodStart.toISOString(), end: new Date().toISOString() },
            sessions: current.sessions,
            uniqueVisitors: current.visitors,
            topPages: current.topPages,
            errorCount: current.errors,
            comparison: {
              sessionsDelta: computeDelta(current.sessions, previous.sessions),
              visitorsDelta: computeDelta(current.visitors, previous.visitors),
              errorsDelta: computeDelta(current.errors, previous.errors),
            },
          },
        };

        const webhookType = (schedule.webhook_type || 'generic') as WebhookType;
        const formatted = formatPayload(webhookType, payload);
        const secret = decryptSecret(schedule.secret);

        const success = await deliverReport(schedule.url, formatted.body, secret, schedule.webhook_type);

        if (success) {
          await query('UPDATE report_schedules SET last_sent_at = NOW() WHERE id = $1', [schedule.id]);
          log.info({ scheduleId: schedule.id, projectId: schedule.project_id }, 'Report delivered');
        } else {
          log.warn({ scheduleId: schedule.id, projectId: schedule.project_id }, 'Report delivery failed');
        }
      } catch (error) {
        log.error({ err: error, scheduleId: schedule.id }, 'Failed to process report schedule');
      }
    }
    serviceHealth.report('reportScheduler');
  } catch (error) {
    serviceHealth.reportError('reportScheduler', error);
    log.error({ err: error }, 'Report schedule check failed');
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Start the periodic report scheduling background checker. */
export function startReportScheduler(): void {
  startupTimeoutId = setTimeout(() => {
    void checkDueReports();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  intervalId = setInterval(() => void checkDueReports(), CHECK_INTERVAL_MS);

  log.info({}, 'Scheduler started (runs every 15m, first run in 45s)');
}

/** Stop the report scheduling background checker and cancel pending timers. */
export function stopReportScheduler(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
