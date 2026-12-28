import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { comparePassword, hashPassword, signToken, signPending2FAToken } from '../auth.js';
import { authenticate, invalidateAuthCache, type AuthRequest } from '../middleware/auth.js';
import { internalError, unauthorized, badRequest, conflict } from '../utils/errors.js';
import { DEMO_USER_EMAIL } from '../middleware/demo-protection.js';
import { getSetting } from '../settings.js';
import { validateEmail, validatePasswordStrength, MAX_EMAIL_LENGTH, MAX_PASSWORD_LENGTH } from '../utils/validation.js';

/** Register authentication routes for login, registration, and token refresh. */
export default async function authRoutes(fastify: FastifyInstance) {

  /** GET /auth/demo-exists - Check if a demo account exists. No auth.
   * @returns {{ exists: boolean }} */
  fastify.get('/auth/demo-exists', {
    config: {
      rateLimit: {
        max: 30,
        timeWindow: '1 minute'
      }
    }
  }, async (_request, _reply) => {
    try {
      const result = await query('SELECT 1 FROM users WHERE email = $1 LIMIT 1', [DEMO_USER_EMAIL]);
      return { exists: (result.rowCount ?? 0) > 0 };
    } catch {
      // On error, assume no demo account (fail safe)
      return { exists: false };
    }
  });

  /** POST /auth/login - Authenticate user with email/password. No auth.
   * @param {string} body.email - User email
   * @param {string} body.password - User password
   * @returns {{ token, user } | { requires_2fa, pending_token } | { requires_2fa_setup, pending_token }}
   * @throws {400} Missing or invalid fields; {401} Invalid credentials */
  fastify.post<{ Body: { email: string; password: string } }>('/auth/login', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { email, password } = request.body || {};

      if (!email || !password) {
        return badRequest(reply, 'Email and password are required');
      }

      if (typeof email !== 'string' || typeof password !== 'string') {
        return badRequest(reply, 'Email and password must be strings');
      }

      if (email.length > MAX_EMAIL_LENGTH) {
        return badRequest(reply, 'Invalid credentials');
      }

      if (password.length > MAX_PASSWORD_LENGTH) {
        return badRequest(reply, 'Invalid credentials');
      }

      if (!validateEmail(email)) {
        return badRequest(reply, 'Invalid credentials');
      }

      const result = await query('SELECT id, email, password_hash, role, totp_enabled, failed_login_attempts, locked_until FROM users WHERE email = $1', [email]);

      // Use same generic message for both cases (prevents email enumeration)
      if ((result.rowCount ?? 0) === 0) {
        return unauthorized(reply, 'Invalid credentials');
      }

      const user = result.rows[0];

      // Check account lockout — return same generic message to prevent email enumeration
      if (user.locked_until && new Date(user.locked_until) > new Date()) {
        return unauthorized(reply, 'Invalid credentials');
      }

      const match = await comparePassword(password, user.password_hash);

      if (!match) {
        // Increment failed attempts; lock after 10 consecutive failures for 15 minutes
        const attempts = (user.failed_login_attempts || 0) + 1;
        await (attempts >= 10 ? query(
            'UPDATE users SET failed_login_attempts = $1, locked_until = NOW() + INTERVAL \'15 minutes\' WHERE id = $2',
            [attempts, user.id]
          ) : query('UPDATE users SET failed_login_attempts = $1 WHERE id = $2', [attempts, user.id]));
        return unauthorized(reply, 'Invalid credentials');
      }

      // Reset failed attempts on successful login
      if (user.failed_login_attempts > 0) {
        await query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]);
      }

      const userPayload = { id: user.id, email: user.email, role: user.role };

      // Demo user bypasses 2FA
      if (user.email === DEMO_USER_EMAIL) {
        const token = signToken(userPayload);
        return { token, user: userPayload };
      }

      // User has 2FA enabled - require verification
      // Note: user object intentionally omitted to prevent data leaks before 2FA completion
      if (user.totp_enabled === true) {
        const pending_token = signPending2FAToken(userPayload);
        return { requires_2fa: true, pending_token };
      }

      // User has no 2FA set up - check if 2FA is required by settings
      if (!getSetting<boolean>('require_2fa')) {
        const token = signToken(userPayload);
        return { token, user: userPayload };
      }

      const pending_token = signPending2FAToken(userPayload);
      return { requires_2fa_setup: true, pending_token };
    } catch (error) {
      return internalError(request, reply, 'Login error', error);
    }
  });

  /** POST /auth/logout - Invalidate all tokens for the current user. Auth required.
   * @returns {{ success: boolean }} */
  fastify.post('/auth/logout', { preHandler: authenticate }, async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;
      await query('UPDATE users SET token_valid_after = NOW() WHERE id = $1', [user.id]);
      await invalidateAuthCache(user.id);
      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Logout error', error);
    }
  });

  /** POST /auth/refresh - Issue a fresh token for the current user. Auth required.
   * Uses the existing authenticate middleware which enforces: non-expired token,
   * non-pending-2FA, non-disabled account, token_valid_after check, and role re-verification.
   * @returns {{ token, user }} */
  fastify.post('/auth/refresh', { preHandler: authenticate }, async (request, _reply) => {
    const user = (request as AuthRequest).user!;
    const token = signToken({ id: user.id, email: user.email, role: user.role });
    return { token, user: { id: user.id, email: user.email, role: user.role } };
  });

  /** GET /auth/registration-status - Check if public registration or invite-based registration is available. No auth.
   * @returns {{ open_registration: boolean }} */
  fastify.get('/auth/registration-status', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } }
  }, async () => {
    return { open_registration: getSetting<boolean>('allow_registration') };
  });

  /** POST /auth/register - Register a new user account. No auth.
   * Requires either open registration (allow_registration setting) or a valid invite token.
   * @param {string} body.email - User email
   * @param {string} body.password - User password (strength validated)
   * @param {string} [body.invite_token] - Invite token (required if open registration is disabled)
   * @returns {{ token, user }}
   * @throws {400} Invalid fields, weak password, or invalid/expired invite; {409} Email exists */
  fastify.post<{ Body: { email: string; password: string; invite_token?: string } }>('/auth/register', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { email, password, invite_token } = request.body || {};

      if (!email || !password) {
        return badRequest(reply, 'Email and password are required');
      }

      if (typeof email !== 'string' || typeof password !== 'string') {
        return badRequest(reply, 'Email and password must be strings');
      }

      if (email.length > MAX_EMAIL_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
        return badRequest(reply, 'Invalid input');
      }

      const trimmedEmail = email.trim().toLowerCase();
      if (!validateEmail(trimmedEmail)) {
        return badRequest(reply, 'Invalid email format');
      }

      const passwordCheck = validatePasswordStrength(password);
      if (!passwordCheck.valid) {
        return badRequest(reply, passwordCheck.error!);
      }

      const openRegistration = getSetting<boolean>('allow_registration');
      let assignedRole = 'user';

      // If not open registration, require a valid invite token
      if (!openRegistration) {
        if (!invite_token || typeof invite_token !== 'string') {
          return badRequest(reply, 'Registration is not open. An invite token is required.');
        }

        const inviteResult = await query(
          `SELECT id, email, role, expires_at, used_at FROM invite_tokens WHERE token = $1`,
          [invite_token]
        );

        if ((inviteResult.rowCount ?? 0) === 0) {
          return badRequest(reply, 'Invalid invite token');
        }

        const invite = inviteResult.rows[0];

        if (invite.used_at) {
          return badRequest(reply, 'This invite has already been used');
        }

        if (new Date(invite.expires_at) < new Date()) {
          return badRequest(reply, 'This invite has expired');
        }

        // If invite is locked to a specific email, enforce it
        if (invite.email && invite.email !== trimmedEmail) {
          return badRequest(reply, 'This invite is for a different email address');
        }

        assignedRole = invite.role || 'user';
      }

      // Check email uniqueness
      const existing = await query('SELECT id FROM users WHERE email = $1', [trimmedEmail]);
      if ((existing.rowCount ?? 0) > 0) {
        return conflict(reply, 'An account with this email already exists');
      }

      const hash = await hashPassword(password);
      let result;
      try {
        result = await query(
          'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, email, role, created_at',
          [trimmedEmail, hash, assignedRole]
        );
      } catch (error: unknown) {
        const dbErr = error as { code?: string };
        if (dbErr.code === '23505') {
          return conflict(reply, 'An account with this email already exists');
        }
        throw error;
      }

      const newUser = result.rows[0];

      // Mark invite as used (if applicable)
      if (invite_token && !openRegistration) {
        await query(
          'UPDATE invite_tokens SET used_at = NOW(), used_by = $1 WHERE token = $2',
          [newUser.id, invite_token]
        );
      }

      const userPayload = { id: newUser.id, email: newUser.email, role: newUser.role };

      // Check if 2FA is required
      if (getSetting<boolean>('require_2fa')) {
        const pending_token = signPending2FAToken(userPayload);
        return { requires_2fa_setup: true, pending_token };
      }

      const token = signToken(userPayload);
      return { token, user: userPayload };
    } catch (error) {
      return internalError(request, reply, 'Registration error', error);
    }
  });
}