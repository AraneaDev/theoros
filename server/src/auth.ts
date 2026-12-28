/**
 * Authentication utilities: password hashing (bcrypt) and JWT token management.
 *
 * - Passwords are hashed with bcrypt (12 rounds).
 * - JWTs are signed with `JWT_SECRET` (min 32 chars, enforced at startup).
 * - Token expiry is configurable via the `session_timeout_hours` setting (default 8h).
 * - `signPending2FAToken` issues a short-lived (5 min) token with `pending_2fa: true`
 *   that only grants access to the 2FA verification endpoint.
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getSetting } from './settings.js';
import { InternalServerError } from '../../shared/errors.js';
import { createServiceLogger } from './utils/logger.js';

const log = createServiceLogger('auth');

const SECRET = process.env.JWT_SECRET;
const MIN_SECRET_LENGTH = 32;
const BCRYPT_ROUNDS = 12;

if (!SECRET) {
  throw new InternalServerError('FATAL: JWT_SECRET environment variable is required');
}

if (SECRET.length < MIN_SECRET_LENGTH) {
  throw new InternalServerError(`FATAL: JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters for security`);
}

/** Hash a plaintext password with bcrypt. */
export const hashPassword = async (password: string) => {
  return await bcrypt.hash(password, BCRYPT_ROUNDS);
};

/** Compare a plaintext password against a bcrypt hash. */
export const comparePassword = async (password: string, hash: string) => {
  return await bcrypt.compare(password, hash);
};

/** Sign a full-access JWT. Expiry is driven by the `session_timeout_hours` setting. */
export const signToken = (payload: object) => {
  const hours = getSetting<number>('session_timeout_hours');
  return jwt.sign(payload, SECRET, { algorithm: 'HS256', expiresIn: `${hours}h` });
};

/** Sign a short-lived JWT (5 min) with `pending_2fa: true` for the 2FA verification step. */
export const signPending2FAToken = (payload: object) => {
  return jwt.sign({ ...payload, pending_2fa: true }, SECRET, { algorithm: 'HS256', expiresIn: '5m' });
};

/** Verify and decode a JWT. Returns the decoded payload or `null` on failure. */
export const verifyToken = (token: string) => {
  try {
    return jwt.verify(token, SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    log.debug({ reason: (error as Error).message }, 'Token verification failed');
    return null;
  }
};