import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import * as OTPAuth from 'otpauth';
import {
  generateSecret,
  verifyTOTPCode,
  generateTOTPUri,
  generateBackupCodes,
  hashBackupCodes,
  verifyBackupCode,
} from '../totp.js';
import { signPending2FAToken, verifyToken } from '../auth.js';
import authRoutes from '../routes/auth.js';
import twoFactorRoutes from '../routes/two-factor.js';
import * as AuthUtils from '../auth.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  withTransaction: vi.fn().mockImplementation(async (fn: any) => {
    const mockClient = { query: vi.fn() };
    return fn(mockClient);
  }),
  default: {}
}));

// Mock middleware for two-factor routes
vi.mock('../middleware/auth.js', () => ({
  authenticatePending2FA: async (req: any) => {
    req.user = { id: 'test-user-id', email: 'test@test.com', role: 'user' };
  },
  authenticate: async (req: any) => {
    req.user = { id: 'test-user-id', email: 'test@test.com', role: 'admin' };
  },
  requireAdmin: async () => {},
}));

import { query, withTransaction } from '../db.js';

// ─── TOTP Utilities ─────────────────────────────────────────────────────────

describe('TOTP Utilities', () => {
  describe('generateSecret', () => {
    it('should return a valid base32 string', () => {
      const secret = generateSecret();
      expect(secret).toBeDefined();
      expect(typeof secret).toBe('string');
      // Base32 characters: A-Z and 2-7
      expect(secret).toMatch(/^[A-Z2-7]+=*$/);
    });

    it('should return a secret of correct length', () => {
      const secret = generateSecret();
      // 160-bit secret = 20 bytes = 32 base32 chars
      expect(secret.length).toBeGreaterThanOrEqual(24);
    });

    it('should generate unique secrets', () => {
      const secret1 = generateSecret();
      const secret2 = generateSecret();
      expect(secret1).not.toBe(secret2);
    });
  });

  describe('verifyTOTPCode', () => {
    it('should accept a valid TOTP code', () => {
      const secret = generateSecret();
      const email = 'test@test.com';

      // Generate a valid code using OTPAuth directly
      const totp = new OTPAuth.TOTP({
        issuer: 'UsageTracker',
        label: email,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
      });
      const validCode = totp.generate();

      const result = verifyTOTPCode(secret, email, validCode);
      expect(result).toBe(true);
    });

    it('should reject an invalid TOTP code', () => {
      const secret = generateSecret();
      const result = verifyTOTPCode(secret, 'test@test.com', '000000');
      expect(result).toBe(false);
    });
  });

  describe('generateTOTPUri', () => {
    it('should return a valid otpauth:// URI', () => {
      const secret = generateSecret();
      const uri = generateTOTPUri('test@test.com', secret);

      expect(uri).toMatch(/^otpauth:\/\/totp\//);
      expect(uri).toContain('secret=');
      expect(uri).toContain('issuer=UsageTracker');
    });
  });

  describe('generateBackupCodes', () => {
    it('should return 8 codes', () => {
      const codes = generateBackupCodes();
      expect(codes).toHaveLength(8);
    });

    it('should return 8-character hex strings', () => {
      const codes = generateBackupCodes();
      for (const code of codes) {
        expect(code).toMatch(/^[0-9a-f]{8}$/);
      }
    });

    it('should return unique codes', () => {
      const codes = generateBackupCodes();
      const unique = new Set(codes);
      expect(unique.size).toBe(8);
    });
  });

  describe('hashBackupCodes', { timeout: 15000 }, () => {
    it('should return array of bcrypt hashes', async () => {
      const codes = ['abcd1234', 'efgh5678'];
      const hashes = await hashBackupCodes(codes);

      expect(hashes).toHaveLength(2);
      for (const hash of hashes) {
        // bcrypt hashes start with $2a$ or $2b$
        expect(hash).toMatch(/^\$2[ab]\$/);
      }
    });
  });

  describe('verifyBackupCode', () => {
    it('should find matching code and return index', async () => {
      const codes = ['code1111', 'code2222', 'code3333'];
      const hashes = await hashBackupCodes(codes);

      const index = await verifyBackupCode('code2222', hashes);
      expect(index).toBe(1);
    }, 15_000);

    it('should return -1 for non-matching code', async () => {
      const codes = ['code1111', 'code2222'];
      const hashes = await hashBackupCodes(codes);

      const index = await verifyBackupCode('wrongcode', hashes);
      expect(index).toBe(-1);
    }, 15_000);
  });
});

// ─── Pending 2FA Token ──────────────────────────────────────────────────────

describe('Pending 2FA Token', () => {
  it('should create a valid token with pending_2fa: true', () => {
    const payload = { id: 'user-1', email: 'test@test.com', role: 'user' };
    const token = signPending2FAToken(payload);

    expect(token).toBeDefined();
    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);
  });

  it('should contain pending_2fa claim when verified', () => {
    const payload = { id: 'user-1', email: 'test@test.com', role: 'user' };
    const token = signPending2FAToken(payload);

    const decoded = verifyToken(token);
    expect(decoded).toBeDefined();
    expect((decoded as any).pending_2fa).toBe(true);
    expect((decoded as any).id).toBe('user-1');
    expect((decoded as any).email).toBe('test@test.com');
  });
});

