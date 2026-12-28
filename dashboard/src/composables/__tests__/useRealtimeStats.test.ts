import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ref } from 'vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// Track WebSocket callbacks for testing
let wsCallbacks: {
  onEvent?: (msg: any) => void;
  onQuickStats?: (stats: any) => void;
  onSessionMetrics?: (metrics: any) => void;
  onBreakdowns?: (breakdowns: any) => void;
  onStatsUpdate?: (stats: any) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
} = {};

const mockConnect = vi.fn();
const mockSubscribe = vi.fn();
const mockUnsubscribe = vi.fn();
const mockDisconnect = vi.fn();
const mockConnected = ref(false);

// Mock useWebSocket before importing useRealtimeStats
vi.mock('../useWebSocket', () => ({
  useWebSocket: (options: any) => {
    wsCallbacks = options;
    return {
      connected: mockConnected,
      connect: mockConnect,
      subscribe: mockSubscribe,
      unsubscribe: mockUnsubscribe,
      disconnect: mockDisconnect
    };
  }
}));

// Controllable date range params for testing date filter behavior
const mockDateRangeParams = ref<Record<string, string>>({});
const mockDateRange = ref<{ startDate: string | null; endDate: string | null }>({ startDate: null, endDate: null });
const mockActivePreset = ref<string>('30d');
const mockIsCustomRange = ref(false);

// Mock useDateRange
vi.mock('../useDateRange', () => ({
  useDateRange: () => ({
    dateRange: mockDateRange,
    activePreset: mockActivePreset,
    isCustomRange: mockIsCustomRange,
    dateRangeParams: mockDateRangeParams
  })
}));

// Mock fetchStats — captures all args including dateRange
const mockFetchStats = vi.fn();
const mockIsAuthenticated = vi.fn().mockReturnValue(true);
vi.mock('../../api', () => ({
  fetchStats: (...args: any[]) => mockFetchStats(...args),
  isAuthenticated: () => mockIsAuthenticated()
}));

// Store lifecycle callbacks
let mountedCallback: (() => void) | null = null;
let unmountedCallback: (() => void) | null = null;

// Mock vue lifecycle hooks
vi.mock('vue', async () => {
  const actual = await vi.importActual('vue');
  return {
    ...actual,
    onMounted: (fn: () => void) => { mountedCallback = fn; },
    onUnmounted: (fn: () => void) => { unmountedCallback = fn; }
  };
});

