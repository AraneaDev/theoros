import { ref, onUnmounted } from 'vue';
import { WS_URL, auth, type WSServerMessage, type WSClientMessage } from '../api';

// Tiered stats types
export interface QuickStats {
  total: string;
  todayEvents: string;
  uniqueSessions: string;
  uniquePages: string;
}

export interface SessionMetrics {
  bounceRate: number;
  avgEventsPerSession: number;
  avgSessionDuration: number;
}

export interface Breakdowns {
  devices: Array<{ device: string; count: string }>;
  topPages: Array<{ url: string; views: string }>;
  referrers: Array<{ referrer: string; count: string }>;
  entryPages: Array<{ url: string; entries: string }>;
}

export interface ActiveSessionUpdate {
  sessionId: string;
  currentUrl: string;
  isNew: boolean;
}

export interface ErrorNotification {
  message: string;
  url: string;
  filename?: string;
  lineno?: number;
}

export interface UptimeStatusUpdate {
  status: 'active' | 'silent' | 'inactive';
  lastEventAt: string | null;
  silentForMinutes: number;
}

export interface UseWebSocketOptions {
  // Legacy callback
  onEvent?: (msg: WSServerMessage) => void;
  onStatsUpdate?: (stats: QuickStats) => void;

  // New tiered callbacks
  onQuickStats?: (stats: QuickStats) => void;
  onSessionMetrics?: (metrics: SessionMetrics) => void;
  onBreakdowns?: (breakdowns: Breakdowns) => void;
  onSessionActive?: (session: ActiveSessionUpdate) => void;
  onSessionInactive?: (sessionId: string) => void;
  onErrorNew?: (error: ErrorNotification) => void;
  onUptimeStatus?: (status: UptimeStatusUpdate) => void;

  onConnected?: () => void;
  onDisconnected?: () => void;
}

/** Composable managing a WebSocket connection with auth, subscriptions, and reconnection. */
export function useWebSocket(options: UseWebSocketOptions = {}) {
  const connected = ref(false);
  const authenticated = ref(false);
  const subscribedProject = ref<string | null>(null);

  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectAttempts = 0;

  const MAX_RECONNECT_DELAY = 30000;
  const INITIAL_RECONNECT_DELAY = 1000;
  const PING_INTERVAL = 30000;

  function getReconnectDelay(): number {
    const delay = INITIAL_RECONNECT_DELAY * Math.pow(2, reconnectAttempts);
    return Math.min(delay, MAX_RECONNECT_DELAY);
  }

  function connect(): void {
    if (!auth.token) {
      // Not authenticated - silently skip connection
      return;
    }

    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) {
      return;
    }

    try {
      // Connect without token in URL - authenticate via message instead
      ws = new WebSocket(WS_URL);

      ws.addEventListener('open', () => {
        connected.value = true;
        reconnectAttempts = 0;

        // Send authentication message (token not in URL for security)
        ws?.send(JSON.stringify({ type: 'authenticate', token: auth.token }));
      });

      ws.onmessage = (event) => {
        try {
          const message: WSServerMessage = JSON.parse(event.data);

          switch (message.type) {
            case 'authenticated': {
              // Authentication successful - start ping and notify
              authenticated.value = true;
              pingTimer = setInterval(() => {
                send({ type: 'ping' });
              }, PING_INTERVAL);
              options.onConnected?.();

              // Re-subscribe to project if we were subscribed before reconnect
              if (subscribedProject.value) {
                send({ type: 'subscribe', projectId: subscribedProject.value });
              }
              break;
            }

            case 'event:new': {
              options.onEvent?.(message);
              break;
            }

            // Legacy stats:update - treated as quick stats
            case 'stats:update': {
              options.onStatsUpdate?.(message.payload as unknown as QuickStats);
              break;
            }

            // Tiered stats: quick (2s debounce)
            case 'stats:quick': {
              {
                const stats = message.payload as unknown as QuickStats;
                options.onQuickStats?.(stats);
                options.onStatsUpdate?.(stats); // Also call legacy handler
              }
              break;
            }

            // Tiered stats: session metrics (5s debounce)
            case 'stats:metrics': {
              options.onSessionMetrics?.(message.payload as unknown as SessionMetrics);
              break;
            }

            // Tiered stats: breakdowns (10s debounce)
            case 'stats:breakdown': {
              options.onBreakdowns?.(message.payload as unknown as Breakdowns);
              break;
            }

            // Active session tracking
            case 'session:active': {
              options.onSessionActive?.(message.payload as unknown as ActiveSessionUpdate);
              break;
            }

            case 'session:inactive': {
              options.onSessionInactive?.((message.payload as unknown as { sessionId: string }).sessionId);
              break;
            }

            // Error notifications
            case 'error:new': {
              options.onErrorNew?.(message.payload as unknown as ErrorNotification);
              break;
            }

            // Uptime status change
            case 'uptime:status': {
              options.onUptimeStatus?.(message.payload as unknown as UptimeStatusUpdate);
              break;
            }

            case 'pong': {
              // Keepalive response, nothing to do
              break;
            }

            case 'subscribed': {
              // Subscription confirmed
              break;
            }

            case 'unsubscribed': {
              subscribedProject.value = null;
              break;
            }

            case 'error': {
              // Server reported an error - could emit to error handler if needed
              break;
            }
          }
        } catch {
          // Invalid message format - ignore silently
        }
      };

      ws.addEventListener('close', (event) => {
        connected.value = false;
        authenticated.value = false;
        cleanup();
        options.onDisconnected?.();

        // Don't reconnect if closed intentionally or auth failed
        if (event.code === 4001 || event.code === 4003) {
          // Auth issue - don't reconnect
          return;
        }

        // Don't reconnect if user is no longer authenticated (logout / 401)
        if (!auth.token) {
          return;
        }

        // Schedule reconnect with exponential backoff
        const delay = getReconnectDelay();
        reconnectAttempts++;
        reconnectTimer = setTimeout(() => {
          connect();
        }, delay);
      });

      ws.onerror = () => {
        // Error handler - close will be called after
      };
    } catch {
      // Failed to create WebSocket - will retry on reconnect
    }
  }

  function send(message: WSClientMessage): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  function subscribe(projectId: string): void {
    subscribedProject.value = projectId;
    if (authenticated.value) {
      send({ type: 'subscribe', projectId });
    }
  }

  function unsubscribe(): void {
    if (subscribedProject.value && connected.value) {
      send({ type: 'unsubscribe', projectId: subscribedProject.value });
    }
    subscribedProject.value = null;
  }

  function cleanup(): void {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function disconnect(): void {
    cleanup();
    if (ws) {
      ws.close();
      ws = null;
    }
    connected.value = false;
    authenticated.value = false;
    subscribedProject.value = null;
  }

  // Auto-cleanup on component unmount
  onUnmounted(() => {
    disconnect();
  });

  return {
    connected,
    subscribedProject,
    connect,
    subscribe,
    unsubscribe,
    disconnect
  };
}
