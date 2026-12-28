import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import jwt from 'jsonwebtoken';
import authRoutes from '../routes/auth.js';
import twoFactorRoutes from '../routes/two-factor.js';
import * as AuthUtils from '../auth.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockImplementation((key: string) => {
    if (key === 'session_timeout_hours') return 8;
    if (key === 'require_2fa') return false;
    if (key === 'password_min_length') return 12;
    return;
  }),
  loadSettings: vi.fn()
}));

// Mock TOTP for 2FA routes
vi.mock('../totp.js', () => ({
  generateSecret: vi.fn().mockReturnValue('JBSWY3DPEHPK3PXP'),
  verifyTOTPCode: vi.fn().mockReturnValue(false),
  generateTOTPUri: vi.fn().mockReturnValue('otpauth://totp/test'),
  generateQRCodeDataURL: vi.fn().mockResolvedValue('data:image/png;base64,'),
  generateBackupCodes: vi.fn().mockReturnValue(['code1', 'code2']),
  hashBackupCodes: vi.fn().mockResolvedValue(['hash1', 'hash2']),
  verifyBackupCode: vi.fn().mockResolvedValue(-1),
}));

// Mock crypto for 2FA
vi.mock('../crypto.js', () => ({
  encrypt: vi.fn().mockImplementation((s: string) => `enc:${s}`),
  decrypt: vi.fn().mockImplementation((s: string) => s.replace('enc:', '')),
  isEncrypted: vi.fn().mockImplementation((s: string) => s.startsWith('enc:')),
}));

import { query } from '../db.js';

