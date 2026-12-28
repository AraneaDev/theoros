/**
 * Lightweight Uptime Awareness — background heartbeat checker.
 *
 * Runs every 5 minutes, checks each active project's last event time,
 * and maintains health status (in Redis Hash or in-memory fallback).
 * Broadcasts status transitions via WebSocket.
 *
 * Statuses:
 *   - active:   events received within silence threshold
 *   - silent:   no events within threshold but received events today
 *   - inactive: no events in 24+ hours
 */
import { query } from '../db.js';
import { wsManager } from '../websocket/manager.js';
import { dispatchWebhook } from './webhookDispatcher.js';
import { getRedis } from '../redis.js';
import { createServiceLogger } from '../utils/logger.js';
import * as serviceHealth from './serviceHealth.js';

const log = createServiceLogger('uptime');

/** Possible health states for a project's event stream. */
export type ProjectHealthStatus = 'active' | 'silent' | 'inactive';

/** Health status snapshot for a single project. */
export interface ProjectHealth {
  status: ProjectHealthStatus;
  lastEventAt: string | null;
  silentForMinutes: number;
  thresholdMinutes?: number;
}

const CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const STARTUP_DELAY_MS = 10 * 1000;       // 10 seconds after startup
const REDIS_HEALTH_KEY = 'uptime:health';

// In-memory health state per project (fallback)
const healthMap = new Map<string, ProjectHealth>();

let intervalId: ReturnType<typeof setInterval> | null = null;
let startupTimeoutId: ReturnType<typeof setTimeout> | null = null;

// ---------------------------------------------------------------------------
// Redis helpers
// ---------------------------------------------------------------------------

async function getHealthFromStore(projectId: string): Promise<ProjectHealth | undefined> {
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.hget(REDIS_HEALTH_KEY, projectId);
      if (raw) return JSON.parse(raw) as ProjectHealth;
      return undefined;
    } catch (error) {
      log.warn({ err: error, projectId }, 'Redis health read failed, falling back to in-memory');
    }
  }
  return healthMap.get(projectId);
}

async function setHealthInStore(projectId: string, health: ProjectHealth): Promise<void> {
  const redis = getRedis();
  if (redis) {
    try {
      await redis.hset(REDIS_HEALTH_KEY, projectId, JSON.stringify(health));
      return;
    } catch (error) {
      log.warn({ err: error, projectId }, 'Redis health write failed, falling back to in-memory');
    }
  }
  healthMap.set(projectId, health);
}

async function getAllHealthFromStore(): Promise<Map<string, ProjectHealth>> {
  const redis = getRedis();
  if (redis) {
    try {
      const all = await redis.hgetall(REDIS_HEALTH_KEY);
      const map = new Map<string, ProjectHealth>();
      for (const [k, v] of Object.entries(all)) {
        map.set(k, JSON.parse(v as string) as ProjectHealth);
      }
      return map;
    } catch (error) {
      log.warn({ err: error }, 'Redis health readAll failed, falling back to in-memory');
    }
  }
  return healthMap;
}

// ---------------------------------------------------------------------------
// Core logic
// ---------------------------------------------------------------------------

function computeStatus(
  lastEventAt: Date | null,
  silenceThresholdMinutes: number
): { status: ProjectHealthStatus; silentForMinutes: number } {
  if (!lastEventAt) {
    return { status: 'inactive', silentForMinutes: 0 };
  }

  const now = Date.now();
  const silentForMs = now - lastEventAt.getTime();
  const silentForMinutes = Math.floor(silentForMs / 60000);

  if (silentForMinutes < silenceThresholdMinutes) {
    return { status: 'active', silentForMinutes };
  }

  const INACTIVE_THRESHOLD_MINUTES = 24 * 60;
  if (silentForMinutes >= INACTIVE_THRESHOLD_MINUTES) {
    return { status: 'inactive', silentForMinutes };
  }

  return { status: 'silent', silentForMinutes };
}

