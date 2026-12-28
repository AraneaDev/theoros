/**
 * Anomaly Detector — background periodic checker.
 *
 * Runs every 15 minutes, compares current metrics against a 7-day
 * same-hour baseline. Fires webhook alerts when metrics deviate
 * beyond configured thresholds.
 *
 * Supported metrics: traffic, conversion, performance, error
 */
import { query } from '../db.js';
import { dispatchWebhook } from './webhookDispatcher.js';
import { getRedis } from '../redis.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('anomaly');

const CHECK_INTERVAL_MS = 15 * 60 * 1000;  // 15 minutes
const STARTUP_DELAY_MS = 60 * 1000;         // 60s after startup

const REDIS_COOLDOWN_KEY = 'anomaly:cooldowns';
const cooldownMap = new Map<string, number>();

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

// ---------------------------------------------------------------------------
// Cooldown helpers (Redis with in-memory fallback)
// ---------------------------------------------------------------------------

async function isOnCooldown(key: string, cooldownMs: number): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.hget(REDIS_COOLDOWN_KEY, key);
      if (raw && Date.now() - Number(raw) < cooldownMs) return true;
      return false;
    } catch {
      // Fallback to in-memory
    }
  }
  const last = cooldownMap.get(key);
  return !!last && Date.now() - last < cooldownMs;
}

async function setCooldown(key: string): Promise<void> {
  const now = Date.now();
  const redis = getRedis();
  if (redis) {
    try {
      await redis.hset(REDIS_COOLDOWN_KEY, key, String(now));
      return;
    } catch {
      // Fallback to in-memory
    }
  }
  cooldownMap.set(key, now);
}

// ---------------------------------------------------------------------------
// Core check
// ---------------------------------------------------------------------------

interface AnomalyConfig {
  project_id: string;
  project_name: string;
  metric: string;
  enabled: boolean;
  threshold_pct: number;
  cooldown_minutes: number;
}

async function checkAnomalies(): Promise<void> {
  try {
    const configResult = await query(
      `SELECT ac.*, p.name as project_name
       FROM anomaly_config ac
       JOIN projects p ON ac.project_id = p.id
       WHERE ac.enabled = true`
    );

    if (configResult.rows.length === 0) {
      serviceHealth.report('anomalyDetector');
      return;
    }

    // Group configs by project_id
    const byProject = new Map<string, AnomalyConfig[]>();
    for (const row of configResult.rows as AnomalyConfig[]) {
      const existing = byProject.get(row.project_id) ?? [];
      existing.push(row);
      byProject.set(row.project_id, existing);
    }

    for (const [projectId, configs] of byProject) {
      for (const config of configs) {
        try {
          await checkMetric(projectId, config);
        } catch (error) {
          log.error({ err: error, projectId, metric: config.metric }, 'Metric check failed');
        }
      }
    }
    serviceHealth.report('anomalyDetector');
  } catch (error) {
    serviceHealth.reportError('anomalyDetector', error);
    log.error({ err: error }, 'Anomaly check failed');
  }
}

async function checkMetric(projectId: string, config: AnomalyConfig): Promise<void> {
  const cooldownKey = `${projectId}:${config.metric}`;
  const cooldownMs = config.cooldown_minutes * 60 * 1000;

  if (await isOnCooldown(cooldownKey, cooldownMs)) return;

  switch (config.metric) {
    case 'traffic': {
      await checkTraffic(projectId, config, cooldownKey);
      break;
    }
    case 'performance': {
      await checkPerformance(projectId, config, cooldownKey);
      break;
    }
    case 'conversion': {
      await checkConversion(projectId, config, cooldownKey);
      break;
    }
    case 'error': {
      await checkError(projectId, config, cooldownKey);
      break;
    }
    default: {
      log.warn({ metric: config.metric }, 'Unknown anomaly metric');
    }
  }
}

