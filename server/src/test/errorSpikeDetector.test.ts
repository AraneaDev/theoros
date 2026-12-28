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
import { startErrorSpikeDetector, stopErrorSpikeDetector } from '../services/errorSpikeDetector.js';
import * as serviceHealth from '../services/serviceHealth.js';

const mockQuery = query as ReturnType<typeof vi.fn>;
const mockDispatch = dispatchWebhook as ReturnType<typeof vi.fn>;

describe('Error Spike Detector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    stopErrorSpikeDetector();
  });

  afterEach(() => {
    stopErrorSpikeDetector();
    vi.useRealTimers();
  });

  it('starts and stops without errors', () => {
    startErrorSpikeDetector();
    stopErrorSpikeDetector();
  });

  it('does not dispatch webhook when error count is below threshold', async () => {
    // checkErrorSpikes query returns no rows (no projects above threshold)
    mockQuery.mockResolvedValueOnce({ rows: [] });

    startErrorSpikeDetector();
    // Advance past startup delay (30s)
    await vi.advanceTimersByTimeAsync(30_000);

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(serviceHealth.report).toHaveBeenCalledWith('errorSpikeDetector');
  });

  it('dispatches webhook when error spike is detected', async () => {
    // First call: error spike query returns a project with errors
    mockQuery.mockResolvedValueOnce({
      rows: [{ project_id: 'proj-1', error_count: '25' }],
    });
    // Second call: lookup project name
    mockQuery.mockResolvedValueOnce({
      rows: [{ name: 'Test Project' }],
    });

    startErrorSpikeDetector();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(mockDispatch).toHaveBeenCalledWith(
      'proj-1',
      'error:spike',
      expect.stringContaining('25 errors'),
      expect.objectContaining({ errorCount: 25 }),
    );
  });

  it('can start, stop, and restart without errors', () => {
    startErrorSpikeDetector();
    stopErrorSpikeDetector();
    startErrorSpikeDetector();
    stopErrorSpikeDetector();
  });

  it('reports error to serviceHealth on failure', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB connection failed'));

    startErrorSpikeDetector();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(serviceHealth.reportError).toHaveBeenCalledWith(
      'errorSpikeDetector',
      expect.any(Error),
    );
  });
});
