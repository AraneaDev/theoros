import { describe, it, expect, beforeEach } from 'vitest';
import { register, report, reportError, getAll, allHealthy } from '../services/serviceHealth.js';

// Each test uses a unique service name to avoid cross-test interference
// since the module uses a global Map.

let counter = 0;
function uniqueName(prefix: string): string {
  return `${prefix}-${++counter}-${Date.now()}`;
}

describe('serviceHealth', () => {
  beforeEach(() => {
    counter = 0;
  });

  it('register + report → status is healthy', () => {
    const name = uniqueName('healthy');
    register(name, 60_000);
    report(name);

    const all = getAll();
    const svc = all.find(s => s.name === name);
    expect(svc).toBeDefined();
    expect(svc!.status).toBe('healthy');
    expect(svc!.errorCount).toBe(0);
    expect(svc!.lastError).toBeUndefined();
  });

  it('register + no report for 2x interval → status is stale', () => {
    const name = uniqueName('stale');
    const interval = 100; // 100ms
    register(name, interval);

    // Manually backdate lastRunAt by manipulating the returned state
    // We need to simulate time passing. Since we can't easily mock Date.now()
    // per-call without vi.useFakeTimers affecting the global Map, we register
    // with a very small interval and check immediately won't be stale,
    // but we can register with interval=0 so that any elapsed time > 0 is stale.
    const name2 = uniqueName('stale-real');
    register(name2, 0); // interval=0 → threshold = 0, any elapsed time > 0 is stale

    // Even a tiny elapsed time makes it stale with interval=0
    const all = getAll();
    const svc = all.find(s => s.name === name2);
    expect(svc).toBeDefined();
    // lastRunAgoMs might be 0 or 1; with threshold 0, agoMs > 0 means stale
    // If agoMs === 0 it would be healthy. Let's use interval=1ms instead
    // and ensure we've waited at least 2ms.

    const name3 = uniqueName('stale-timed');
    // Set interval to 1ms so threshold is 2ms
    register(name3, 1);

    // Busy-wait just a tiny bit to ensure > 2ms elapsed
    const start = Date.now();
    while (Date.now() - start < 5) { /* spin */ }

    const all2 = getAll();
    const svc2 = all2.find(s => s.name === name3);
    expect(svc2).toBeDefined();
    expect(svc2!.status).toBe('stale');
  });

  it('register + 3 reportError calls → status is failing', () => {
    const name = uniqueName('failing');
    register(name, 60_000);

    reportError(name, new Error('err1'));
    reportError(name, new Error('err2'));
    reportError(name, new Error('err3'));

    const all = getAll();
    const svc = all.find(s => s.name === name);
    expect(svc).toBeDefined();
    expect(svc!.status).toBe('failing');
    expect(svc!.errorCount).toBe(3);
  });

  it('reportError stores the error message', () => {
    const name = uniqueName('errmsg');
    register(name, 60_000);

    reportError(name, new Error('something went wrong'));

    const svc = getAll().find(s => s.name === name);
    expect(svc).toBeDefined();
    expect(svc!.lastError).toBe('something went wrong');
  });

  it('reportError handles non-Error values', () => {
    const name = uniqueName('errmsg-str');
    register(name, 60_000);

    reportError(name, 'plain string error');

    const svc = getAll().find(s => s.name === name);
    expect(svc).toBeDefined();
    expect(svc!.lastError).toBe('plain string error');
  });

  it('report resets error count and last error', () => {
    const name = uniqueName('reset');
    register(name, 60_000);

    reportError(name, new Error('fail1'));
    reportError(name, new Error('fail2'));
    expect(getAll().find(s => s.name === name)!.errorCount).toBe(2);

    report(name);

    const svc = getAll().find(s => s.name === name);
    expect(svc!.errorCount).toBe(0);
    expect(svc!.lastError).toBeUndefined();
    expect(svc!.status).toBe('healthy');
  });

  it('allHealthy returns false when any service is failing', () => {
    const healthy = uniqueName('ah-healthy');
    const failing = uniqueName('ah-failing');

    register(healthy, 60_000);
    report(healthy);

    register(failing, 60_000);
    reportError(failing, new Error('e1'));
    reportError(failing, new Error('e2'));
    reportError(failing, new Error('e3'));

    expect(allHealthy()).toBe(false);
  });

  it('allHealthy returns false when any service is stale', () => {
    const healthy = uniqueName('ahs-healthy');
    register(healthy, 60_000);
    report(healthy);

    const stale = uniqueName('ahs-stale');
    register(stale, 1);
    const start = Date.now();
    while (Date.now() - start < 5) { /* spin */ }

    expect(allHealthy()).toBe(false);
  });

  it('getAll returns correct lastRunAgoMs', () => {
    const name = uniqueName('ago');
    register(name, 60_000);

    const before = Date.now();
    const svc = getAll().find(s => s.name === name);
    expect(svc).toBeDefined();
    // lastRunAgoMs should be very small (just registered)
    expect(svc!.lastRunAgoMs).toBeGreaterThanOrEqual(0);
    expect(svc!.lastRunAgoMs).toBeLessThan(1000);
    // lastRunAt should be an ISO string
    expect(new Date(svc!.lastRunAt).getTime()).toBeLessThanOrEqual(before + 1);
  });
});
