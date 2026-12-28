import { describe, it, expect, vi, beforeEach } from 'vitest';
import { wsManager } from '../websocket/manager.js';
import { signPending2FAToken, signToken, verifyToken } from '../auth.js';

// Mock redis (no Redis in unit tests)
vi.mock('../redis.js', () => ({
  getRedis: vi.fn(() => null),
}));

// Mock the stats module
vi.mock('../routes/stats/index.js', () => ({
  computeQuickStats: vi.fn().mockResolvedValue({
    total: '100',
    todayEvents: '10',
    uniqueSessions: '5',
    uniquePages: '3'
  })
}));

describe('WebSocket Manager', () => {
  // Use unique IDs for each test to avoid state leaking
  let testId: number;

  beforeEach(() => {
    testId = Date.now() + Math.random();
    vi.clearAllMocks();
  });

  function createMockWs() {
    return {
      readyState: 1, // WebSocket.OPEN
      send: vi.fn(),
      close: vi.fn()
    };
  }

  describe('addConnection', () => {
    it('should add a connection to a project room', () => {
      const mockWs = createMockWs();
      const projectId = `project-add-${testId}`;
      const result = wsManager.addConnection(projectId, mockWs as any, `user-add-${testId}`);
      expect(result).toBe(true);
      expect(wsManager.getConnectionCount(projectId)).toBe(1);
    });

    it('should allow multiple connections to the same project', () => {
      const mockWs1 = createMockWs();
      const mockWs2 = createMockWs();
      const projectId = `project-multi-${testId}`;
      wsManager.addConnection(projectId, mockWs1 as any, `user-m1-${testId}`);
      wsManager.addConnection(projectId, mockWs2 as any, `user-m2-${testId}`);
      expect(wsManager.getConnectionCount(projectId)).toBe(2);
    });

    it('should enforce max connections per user', () => {
      const userId = `user-max-${testId}`;
      // Add max connections for a user
      for (let i = 0; i < 5; i++) {
        const ws = createMockWs();
        wsManager.addConnection(`project-max-${testId}-${i}`, ws as any, userId);
      }

      // Try to add one more
      const extraWs = createMockWs();
      const result = wsManager.addConnection(`project-max-${testId}-extra`, extraWs as any, userId);
      expect(result).toBe(false);
    });
  });

  describe('removeConnection', () => {
    it('should remove a connection from a project room', () => {
      const mockWs = createMockWs();
      const projectId = `project-remove-${testId}`;
      wsManager.addConnection(projectId, mockWs as any, `user-remove-${testId}`);
      expect(wsManager.getConnectionCount(projectId)).toBe(1);

      wsManager.removeConnection(projectId, mockWs as any);
      expect(wsManager.getConnectionCount(projectId)).toBe(0);
    });

    it('should clean up empty rooms', () => {
      const mockWs = createMockWs();
      const projectId = `project-cleanup-${testId}`;
      wsManager.addConnection(projectId, mockWs as any, `user-cleanup-${testId}`);
      wsManager.removeConnection(projectId, mockWs as any);
      expect(wsManager.getConnectionCount(projectId)).toBe(0);
    });
  });

  describe('removeConnectionFromAllRooms', () => {
    it('should remove a connection from all rooms', () => {
      const mockWs = createMockWs();
      const userId = `user-allrooms-${testId}`;
      const projectA = `project-a-${testId}`;
      const projectB = `project-b-${testId}`;

      wsManager.addConnection(projectA, mockWs as any, userId);
      wsManager.addConnection(projectB, mockWs as any, userId);

      wsManager.removeConnectionFromAllRooms(mockWs as any);

      expect(wsManager.getConnectionCount(projectA)).toBe(0);
      expect(wsManager.getConnectionCount(projectB)).toBe(0);
    });
  });

  describe('broadcast', () => {
    it('should send message to all connections in a room', () => {
      const ws1 = createMockWs();
      const ws2 = createMockWs();
      const projectId = `project-broadcast-${testId}`;

      wsManager.addConnection(projectId, ws1 as any, `user-b1-${testId}`);
      wsManager.addConnection(projectId, ws2 as any, `user-b2-${testId}`);

      const message = {
        type: 'event:new' as const,
        projectId,
        payload: { events: [] },
        timestamp: new Date().toISOString()
      };

      wsManager.broadcast(projectId, message);

      expect(ws1.send).toHaveBeenCalledWith(JSON.stringify(message));
      expect(ws2.send).toHaveBeenCalledWith(JSON.stringify(message));
    });

    it('should not send to connections in other rooms', () => {
      const ws1 = createMockWs();
      const ws2 = createMockWs();
      const projectX = `project-x-${testId}`;
      const projectY = `project-y-${testId}`;

      wsManager.addConnection(projectX, ws1 as any, `user-x-${testId}`);
      wsManager.addConnection(projectY, ws2 as any, `user-y-${testId}`);

      const message = {
        type: 'event:new' as const,
        projectId: projectX,
        payload: { events: [] },
        timestamp: new Date().toISOString()
      };

      wsManager.broadcast(projectX, message);

      expect(ws1.send).toHaveBeenCalled();
      expect(ws2.send).not.toHaveBeenCalled();
    });

    it('should skip closed connections', () => {
      const wsOpen = createMockWs();
      const wsClosed = { readyState: 3, send: vi.fn() }; // CLOSED
      const projectId = `project-mixed-${testId}`;

      wsManager.addConnection(projectId, wsOpen as any, `user-open-${testId}`);
      wsManager.addConnection(projectId, wsClosed as any, `user-closed-${testId}`);

      const message = {
        type: 'event:new' as const,
        projectId,
        payload: { events: [] },
        timestamp: new Date().toISOString()
      };

      wsManager.broadcast(projectId, message);

      expect(wsOpen.send).toHaveBeenCalled();
      expect(wsClosed.send).not.toHaveBeenCalled();
    });
  });

  describe('scheduleStatsUpdate', () => {
    it('should debounce stats updates', { timeout: 10000 }, async () => {
      const ws = createMockWs();
      const projectId = `project-stats-${testId}`;
      wsManager.addConnection(projectId, ws as any, `user-stats-${testId}`);

      // Schedule multiple updates
      wsManager.scheduleStatsUpdate(projectId);
      wsManager.scheduleStatsUpdate(projectId);
      wsManager.scheduleStatsUpdate(projectId);

      // Wait for debounced stats to arrive (poll instead of fixed delay)
      await vi.waitFor(() => {
        expect(ws.send).toHaveBeenCalledTimes(1);
      }, { timeout: 5000, interval: 100 });

      const sentMessage = JSON.parse(ws.send.mock.calls[0]![0]);
      expect(sentMessage.type).toBe('stats:quick');
      expect(sentMessage.payload).toEqual({
        total: '100',
        todayEvents: '10',
        uniqueSessions: '5',
        uniquePages: '3'
      });
    });
  });

  describe('pending_2fa token rejection', () => {
    it('should identify pending_2fa tokens via signPending2FAToken', () => {
      const payload = { id: 'user-1', email: 'test@test.com', role: 'user' };
      const pendingToken = signPending2FAToken(payload);
      const fullToken = signToken(payload);

      // Pending token should contain pending_2fa flag
      const decoded = verifyToken(pendingToken) as any;
      expect(decoded.pending_2fa).toBe(true);

      // Full token should not have pending_2fa
      const fullDecoded = verifyToken(fullToken) as any;
      expect(fullDecoded.pending_2fa).toBeUndefined();
    });
  });

  describe('disabled user identification', () => {
    it('should create tokens that can be checked against disabled status', () => {
      const payload = { id: 'user-disabled', email: 'disabled@test.com', role: 'user' };
      const token = signToken(payload);
      const decoded = verifyToken(token) as any;

      // Token is valid and contains user ID that can be checked against DB
      expect(decoded).not.toBeNull();
      expect(decoded.id).toBe('user-disabled');
      // The websocket routes.ts now checks disabled status in DB after verifying token
      // This test confirms the token contains the user ID needed for that check
    });
  });

  describe('broadcastError', () => {
    it('should broadcast an error event to room subscribers', () => {
      const ws = createMockWs();
      const projectId = `project-error-${testId}`;
      wsManager.addConnection(projectId, ws as any, `user-err-${testId}`);

      wsManager.broadcastError(projectId, {
        message: 'ReferenceError: foo is not defined',
        url: 'http://test.com/page',
        filename: 'app.js',
        lineno: 42
      });

      expect(ws.send).toHaveBeenCalledTimes(1);
      const msg = JSON.parse(ws.send.mock.calls[0]![0]);
      expect(msg.type).toBe('error:new');
      expect(msg.payload.message).toContain('ReferenceError');
    });
  });

  describe('active sessions', () => {
    it('should track and return active sessions', async () => {
      const ws = createMockWs();
      const projectId = `project-sessions-${testId}`;
      wsManager.addConnection(projectId, ws as any, `user-sess-${testId}`);

      await wsManager.updateSessionActivity(projectId, 'sess-1', 'http://test.com/');

      const sessions = await wsManager.getActiveSessions(projectId);
      expect(sessions.length).toBe(1);
      expect(sessions[0]!.sessionId).toBe('sess-1');
      expect(sessions[0]!.currentUrl).toBe('http://test.com/');
    });

    it('should broadcast session:active on new session', async () => {
      const ws = createMockWs();
      const projectId = `project-sessbc-${testId}`;
      wsManager.addConnection(projectId, ws as any, `user-sessbc-${testId}`);

      await wsManager.updateSessionActivity(projectId, 'sess-new', 'http://test.com/');

      expect(ws.send).toHaveBeenCalled();
      const msg = JSON.parse(ws.send.mock.calls[0]![0]);
      expect(msg.type).toBe('session:active');
      expect(msg.payload.isNew).toBe(true);
    });

    it('should return active session count', async () => {
      const projectId = `project-sesscount-${testId}`;
      await wsManager.updateSessionActivity(projectId, `count-1-${testId}`, 'http://test.com/a');
      await wsManager.updateSessionActivity(projectId, `count-2-${testId}`, 'http://test.com/b');

      expect(await wsManager.getActiveSessionCount(projectId)).toBe(2);
    });
  });

  describe('getTotalConnections', () => {
    it('should return total connections across all rooms', () => {
      const ws1 = createMockWs();
      const ws2 = createMockWs();
      const ws3 = createMockWs();

      wsManager.addConnection(`project-total-1-${testId}`, ws1 as any, `user-t1-${testId}`);
      wsManager.addConnection(`project-total-2-${testId}`, ws2 as any, `user-t2-${testId}`);
      wsManager.addConnection(`project-total-2-${testId}`, ws3 as any, `user-t3-${testId}`);

      expect(wsManager.getTotalConnections()).toBeGreaterThanOrEqual(3);
    });
  });
});