// ─── Auth Routes - 2FA Branching ────────────────────────────────────────────

describe('Auth Routes - 2FA Branching', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(authRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should return full token for demo user (no 2FA required)', async () => {
    const mockUser = {
      id: 'demo-id',
      email: 'demo@example.com',
      password_hash: 'hash',
      role: 'user',
      totp_enabled: false,
    };

    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'demo@example.com', password: 'password' },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('token');
    expect(body).not.toHaveProperty('requires_2fa');
    expect(body).not.toHaveProperty('requires_2fa_setup');
    expect(body).not.toHaveProperty('pending_token');
    expect(body.user.email).toBe('demo@example.com');
  });

  it('should return requires_2fa and pending_token for user with totp_enabled=true', async () => {
    const mockUser = {
      id: 'u-2fa',
      email: 'secure@test.com',
      password_hash: 'hash',
      role: 'user',
      totp_enabled: true,
    };

    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'secure@test.com', password: 'password' },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.requires_2fa).toBe(true);
    expect(body).toHaveProperty('pending_token');
    expect(body).not.toHaveProperty('token');
    expect(body).not.toHaveProperty('user');

    // Verify pending token has pending_2fa claim
    const decoded = verifyToken(body.pending_token);
    expect((decoded as any).pending_2fa).toBe(true);
  });

  it('should return requires_2fa_setup and pending_token for non-demo user without 2FA', async () => {
    const mockUser = {
      id: 'u-no2fa',
      email: 'regular@test.com',
      password_hash: 'hash',
      role: 'user',
      totp_enabled: false,
    };

    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'regular@test.com', password: 'password' },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.requires_2fa_setup).toBe(true);
    expect(body).toHaveProperty('pending_token');
    expect(body).not.toHaveProperty('token');
    expect(body).not.toHaveProperty('user');

    // Verify pending token has pending_2fa claim
    const decoded = verifyToken(body.pending_token);
    expect((decoded as any).pending_2fa).toBe(true);
  });
});

// ─── Two-Factor Routes ──────────────────────────────────────────────────────

