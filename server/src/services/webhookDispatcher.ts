/**
 * Webhook Dispatcher Service
 *
 * Dispatches webhook notifications to registered URLs when internal events
 * occur (uptime:silent, error:spike, goal:completed). Features:
 * - HMAC-SHA256 signature verification via X-Signature-256 header
 * - Retry with exponential backoff (3 attempts: 1s, 5s, 25s)
 * - Circuit breaker: disables webhook after 10 consecutive failures
 * - 10s timeout per request
 * - Platform-aware formatting (Slack, Discord, Teams, Google Chat, Generic)
 */
import crypto from 'node:crypto';
import dns from 'node:dns';
import { query } from '../db.js';
import { decrypt, isEncrypted } from '../crypto.js';
import { createServiceLogger } from '../utils/logger.js';
import { formatPayload, type WebhookType } from './webhookFormatter.js';
import { isPrivateIP, isInternalHostname } from '../utils/ssrf.js';

const log = createServiceLogger('webhook');

/**
 * Safely decrypt a webhook secret. Returns the plaintext secret, or the
 * original value if it doesn't look encrypted (backwards compatibility).
 */
function decryptSecret(secret: string | null): string | null {
  if (!secret) return null;
  if (!isEncrypted(secret)) return secret; // Legacy plaintext secret
  try {
    return decrypt(secret);
  } catch {
    log.error({}, 'Failed to decrypt webhook secret');
    return null;
  }
}

export const ALLOWED_EVENTS = [
  'uptime:silent', 'error:spike', 'goal:completed',
  'anomaly:traffic', 'anomaly:conversion', 'anomaly:performance',
  'report:digest',
] as const;
export type WebhookEvent = typeof ALLOWED_EVENTS[number];

export const MAX_CONSECUTIVE_FAILURES = 10;
const RETRY_DELAYS = [1000, 5000, 25000]; // ms
const REQUEST_TIMEOUT = 10000; // ms

export interface WebhookPayload {
  event: string;
  project: { id: string; name: string };
  message: string;
  timestamp: string;
  details: Record<string, unknown>;
}

interface WebhookRow {
  id: string;
  project_id: string;
  url: string;
  secret: string | null;
  events: string[];
  enabled: boolean;
  consecutive_failures: number;
  type: WebhookType;
}

/**
 * Sign a payload body with HMAC-SHA256.
 */
