import type { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db.js';
import { authenticate, invalidateAuthCache, type AuthRequest } from '../middleware/auth.js';
import { hashPassword, comparePassword } from '../auth.js';
import { internalError, badRequest, forbidden, unauthorized } from '../utils/errors.js';
import { DEMO_USER_EMAIL } from '../middleware/demo-protection.js';
import { validatePasswordStrength, MAX_PASSWORD_LENGTH } from '../utils/validation.js';

/** Register account profile and password management routes. */
export default async function accountRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /account/profile - Get the current user's profile. Auth required.
   * @returns {{ data: { id, email, role, totp_enabled, created_at } }}
   * @throws {401} User not found */
  fastify.get('/account/profile', async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;
      const result = await query(
        'SELECT id, email, role, totp_enabled, created_at FROM users WHERE id = $1',
        [user.id]
      );
      if ((result.rowCount ?? 0) === 0) {
        return unauthorized(reply, 'User not found');
      }
      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error fetching profile', error);
    }
  });

  /** PUT /account/password - Change the current user's password. Auth required.
   * @param {string} body.currentPassword - Current password for verification
   * @param {string} body.newPassword - New password (strength validated)
   * @returns {{ success: boolean }}
   * @throws {400} Incorrect current password or weak new password; {403} Demo user blocked */
  fastify.put<{ Body: { currentPassword: string; newPassword: string } }>('/account/password', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute',
        keyGenerator: (request: FastifyRequest) => {
          // Rate limit by user ID (from JWT) rather than IP to prevent shared-IP issues
          return (request as AuthRequest).user?.id || request.ip;
        }
      }
    }
  }, async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;
      const { currentPassword, newPassword } = request.body || {};

      if (!currentPassword || !newPassword) {
        return badRequest(reply, 'Current password and new password are required');
      }

      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
        return badRequest(reply, 'Passwords must be strings');
      }

      if (currentPassword.length > MAX_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
        return badRequest(reply, `Password must be ${MAX_PASSWORD_LENGTH} characters or less`);
      }

      // Block demo user
      if (user.email === DEMO_USER_EMAIL) {
        return forbidden(reply, 'Demo accounts cannot change password');
      }

      // Verify current password
      const userResult = await query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
      if ((userResult.rowCount ?? 0) === 0) {
        return unauthorized(reply, 'User not found');
      }

      const match = await comparePassword(currentPassword, userResult.rows[0].password_hash);
      if (!match) {
        return badRequest(reply, 'Current password is incorrect');
      }

      // Validate new password strength
      const passwordCheck = validatePasswordStrength(newPassword);
      if (!passwordCheck.valid) {
        return badRequest(reply, passwordCheck.error!);
      }

      const hash = await hashPassword(newPassword);
      await query('UPDATE users SET password_hash = $1, token_valid_after = NOW() WHERE id = $2', [hash, user.id]);
      await invalidateAuthCache(user.id);

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error changing password', error);
    }
  });
}
