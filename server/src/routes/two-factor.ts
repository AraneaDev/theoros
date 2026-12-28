import type { FastifyInstance } from 'fastify';
import { query, withTransaction } from '../db.js';
import { signToken } from '../auth.js';
import { authenticatePending2FA, type AuthRequest } from '../middleware/auth.js';
import { internalError, badRequest, unauthorized } from '../utils/errors.js';
import {
  generateSecret,
  verifyTOTPCode,
  generateTOTPUri,
  generateQRCodeDataURL,
  generateBackupCodes,
  hashBackupCodes,
  verifyBackupCode,
} from '../totp.js';
import { encrypt, decrypt, isEncrypted } from '../crypto.js';
import { InternalServerError } from '../../../shared/errors.js';

/** Decrypt TOTP secret -- requires TOTP_ENCRYPTION_KEY to be set. */
function decryptSecret(secret: string): string {
  if (!isEncrypted(secret)) return secret; // Plaintext (pre-migration legacy data)
  if (!process.env.TOTP_ENCRYPTION_KEY) {
    throw new InternalServerError('TOTP_ENCRYPTION_KEY is required to decrypt 2FA secrets. Set it and restart.');
  }
  return decrypt(secret);
}

/** Encrypt TOTP secret -- requires TOTP_ENCRYPTION_KEY to be set. */
function encryptSecret(secret: string): string {
  if (!process.env.TOTP_ENCRYPTION_KEY) {
    throw new InternalServerError('TOTP_ENCRYPTION_KEY is required to set up 2FA. Set it and restart.');
  }
  return encrypt(secret);
}

/** Register two-factor authentication setup, verification, and backup code routes. */
export default async function twoFactorRoutes(fastify: FastifyInstance) {

  // GET /auth/2fa/setup - Generate TOTP secret and QR code
  fastify.get('/auth/2fa/setup', {
    preHandler: [authenticatePending2FA],
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;
      const secret = generateSecret();

      // Store the secret in the database (encrypted if key available, not yet enabled)
      await query('UPDATE users SET totp_secret = $1 WHERE id = $2', [encryptSecret(secret), user.id]);

      const uri = generateTOTPUri(user.email, secret);
      const qr_code = await generateQRCodeDataURL(uri);

      return { secret, qr_code };
    } catch (error) {
      return internalError(request, reply, '2FA setup error', error);
    }
  });

  // POST /auth/2fa/verify-setup - Verify first TOTP code and enable 2FA
  fastify.post<{ Body: { code: string } }>('/auth/2fa/verify-setup', {
    preHandler: [authenticatePending2FA],
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;
      const { code } = request.body;

      if (!code || typeof code !== 'string' || code.length > 20) {
        return badRequest(reply, 'Verification code is required');
      }

      if (!/^\d{6}$/.test(code)) {
        return badRequest(reply, 'Invalid verification code format');
      }

      // Get the stored secret and decrypt
      const result = await query('SELECT totp_secret FROM users WHERE id = $1', [user.id]);
      const encryptedSecret = result.rows[0]?.totp_secret;

      if (!encryptedSecret) {
        return badRequest(reply, '2FA setup not initiated');
      }

      const secret = decryptSecret(encryptedSecret);

      // Verify the code
      const valid = verifyTOTPCode(secret, user.email, code);
      if (!valid) {
        return unauthorized(reply, 'Invalid verification code');
      }

      // Generate backup codes
      const backupCodes = generateBackupCodes();
      const hashedCodes = await hashBackupCodes(backupCodes);

      // Enable 2FA and store hashed backup codes
      await query(
        'UPDATE users SET totp_enabled = TRUE, backup_codes = $1 WHERE id = $2',
        [JSON.stringify(hashedCodes), user.id]
      );

      // Issue full token
      const userPayload = { id: user.id, email: user.email, role: user.role };
      const token = signToken(userPayload);

      return { token, backup_codes: backupCodes, user: userPayload };
    } catch (error) {
      return internalError(request, reply, '2FA verify-setup error', error);
    }
  });

  // POST /auth/2fa/verify - Verify TOTP code during login
  fastify.post<{ Body: { code: string } }>('/auth/2fa/verify', {
    preHandler: [authenticatePending2FA],
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;
      const { code } = request.body;

      if (!code || typeof code !== 'string' || code.length > 20) {
        return badRequest(reply, 'Verification code is required');
      }

      if (!/^[a-zA-Z0-9]+$/.test(code)) {
        return badRequest(reply, 'Invalid verification code format');
      }

      // Get user's TOTP secret and backup codes
      const result = await query(
        'SELECT totp_secret, backup_codes FROM users WHERE id = $1',
        [user.id]
      );
      const row = result.rows[0];

      if (!row?.totp_secret) {
        return badRequest(reply, '2FA is not configured');
      }

      // Try TOTP verification first (decrypt the stored secret)
      const totpSecret = decryptSecret(row.totp_secret);
      const totpValid = verifyTOTPCode(totpSecret, user.email, code);

      if (totpValid) {
        const userPayload = { id: user.id, email: user.email, role: user.role };
        const token = signToken(userPayload);
        return { token, user: userPayload };
      }

      // Try backup code verification (atomic to prevent TOCTOU race)
      if (row.backup_codes) {
        const hashes: string[] = JSON.parse(row.backup_codes);
        const matchIndex = await verifyBackupCode(code, hashes);

        if (matchIndex >= 0) {
          // Atomically remove used backup code within a transaction
          const updated = await withTransaction(async (client) => {
            const freshRow = await client.query(
              'SELECT backup_codes FROM users WHERE id = $1 FOR UPDATE',
              [user.id]
            );
            const freshHashes: string[] = JSON.parse(freshRow.rows[0]?.backup_codes || '[]');
            if (matchIndex < freshHashes.length) {
              freshHashes.splice(matchIndex, 1);
              await client.query(
                'UPDATE users SET backup_codes = $1 WHERE id = $2',
                [JSON.stringify(freshHashes), user.id]
              );
              return true;
            }
            return false;
          });

          if (updated) {
            const userPayload = { id: user.id, email: user.email, role: user.role };
            const token = signToken(userPayload);
            return { token, user: userPayload };
          }
        }
      }

      return unauthorized(reply, 'Invalid verification code');
    } catch (error) {
      return internalError(request, reply, '2FA verify error', error);
    }
  });
}