describe('Two-Factor Routes', () => {
  let app: any;

  beforeAll(async () => {
    // encryptSecret/decryptSecret require this key to be set
    process.env.TOTP_ENCRYPTION_KEY = 'a'.repeat(64);
    app = Fastify();
    app.register(twoFactorRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.TOTP_ENCRYPTION_KEY;
  });

  describe('GET /auth/2fa/setup', () => {
    it('should return secret and qr_code', async () => {
      // Mock the DB update for storing the secret
      (query as any).mockResolvedValueOnce({ rowCount: 1 });

      const response = await app.inject({
        method: 'GET',
        url: '/auth/2fa/setup',
        headers: { authorization: 'Bearer fake-token' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('secret');
      expect(body).toHaveProperty('qr_code');
      expect(body.secret).toMatch(/^[A-Z2-7]+=*$/);
      expect(body.qr_code).toMatch(/^data:image\/png;base64,/);
    });
  });

  describe('POST /auth/2fa/verify-setup', () => {
    it('should enable 2FA with valid code', { timeout: 15000 }, async () => {
      const secret = generateSecret();

      // Generate a valid TOTP code
      const totp = new OTPAuth.TOTP({
        issuer: 'UsageTracker',
        label: 'test@test.com',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
      });
      const validCode = totp.generate();

      // Mock: get stored secret
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: secret }],
      });
      // Mock: update totp_enabled + backup_codes
      (query as any).mockResolvedValueOnce({ rowCount: 1 });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: validCode },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('token');
      expect(body).toHaveProperty('backup_codes');
      expect(body.backup_codes).toHaveLength(8);
      expect(body.user.email).toBe('test@test.com');
    });

    it('should reject invalid code during setup', async () => {
      const secret = generateSecret();

      // Mock: get stored secret
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: secret }],
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: '000000' },
      });

      expect(response.statusCode).toBe(401);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Invalid verification code');
    });

    it('should return 400 when no code provided', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: { authorization: 'Bearer fake-token' },
        payload: {},
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Verification code is required');
    });

    it('should return 400 when setup not initiated', async () => {
      // Mock: no stored secret
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: null }],
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify-setup',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: '123456' },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('2FA setup not initiated');
    });
  });

  describe('POST /auth/2fa/verify', () => {
    it('should return full token with valid TOTP code', async () => {
      const secret = generateSecret();

      // Generate a valid TOTP code
      const totp = new OTPAuth.TOTP({
        issuer: 'UsageTracker',
        label: 'test@test.com',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
      });
      const validCode = totp.generate();

      // Mock: get totp_secret and backup_codes
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: secret, backup_codes: '[]' }],
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: validCode },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('token');
      expect(body.user.email).toBe('test@test.com');

      // Verify the returned token is a full token (no pending_2fa)
      const decoded = verifyToken(body.token);
      expect((decoded as any).pending_2fa).toBeUndefined();
    });

    it('should return full token with valid backup code and remove it', async () => {
      const backupCodes = ['aabbccdd', 'eeff0011'];
      const hashedCodes = await hashBackupCodes(backupCodes);

      // Mock: get totp_secret and backup_codes
      const secret = generateSecret();
      (query as any).mockResolvedValueOnce({
        rows: [{
          totp_secret: secret,
          backup_codes: JSON.stringify(hashedCodes),
        }],
      });

      // Mock withTransaction: the client's SELECT FOR UPDATE returns fresh codes, then UPDATE succeeds
      let capturedHashes: string[] = [];
      (withTransaction as any).mockImplementationOnce(async (fn: any) => {
        const mockClient = {
          query: vi.fn()
            .mockResolvedValueOnce({ rows: [{ backup_codes: JSON.stringify(hashedCodes) }] }) // SELECT FOR UPDATE
            .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE
        };
        const result = await fn(mockClient);
        // Capture what was written
        const updateCall = mockClient.query.mock.calls.find(
          (call: any[]) => call[0]?.includes('UPDATE users SET backup_codes')
        );
        if (updateCall) capturedHashes = JSON.parse(updateCall[1][0]);
        return result;
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: 'aabbccdd' },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('token');
      expect(body.user.email).toBe('test@test.com');

      // The stored JSON should have only 1 hash left (the second one)
      expect(capturedHashes).toHaveLength(1);
    });

    it('should return 401 with invalid code', async () => {
      const secret = generateSecret();

      // Mock: get totp_secret and backup_codes (no backup codes)
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: secret, backup_codes: '[]' }],
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: '000000' },
      });

      expect(response.statusCode).toBe(401);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Invalid verification code');
    });

    it('should return 400 when no code provided', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: { authorization: 'Bearer fake-token' },
        payload: {},
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Verification code is required');
    });

    it('should return 400 when 2FA not configured', async () => {
      // Mock: user has no totp_secret
      (query as any).mockResolvedValueOnce({
        rows: [{ totp_secret: null, backup_codes: null }],
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/2fa/verify',
        headers: { authorization: 'Bearer fake-token' },
        payload: { code: '123456' },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('2FA is not configured');
    });
  });
});
