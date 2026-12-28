/**
 * Redis client module — connection, health check, and graceful disconnect.
 *
 * All Redis-backed modules import from here. When REDIS_HOST is not set,
 * the client is `null` and callers fall back to in-memory behaviour.
 */
import { Redis } from 'ioredis';
import { createServiceLogger } from './utils/logger.js';

const log = createServiceLogger('redis');

let client: Redis | null = null;

/**
 * Initialise and return the shared Redis client.
 * Safe to call multiple times — returns the existing instance if already connected.
 */
export function initRedis(): Redis | null {
  if (client) return client;

  const host = process.env.REDIS_HOST;
  if (!host) {
    log.info({}, 'REDIS_HOST not set — running without Redis (in-memory fallback)');
    return null;
  }

  const port = Number.parseInt(process.env.REDIS_PORT || '6379', 10);
  const password = process.env.REDIS_PASSWORD || undefined;

  client = new Redis({
    host,
    port,
    password,
    maxRetriesPerRequest: 3,
    retryStrategy(times: number) {
      if (times > 10) return null; // stop retrying after 10 attempts
      return Math.min(times * 200, 5000);
    },
    lazyConnect: true,
  });

  client.on('error', (err: Error) => {
    log.error({ err: err.message }, 'Connection error');
  });

  client.on('connect', () => {
    log.info({ host, port }, 'Connected');
  });

  client.on('close', () => {
    log.info({}, 'Connection closed');
  });

  return client;
}

/** Return the current Redis client (or null if not initialised / disabled). */
export function getRedis(): Redis | null {
  return client;
}

/** Health check — returns true if Redis responds to PING. */
export async function redisHealthCheck(): Promise<boolean> {
  if (!client) return false;
  try {
    const pong = await client.ping();
    return pong === 'PONG';
  } catch {
    return false;
  }
}

/** Redis is optional, so "disabled" is a healthy state. */
export async function redisHealthStatus(): Promise<'connected' | 'unavailable' | 'disabled'> {
  if (!client) return 'disabled';
  return (await redisHealthCheck()) ? 'connected' : 'unavailable';
}

/** Graceful disconnect. */
export async function disconnectRedis(): Promise<void> {
  if (!client) return;
  try {
    await client.quit();
  } catch {
    // Force-close if quit times out
    client.disconnect();
  }
  client = null;
}

/** Reset client reference (for testing). */
export function _resetClient(): void {
  client = null;
}