describe('Security — Auth & 2FA', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(authRoutes);
    app.register(twoFactorRoutes);
    await app.ready();
  }, 20000);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  // ---------------------------------------------------------------------------
  // Login Input Validation (~8 tests)
  // ---------------------------------------------------------------------------
  describe('Login Input Validation', () => {
    it('should reject empty string email', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: '', password: 'SomePassword1' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject null email', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: null, password: 'SomePassword1' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject null password', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@test.com', password: null }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject SQL injection in email field', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: "admin'--", password: 'password' }
      });
      // Fails email regex → 400
      expect(res.statusCode).toBe(400);
    });

    it('should reject email at 256 chars (over 255 limit)', async () => {
      const longEmail = 'a'.repeat(250) + '@b.com'; // 256 chars
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: longEmail, password: 'password' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject password at 129 chars (over 128 limit)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@test.com', password: 'A'.repeat(129) }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should not crash on unicode emoji password', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{
        id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user'
      }] });
      vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(false);

      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@test.com', password: '🔑🔒🔐💀' }
      });
      // Should return 401 (wrong password), not crash
      expect(res.statusCode).toBe(401);
    });

    it('should return same error for non-existent email as wrong password (anti-enumeration)', async () => {
      // Non-existent email
      (query as any).mockResolvedValueOnce({ rowCount: 0 });
      const res1 = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'nobody@test.com', password: 'password' }
      });

      vi.clearAllMocks();

      // Wrong password for existing user
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{
        id: 'u1', email: 'exists@test.com', password_hash: 'hash', role: 'user'
      }] });
      vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(false);
      (query as any).mockResolvedValueOnce({}); // failed_login_attempts update

      const res2 = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'exists@test.com', password: 'wrongpassword' }
      });

      expect(res1.statusCode).toBe(401);
      expect(res2.statusCode).toBe(401);
      expect(JSON.parse(res1.body).error).toBe(JSON.parse(res2.body).error);
    });
  });

  // ---------------------------------------------------------------------------
  // Account Lockout (~4 tests)
  // ---------------------------------------------------------------------------
  describe('Account Lockout', () => {
    it('should return 401 with lockout message for locked account', async () => {
      const futureDate = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 'u1', email: 'locked@test.com', password_hash: 'hash', role: 'user',
          locked_until: futureDate, failed_login_attempts: 10
        }]
      });

      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'locked@test.com', password: 'password' }
      });
      expect(res.statusCode).toBe(401);
      expect(JSON.parse(res.body).error).toContain('Invalid credentials');
    });

    it('should increment failed login counter on wrong password', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user',
          failed_login_attempts: 3
        }]
      });
      vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(false);
      (query as any).mockResolvedValueOnce({}); // UPDATE

      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@test.com', password: 'wrong' }
      });
      expect(res.statusCode).toBe(401);

      // Inspect the UPDATE query args: attempts should be 4
      const updateCall = (query as any).mock.calls[1];
      expect(updateCall[1][0]).toBe(4); // 3 + 1
    });

    it('should set locked_until on 10th failed attempt', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user',
          failed_login_attempts: 9
        }]
      });
      vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(false);
      (query as any).mockResolvedValueOnce({}); // UPDATE with lock

      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@test.com', password: 'wrong' }
      });
      expect(res.statusCode).toBe(401);

      // The UPDATE should include locked_until
      const updateCall = (query as any).mock.calls[1];
      const sql = updateCall[0] as string;
      expect(sql).toContain('locked_until');
      expect(updateCall[1][0]).toBe(10); // 9 + 1
    });

    it('should reset failed_login_attempts on successful login', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user',
          failed_login_attempts: 5, totp_enabled: false
        }]
      });
      vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);
      (query as any).mockResolvedValueOnce({}); // Reset failed attempts

      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@test.com', password: 'correct' }
      });
      expect(res.statusCode).toBe(200);

      // Inspect the reset UPDATE
      const resetCall = (query as any).mock.calls[1];
      const sql = resetCall[0] as string;
      expect(sql).toContain('failed_login_attempts = 0');
      expect(sql).toContain('locked_until = NULL');
    });
  });

  // ---------------------------------------------------------------------------
  // JWT Manipulation (~6 tests)
  // ---------------------------------------------------------------------------
  describe('JWT Manipulation', () => {
    it('should reject expired token', async () => {
      const token = jwt.sign(
        { id: 'u1', email: 'test@test.com', role: 'user' },
        process.env.JWT_SECRET!,
        { expiresIn: '-1s' }
      );
      const result = AuthUtils.verifyToken(token);
      expect(result).toBeNull();
    });

    it('should reject random string', async () => {
      const result = AuthUtils.verifyToken('totallyNotAJWT');
      expect(result).toBeNull();
    });

    it('should reject token signed with wrong secret', async () => {
      const token = jwt.sign(
        { id: 'u1', email: 'test@test.com', role: 'user' },
        'wrong-secret-that-is-definitely-not-the-real-one'
      );
      const result = AuthUtils.verifyToken(token);
      expect(result).toBeNull();
    });

    it('should reject tampered payload (role changed, re-encoded)', async () => {
      const token = AuthUtils.signToken({ id: 'u1', email: 'test@test.com', role: 'user' });
      const parts = token.split('.');
      // Decode payload, change role, re-encode
      const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString());
      payload.role = 'admin';
      parts[1] = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const tampered = parts.join('.');
      const result = AuthUtils.verifyToken(tampered);
      expect(result).toBeNull();
    });

    it('should reject empty string', async () => {
      const result = AuthUtils.verifyToken('');
      expect(result).toBeNull();
    });

    it('should reject alg:none attack', async () => {
      // Craft a token with algorithm "none"
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ id: 'u1', email: 'test@test.com', role: 'admin' })).toString('base64url');
      const noneToken = `${header}.${payload}.`;
      const result = AuthUtils.verifyToken(noneToken);
      expect(result).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Pending 2FA Token (~2 tests)
  // ---------------------------------------------------------------------------
  describe('Pending 2FA Token', () => {
    it('should set pending_2fa flag in pending token', () => {
      const token = AuthUtils.signPending2FAToken({ id: 'u1', email: 'test@test.com', role: 'user' });
      const decoded = jwt.decode(token) as any;
      expect(decoded.pending_2fa).toBe(true);
    });

    it('should have 5-minute (300s) expiry on pending token', () => {
      const token = AuthUtils.signPending2FAToken({ id: 'u1', email: 'test@test.com', role: 'user' });
      const decoded = jwt.decode(token) as any;
      // exp - iat should be ~300 seconds
      expect(decoded.exp - decoded.iat).toBe(300);
    });
  });

  // ---------------------------------------------------------------------------
  // 2FA Bypass Attempts (~6 tests)
  // ---------------------------------------------------------------------------
  describe('2FA Bypass Attempts', () => {
    // Helper to create a valid pending 2FA token for auth header
    function pendingAuthHeader() {
      const token = AuthUtils.signPending2FAToken({ id: 'u1', email: 'test@test.com', role: 'user' });
      return { authorization: `Bearer ${token}` };
    }

    // We need to mock the DB call in authenticatePending2FA
    function mockUserNotDisabled() {
      (query as any).mockResolvedValueOnce({
        rows: [{ disabled: false, token_valid_after: null }]
      });
    }

    it('should reject empty TOTP code on verify-setup', async () => {
      mockUserNotDisabled();
      const res = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: pendingAuthHeader(),
        payload: { code: '' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject non-numeric code on verify-setup', async () => {
      mockUserNotDisabled();
      const res = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: pendingAuthHeader(),
        payload: { code: 'abcdef' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject code longer than 20 chars on verify-setup', async () => {
      mockUserNotDisabled();
      const res = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: pendingAuthHeader(),
        payload: { code: '1'.repeat(21) }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject special characters in verify code', async () => {
      mockUserNotDisabled();
      const res = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: pendingAuthHeader(),
        payload: { code: '12345!' }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject non-string code (number)', async () => {
      mockUserNotDisabled();
      const res = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: pendingAuthHeader(),
        payload: { code: 123456 }
      });
      expect(res.statusCode).toBe(400);
    });

    it('should reject verify when 2FA is not configured (no totp_secret)', async () => {
      mockUserNotDisabled();
      // Return user without totp_secret
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: null, backup_codes: null }]
      });

      const res = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: pendingAuthHeader(),
        payload: { code: '123456' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toContain('not configured');
    });
  });

  // ---------------------------------------------------------------------------
  // No Body / Malformed Body (~2 tests)
  // ---------------------------------------------------------------------------
  describe('No Body / Malformed Body', () => {
    it('should reject login with no body at all', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'content-type': 'application/json' },
        payload: undefined
      });
      // Fastify will either return 400 (bad request) or the route handles missing body
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
    });

    it('should reject login with empty object body (no email/password)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {}
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toContain('required');
    });
  });
});