describe('useRealtimeStats', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockConnected.value = false;
    mockDateRangeParams.value = {};
    mockDateRange.value = { startDate: null, endDate: null };
    mockActivePreset.value = '30d';
    mockIsCustomRange.value = false;
    wsCallbacks = {};
    mountedCallback = null;
    unmountedCallback = null;
    mockFetchStats.mockResolvedValue({
      total: '100',
      todayEvents: '10',
      uniqueSessions: '5',
      uniquePages: '3',
      bounceRate: '30',
      avgEventsPerSession: '4',
      avgSessionDuration: '120',
      deviceBreakdown: [{ device: 'Desktop', count: '80' }],
      topPages: [{ url: '/home', views: '50' }],
      topReferrers: [{ referrer: 'google.com', count: '20' }],
      entryPages: [{ url: '/home', entries: '30' }],
      recent: [{ id: 'e1', event_type: 'pageview' }]
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  it('should call connect on mount', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    useRealtimeStats(projectId);

    // Trigger mount and run any pending timers
    await mountedCallback?.();
    await vi.runAllTimersAsync();

    expect(mockConnect).toHaveBeenCalled();
  });

  it('should fetch stats on mount when projectId is set', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    useRealtimeStats(projectId);

    // Trigger mount
    await mountedCallback?.();
    await vi.runAllTimersAsync();

    expect(mockFetchStats).toHaveBeenCalledWith('proj-1', {}, {});
  });

  it('should set isRealtime true when connected', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { isRealtime } = useRealtimeStats(projectId);

    wsCallbacks.onConnected?.();

    expect(isRealtime.value).toBe(true);
  });

  it('should subscribe when connected', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    useRealtimeStats(projectId);

    mockConnected.value = true;
    wsCallbacks.onConnected?.();

    expect(mockSubscribe).toHaveBeenCalledWith('proj-1');
  });

  it('should set isRealtime false when disconnected', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { isRealtime } = useRealtimeStats(projectId);

    wsCallbacks.onConnected?.();
    expect(isRealtime.value).toBe(true);

    wsCallbacks.onDisconnected?.();
    expect(isRealtime.value).toBe(false);
  });

  it('should add new events to liveEvents', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { liveEvents } = useRealtimeStats(projectId);

    wsCallbacks.onEvent?.({
      type: 'event:new',
      projectId: 'proj-1',
      payload: {
        events: [
          { id: 'e2', event_type: 'click' },
          { id: 'e3', event_type: 'pageview' }
        ]
      }
    });

    expect(liveEvents.value.length).toBe(2);
    expect(liveEvents.value[0].id).toBe('e2');
  });

  it('should prepend new events to existing ones', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { liveEvents } = useRealtimeStats(projectId);

    // First batch
    wsCallbacks.onEvent?.({
      type: 'event:new',
      projectId: 'proj-1',
      payload: { events: [{ id: 'e1', event_type: 'pageview' }] }
    });

    // Second batch
    wsCallbacks.onEvent?.({
      type: 'event:new',
      projectId: 'proj-1',
      payload: { events: [{ id: 'e2', event_type: 'click' }] }
    });

    expect(liveEvents.value.length).toBe(2);
    expect(liveEvents.value[0].id).toBe('e2'); // Newer first
  });

  it('should limit live events to 100', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { liveEvents } = useRealtimeStats(projectId);

    // Add 120 events
    const events = Array.from({ length: 120 }, (_, i) => ({ id: `e${i}`, event_type: 'pageview' }));
    wsCallbacks.onEvent?.({
      type: 'event:new',
      projectId: 'proj-1',
      payload: { events }
    });

    expect(liveEvents.value.length).toBe(100);
  });

  it('should ignore events from other projects', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { liveEvents } = useRealtimeStats(projectId);

    wsCallbacks.onEvent?.({
      type: 'event:new',
      projectId: 'proj-other',
      payload: { events: [{ id: 'e1', event_type: 'pageview' }] }
    });

    expect(liveEvents.value.length).toBe(0);
  });

  it('should merge stats updates when no date filter', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { stats } = useRealtimeStats(projectId);

    // Simulate initial fetch
    await mountedCallback?.();
    await vi.runAllTimersAsync();

    wsCallbacks.onStatsUpdate?.({ total: '150', todayEvents: '20' });

    expect(stats.value?.total).toBe('150');
    expect(stats.value?.todayEvents).toBe('20');
    expect(stats.value?.uniqueSessions).toBe('5'); // Unchanged
  });

  it('should start polling when disconnected', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    useRealtimeStats(projectId);

    await mountedCallback?.();
    // Flush promises and timers for initial fetch
    await vi.advanceTimersByTimeAsync(10);

    mockFetchStats.mockClear();
    wsCallbacks.onDisconnected?.();

    // Advance by polling interval (30 seconds)
    await vi.advanceTimersByTimeAsync(30000);

    expect(mockFetchStats).toHaveBeenCalled();
  });

  it('should stop polling when connected', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    useRealtimeStats(projectId);

    await mountedCallback?.();
    await vi.runAllTimersAsync();

    // Start polling
    wsCallbacks.onDisconnected?.();
    mockFetchStats.mockClear();

    // Connect
    wsCallbacks.onConnected?.();

    // Advance time - should not poll
    await vi.advanceTimersByTimeAsync(60000);

    expect(mockFetchStats).not.toHaveBeenCalled();
  });

  it('should refresh stats manually', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    const { refresh, stats } = useRealtimeStats(projectId);

    await mountedCallback?.();
    await vi.runAllTimersAsync();
    mockFetchStats.mockClear();

    mockFetchStats.mockResolvedValue({
      total: '200',
      todayEvents: '30',
      uniqueSessions: '10',
      uniquePages: '5',
      recent: []
    });

    await refresh();

    expect(mockFetchStats).toHaveBeenCalledWith('proj-1', {}, {});
    expect(stats.value?.total).toBe('200');
  });

  it('should handle fetch errors gracefully', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    mockFetchStats.mockRejectedValue(new Error('Network error'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { stats, loading } = useRealtimeStats(projectId);

    await mountedCallback?.();
    await vi.runAllTimersAsync();

    expect(stats.value).toBeUndefined();
    expect(loading.value).toBe(false);
    consoleSpy.mockRestore();
  });

  it('should not fetch if projectId is undefined', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref<string | undefined>(undefined);
    useRealtimeStats(projectId);

    // Clear any stale calls from previous test instances' reactive watchers
    mockFetchStats.mockClear();

    await mountedCallback?.();
    await Promise.resolve();
    await Promise.resolve();

    // Should not be called with undefined projectId
    expect(mockFetchStats).not.toHaveBeenCalled();
  });

  it('should call disconnect on unmount', async () => {
    const { useRealtimeStats } = await import('../useRealtimeStats');
    const projectId = ref('proj-1');
    useRealtimeStats(projectId);

    // Trigger unmount
    unmountedCallback?.();

    expect(mockDisconnect).toHaveBeenCalled();
  });

  // === Date range filtering tests ===
  // These verify that WebSocket stat merges don't overwrite date-filtered data

  describe('date range filtering', () => {
    it('should skip quickStats merge when date filter is active', async () => {
      // Simulate a custom date range (not a standard preset)
      mockIsCustomRange.value = true;
      mockDateRange.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };
      mockDateRangeParams.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      // Try WebSocket quickStats merge — should be blocked
      wsCallbacks.onQuickStats?.({
        total: '999',
        todayEvents: '99',
        uniqueSessions: '50',
        uniquePages: '30'
      });

      expect(stats.value?.total).toBe('100');       // Original from fetch
      expect(stats.value?.todayEvents).toBe('10');   // Not overwritten
    });

    it('should skip sessionMetrics merge when date filter is active', async () => {
      // Simulate a custom date range (not a standard preset)
      mockIsCustomRange.value = true;
      mockDateRange.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };
      mockDateRangeParams.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      wsCallbacks.onSessionMetrics?.({
        bounceRate: '99.9',
        avgEventsPerSession: '1.0',
        avgSessionDuration: '5'
      });

      expect(stats.value?.bounceRate).toBe('30');   // Original from fetch
    });

    it('should skip breakdowns merge when date filter is active', async () => {
      // Simulate a custom date range (not a standard preset)
      mockIsCustomRange.value = true;
      mockDateRange.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };
      mockDateRangeParams.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      wsCallbacks.onBreakdowns?.({
        devices: [{ device: 'Mobile', count: '999' }],
        topPages: [{ url: '/ws-page', views: '999' }],
        referrers: [{ referrer: 'ws-ref.com', count: '999' }],
        entryPages: [{ url: '/ws-entry', entries: '999' }]
      });

      expect(stats.value?.deviceBreakdown).toEqual([{ device: 'Desktop', count: '80' }]); // Original
      expect(stats.value?.topPages).toEqual([{ url: '/home', views: '50' }]);              // Original
    });

    it('should skip legacy statsUpdate merge when date filter is active', async () => {
      // Simulate a custom date range (not a standard preset)
      mockIsCustomRange.value = true;
      mockDateRange.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };
      mockDateRangeParams.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      wsCallbacks.onStatsUpdate?.({ total: '999', todayEvents: '99' });

      expect(stats.value?.total).toBe('100');       // Not overwritten
    });

    it('should allow quickStats merge when no date filter', async () => {
      mockDateRangeParams.value = {};

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      wsCallbacks.onQuickStats?.({
        total: '999',
        todayEvents: '99',
        uniqueSessions: '50',
        uniquePages: '30'
      });

      expect(stats.value?.total).toBe('999');       // Updated via WebSocket
      expect(stats.value?.todayEvents).toBe('99');   // Updated
    });

    it('should allow sessionMetrics merge when no date filter', async () => {
      mockDateRangeParams.value = {};

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      wsCallbacks.onSessionMetrics?.({
        bounceRate: '55.0',
        avgEventsPerSession: '6.0',
        avgSessionDuration: '200'
      });

      expect(stats.value?.bounceRate).toBe('55.0');  // Updated via WebSocket
    });

    it('should allow breakdowns merge when no date filter', async () => {
      mockDateRangeParams.value = {};

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      const { stats } = useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      wsCallbacks.onBreakdowns?.({
        devices: [{ device: 'Mobile', count: '200' }],
        topPages: [{ url: '/new', views: '100' }],
        referrers: [{ referrer: 'new.com', count: '50' }],
        entryPages: [{ url: '/new-entry', entries: '40' }]
      });

      expect(stats.value?.deviceBreakdown).toEqual([{ device: 'Mobile', count: '200' }]); // Updated
    });

    it('should pass date range params to fetchStats', async () => {
      // Simulate a custom date range (not a standard preset)
      mockIsCustomRange.value = true;
      mockDateRange.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };
      mockDateRangeParams.value = { startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-02-01T00:00:00.000Z' };

      const { useRealtimeStats } = await import('../useRealtimeStats');
      const projectId = ref('proj-1');
      useRealtimeStats(projectId);

      await mountedCallback?.();
      await vi.runAllTimersAsync();

      expect(mockFetchStats).toHaveBeenCalledWith('proj-1', {
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2026-02-01T00:00:00.000Z'
      }, {});
    });
  });
});
