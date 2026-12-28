/**
 * Lightweight health monitoring for background services.
 *
 * Each service calls `report(name)` after successful periodic work
 * and `reportError(name, err)` on failure. The /health endpoint
 * uses `getAll()` to surface stale or failing services.
 */

interface ServiceState {
  lastRunAt: number;
  errorCount: number;
  lastError?: string | undefined;
  expectedIntervalMs: number;
}

const services = new Map<string, ServiceState>();

/**
 * Register a service with its expected run interval.
 * Call this once at startup for each background service.
 */
export function register(name: string, expectedIntervalMs: number): void {
  services.set(name, {
    lastRunAt: Date.now(),
    errorCount: 0,
    expectedIntervalMs,
  });
}

/**
 * Report a successful run. Call at the end of each service's periodic work.
 */
export function report(name: string): void {
  const svc = services.get(name);
  if (svc) {
    svc.lastRunAt = Date.now();
    svc.errorCount = 0;
    svc.lastError = undefined;
  }
}

/**
 * Report a failed run.
 */
export function reportError(name: string, err: unknown): void {
  const svc = services.get(name);
  if (svc) {
    svc.errorCount++;
    svc.lastError = err instanceof Error ? err.message : String(err);
  }
}

export interface ServiceHealthStatus {
  name: string;
  status: 'healthy' | 'stale' | 'failing';
  lastRunAt: string;
  lastRunAgoMs: number;
  errorCount: number;
  lastError?: string | undefined;
}

/**
 * Returns health status for all registered services.
 * A service is "stale" if it hasn't reported in 2x its expected interval.
 */
export function getAll(): ServiceHealthStatus[] {
  const now = Date.now();
  const result: ServiceHealthStatus[] = [];

  for (const [name, svc] of services) {
    const agoMs = now - svc.lastRunAt;
    const staleThreshold = svc.expectedIntervalMs * 2;
    let status: 'healthy' | 'stale' | 'failing' = 'healthy';
    if (svc.errorCount >= 3) status = 'failing';
    else if (agoMs > staleThreshold) status = 'stale';

    result.push({
      name,
      status,
      lastRunAt: new Date(svc.lastRunAt).toISOString(),
      lastRunAgoMs: agoMs,
      errorCount: svc.errorCount,
      lastError: svc.lastError,
    });
  }

  return result;
}

/**
 * Returns true if all services are healthy.
 */
export function allHealthy(): boolean {
  return getAll().every(s => s.status === 'healthy');
}
