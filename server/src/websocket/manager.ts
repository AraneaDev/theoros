/**
 * WebSocket Manager — real-time event broadcasting and stats push.
 *
 * ## Message types (server → client)
 * | Type               | Debounce | Description                              |
 * |--------------------|----------|------------------------------------------|
 * | `event:new`        | instant  | New event(s) ingested                    |
 * | `stats:quick`      | 2 s      | Totals, today, sessions, pages           |
 * | `stats:metrics`    | 5 s      | Bounce rate, avg duration, avg events    |
 * | `stats:breakdown`  | 10 s     | Devices, top pages, referrers, entries   |
 * | `session:active`   | instant  | New / navigating session                 |
 * | `session:inactive` | instant  | Session timed out (5 min idle)           |
 * | `error:new`        | instant  | JS error caught by SDK                   |
 * | `error`            | —        | Server-side error notification           |
 *
 * ## Payload shape
 * Every message is `{ type, projectId, payload, timestamp }`.
 *
 * ## Active sessions
 * When Redis is available, active sessions are stored in per-project
 * Redis Hashes (`ws:sessions:{projectId}`). Falls back to in-memory Map.
 * WebSocket connections (rooms, sockets) always stay in-memory.
 */
import type { WebSocket } from 'ws';
import { computeQuickStats, computeSessionMetrics, computeBreakdowns } from '../routes/stats/index.js';
import { getRedis } from '../redis.js';
import type { LogEntry } from '../utils/logger.js';

// Extended message types for tiered real-time updates
export type WSMessageType =
  | 'event:new'        // Individual events (instant)
  | 'stats:quick'      // Quick stats: totals, today, sessions, pages (2s debounce)
  | 'stats:metrics'    // Session metrics: bounce rate, avg duration (5s debounce)
  | 'stats:breakdown'  // Breakdowns: devices, top pages, referrers (10s debounce)
  | 'session:active'   // Active session update (instant)
  | 'session:inactive' // Session ended (instant)
  | 'error:new'        // New error occurred (instant)
  | 'uptime:status'    // Project health status change
  | 'log:entry'        // Real-time log entry (admin only)
  | 'pong'             // Keepalive response
  | 'error';           // Server error

export interface WSMessage {
  type: WSMessageType;
  projectId: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

interface ConnectionInfo {
  ws: WebSocket;
  userId: string;
}

// Active session tracking
interface ActiveSession {
  sessionId: string;
  projectId: string;
  currentUrl: string;
  lastSeen: number;
}

class WebSocketManager {
  private rooms: Map<string, Set<ConnectionInfo>> = new Map();
  private userConnectionCount: Map<string, number> = new Map();

  // Tiered debounce timers
  private quickStatsTimers: Map<string, NodeJS.Timeout> = new Map();
  private metricsTimers: Map<string, NodeJS.Timeout> = new Map();
  private breakdownTimers: Map<string, NodeJS.Timeout> = new Map();

  // In-memory active sessions (fallback when Redis unavailable)
  private activeSessions: Map<string, ActiveSession> = new Map();
  private sessionCleanupInterval: NodeJS.Timeout | null = null;

  // Configuration
  private readonly MAX_TOTAL_CONNECTIONS = 500;
  private readonly MAX_CONNECTIONS_PER_USER = 5;
  private readonly QUICK_STATS_DEBOUNCE_MS = 2000;   // 2 seconds
  private readonly METRICS_DEBOUNCE_MS = 5000;       // 5 seconds
  private readonly BREAKDOWN_DEBOUNCE_MS = 10000;    // 10 seconds
  private readonly SESSION_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
  private readonly MAX_ACTIVE_SESSIONS = 10000;      // Memory limit for active sessions

  /**
   * Start background timers (session cleanup). Call from server start().
   */
  start(): void {
    if (this.sessionCleanupInterval) return;
    this.sessionCleanupInterval = setInterval(() => {
      void this.cleanupInactiveSessions();
    }, 60000); // Check every minute
  }

