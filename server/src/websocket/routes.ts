/**
 * WebSocket route handler — `/ws` and `/api/ws` endpoints.
 *
 * ## Client authentication flow
 * 1. Client opens WebSocket connection (origin is validated immediately).
 * 2. Client must send `{ type: 'authenticate', token: '<JWT>' }` within 10 s.
 * 3. Server verifies token and responds with `{ type: 'authenticated' }`.
 * 4. Client sends `{ type: 'subscribe', projectId: '<UUID>' }` to join a room.
 * 5. Server checks project access (admin / owner / member) and responds
 *    with `{ type: 'subscribed', projectId }` on success.
 *
 * Rate limit: max 10 messages/second per connection; excess closes the socket.
 * Message size limit: 4 KB.
 */
import type { FastifyInstance } from 'fastify';
import type { WebsocketHandler } from '@fastify/websocket';
import { verifyToken } from '../auth.js';
import { query } from '../db.js';
import { wsManager } from './manager.js';

interface WSClientMessage {
  type: 'subscribe' | 'unsubscribe' | 'subscribe-logs' | 'unsubscribe-logs' | 'ping' | 'authenticate';
  projectId?: string;
  token?: string;
}

interface DecodedToken {
  id: string;
  email: string;
  role: string;
  pending_2fa?: boolean;
}

// WebSocket close codes
const WS_CLOSE_AUTH_FAILED = 4001;
const WS_CLOSE_ORIGIN_DENIED = 4002;
const WS_CLOSE_RATE_LIMITED = 4029;

const PING_INTERVAL_MS = 30000;
const MAX_MESSAGES_PER_SECOND = 10;
const MAX_MESSAGE_SIZE = 4096; // 4KB max message size
const AUTH_TIMEOUT_MS = 10000; // 10 seconds to authenticate

// Get allowed origins from env or use defaults
function getAllowedOrigins(): string[] {
  const origins = process.env.CORS_ORIGINS;
  if (origins) {
    return origins.split(',').map(o => o.trim().toLowerCase());
  }
  return ['http://localhost:5173', 'http://localhost:3000'];
}

// Validate WebSocket origin
function isOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) {
    // In development, allow missing origin only for localhost connections
    if (process.env.NODE_ENV !== 'production') {
      // Check Host header to ensure it's localhost
      const isLocalhost = host && (
        host.startsWith('localhost') ||
        host.startsWith('127.0.0.1') ||
        host.startsWith('[::1]')
      );
      return !!isLocalhost;
    }
    return false; // In production, always require origin
  }
  const allowedOrigins = getAllowedOrigins();
  const normalizedOrigin = origin.toLowerCase();
  return allowedOrigins.some(allowed => {
    // Exact match
    if (allowed === normalizedOrigin) return true;
    // Wildcard subdomain match - must check for proper subdomain boundary
    if (allowed.startsWith('*.')) {
      const domain = allowed.slice(2); // e.g., "example.com" from "*.example.com"
      // Extract hostname from origin (e.g., "sub.example.com" from "https://sub.example.com")
      let hostname: string;
      try {
        hostname = new URL(normalizedOrigin).hostname;
      } catch {
        return false;
      }
      // Must be exact match or proper subdomain (with dot boundary)
      // This prevents "attackerexample.com" from matching "*.example.com"
      return hostname === domain || hostname.endsWith('.' + domain);
    }
    return false;
  });
}

