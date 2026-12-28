/**
 * Webhook Recovery Service
 *
 * Background service that periodically probes disabled webhooks to see if
 * they've become reachable again. Uses exponential backoff:
 *   attempt 0 → 1h, 1 → 4h, 2 → 24h, 3+ → 24h
 *
 * On success: re-enables the webhook (resets failures, clears disabled_at).
 * On failure: increments recovery_attempts and resets backoff clock.
 */
import { query } from '../db.js';
import { probeWebhook, reEnableWebhook, recordRecoveryFailure } from './webhookDispatcher.js';
import { decrypt, isEncrypted } from '../crypto.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('webhook-recovery');

const RECOVERY_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

/** Backoff schedule in hours indexed by recovery_attempts */
const BACKOFF_HOURS = [1, 4, 24];

interface DisabledWebhook {
  id: string;
  url: string;
  secret: string | null;
  disabled_at: string;
  recovery_attempts: number;
}

let recoveryTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Get the backoff delay in milliseconds for a given attempt count.
 */
export function getBackoffMs(attempts: number): number {
  const hours = attempts < BACKOFF_HOURS.length
    ? BACKOFF_HOURS[attempts]!
    : BACKOFF_HOURS.at(-1)!;
  return hours * 60 * 60 * 1000;
}

/**
 * Compute the next probe time for a webhook based on its disabled_at and attempt count.
 */
export function getNextProbeTime(disabledAt: string | Date, attempts: number): Date {
  const base = new Date(disabledAt).getTime();
  return new Date(base + getBackoffMs(attempts));
}

/**
 * Run one recovery cycle: query all disabled webhooks, probe those that
 * are past their backoff window, and re-enable or record failure.
 */
export async function runRecoveryCycle(): Promise<void> {
  try {
    const result = await query(
      'SELECT id, url, secret, disabled_at, recovery_attempts FROM webhooks WHERE enabled = false AND disabled_at IS NOT NULL'
    );

    const webhooks: DisabledWebhook[] = result.rows;
    if (webhooks.length === 0) {
      serviceHealth.report('webhookRecovery');
      return;
    }

    const now = Date.now();

    for (const webhook of webhooks) {
      const nextProbe = getNextProbeTime(webhook.disabled_at, webhook.recovery_attempts);
      if (now < nextProbe.getTime()) continue;

      try {
        const plainSecret = webhook.secret && isEncrypted(webhook.secret)
          ? (() => { try { return decrypt(webhook.secret!); } catch { return null; } })()
          : webhook.secret;
        const success = await probeWebhook(webhook.url, plainSecret);
        if (success) {
          await reEnableWebhook(webhook.id);
          log.info({ webhookId: webhook.id }, 'Webhook re-enabled after successful probe');
        } else {
          await recordRecoveryFailure(webhook.id);
          log.info({ webhookId: webhook.id, attempt: webhook.recovery_attempts + 1 }, 'Webhook probe failed');
        }
      } catch (error) {
        log.error({ webhookId: webhook.id, err: error }, 'Error probing webhook');
      }
    }
    serviceHealth.report('webhookRecovery');
  } catch (error) {
    serviceHealth.reportError('webhookRecovery', error);
    log.error({ err: error }, 'Recovery cycle failed');
  }
}

/**
 * Start the webhook recovery background service.
 */
export function startWebhookRecovery(): void {
  stopWebhookRecovery();
  recoveryTimer = setInterval(() => {
    void runRecoveryCycle();
  }, RECOVERY_INTERVAL_MS);
  log.info({}, 'Started (interval=15m)');
}

/**
 * Stop the webhook recovery background service.
 */
export function stopWebhookRecovery(): void {
  if (recoveryTimer) {
    clearInterval(recoveryTimer);
    recoveryTimer = null;
  }
}