async function checkTraffic(projectId: string, config: AnomalyConfig, cooldownKey: string): Promise<void> {
  const baselineResult = await query(
    `SELECT ROUND(AVG(cnt)) as baseline FROM (
       SELECT COUNT(*) as cnt FROM events
       WHERE project_id = $1
         AND created_at > NOW() - INTERVAL '7 days'
         AND EXTRACT(HOUR FROM created_at) = EXTRACT(HOUR FROM NOW())
       GROUP BY date_trunc('day', created_at)
     ) sub`,
    [projectId]
  );

  const baseline = Number(baselineResult.rows[0]?.baseline ?? 0);
  if (baseline < 10) return; // Minimum baseline

  const currentResult = await query(
    `SELECT COUNT(*) as current FROM events
     WHERE project_id = $1
       AND created_at > date_trunc('hour', NOW())`,
    [projectId]
  );

  const current = Number(currentResult.rows[0]?.current ?? 0);
  const threshold = baseline * (1 - config.threshold_pct / 100);

  if (current < threshold) {
    log.info({ projectId, projectName: config.project_name, metric: 'traffic', baseline, current, threshold_pct: config.threshold_pct }, 'Traffic anomaly detected');
    await setCooldown(cooldownKey);

    dispatchWebhook(
      projectId,
      'anomaly:traffic',
      `Traffic drop detected: ${current} events this hour vs ${baseline} avg baseline (threshold ${config.threshold_pct}%)`,
      { baseline, current, threshold_pct: config.threshold_pct }
    ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
    return;
  }

  // Spike detection: traffic significantly above baseline
  const spikeCooldownKey = `${projectId}:traffic:spike`;
  const spikeCooldownMs = config.cooldown_minutes * 60 * 1000;
  if (await isOnCooldown(spikeCooldownKey, spikeCooldownMs)) return;

  const spikeThreshold = baseline * (1 + config.threshold_pct / 100);
  if (current > spikeThreshold) {
    log.info({ projectId, projectName: config.project_name, metric: 'traffic_spike', baseline, current, threshold_pct: config.threshold_pct }, 'Traffic spike detected');
    await setCooldown(spikeCooldownKey);

    dispatchWebhook(
      projectId,
      'anomaly:traffic_spike',
      `Traffic spike detected: ${current} events this hour vs ${baseline} avg baseline (threshold ${config.threshold_pct}%)`,
      { baseline, current, threshold_pct: config.threshold_pct }
    ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
  }
}

async function checkPerformance(projectId: string, config: AnomalyConfig, cooldownKey: string): Promise<void> {
  // Check multiple CWV metrics: loadTime, LCP, CLS
  const cwvMetrics = [
    { key: 'loadTime', label: 'load time', unit: 'ms', higherIsBad: true },
    { key: 'lcp', label: 'LCP', unit: 'ms', higherIsBad: true },
    { key: 'cls', label: 'CLS', unit: '', higherIsBad: true },
  ];

  for (const metric of cwvMetrics) {
    const metricCooldownKey = `${cooldownKey}:${metric.key}`;
    const cooldownMs = config.cooldown_minutes * 60 * 1000;
    if (await isOnCooldown(metricCooldownKey, cooldownMs)) continue;

    const numericFilter = metric.key === 'cls'
      ? `AND payload->>'${metric.key}' ~ '^\\d+(\\.\\d+)?$'`
      : `AND payload->>'${metric.key}' IS NOT NULL AND payload->>'${metric.key}' ~ '^\\d+(\\.\\d+)?$'`;

    const baselineResult = await query(
      `SELECT ROUND(AVG(avg_val)::numeric, 3) as baseline FROM (
         SELECT AVG((payload->>'${metric.key}')::numeric) as avg_val FROM events
         WHERE project_id = $1
           AND event_type = 'performance'
           ${numericFilter}
           AND created_at > NOW() - INTERVAL '7 days'
           AND created_at <= NOW() - INTERVAL '1 day'
         GROUP BY date_trunc('day', created_at)
       ) sub`,
      [projectId]
    );

    const baseline = Number(baselineResult.rows[0]?.baseline ?? 0);
    if (baseline <= 0) continue;

    const currentResult = await query(
      `SELECT ROUND(AVG((payload->>'${metric.key}')::numeric)::numeric, 3) as current FROM events
       WHERE project_id = $1
         AND event_type = 'performance'
         ${numericFilter}
         AND created_at > CURRENT_DATE`,
      [projectId]
    );

    const current = Number(currentResult.rows[0]?.current ?? 0);
    if (current <= 0) continue;

    const threshold = baseline * (1 + config.threshold_pct / 100);

    if (current > threshold) {
      const pctChange = Math.round(((current - baseline) / baseline) * 100);
      log.info({ projectId, projectName: config.project_name, metric: `performance:${metric.key}`, baseline, current, threshold_pct: config.threshold_pct }, 'Performance anomaly detected');
      await setCooldown(metricCooldownKey);

      dispatchWebhook(
        projectId,
        'anomaly:performance',
        `Performance regression: ${metric.label} is ${metric.key === 'cls' ? current : Math.round(current) + metric.unit} vs ${metric.key === 'cls' ? baseline : Math.round(baseline) + metric.unit} baseline (+${pctChange}%)`,
        { metric: metric.key, baseline: Number(baseline.toFixed(3)), current: Number(current.toFixed(3)), threshold_pct: config.threshold_pct, change_pct: pctChange }
      ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
    }
  }
}

async function checkConversion(projectId: string, config: AnomalyConfig, cooldownKey: string): Promise<void> {
  // Check if project has any funnels
  const funnelCheck = await query(
    `SELECT id FROM funnels WHERE project_id = $1 LIMIT 1`,
    [projectId]
  );
  if (funnelCheck.rows.length === 0) return;

  // Baseline: average daily goal completions over 7 days
  const baselineResult = await query(
    `SELECT ROUND(AVG(cnt)) as baseline FROM (
       SELECT COUNT(*) as cnt FROM goals
       WHERE project_id = $1
         AND completed_at IS NOT NULL
         AND completed_at > NOW() - INTERVAL '7 days'
       GROUP BY date_trunc('day', completed_at)
     ) sub`,
    [projectId]
  );

  const baseline = Number(baselineResult.rows[0]?.baseline ?? 0);
  if (baseline < 1) return;

  // Current: today's goal completions
  const currentResult = await query(
    `SELECT COUNT(*) as current FROM goals
     WHERE project_id = $1
       AND completed_at IS NOT NULL
       AND completed_at > date_trunc('day', NOW())`,
    [projectId]
  );

  const current = Number(currentResult.rows[0]?.current ?? 0);
  const threshold = baseline * (1 - config.threshold_pct / 100);

  if (current < threshold) {
    log.info({ projectId, projectName: config.project_name, metric: 'conversion', baseline, current, threshold_pct: config.threshold_pct }, 'Conversion anomaly detected');
    await setCooldown(cooldownKey);

    dispatchWebhook(
      projectId,
      'anomaly:conversion',
      `Conversion drop detected: ${current} completions today vs ${baseline} avg baseline (threshold ${config.threshold_pct}%)`,
      { baseline, current, threshold_pct: config.threshold_pct }
    ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
  }
}

async function checkError(projectId: string, config: AnomalyConfig, cooldownKey: string): Promise<void> {
  // Baseline: average hourly error count over 7 days at the same hour
  const baselineResult = await query(
    `SELECT ROUND(AVG(cnt)) as baseline FROM (
       SELECT COUNT(*) as cnt FROM events
       WHERE project_id = $1
         AND event_type = 'error'
         AND created_at > NOW() - INTERVAL '7 days'
         AND EXTRACT(HOUR FROM created_at) = EXTRACT(HOUR FROM NOW())
       GROUP BY date_trunc('day', created_at)
     ) sub`,
    [projectId]
  );

  const baseline = Number(baselineResult.rows[0]?.baseline ?? 0);
  if (baseline < 3) return; // Minimum baseline to avoid false positives

  // Current: error count this hour
  const currentResult = await query(
    `SELECT COUNT(*) as current FROM events
     WHERE project_id = $1
       AND event_type = 'error'
       AND created_at > date_trunc('hour', NOW())`,
    [projectId]
  );

  const current = Number(currentResult.rows[0]?.current ?? 0);

  // Spike detection: errors significantly above baseline
  const spikeThreshold = baseline * (1 + config.threshold_pct / 100);
  if (current > spikeThreshold) {
    const pctChange = Math.round(((current - baseline) / baseline) * 100);
    log.info({ projectId, projectName: config.project_name, metric: 'error', baseline, current, threshold_pct: config.threshold_pct }, 'Error anomaly detected');
    await setCooldown(cooldownKey);

    dispatchWebhook(
      projectId,
      'anomaly:error',
      `Error spike detected: ${current} errors this hour vs ${baseline} avg baseline (+${pctChange}%, threshold ${config.threshold_pct}%)`,
      { baseline, current, threshold_pct: config.threshold_pct, change_pct: pctChange }
    ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Start the periodic anomaly detection background checker. */
export function startAnomalyDetector(): void {
  startupTimeoutId = setTimeout(() => {
    void checkAnomalies();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  intervalId = setInterval(() => void checkAnomalies(), CHECK_INTERVAL_MS);

  log.info({}, 'Detector started (runs every 15m, first run in 60s)');
}

/** Stop the anomaly detection background checker and cancel pending timers. */
export function stopAnomalyDetector(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