/** Register WebSocket routes for real-time dashboard updates. */
export default async function websocketRoutes(fastify: FastifyInstance) {
  const handler: WebsocketHandler = async (socket, request) => {
    // Validate origin to prevent CSRF attacks
    const origin = request.headers.origin;
    const host = request.headers.host;
    if (!isOriginAllowed(origin, host)) {
      socket.close(WS_CLOSE_ORIGIN_DENIED, 'Origin not allowed');
      return;
    }

    // Authentication state - require 'authenticate' message instead of URL token
    let isAuthenticated = false;
    let userId: string | null = null;
    let userRole: string | null = null;
    let currentProjectId: string | null = null;

    // Rate limiting state
    let messageCount = 0;
    let lastMessageReset = Date.now();

    // Auth timeout - close connection if not authenticated within timeout
    const authTimeout = setTimeout(() => {
      if (!isAuthenticated) {
        socket.close(WS_CLOSE_AUTH_FAILED, 'Authentication timeout');
      }
    }, AUTH_TIMEOUT_MS);

    // Ping/pong keepalive
    const pingInterval = setInterval(() => {
      if (socket.readyState === 1) { // WebSocket.OPEN
        socket.ping();
      }
    }, PING_INTERVAL_MS);

    // Handle incoming messages
    socket.on('message', async (data: Buffer) => { // eslint-disable-line sonarjs/cognitive-complexity
      // Validate message size
      if (data.length > MAX_MESSAGE_SIZE) {
        socket.send(JSON.stringify({
          type: 'error',
          payload: { message: 'Message too large' },
          timestamp: new Date().toISOString()
        }));
        return;
      }

      // Rate limiting
      const now = Date.now();
      if (now - lastMessageReset > 1000) {
        messageCount = 0;
        lastMessageReset = now;
      }
      messageCount++;
      if (messageCount > MAX_MESSAGES_PER_SECOND) {
        socket.close(WS_CLOSE_RATE_LIMITED, 'Rate limit exceeded');
        return;
      }

      try {
        const message: WSClientMessage = JSON.parse(data.toString());

        // Handle authentication - must be first message
        if (message.type === 'authenticate') {
          if (isAuthenticated) {
            socket.send(JSON.stringify({
              type: 'error',
              payload: { message: 'Already authenticated' },
              timestamp: new Date().toISOString()
            }));
            return;
          }

          const token = message.token;
          if (!token) {
            socket.close(WS_CLOSE_AUTH_FAILED, 'Missing authentication token');
            return;
          }

          // Validate token format (should be JWT format)
          if (token.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
            socket.close(WS_CLOSE_AUTH_FAILED, 'Invalid token format');
            return;
          }

          // Verify JWT token
          const decoded = verifyToken(token) as DecodedToken | null;
          if (!decoded) {
            socket.close(WS_CLOSE_AUTH_FAILED, 'Invalid authentication token');
            return;
          }

          if (decoded.pending_2fa) {
            socket.close(WS_CLOSE_AUTH_FAILED, '2FA verification required');
            return;
          }

          // Check if user account is disabled and token isn't revoked (fail-closed: deny on DB error)
          try {
            const userCheck = await query('SELECT disabled, role, token_valid_after FROM users WHERE id = $1', [decoded.id]);
            if (userCheck.rows[0]?.disabled) {
              socket.close(WS_CLOSE_AUTH_FAILED, 'Account disabled');
              return;
            }
            // Reject tokens issued before token_valid_after (revocation check)
            const tokenValidAfter = userCheck.rows[0]?.token_valid_after;
            if (tokenValidAfter) {
              const iat = (decoded as DecodedToken & { iat?: number }).iat;
              if (iat && iat <= Math.floor(new Date(tokenValidAfter).getTime() / 1000)) {
                socket.close(WS_CLOSE_AUTH_FAILED, 'Token revoked');
                return;
              }
            }
            // Use DB role instead of JWT claim to catch demotions
            if (userCheck.rows[0]?.role) {
              decoded.role = userCheck.rows[0].role;
            }
          } catch {
            socket.close(WS_CLOSE_AUTH_FAILED, 'Authentication failed');
            return;
          }

          isAuthenticated = true;
          userId = decoded.id;
          userRole = decoded.role;
          clearTimeout(authTimeout); // Clear auth timeout on successful auth

          socket.send(JSON.stringify({
            type: 'authenticated',
            timestamp: new Date().toISOString()
          }));
          return;
        }

        // Require authentication for all other messages
        if (!isAuthenticated || !userId) {
          socket.send(JSON.stringify({
            type: 'error',
            payload: { message: 'Authentication required' },
            timestamp: new Date().toISOString()
          }));
          return;
        }

        switch (message.type) {
          case 'subscribe': {
            if (!message.projectId) {
              socket.send(JSON.stringify({
                type: 'error',
                payload: { message: 'Project ID required for subscription' },
                timestamp: new Date().toISOString()
              }));
              return;
            }

            // Validate projectId format (UUID)
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (!uuidRegex.test(message.projectId)) {
              socket.send(JSON.stringify({
                type: 'error',
                payload: { message: 'Invalid project ID format' },
                timestamp: new Date().toISOString()
              }));
              return;
            }

            // Check project access - admin, owner, or member
            const result = userRole === 'admin'
              ? await query('SELECT id FROM projects WHERE id = $1', [message.projectId])
              : await query(
                  `SELECT p.id FROM projects p
                   LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = $2
                   WHERE p.id = $1 AND (p.owner_id = $2 OR pm.user_id = $2)`,
                  [message.projectId, userId]
                );

            if ((result.rowCount ?? 0) === 0) {
              socket.send(JSON.stringify({
                type: 'error',
                payload: { message: 'Project not found or access denied' },
                timestamp: new Date().toISOString()
              }));
              return;
            }

            // Unsubscribe from previous project if any
            if (currentProjectId) {
              wsManager.removeConnection(currentProjectId, socket);
            }

            // Subscribe to new project
            const success = wsManager.addConnection(message.projectId, socket, userId);
            if (!success) {
              socket.close(WS_CLOSE_RATE_LIMITED, 'Too many connections');
              return;
            }

            currentProjectId = message.projectId;

            socket.send(JSON.stringify({
              type: 'subscribed',
              projectId: message.projectId,
              timestamp: new Date().toISOString()
            }));
            break;
          }

          case 'unsubscribe': {
            if (currentProjectId) {
              wsManager.removeConnection(currentProjectId, socket);
              currentProjectId = null;
            }
            socket.send(JSON.stringify({
              type: 'unsubscribed',
              timestamp: new Date().toISOString()
            }));
            break;
          }

          case 'subscribe-logs': {
            // Only admins can subscribe to log stream
            if (userRole !== 'admin') {
              socket.send(JSON.stringify({
                type: 'error',
                payload: { message: 'Admin access required for log streaming' },
                timestamp: new Date().toISOString()
              }));
              return;
            }
            wsManager.addLogSubscriber(socket);
            socket.send(JSON.stringify({
              type: 'subscribed-logs',
              timestamp: new Date().toISOString()
            }));
            break;
          }

          case 'unsubscribe-logs': {
            wsManager.removeLogSubscriber(socket);
            socket.send(JSON.stringify({
              type: 'unsubscribed-logs',
              timestamp: new Date().toISOString()
            }));
            break;
          }

          case 'ping': {
            socket.send(JSON.stringify({
              type: 'pong',
              timestamp: new Date().toISOString()
            }));
            break;
          }

          default: {
            socket.send(JSON.stringify({
              type: 'error',
              payload: { message: 'Unknown message type' },
              timestamp: new Date().toISOString()
            }));
          }
        }
      } catch {
        socket.send(JSON.stringify({
          type: 'error',
          payload: { message: 'Invalid message format' },
          timestamp: new Date().toISOString()
        }));
        return;
      }
    });

    // Cleanup on close
    socket.on('close', () => {
      clearTimeout(authTimeout);
      clearInterval(pingInterval);
      wsManager.removeConnectionFromAllRooms(socket);
    });

    socket.on('error', (err) => {
      fastify.log.error({ err }, 'WebSocket error');
      clearTimeout(authTimeout);
      clearInterval(pingInterval);
      wsManager.removeConnectionFromAllRooms(socket);
    });
  };

  // The dashboard connects next to the API, direct clients use /ws
  fastify.get('/ws', { websocket: true }, handler);
  fastify.get('/api/ws', { websocket: true }, handler);
}
