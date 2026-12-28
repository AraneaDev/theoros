import { ref, computed, watch, onMounted, onUnmounted, type Ref } from 'vue';
import { fetchStats, isAuthenticated, type Stats, type TrackerEvent, type WSServerMessage } from '../api';
import { useWebSocket, type ErrorNotification, type ActiveSessionUpdate, type UptimeStatusUpdate } from './useWebSocket';
import { useDateRange } from './useDateRange';
import { useFilters } from './useFilters';

const MAX_LIVE_EVENTS = 100;
const POLLING_FALLBACK_INTERVAL = 30000;

// Active session info for real-time display
export interface ActiveSession {
  sessionId: string;
  currentUrl: string;
  lastSeen: number;
}

/** Composable providing real-time stats via WebSocket with polling fallback. */
export function useRealtimeStats(projectId: Ref<string | undefined>) {
  const { isCustomRange, dateRangeParams } = useDateRange();
  const { filterParams, hasFilters } = useFilters();
  const stats = ref<Stats>();
  const liveEvents = ref<TrackerEvent[]>([]);
  const isRealtime = ref(false);
  const loading = ref(false);
  const lastUpdated = ref<Date | null>(null);

  // When a custom date range or segment filter is active, WebSocket stat merges should be
  // skipped because real-time stats are unfiltered and would overwrite filtered data.
  // Standard presets (7d, 14d, 30d, etc.) are safe — the server computes rolling stats.
  const isDateFiltered = computed(() => {
    if (hasFilters.value) return true;
    // Standard presets are rolling windows compatible with real-time stats.
    // Only custom date ranges are considered filtered.
    return isCustomRange.value;
  });

  // Active sessions tracking
  const activeSessions = ref<Map<string, ActiveSession>>(new Map());

  // Recent errors (for real-time error notifications)
  const recentErrors = ref<ErrorNotification[]>([]);

  // Project health status (uptime awareness)
  const projectHealth = ref<UptimeStatusUpdate | null>(null);

  let pollingInterval: ReturnType<typeof setInterval> | null = null;

  const { connected, connect, subscribe, unsubscribe, disconnect } = useWebSocket({
    onEvent: (msg: WSServerMessage) => {
      if (msg.type === 'event:new' && msg.projectId === projectId.value && msg.payload?.events) {
        const newEvents = msg.payload.events as TrackerEvent[];
        // Seed from stats.recent if liveEvents is empty (e.g. WS connected before initial fetch seeded it)
        const existing = liveEvents.value.length > 0 ? liveEvents.value : (stats.value?.recent || []);
        liveEvents.value = [...newEvents, ...existing]
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
          .slice(0, MAX_LIVE_EVENTS);
      }
    },

    // Quick stats: totals, today, sessions, pages (2s debounce)
    // Skip when date-filtered — WS stats are unfiltered and would overwrite filtered data
    onQuickStats: (quickStats) => {
      if (stats.value && !isDateFiltered.value) {
        stats.value = {
          ...stats.value,
          total: quickStats.total,
          todayEvents: quickStats.todayEvents,
          uniqueSessions: quickStats.uniqueSessions,
          uniquePages: quickStats.uniquePages
        };
      }
    },

    // Session metrics: bounce rate, avg events, avg duration (5s debounce)
    onSessionMetrics: (metrics) => {
      if (stats.value && !isDateFiltered.value) {
        stats.value = {
          ...stats.value,
          bounceRate: String(metrics.bounceRate),
          avgEventsPerSession: String(metrics.avgEventsPerSession),
          avgSessionDuration: String(metrics.avgSessionDuration)
        };
      }
    },

    // Breakdowns: devices, top pages, referrers (10s debounce)
    onBreakdowns: (breakdowns) => {
      if (stats.value && !isDateFiltered.value) {
        stats.value = {
          ...stats.value,
          deviceBreakdown: breakdowns.devices,
          topPages: breakdowns.topPages,
          topReferrers: breakdowns.referrers,
          entryPages: breakdowns.entryPages
        };
      }
    },

    // Active session tracking
    onSessionActive: (session: ActiveSessionUpdate) => {
      activeSessions.value.set(session.sessionId, {
        sessionId: session.sessionId,
        currentUrl: session.currentUrl,
        lastSeen: Date.now()
      });
    },

    // Session ended
    onSessionInactive: (sessionId: string) => {
      activeSessions.value.delete(sessionId);
    },

    // Error notifications
    onErrorNew: (error: ErrorNotification) => {
      recentErrors.value = [error, ...recentErrors.value].slice(0, 20);
      // Update error count in stats
      if (stats.value && stats.value.errorCount) {
        stats.value = {
          ...stats.value,
          errorCount: String(Number.parseInt(stats.value.errorCount) + 1)
        };
      }
    },

    // Uptime status changes
    onUptimeStatus: (status: UptimeStatusUpdate) => {
      projectHealth.value = status;
    },

    // Legacy stats update handler
    onStatsUpdate: (updatedStats) => {
      if (stats.value && !isDateFiltered.value) {
        stats.value = {
          ...stats.value,
          ...updatedStats
        };
      }
    },

    onConnected: () => {
      isRealtime.value = true;
      // Stop polling if we're connected
      stopPolling();
      // Subscribe to current project
      if (projectId.value) {
        subscribe(projectId.value);
      }
    },

    onDisconnected: () => {
      isRealtime.value = false;
      // Start polling as fallback
      startPolling();
    }
  });

  async function refresh(): Promise<void> {
    if (!projectId.value || !isAuthenticated()) return;

    loading.value = true;
    try {
      stats.value = await fetchStats(projectId.value, dateRangeParams.value, filterParams.value);
      lastUpdated.value = new Date();
      // Seed liveEvents from fetched data when empty or when not in realtime mode.
      // In realtime mode with existing live events, keep them (they're newer than the fetch).
      if (stats.value?.recent && (liveEvents.value.length === 0 || !isRealtime.value)) {
        liveEvents.value = stats.value.recent;
      }
    } catch (error) {
      console.error('[useRealtimeStats] Fetch failed:', error);
      // If we lost auth, stop polling to prevent 401 loop
      if (!isAuthenticated()) {
        stopPolling();
      }
    } finally {
      loading.value = false;
    }
  }

  function startPolling(): void {
    if (pollingInterval) return;
    // Don't start polling if not authenticated (prevents 401 loop after logout)
    if (!isAuthenticated()) return;
    pollingInterval = setInterval(() => {
      refresh();
    }, POLLING_FALLBACK_INTERVAL);
  }

  function stopPolling(): void {
    if (pollingInterval) {
      clearInterval(pollingInterval);
      pollingInterval = null;
    }
  }

  // Watch for date range changes — re-fetch stats with new range
  watch(dateRangeParams, () => {
    if (projectId.value) {
      refresh();
    }
  });

  // Watch for segment filter changes — re-fetch stats with new filters
  watch(filterParams, () => {
    if (projectId.value) {
      refresh();
    }
  });

  // Watch for project changes
  watch(projectId, async (newId, oldId) => {
    if (oldId && connected.value) {
      unsubscribe();
    }

    // Clear all real-time data when switching projects
    liveEvents.value = [];
    activeSessions.value.clear();
    recentErrors.value = [];
    projectHealth.value = null;

    if (newId) {
      await refresh();
      if (connected.value) {
        subscribe(newId);
      }
    } else {
      stats.value = undefined;
    }
  }, { immediate: false });

  // Initialize
  onMounted(async () => {
    connect();
    if (projectId.value) {
      await refresh();
    }
  });

  // Cleanup
  onUnmounted(() => {
    stopPolling();
    disconnect();
  });

  return {
    stats,
    liveEvents,
    isRealtime,
    loading,
    connected,
    refresh,
    lastUpdated,
    // New real-time data
    activeSessions,
    recentErrors,
    projectHealth
  };
}