async function checkAllProjects(): Promise<void> {
  try {
    const result = await query(`
      SELECT p.id, p.silence_threshold_minutes,
             MAX(e.created_at) AS last_event_at
      FROM projects p
      LEFT JOIN events e ON e.project_id = p.id
        AND e.created_at > NOW() - INTERVAL '48 hours'
      GROUP BY p.id
    `);

    for (const row of result.rows) {
      const projectId: string = row.id;
      const threshold: number = row.silence_threshold_minutes ?? 360;
      const dbLastEvent: Date | null = row.last_event_at ? new Date(row.last_event_at) : null;

      const prev = await getHealthFromStore(projectId);
      let lastEventAt = dbLastEvent;
      if (prev?.lastEventAt) {
        const prevTime = new Date(prev.lastEventAt).getTime();
        if (!lastEventAt || prevTime > lastEventAt.getTime()) {
          lastEventAt = new Date(prev.lastEventAt);
        }
      }

      const { status, silentForMinutes } = computeStatus(lastEventAt, threshold);

      const health: ProjectHealth = {
        status,
        lastEventAt: lastEventAt?.toISOString() ?? null,
        silentForMinutes,
        thresholdMinutes: threshold,
      };

      await setHealthInStore(projectId, health);

      if (prev && prev.status !== status) {
        wsManager.broadcast(projectId, {
          type: 'uptime:status',
          projectId,
          payload: health as unknown as Record<string, unknown>,
          timestamp: new Date().toISOString(),
        });

        if (status === 'silent' || status === 'inactive') {
          const hours = Math.floor(silentForMinutes / 60);
          const mins = silentForMinutes % 60;
          const duration = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
          dispatchWebhook(
            projectId,
            'uptime:silent',
            `No events received for ${duration}`,
            { status, previousStatus: prev.status, silentForMinutes }
          ).catch(error => log.error({ err: error }, 'Webhook dispatch error'));
        }
      }
    }
    serviceHealth.report('uptimeChecker');
  } catch (error) {
    serviceHealth.reportError('uptimeChecker', error);
    log.error({ err: error }, 'Health check failed');
  }
}

/**
 * Update a project's health after event ingestion.
 */
/** Update a project's health status after receiving an event. */
export function onProjectEvent(projectId: string): void {
  const now = new Date();

  // Fire and forget the async store update
  void (async () => {
    const prev = await getHealthFromStore(projectId);
    const threshold = prev?.thresholdMinutes ?? 360;
    const { status, silentForMinutes } = computeStatus(now, threshold);

    const health: ProjectHealth = {
      status,
      lastEventAt: now.toISOString(),
      silentForMinutes,
      thresholdMinutes: threshold,
    };

    await setHealthInStore(projectId, health);

    if (!prev || prev.status !== status) {
      wsManager.broadcast(projectId, {
        type: 'uptime:status',
        projectId,
        payload: health as unknown as Record<string, unknown>,
        timestamp: now.toISOString(),
      });
    }
  })();
}

/** Retrieve the current health status for a single project. */
export async function getProjectHealth(projectId: string): Promise<ProjectHealth> {
  return (await getHealthFromStore(projectId)) ?? {
    status: 'inactive',
    lastEventAt: null,
    silentForMinutes: 0,
  };
}

/** Retrieve the current health status for all projects. */
export async function getAllProjectHealth(): Promise<Map<string, ProjectHealth>> {
  return getAllHealthFromStore();
}

/** Start the periodic uptime heartbeat background checker. */
export function startUptimeChecker(): void {
  startupTimeoutId = setTimeout(() => {
    void checkAllProjects();
    startupTimeoutId = null;
  }, STARTUP_DELAY_MS);

  intervalId = setInterval(() => void checkAllProjects(), CHECK_INTERVAL_MS);

  log.info({}, 'Checker started (runs every 5m, first run in 10s)');
}

/** Stop the uptime heartbeat background checker and cancel pending timers. */
export function stopUptimeChecker(): void {
  if (startupTimeoutId) {
    clearTimeout(startupTimeoutId);
    startupTimeoutId = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