  addConnection(projectId: string, ws: WebSocket, userId: string): boolean {
    // Check total connection limit
    if (this.getTotalConnections() >= this.MAX_TOTAL_CONNECTIONS) {
      return false;
    }

    // Check user connection limit
    const currentCount = this.userConnectionCount.get(userId) || 0;
    if (currentCount >= this.MAX_CONNECTIONS_PER_USER) {
      return false;
    }

    if (!this.rooms.has(projectId)) {
      this.rooms.set(projectId, new Set());
    }

    const room = this.rooms.get(projectId)!;
    room.add({ ws, userId });
    this.userConnectionCount.set(userId, currentCount + 1);

    return true;
  }

  removeConnection(projectId: string, ws: WebSocket): void {
    const room = this.rooms.get(projectId);
    if (!room) return;

    for (const conn of room) {
      if (conn.ws === ws) {
        room.delete(conn);
        const currentCount = this.userConnectionCount.get(conn.userId) || 0;
        if (currentCount > 0) {
          this.userConnectionCount.set(conn.userId, currentCount - 1);
        }
        break;
      }
    }

    if (room.size === 0) {
      this.rooms.delete(projectId);
    }
  }

  removeConnectionFromAllRooms(ws: WebSocket): void {
    for (const [projectId, room] of this.rooms) {
      for (const conn of room) {
        if (conn.ws === ws) {
          room.delete(conn);
          const currentCount = this.userConnectionCount.get(conn.userId) || 0;
          if (currentCount > 0) {
            this.userConnectionCount.set(conn.userId, currentCount - 1);
          }
          break;
        }
      }
      if (room.size === 0) {
        this.rooms.delete(projectId);
      }
    }
    this.logSubscribers.delete(ws);
  }

  broadcast(projectId: string, message: WSMessage): void {
    const room = this.rooms.get(projectId);
    if (!room) return;

    const data = JSON.stringify(message);

    const deadConnections: ConnectionInfo[] = [];
    for (const conn of room) {
      if (conn.ws.readyState === 1) { // WebSocket.OPEN
        try {
          conn.ws.send(data);
        } catch {
          deadConnections.push(conn);
        }
      }
    }
    // Clean up dead connections outside the iteration loop
    for (const conn of deadConnections) {
      room.delete(conn);
      const count = this.userConnectionCount.get(conn.userId) || 0;
      if (count > 0) {
        this.userConnectionCount.set(conn.userId, count - 1);
      }
    }
    if (room.size === 0) {
      this.rooms.delete(projectId);
    }
  }

  // ============================================
  // Tiered Stats Updates
  // ============================================

  scheduleStatsUpdate(projectId: string): void {
    this.scheduleQuickStatsUpdate(projectId);
    this.scheduleMetricsUpdate(projectId);
    this.scheduleBreakdownUpdate(projectId);
  }