export function signPayload(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

/**
 * Validate that a URL does not target internal/private networks (SSRF defense-in-depth).
 * Fast first-pass check at registration time (hostname-based).
 */
function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname;
    if (hostname === 'localhost') {
      return process.env.NODE_ENV !== 'production';
    }
    if (isInternalHostname(hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve a hostname's IPs and verify none are private (DNS rebinding defense).
 * Returns true if the hostname resolves to only public IPs.
 */
async function resolveAndCheckIP(hostname: string): Promise<boolean> {
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return process.env.NODE_ENV !== 'production';
  }
  try {
    const addresses: string[] = [];
    try { addresses.push(...await dns.promises.resolve4(hostname)); } catch { /* no A records */ }
    try { addresses.push(...await dns.promises.resolve6(hostname)); } catch { /* no AAAA records */ }
    if (addresses.length === 0) return false;
    return !addresses.some(ip => isPrivateIP(ip));
  } catch {
    return false;
  }
}

/**
 * Send a single webhook request with timeout.
 * Returns true on success (2xx), false on failure.
 */
async function sendRequest(url: string, body: string, secret: string | null): Promise<boolean> {
  if (!isSafeUrl(url)) {
    log.warn({ url }, 'Blocked request to internal URL');
    return false;
  }

  // DNS rebinding defense: resolve hostname and verify IPs are public
  try {
    const parsed = new URL(url);
    if (!(await resolveAndCheckIP(parsed.hostname))) {
      log.warn({ url }, 'Blocked request — hostname resolves to internal IP');
      return false;
    }
  } catch {
    return false;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'UsageTracker-Webhook/1.0',
  };

  if (secret) {
    headers['X-Signature-256'] = `sha256=${signPayload(body, secret)}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Sleep for a given number of milliseconds.
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Attempt to deliver a webhook with retries and exponential backoff.
 * Returns true if any attempt succeeded.
 */
async function deliverWithRetry(url: string, body: string, secret: string | null): Promise<boolean> {
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    const success = await sendRequest(url, body, secret);
    if (success) return true;

    // If we have more retries, wait before the next attempt with jitter
    if (attempt < RETRY_DELAYS.length) {
      const baseDelay = RETRY_DELAYS[attempt]!;
      const jitter = baseDelay * 0.25 * (Math.random() * 2 - 1);
      await sleep(Math.round(baseDelay + jitter));
    }
  }
  return false;
}

/**
 * Record a successful delivery: reset consecutive failure count.
 */
async function recordSuccess(webhookId: string): Promise<void> {
  try {
    await query(
      'UPDATE webhooks SET consecutive_failures = 0, recovery_attempts = 0, disabled_at = NULL WHERE id = $1',
      [webhookId]
    );
  } catch (error) {
    log.error({ err: error }, 'Failed to record success');
  }
}

/**
 * Record a failed delivery: increment consecutive failures and potentially disable.
 */
async function recordFailure(webhookId: string): Promise<void> {
  try {
    await query(
      `UPDATE webhooks
       SET consecutive_failures = consecutive_failures + 1,
           last_failure_at = NOW(),
           enabled = CASE WHEN consecutive_failures + 1 >= $2 THEN false ELSE enabled END,
           disabled_at = CASE WHEN consecutive_failures + 1 >= $2 AND enabled = true THEN NOW() ELSE disabled_at END,
           recovery_attempts = CASE WHEN consecutive_failures + 1 >= $2 AND enabled = true THEN 0 ELSE recovery_attempts END
       WHERE id = $1`,
      [webhookId, MAX_CONSECUTIVE_FAILURES]
    );
  } catch (error) {
    log.error({ err: error }, 'Failed to record failure');
  }
}

/**
 * Dispatch a webhook event to all matching, enabled webhooks for a project.
 *
 * @param projectId - The project that triggered the event
 * @param event - The event type (e.g. 'uptime:silent')
 * @param message - Human-readable description
 * @param details - Additional event-specific data
 */
export async function dispatchWebhook(
  projectId: string,
  event: string,
  message: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  try {
    // Look up project name
    const projectResult = await query(
      'SELECT name FROM projects WHERE id = $1',
      [projectId]
    );
    const projectName = projectResult.rows[0]?.name ?? 'Unknown';

    // Find all enabled webhooks for this project that subscribe to this event
    const result = await query(
      'SELECT id, url, secret, events, consecutive_failures, type FROM webhooks WHERE project_id = $1 AND enabled = true AND $2 = ANY(events)',
      [projectId, event]
    );

    const webhooks: WebhookRow[] = result.rows;
    if (webhooks.length === 0) return;

    const payload: WebhookPayload = {
      event,
      project: { id: projectId, name: projectName },
      message,
      timestamp: new Date().toISOString(),
      details,
    };

    // Deliver to each webhook concurrently, formatting per platform
    await Promise.allSettled(
      webhooks.map(async (webhook) => {
        const webhookType = (webhook.type || 'generic') as WebhookType;
        const formatted = formatPayload(webhookType, payload);
        const success = await deliverWithRetry(webhook.url, formatted.body, decryptSecret(webhook.secret));
        await (success ? recordSuccess(webhook.id) : recordFailure(webhook.id));
      })
    );
  } catch (error) {
    log.error({ err: error }, 'Dispatch error');
  }
}

/**
 * Send a test payload to a specific webhook.
 */
export async function sendTestWebhook(webhookId: string, projectId: string): Promise<boolean> {
  const webhookResult = await query(
    'SELECT id, url, secret, type FROM webhooks WHERE id = $1 AND project_id = $2',
    [webhookId, projectId]
  );

  if (webhookResult.rows.length === 0) {
    return false;
  }

  const webhook = webhookResult.rows[0];

  const projectResult = await query(
    'SELECT name FROM projects WHERE id = $1',
    [projectId]
  );
  const projectName = projectResult.rows[0]?.name ?? 'Unknown';

  const payload: WebhookPayload = {
    event: 'test',
    project: { id: projectId, name: projectName },
    message: 'This is a test webhook from Usage Tracker',
    timestamp: new Date().toISOString(),
    details: { test: true },
  };

  const webhookType = (webhook.type || 'generic') as WebhookType;
  const formatted = formatPayload(webhookType, payload);
  return sendRequest(webhook.url, formatted.body, decryptSecret(webhook.secret));
}

/**
 * Re-enable a disabled webhook (manual or auto-recovery).
 */
export async function reEnableWebhook(webhookId: string): Promise<void> {
  await query(
    'UPDATE webhooks SET enabled = true, consecutive_failures = 0, recovery_attempts = 0, disabled_at = NULL WHERE id = $1',
    [webhookId]
  );
}

/**
 * Record a failed recovery attempt — increments recovery_attempts and resets backoff clock.
 */
export async function recordRecoveryFailure(webhookId: string): Promise<void> {
  await query(
    'UPDATE webhooks SET recovery_attempts = recovery_attempts + 1, disabled_at = NOW() WHERE id = $1',
    [webhookId]
  );
}

/**
 * Send a lightweight probe request to test if a webhook URL is reachable.
 * Reuses sendRequest() which already handles SSRF protection and timeouts.
 */
export async function probeWebhook(url: string, secret: string | null): Promise<boolean> {
  const payload = JSON.stringify({
    event: 'recovery:probe',
    message: 'Automated recovery probe from Usage Tracker',
    timestamp: new Date().toISOString(),
  });
  return sendRequest(url, payload, secret);
}
