/**
 * TOTP (Time-based One-Time Password) utilities for two-factor authentication.
 *
 * Flow:
 *  1. `generateSecret()` → 160-bit Base32 secret
 *  2. `generateTOTPUri()` → otpauth:// URI for the authenticator app
 *  3. `generateQRCodeDataURL()` → data URL of the QR code
 *  4. `generateBackupCodes()` → 8 random hex codes (each bcrypt-hashed before storage)
 *  5. User scans QR, enters code → `verifyTOTPCode()` validates (window ±1 period)
 *  6. Backup codes verified via `verifyBackupCode()` (returns index or -1)
 */
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 12;
const APP_NAME = 'UsageTracker';

/** Generate a 160-bit Base32 TOTP secret. */
export function generateSecret(): string {
  const secret = new OTPAuth.Secret({ size: 20 }); // 160-bit
  return secret.base32;
}

/** Verify a TOTP code against a secret with a window of plus or minus one period. */
export function verifyTOTPCode(secret: string, email: string, code: string): boolean {
  const totp = new OTPAuth.TOTP({
    issuer: APP_NAME,
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

  const delta = totp.validate({ token: code, window: 1 });
  return delta !== null;
}

/** Generate an otpauth:// URI for use with authenticator apps. */
export function generateTOTPUri(email: string, secret: string): string {
  const totp = new OTPAuth.TOTP({
    issuer: APP_NAME,
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

  return totp.toString();
}

/** Generate a QR code data URL from an otpauth URI. */
export async function generateQRCodeDataURL(uri: string): Promise<string> {
  return QRCode.toDataURL(uri);
}

/** Generate eight random hex backup codes for 2FA recovery. */
export function generateBackupCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    codes.push(crypto.randomBytes(4).toString('hex'));
  }
  return codes;
}

/** Hash an array of backup codes with bcrypt for secure storage. */
export async function hashBackupCodes(codes: string[]): Promise<string[]> {
  return Promise.all(codes.map(code => bcrypt.hash(code, BCRYPT_ROUNDS)));
}

/** Verify a backup code against stored hashes, returning the matched index or -1. */
export async function verifyBackupCode(code: string, hashes: string[]): Promise<number> {
  for (const [i, hash] of hashes.entries()) {
    if (!hash) continue;
    const match = await bcrypt.compare(code, hash);
    if (match) return i;
  }
  return -1;
}