  private async scheduleQuickStatsUpdate(projectId: string): Promise<void> {
    const existingTimer = this.quickStatsTimers.get(projectId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(async () => {
      this.quickStatsTimers.delete(projectId);
      if (!this.rooms.has(projectId)) return;

      try {
        const stats = await computeQuickStats(projectId);
        this.broadcast(projectId, {
          type: 'stats:quick',
          projectId,
          payload: stats,
          timestamp: new Date().toISOString()
        });
      } catch {
        this.broadcast(projectId, {
          type: 'error',
          projectId,
          payload: { message: 'Failed to compute quick stats' },
          timestamp: new Date().toISOString()
        });
      }
    }, this.QUICK_STATS_DEBOUNCE_MS);

    this.quickStatsTimers.set(projectId, timer);
  }

  private async scheduleMetricsUpdate(projectId: string): Promise<void> {
    const existingTimer = this.metricsTimers.get(projectId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(async () => {
      this.metricsTimers.delete(projectId);
      if (!this.rooms.has(projectId)) return;

      try {
        const metrics = await computeSessionMetrics(projectId);
        this.broadcast(projectId, {
          type: 'stats:metrics',
          projectId,
          payload: metrics,
          timestamp: new Date().toISOString()
        });
      } catch {
        this.broadcast(projectId, {
          type: 'error',
          projectId,
          payload: { message: 'Failed to compute session metrics' },
          timestamp: new Date().toISOString()
        });
      }
    }, this.METRICS_DEBOUNCE_MS);

    this.metricsTimers.set(projectId, timer);
  }

  private async scheduleBreakdownUpdate(projectId: string): Promise<void> {
    const existingTimer = this.breakdownTimers.get(projectId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(async () => {
      this.breakdownTimers.delete(projectId);
      if (!this.rooms.has(projectId)) return;

      try {
        const breakdowns = await computeBreakdowns(projectId);
        this.broadcast(projectId, {
          type: 'stats:breakdown',
          projectId,
          payload: breakdowns,
          timestamp: new Date().toISOString()
        });
      } catch {
        this.broadcast(projectId, {
          type: 'error',
          projectId,
          payload: { message: 'Failed to compute breakdowns' },
          timestamp: new Date().toISOString()
        });
      }
    }, this.BREAKDOWN_DEBOUNCE_MS);

    this.breakdownTimers.set(projectId, timer);
  }

  // ============================================
  // Active Sessions Tracking (Redis Hash backed)
  // ============================================

  /**
   * Update session activity (called on each event).
   * Uses Redis Hash `ws:sessions:{projectId}` when available.
   */
  async updateSessionActivity(projectId: string, sessionId: string, url: string): Promise<void> {
    const redis = getRedis();
    const key = `${projectId}:${sessionId}`;
    const now = Date.now();
    const session: ActiveSession = { sessionId, projectId, currentUrl: url, lastSeen: now };

    if (redis) {
      try {
        const hashKey = `ws:sessions:${projectId}`;
        const existing = await redis.hget(hashKey, sessionId);
        await redis.hset(hashKey, sessionId, JSON.stringify(session));

        const prev = existing ? (JSON.parse(existing) as ActiveSession) : null;
        if (!prev || prev.currentUrl !== url) {
          this.broadcast(projectId, {
            type: 'session:active',
            projectId,
            payload: { sessionId, currentUrl: url, isNew: !prev },
            timestamp: new Date().toISOString()
          });
        }
        return;
      } catch {
        // Fall through to in-memory
      }
    }

    // In-memory fallback
    const existing = this.activeSessions.get(key);

    if (!existing && this.activeSessions.size >= this.MAX_ACTIVE_SESSIONS) {
      this.cleanupInactiveSessionsMemory();
      if (this.activeSessions.size >= this.MAX_ACTIVE_SESSIONS) {
        let oldestKey: string | null = null;
        let oldestTime = Infinity;
        for (const [k, s] of this.activeSessions) {
          if (s.lastSeen < oldestTime) {
            oldestTime = s.lastSeen;
            oldestKey = k;
          }
        }
        if (oldestKey) {
          this.activeSessions.delete(oldestKey);
        }
      }
    }

    this.activeSessions.set(key, session);

    if (!existing || existing.currentUrl !== url) {
      this.broadcast(projectId, {
        type: 'session:active',
        projectId,
        payload: { sessionId, currentUrl: url, isNew: !existing },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get active sessions for a project.
   */
  async getActiveSessions(projectId: string): Promise<ActiveSession[]> {
    const cutoff = Date.now() - this.SESSION_TIMEOUT_MS;
    const redis = getRedis();

    if (redis) {
      try {
        const hashKey = `ws:sessions:${projectId}`;
        const all = await redis.hgetall(hashKey);
        const sessions: ActiveSession[] = [];
        const expired: string[] = [];

        for (const [field, raw] of Object.entries(all)) {
          const s = JSON.parse(raw) as ActiveSession;
          if (s.lastSeen > cutoff) {
            sessions.push(s);
          } else {
            expired.push(field);
          }
        }

        // Clean up expired entries
        if (expired.length > 0) {
          await redis.hdel(hashKey, ...expired);
        }

        return sessions;
      } catch {
        // Fall through
      }
    }

    // In-memory fallback
    const sessions: ActiveSession[] = [];
    for (const session of this.activeSessions.values()) {
      if (session.projectId === projectId && session.lastSeen > cutoff) {
        sessions.push(session);
      }
    }
    return sessions;
  }

  /**
   * Clean up inactive sessions across all projects.
   */
  private async cleanupInactiveSessions(): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        await this.cleanupInactiveSessionsRedis(redis);
        return;
      } catch {
        // Fall through
      }
    }
    this.cleanupInactiveSessionsMemory();
  }

  private async cleanupInactiveSessionsRedis(redis: NonNullable<ReturnType<typeof getRedis>>): Promise<void> {
    const cutoff = Date.now() - this.SESSION_TIMEOUT_MS;
    let cursor = '0';

    do {
      const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', 'ws:sessions:*', 'COUNT', 100);
      cursor = nextCursor;

      for (const hashKey of keys) {
        const all = await redis.hgetall(hashKey);
        const expired: string[] = [];

        for (const [field, raw] of Object.entries(all)) {
          const s = JSON.parse(raw) as ActiveSession;
          if (s.lastSeen < cutoff) {
            expired.push(field);
            // Broadcast session ended
            this.broadcast(s.projectId, {
              type: 'session:inactive',
              projectId: s.projectId,
              payload: { sessionId: s.sessionId },
              timestamp: new Date().toISOString()
            });
          }
        }

        if (expired.length > 0) {
          await redis.hdel(hashKey, ...expired);
        }
      }
    } while (cursor !== '0');
  }

  private cleanupInactiveSessionsMemory(): void {
    const cutoff = Date.now() - this.SESSION_TIMEOUT_MS;

    for (const [key, session] of this.activeSessions) {
      if (session.lastSeen < cutoff) {
        this.activeSessions.delete(key);

        this.broadcast(session.projectId, {
          type: 'session:inactive',
          projectId: session.projectId,
          payload: { sessionId: session.sessionId },
          timestamp: new Date().toISOString()
        });
      }
    }
  }

  // ============================================
  // Error Broadcasting
  // ============================================

  broadcastError(projectId: string, error: {
    message: string;
    url: string;
    filename?: string;
    lineno?: number;
  }): void {
    this.broadcast(projectId, {
      type: 'error:new',
      projectId,
      payload: error,
      timestamp: new Date().toISOString()
    });
  }

  // ============================================
  // Admin Log Streaming
  // ============================================

  private logSubscribers: Set<WebSocket> = new Set();

  addLogSubscriber(ws: WebSocket): void {
    this.logSubscribers.add(ws);
  }

  removeLogSubscriber(ws: WebSocket): void {
    this.logSubscribers.delete(ws);
  }

  broadcastLogEntry(entry: LogEntry): void {
    if (this.logSubscribers.size === 0) return;

    const data = JSON.stringify({
      type: 'log:entry',
      payload: entry,
      timestamp: entry.created_at,
    });

    const dead: WebSocket[] = [];
    for (const ws of this.logSubscribers) {
      if (ws.readyState === 1) {
        try { ws.send(data); } catch { dead.push(ws); }
      } else {
        dead.push(ws);
      }
    }
    for (const ws of dead) {
      this.logSubscribers.delete(ws);
    }
  }

  // ============================================
  // Utility Methods
  // ============================================

  getConnectionCount(projectId: string): number {
    return this.rooms.get(projectId)?.size || 0;
  }

  getTotalConnections(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.size;
    }
    return total;
  }

  async getActiveSessionCount(projectId: string): Promise<number> {
    return (await this.getActiveSessions(projectId)).length;
  }

  /**
   * Clean up all timers (for graceful shutdown)
   */
  shutdown(): void {
    for (const timer of this.quickStatsTimers.values()) {
      clearTimeout(timer);
    }
    for (const timer of this.metricsTimers.values()) {
      clearTimeout(timer);
    }
    for (const timer of this.breakdownTimers.values()) {
      clearTimeout(timer);
    }

    if (this.sessionCleanupInterval) {
      clearInterval(this.sessionCleanupInterval);
    }

    this.quickStatsTimers.clear();
    this.metricsTimers.clear();
    this.breakdownTimers.clear();
    this.activeSessions.clear();
    this.logSubscribers.clear();
  }
}

export const wsManager = new WebSocketManager();
