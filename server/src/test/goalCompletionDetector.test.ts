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
import { startGoalCompletionDetector, stopGoalCompletionDetector } from '../services/goalCompletionDetector.js';
import * as serviceHealth from '../services/serviceHealth.js';

const mockQuery = query as ReturnType<typeof vi.fn>;
const mockDispatch = dispatchWebhook as ReturnType<typeof vi.fn>;

describe('Goal Completion Detector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    stopGoalCompletionDetector();
  });

  afterEach(() => {
    stopGoalCompletionDetector();
    vi.useRealTimers();
  });

  it('starts and stops without errors', () => {
    startGoalCompletionDetector();
    stopGoalCompletionDetector();
  });

  it('does nothing when no goals with targets exist', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    startGoalCompletionDetector();
    await vi.advanceTimersByTimeAsync(45_000);
    // Flush the void async call's microtask queue
    await vi.advanceTimersByTimeAsync(1);

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(serviceHealth.report).toHaveBeenCalledWith('goalCompletionDetector');
  });

  it('marks goal as completed and dispatches webhook when target reached', async () => {
    // Goals query: one goal with target 100
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'goal-1',
        project_id: 'proj-1',
        name: 'Signups',
        goal_type: 'pageview',
        match_pattern: '/signup/complete',
        match_mode: 'exact',
        target: 100,
      }],
    });
    // Count query: 150 conversions (exceeds target)
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '150' }] });
    // Update query (mark completed)
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    startGoalCompletionDetector();
    await vi.advanceTimersByTimeAsync(45_000);

    // Should have called UPDATE to mark completed
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE goals SET completed_at'),
      ['goal-1'],
    );

    expect(mockDispatch).toHaveBeenCalledWith(
      'proj-1',
      'goal:completed',
      expect.stringContaining('Signups'),
      expect.objectContaining({ goalId: 'goal-1', conversions: 150, target: 100 }),
    );
  });

  it('does not complete goal when below target', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'goal-1',
        project_id: 'proj-1',
        name: 'Signups',
        goal_type: 'pageview',
        match_pattern: '/signup/complete',
        match_mode: 'exact',
        target: 100,
      }],
    });
    // Only 50 conversions
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '50' }] });

    startGoalCompletionDetector();
    await vi.advanceTimersByTimeAsync(45_000);

    // Should NOT have called UPDATE or dispatched webhook
    expect(mockQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('UPDATE goals'),
      expect.anything(),
    );
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('handles click goal type correctly', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'goal-2',
        project_id: 'proj-1',
        name: 'CTA Clicks',
        goal_type: 'click',
        match_pattern: '.cta-button',
        match_mode: 'contains',
        target: 50,
      }],
    });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '60' }] });
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    startGoalCompletionDetector();
    await vi.advanceTimersByTimeAsync(45_000);

    // The count query should use element_selector and LIKE for 'contains' mode
    const countCall = mockQuery.mock.calls[1]!;
    expect(countCall[0]).toContain('element_selector');
    expect(countCall[0]).toContain('LIKE');
    expect(countCall[1]).toEqual(['proj-1', '%.cta-button%']);
  });

  it('handles custom_event goal type correctly', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'goal-3',
        project_id: 'proj-1',
        name: 'Purchase Events',
        goal_type: 'custom_event',
        match_pattern: 'purchase',
        match_mode: 'exact',
        target: 10,
      }],
    });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '12' }] });
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    startGoalCompletionDetector();
    await vi.advanceTimersByTimeAsync(45_000);

    const countCall = mockQuery.mock.calls[1]!;
    expect(countCall[0]).toContain("event_type = 'custom'");
    expect(countCall[0]).toContain("payload->>'name'");
  });

  it('reports error to serviceHealth on failure', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB error'));

    startGoalCompletionDetector();
    await vi.advanceTimersByTimeAsync(45_000);

    expect(serviceHealth.reportError).toHaveBeenCalledWith(
      'goalCompletionDetector',
      expect.any(Error),
    );
  });
});
