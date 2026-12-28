/**
 * Authentication middleware for Fastify route handlers.
 *
 * - `authenticate`: Validates the Bearer JWT, attaches `request.user`, checks
 *   for pending 2FA and disabled accounts. Returns 401 on any failure.
 * - `authenticatePending2FA`: Like `authenticate` but allows `pending_2fa` tokens
 *   (used exclusively by the 2FA verification endpoint).
 * - `requireAdmin`: Pre-handler that returns 403 unless `request.user.role === 'admin'`.
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import { verifyToken } from '../auth.js';
import { query } from '../db.js';
import { getRedis } from '../redis.js';
import { unauthorized, forbidden } from '../utils/errors.js';

export interface AuthRequest extends FastifyRequest {
  user?: {
    id: string;
    email: string;
    role: string;
    pending_2fa?: boolean;
  };
}

/**
 * Shared token validation logic used by both authenticate and authenticatePending2FA.
 *
 * @param allowPending2FA - When false (default), tokens with `pending_2fa` are rejected.
 */
async function validateToken(
  request: FastifyRequest,
  reply: FastifyReply,
  options: { allowPending2FA: boolean }
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader) {
    return unauthorized(reply, 'Authentication required');
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return unauthorized(reply, 'Authentication required');
  }
  const decoded = verifyToken(token);

  if (!decoded) {
    return unauthorized(reply, 'Authentication required');
  }

  // Runtime validation of JWT payload fields
  const payload = decoded as Record<string, unknown>;
  if (!payload.id || typeof payload.id !== 'string' || !payload.email || typeof payload.email !== 'string') {
    return unauthorized(reply, 'Authentication required');
  }
  const user: AuthRequest['user'] = { id: payload.id as string, email: payload.email as string, role: (payload.role as string) || 'user' };
  if (payload.pending_2fa) user.pending_2fa = true;
  (request as AuthRequest).user = user;

  if (!options.allowPending2FA && user.pending_2fa) {
    return unauthorized(reply, 'Two-factor authentication required');
  }

  // Check if user is disabled and validate token isn't revoked (fail-closed: deny on DB error)
  try {
    let userRow: Record<string, any> | undefined;
    const redis = getRedis();
    const cacheKey = `auth:user:${user.id}`;

    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) userRow = JSON.parse(cached);
      } catch { /* Redis error — fall through to DB */ }
    }

    if (!userRow) {
      const fields = 'disabled, role, token_valid_after';
      const userCheck = await query(`SELECT ${fields} FROM users WHERE id = $1`, [user.id]);
      if (userCheck.rows.length === 0) {
        return unauthorized(reply, 'Authentication required');
      }
      userRow = userCheck.rows[0];
      if (redis && userRow) {
        try { await redis.setex(cacheKey, 30, JSON.stringify(userRow)); } catch { /* ignore */ }
      }
    }

    if (userRow?.disabled) {
      return unauthorized(reply, 'Account disabled');
    }
    // Reject tokens issued before token_valid_after (revocation check)
    const tokenValidAfter = userRow?.token_valid_after;
    if (tokenValidAfter) {
      const iat = (decoded as { iat?: number }).iat;
      if (iat && iat <= Math.floor(new Date(tokenValidAfter).getTime() / 1000)) {
        return unauthorized(reply, 'Authentication required');
      }
    }
    // Re-verify role from DB to catch demotions since JWT was issued (full auth only)
    if (!options.allowPending2FA && userRow?.role) {
      (request as AuthRequest).user!.role = userRow.role;
    }
  } catch (error) {
    request.log.warn({ err: error, userId: user.id }, 'Failed to check user disabled status');
    return unauthorized(reply, 'Authentication required');
  }
}

export const authenticate = async (request: FastifyRequest, reply: FastifyReply) => {
  return validateToken(request, reply, { allowPending2FA: false });
};

export const authenticatePending2FA = async (request: FastifyRequest, reply: FastifyReply) => {
  return validateToken(request, reply, { allowPending2FA: true });
};

/** Invalidate the auth cache for a user (call on password change, 2FA reset, disable/enable). */
export async function invalidateAuthCache(userId: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    try { await redis.del(`auth:user:${userId}`); } catch { /* ignore */ }
  }
}

export const requireAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
  const user = (request as AuthRequest).user;
  if (!user || user.role !== 'admin') {
    // Generic message - don't reveal why access is denied
    return forbidden(reply);
  }
};
