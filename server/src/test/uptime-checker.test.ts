import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---- Mocks (must be declared before imports) ----
// vi.mock factories are hoisted, so we cannot reference top-level `const`
// variables inside them. Use vi.hoisted() to create shared references.

const mocks = vi.hoisted(() => ({
  queryMock: vi.fn(),
  broadcastMock: vi.fn(),
  dispatchWebhookMock: vi.fn().mockResolvedValue(undefined),
  getRedismock: vi.fn().mockReturnValue(null),
  reportMock: vi.fn(),
  reportErrorMock: vi.fn(),
}));

vi.mock('../db.js', () => ({
  query: (...args: unknown[]) => mocks.queryMock(...args),
  default: {},
}));

vi.mock('../websocket/manager.js', () => ({
  wsManager: { broadcast: (...args: unknown[]) => mocks.broadcastMock(...args) },
}));

vi.mock('../services/webhookDispatcher.js', () => ({
  dispatchWebhook: (...args: unknown[]) => mocks.dispatchWebhookMock(...args),
}));

vi.mock('../redis.js', () => ({
  getRedis: () => mocks.getRedismock(),
}));

vi.mock('../utils/logger.js', () => ({
  createServiceLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock('../services/serviceHealth.js', () => ({
  report: (...args: unknown[]) => mocks.reportMock(...args),
  reportError: (...args: unknown[]) => mocks.reportErrorMock(...args),
}));

// ---- Imports (after mocks) ----

import {
  startUptimeChecker,
  stopUptimeChecker,
  getProjectHealth,
  getAllProjectHealth,
  onProjectEvent,
} from '../services/uptimeChecker.js';

describe('uptimeChecker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    stopUptimeChecker();
    vi.useRealTimers();
  });

  // ---------------------------------------------------------------------------
  // getProjectHealth / getAllProjectHealth (no Redis -> in-memory fallback)
  // ---------------------------------------------------------------------------

  it('getProjectHealth returns default inactive when no data', async () => {
    const health = await getProjectHealth('proj-1');
    expect(health).toEqual({
      status: 'inactive',
      lastEventAt: null,
      silentForMinutes: 0,
    });
  });

  it('getAllProjectHealth returns empty map initially', async () => {
    const map = await getAllProjectHealth();
    expect(map.size).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // onProjectEvent
  // ---------------------------------------------------------------------------

  it('onProjectEvent marks project as active and broadcasts', async () => {
    onProjectEvent('proj-1');
    // The internal async IIFE needs to resolve
    await vi.advanceTimersByTimeAsync(0);

    const health = await getProjectHealth('proj-1');
    expect(health.status).toBe('active');
    expect(health.lastEventAt).toBeTruthy();

    // First call - no previous status - broadcasts
    expect(mocks.broadcastMock).toHaveBeenCalledWith(
      'proj-1',
      expect.objectContaining({ type: 'uptime:status', projectId: 'proj-1' })
    );
  });

  it('onProjectEvent does not broadcast when status unchanged', async () => {
    // First event sets status to active
    onProjectEvent('proj-2');
    await vi.advanceTimersByTimeAsync(0);
    mocks.broadcastMock.mockClear();

    // Second event - still active, no broadcast
    onProjectEvent('proj-2');
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.broadcastMock).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // startUptimeChecker / stopUptimeChecker
  // ---------------------------------------------------------------------------

  it('startUptimeChecker schedules an initial check after 10s and then every 5m', async () => {
    mocks.queryMock.mockResolvedValue({ rows: [] });

    startUptimeChecker();

    // Before 10s: no query yet
    expect(mocks.queryMock).not.toHaveBeenCalled();

    // After 10s: initial check fires
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mocks.queryMock).toHaveBeenCalledTimes(1);

    // After another 5m: interval fires
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(mocks.queryMock).toHaveBeenCalledTimes(2);
  });

  it('stopUptimeChecker clears timers', async () => {
    mocks.queryMock.mockResolvedValue({ rows: [] });

    startUptimeChecker();
    stopUptimeChecker();

    // Advance past all timers - no queries should fire
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(mocks.queryMock).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // checkAllProjects (triggered via timer)
  // ---------------------------------------------------------------------------

  it('detects active project and stores health', async () => {
    const recentTime = new Date(Date.now() - 60_000); // 1 min ago

    mocks.queryMock.mockResolvedValue({
      rows: [{
        id: 'proj-a',
        silence_threshold_minutes: 360,
        last_event_at: recentTime.toISOString(),
      }],
    });

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    const health = await getProjectHealth('proj-a');
    expect(health.status).toBe('active');
    expect(mocks.reportMock).toHaveBeenCalledWith('uptimeChecker');
  });

  it('detects silent project and dispatches webhook', async () => {
    // Use onProjectEvent to set the initial "active" state
    onProjectEvent('proj-b');
    await vi.advanceTimersByTimeAsync(0);

    const firstHealth = await getProjectHealth('proj-b');
    expect(firstHealth.status).toBe('active');

    // Advance time by 7 hours so the stored lastEventAt becomes old
    // This makes Date.now() 7h ahead of the stored lastEventAt
    // Use a single large jump; no checker is running yet.
    vi.advanceTimersByTime(7 * 60 * 60_000);

    // Now start the checker; the DB returns no recent events.
    // The stored lastEventAt (7h old) will be used by computeStatus.
    mocks.queryMock.mockResolvedValueOnce({
      rows: [{
        id: 'proj-b',
        silence_threshold_minutes: 360,
        last_event_at: null, // no events in DB 48h window
      }],
    });

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    const health = await getProjectHealth('proj-b');
    expect(health.status).toBe('silent');

    // Should have dispatched a webhook for the status transition
    expect(mocks.dispatchWebhookMock).toHaveBeenCalledWith(
      'proj-b',
      'uptime:silent',
      expect.stringContaining('No events received'),
      expect.objectContaining({ status: 'silent', previousStatus: 'active' })
    );

    // Should have broadcast status change
    expect(mocks.broadcastMock).toHaveBeenCalledWith(
      'proj-b',
      expect.objectContaining({ type: 'uptime:status' })
    );
  });

  it('detects inactive project (no events)', async () => {
    mocks.queryMock.mockResolvedValue({
      rows: [{
        id: 'proj-c',
        silence_threshold_minutes: 360,
        last_event_at: null,
      }],
    });

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    const health = await getProjectHealth('proj-c');
    expect(health.status).toBe('inactive');
    expect(health.lastEventAt).toBeNull();
  });

  it('handles query errors gracefully and reports error to serviceHealth', async () => {
    mocks.queryMock.mockRejectedValue(new Error('DB connection failed'));

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(mocks.reportErrorMock).toHaveBeenCalledWith('uptimeChecker', expect.any(Error));
  });

  it('uses default threshold of 360 when not set', async () => {
    const recentTime = new Date(Date.now() - 60_000);

    mocks.queryMock.mockResolvedValue({
      rows: [{
        id: 'proj-d',
        silence_threshold_minutes: null, // not set
        last_event_at: recentTime.toISOString(),
      }],
    });

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    const health = await getProjectHealth('proj-d');
    expect(health.thresholdMinutes).toBe(360);
  });

  // ---------------------------------------------------------------------------
  // Redis fallback
  // ---------------------------------------------------------------------------

  it('uses Redis when available for health storage', async () => {
    const hgetMock = vi.fn().mockResolvedValue(null);
    const hsetMock = vi.fn().mockResolvedValue('OK');
    const hgetallMock = vi.fn().mockResolvedValue({});

    mocks.getRedismock.mockReturnValue({
      hget: hgetMock,
      hset: hsetMock,
      hgetall: hgetallMock,
    });

    const recentTime = new Date(Date.now() - 60_000);

    mocks.queryMock.mockResolvedValue({
      rows: [{
        id: 'proj-redis',
        silence_threshold_minutes: 360,
        last_event_at: recentTime.toISOString(),
      }],
    });

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    // Should have attempted to read and write to Redis
    expect(hgetMock).toHaveBeenCalledWith('uptime:health', 'proj-redis');
    expect(hsetMock).toHaveBeenCalledWith(
      'uptime:health',
      'proj-redis',
      expect.any(String)
    );

    // Reset Redis for other tests
    mocks.getRedismock.mockReturnValue(null);
  });

  it('falls back to in-memory when Redis read fails', async () => {
    const hgetMock = vi.fn().mockRejectedValue(new Error('Redis down'));
    const hsetMock = vi.fn().mockRejectedValue(new Error('Redis down'));

    mocks.getRedismock.mockReturnValue({
      hget: hgetMock,
      hset: hsetMock,
    });

    const recentTime = new Date(Date.now() - 60_000);

    mocks.queryMock.mockResolvedValue({
      rows: [{
        id: 'proj-fallback',
        silence_threshold_minutes: 360,
        last_event_at: recentTime.toISOString(),
      }],
    });

    startUptimeChecker();
    await vi.advanceTimersByTimeAsync(10_000);

    // Should still have stored health in-memory
    // Reset to no Redis so getProjectHealth uses in-memory
    mocks.getRedismock.mockReturnValue(null);
    const health = await getProjectHealth('proj-fallback');
    expect(health.status).toBe('active');

    mocks.getRedismock.mockReturnValue(null);
  });
});
