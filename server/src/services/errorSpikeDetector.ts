/**
 * Error Spike Detector — background periodic checker.
 *
 * Runs every 5 minutes, counts error events per project in the last
 * 5 minutes, and fires `error:spike` webhook when the count exceeds
 * a threshold. Uses a 30-minute cooldown per project to prevent spam.
 */
import { query } from '../db.js';
import { dispatchWebhook } from './webhookDispatcher.js';
import { getRedis } from '../redis.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';
import { getSetting } from '../settings.js';

const log = createServiceLogger('error-spike');

const CHECK_INTERVAL_MS = 5 * 60 * 1000;   // 5 minutes
const STARTUP_DELAY_MS = 30 * 1000;         // 30s after startup (let ingest settle)
const DEFAULT_WINDOW_MINUTES = 5;            // Look at errors in last 5 minutes
const DEFAULT_SPIKE_THRESHOLD = 10;          // Minimum errors to trigger spike
const COOLDOWN_MS = 30 * 60 * 1000;         // 30 minute cooldown per project

function getWindowMinutes(): number {
  try {
    return getSetting<number>('error_spike_window_minutes');
  } catch {
    return DEFAULT_WINDOW_MINUTES;
  }
}

function getSpikeThreshold(): number {
  try {
    return getSetting<number>('error_spike_threshold');
  } catch {
    return DEFAULT_SPIKE_THRESHOLD;
  }
}

const REDIS_COOLDOWN_KEY = 'error-spike:cooldowns';

// In-memory cooldown fallback (project_id → last alert timestamp)
const cooldownMap = new Map<string, number>();

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

// ---------------------------------------------------------------------------
// Cooldown helpers (Redis with in-memory fallback)
// ---------------------------------------------------------------------------

async function isOnCooldown(projectId: string): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.hget(REDIS_COOLDOWN_KEY, projectId);
      if (raw && Date.now() - Number(raw) < COOLDOWN_MS) return true;
      return false;
    } catch {
      // Fallback to in-memory
    }
  }
  const last = cooldownMap.get(projectId);
  return !!last && Date.now() - last < COOLDOWN_MS;
}

async function setCooldown(projectId: string): Promise<void> {
  const now = Date.now();
  const redis = getRedis();
  if (redis) {
    try {
      await redis.hset(REDIS_COOLDOWN_KEY, projectId, String(now));
      return;
    } catch {
      // Fallback to in-memory
    }
  }
  cooldownMap.set(projectId, now);
}

// ---------------------------------------------------------------------------
// Core check
// ---------------------------------------------------------------------------

async function checkErrorSpikes(): Promise<void> {
  try {
    const windowMinutes = getWindowMinutes();
    const spikeThreshold = getSpikeThreshold();

    const result = await query(`
      SELECT project_id, COUNT(*) AS error_count
      FROM events
      WHERE event_type = 'error'
        AND created_at > NOW() - INTERVAL '1 minute' * $1
      GROUP BY project_id
      HAVING COUNT(*) >= $2
    `, [windowMinutes, spikeThreshold]);

    for (const row of result.rows) {
      const projectId: string = row.project_id;
      const errorCount: number = Number(row.error_count);

      if (await isOnCooldown(projectId)) continue;

      // Look up project name
      const projectResult = await query(
        'SELECT name FROM projects WHERE id = $1',
        [projectId]
      );
      const projectName = projectResult.rows[0]?.name ?? 'Unknown';

      log.info({ projectId, projectName, errorCount }, 'Error spike detected');

      await setCooldown(projectId);

      dispatchWebhook(
        projectId,
        'error:spike',
        `${errorCount} errors in the last ${windowMinutes} minutes`,
        { errorCount, windowMinutes, threshold: spikeThreshold }
      ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
    }
    serviceHealth.report('errorSpikeDetector');
  } catch (error) {
    serviceHealth.reportError('errorSpikeDetector', error);
    log.error({ err: error }, 'Error spike check failed');
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Start the periodic error spike detection background checker. */
export function startErrorSpikeDetector(): void {
  startupTimeoutId = setTimeout(() => {
    void checkErrorSpikes();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  intervalId = setInterval(() => void checkErrorSpikes(), CHECK_INTERVAL_MS);

  log.info({}, 'Detector started (runs every 5m, first run in 30s)');
}

/** Stop the error spike detection background checker and cancel pending timers. */
export function stopErrorSpikeDetector(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
