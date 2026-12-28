import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { query } from '../db.js';
import { authenticate, requireAdmin, type AuthRequest } from '../middleware/auth.js';
import { internalError, badRequest, notFound } from '../utils/errors.js';
import { validateUUID, validateEmail } from '../utils/validation.js';

/** Generate a cryptographically secure invite token (32 hex bytes). */
function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/** Register admin invite token management routes. */
export default async function inviteRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireAdmin);

  /** GET /admin/invites - List all invite tokens. Auth required, admin only.
   * @returns {{ data: InviteToken[] }} */
  fastify.get('/admin/invites', async (request, reply) => {
    try {
      const result = await query(`
        SELECT i.id, i.token, i.email, i.role, i.expires_at, i.used_at, i.created_at,
               u.email as created_by_email, u2.email as used_by_email
        FROM invite_tokens i
        LEFT JOIN users u ON i.created_by = u.id
        LEFT JOIN users u2 ON i.used_by = u2.id
        ORDER BY i.created_at DESC
        LIMIT 100
      `);
      return { data: result.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching invites', error);
    }
  });

  /** POST /admin/invites - Create a new invite token. Auth required, admin only.
   * @param {string} [body.email] - Lock invite to specific email
   * @param {string} [body.role=user] - Role for the invited user (admin|user)
   * @param {number} [body.expires_in_hours=72] - Hours until expiration (1-720)
   * @returns {{ token, invite_url, expires_at }} */
  fastify.post<{ Body: { email?: string; role?: string; expires_in_hours?: number } }>('/admin/invites', {
    config: {
      rateLimit: {
        max: 20,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { email, role, expires_in_hours = 72 } = request.body || {};
      const user = (request as AuthRequest).user!;

      // Validate email if provided
      if (email) {
        const trimmed = email.trim().toLowerCase();
        if (!validateEmail(trimmed)) {
          return badRequest(reply, 'Invalid email format');
        }
      }

      // Validate expiration (1-720 hours = 1 hour to 30 days)
      const hours = Math.min(720, Math.max(1, Number(expires_in_hours) || 72));

      const userRole = role === 'admin' ? 'admin' : 'user';
      const token = generateToken();
      const trimmedEmail = email ? email.trim().toLowerCase() : null;

      const result = await query(
        `INSERT INTO invite_tokens (token, email, role, created_by, expires_at)
         VALUES ($1, $2, $3, $4, NOW() + INTERVAL '1 hour' * $5)
         RETURNING id, token, email, role, expires_at, created_at`,
        [token, trimmedEmail, userRole, user.id, hours]
      );

      const invite = result.rows[0];
      return {
        ...invite,
        invite_url: `/register?token=${token}`
      };
    } catch (error) {
      return internalError(request, reply, 'Error creating invite', error);
    }
  });

  /** DELETE /admin/invites/:id - Delete an invite token. Auth required, admin only.
   * @param {string} params.id - Invite token UUID
   * @returns {{ success: boolean }} */
  fastify.delete<{ Params: { id: string } }>('/admin/invites/:id', async (request, reply) => {
    try {
      const { id } = request.params;
      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid invite ID format');
      }

      const result = await query('DELETE FROM invite_tokens WHERE id = $1', [id]);
      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Invite token');
      }

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting invite', error);
    }
  });
}
