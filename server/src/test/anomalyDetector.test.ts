import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {},
}));

// Mock webhookDispatcher
vi.mock('../services/webhookDispatcher.js', () => ({
  dispatchWebhook: vi.fn().mockResolvedValue(undefined),
}));

// Mock Redis (no Redis available)
vi.mock('../redis.js', () => ({
  getRedis: vi.fn().mockReturnValue(null),
}));

// Mock logger
vi.mock('../utils/logger.js', () => ({
  createServiceLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock serviceHealth
vi.mock('../services/serviceHealth.js', () => ({
  report: vi.fn(),
  reportError: vi.fn(),
}));

import { query } from '../db.js';
import { dispatchWebhook } from '../services/webhookDispatcher.js';
import { startAnomalyDetector, stopAnomalyDetector } from '../services/anomalyDetector.js';
import * as serviceHealth from '../services/serviceHealth.js';

const mockQuery = query as ReturnType<typeof vi.fn>;
const mockDispatch = dispatchWebhook as ReturnType<typeof vi.fn>;

describe('Anomaly Detector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    stopAnomalyDetector();
  });

  afterEach(() => {
    stopAnomalyDetector();
    vi.useRealTimers();
  });

  it('starts and stops without errors', () => {
    startAnomalyDetector();
    stopAnomalyDetector();
  });

  it('does nothing when no anomaly configs exist', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    startAnomalyDetector();
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.advanceTimersByTimeAsync(1);

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(serviceHealth.report).toHaveBeenCalledWith('anomalyDetector');
  });

  it('detects traffic drop anomaly', async () => {
    // Config query
    mockQuery.mockResolvedValueOnce({
      rows: [{
        project_id: 'proj-1',
        project_name: 'Test',
        metric: 'traffic',
        enabled: true,
        threshold_pct: 50,
        cooldown_minutes: 60,
      }],
    });
    // Baseline query: avg 100 events per hour
    mockQuery.mockResolvedValueOnce({ rows: [{ baseline: '100' }] });
    // Current query: only 20 events (80% drop)
    mockQuery.mockResolvedValueOnce({ rows: [{ current: '20' }] });

    startAnomalyDetector();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(mockDispatch).toHaveBeenCalledWith(
      'proj-1',
      'anomaly:traffic',
      expect.stringContaining('Traffic drop'),
      expect.objectContaining({ baseline: 100, current: 20 }),
    );
  });

  it('does not fire when traffic is within threshold', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        project_id: 'proj-1',
        project_name: 'Test',
        metric: 'traffic',
        enabled: true,
        threshold_pct: 50,
        cooldown_minutes: 60,
      }],
    });
    // Baseline: 100
    mockQuery.mockResolvedValueOnce({ rows: [{ baseline: '100' }] });
    // Current: 80 (within 50% threshold)
    mockQuery.mockResolvedValueOnce({ rows: [{ current: '80' }] });

    startAnomalyDetector();
    await vi.advanceTimersByTimeAsync(60_000);

    // No drop alert (80 > 50 threshold)
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.anything(),
      'anomaly:traffic',
      expect.anything(),
      expect.anything(),
    );
  });

  it('skips metrics with too small baseline', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        project_id: 'proj-1',
        project_name: 'Test',
        metric: 'traffic',
        enabled: true,
        threshold_pct: 50,
        cooldown_minutes: 60,
      }],
    });
    // Baseline: 5 (below minimum of 10)
    mockQuery.mockResolvedValueOnce({ rows: [{ baseline: '5' }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ current: '0' }] });

    startAnomalyDetector();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('handles DB errors gracefully without crashing', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB error'));

    // Should not throw even when DB fails
    startAnomalyDetector();
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.advanceTimersByTimeAsync(1);

    // Detector should still be running (no uncaught exception)
    stopAnomalyDetector();
  });
});
