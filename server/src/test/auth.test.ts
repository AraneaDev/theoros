import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import authRoutes from '../routes/auth.js';
import * as AuthUtils from '../auth.js';
import { hashPassword, comparePassword, signToken, verifyToken } from '../auth.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockImplementation((key: string) => {
    if (key === 'session_timeout_hours') return 8;
    if (key === 'require_2fa') return true;
    return;
  }),
  loadSettings: vi.fn()
}));

import { query } from '../db.js';
import { getSetting } from '../settings.js';

describe('Auth Utilities', () => {
  describe('hashPassword', { timeout: 15000 }, () => {
    it('should hash a password', async () => {
      const password = 'mySecurePassword123';
      const hash = await hashPassword(password);

      expect(hash).toBeDefined();
      expect(hash).not.toBe(password);
      expect(hash.length).toBeGreaterThan(50); // bcrypt hashes are ~60 chars
    });

    it('should produce different hashes for same password', async () => {
      const password = 'samePassword';
      const hash1 = await hashPassword(password);
      const hash2 = await hashPassword(password);

      expect(hash1).not.toBe(hash2); // Due to random salt
    });
  });

  describe('comparePassword', { timeout: 15000 }, () => {
    it('should return true for matching password', async () => {
      const password = 'testPassword123';
      const hash = await hashPassword(password);

      const result = await comparePassword(password, hash);
      expect(result).toBe(true);
    });

    it('should return false for non-matching password', async () => {
      const password = 'testPassword123';
      const hash = await hashPassword(password);

      const result = await comparePassword('wrongPassword', hash);
      expect(result).toBe(false);
    });
  });

  describe('signToken', () => {
    it('should create a valid JWT token', () => {
      const payload = { id: 'user-123', email: 'test@example.com', role: 'user' };
      const token = signToken(payload);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); // JWT has 3 parts
    });

    it('should include payload in token', () => {
      const payload = { id: 'user-456', email: 'admin@example.com', role: 'admin' };
      const token = signToken(payload);

      const decoded = verifyToken(token);
      expect(decoded).toMatchObject(payload);
    });
  });

  describe('verifyToken', () => {
    it('should verify a valid token', () => {
      const payload = { id: 'user-789', email: 'verify@test.com', role: 'user' };
      const token = signToken(payload);

      const decoded = verifyToken(token);
      expect(decoded).toBeDefined();
      expect((decoded as any).id).toBe('user-789');
      expect((decoded as any).email).toBe('verify@test.com');
    });

    it('should return null for invalid token', () => {
      const result = verifyToken('invalid.token.here');
      expect(result).toBeNull();
    });

    it('should return null for tampered token', () => {
      const payload = { id: 'user-1', email: 'test@test.com', role: 'user' };
      const token = signToken(payload);
      const tamperedToken = token.slice(0, -5) + 'xxxxx'; // Tamper with signature

      const result = verifyToken(tamperedToken);
      expect(result).toBeNull();
    });

    it('should return null for empty token', () => {
      const result = verifyToken('');
      expect(result).toBeNull();
    });
  });
});

describe('Auth Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(authRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  it('should login successfully with correct credentials', async () => {
    const mockUser = { id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user', totp_enabled: false };

    // Mock user lookup
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });

    // Spy on compare
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'test@test.com', password: 'password' }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // Non-demo users without 2FA get a pending token and setup prompt
    expect(body).toHaveProperty('requires_2fa_setup', true);
    expect(body).toHaveProperty('pending_token');
    expect(body).not.toHaveProperty('user');
  });

  it('should fail login with incorrect password', async () => {
    const mockUser = { id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user' };
    
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(false);
    
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'test@test.com', password: 'wrong' }
    });

    expect(response.statusCode).toBe(401);
  });

  it('should fail login if user not found', async () => {
    (query as any).mockResolvedValueOnce({ rowCount: 0 });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'unknown@test.com', password: 'password' }
    });

    expect(response.statusCode).toBe(401);
  });

  it('should skip 2FA setup when require_2fa is false', async () => {
    const mockUser = { id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user', totp_enabled: false };
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);
    (getSetting as any).mockImplementation((key: string) => {
      if (key === 'session_timeout_hours') return 8;
      if (key === 'require_2fa') return false;
      return;
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'test@test.com', password: 'password' }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('token');
    expect(body).toHaveProperty('user');
    expect(body).not.toHaveProperty('requires_2fa_setup');
  });

  it('should require 2FA setup when require_2fa is true', async () => {
    const mockUser = { id: 'u1', email: 'test@test.com', password_hash: 'hash', role: 'user', totp_enabled: false };
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
    vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);
    (getSetting as any).mockImplementation((key: string) => {
      if (key === 'session_timeout_hours') return 8;
      if (key === 'require_2fa') return true;
      return;
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'test@test.com', password: 'password' }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('requires_2fa_setup', true);
    expect(body).toHaveProperty('pending_token');
    expect(body).not.toHaveProperty('token');
  });

  it('should reject login with email too long (>255 chars)', async () => {
    const longEmail = 'a'.repeat(250) + '@test.com';
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: longEmail, password: 'password' }
    });

    expect(response.statusCode).toBe(400);
  });

  it('should reject login with password too long (>128 chars)', async () => {
    const longPassword = 'A'.repeat(129);
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'test@test.com', password: longPassword }
    });

    expect(response.statusCode).toBe(400);
  });

  it('should reject login with invalid email format', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'not-an-email', password: 'password' }
    });

    expect(response.statusCode).toBe(400);
  });

  it('should reject login with non-string email', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 123, password: 'password' }
    });

    expect(response.statusCode).toBe(400);
  });

  it('should reject login with missing fields', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {}
    });

    expect(response.statusCode).toBe(400);
  });

  describe('Disabled User Protection', () => {
    it('should still issue a token for disabled user on login (middleware enforces)', async () => {
      // The login route does not check disabled status itself;
      // the authenticate middleware checks it on subsequent requests.
      // This test verifies that a disabled user can get a token,
      // which is then rejected by the middleware on protected routes.
      const mockUser = { id: 'u1', email: 'disabled@test.com', password_hash: 'hash', role: 'user', disabled: true, totp_enabled: false };
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [mockUser] });
      vi.spyOn(AuthUtils, 'comparePassword').mockResolvedValue(true);
      (getSetting as any).mockImplementation((key: string) => {
        if (key === 'session_timeout_hours') return 8;
        if (key === 'require_2fa') return false;
        return;
      });

      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'disabled@test.com', password: 'password' }
      });

      // Login returns a token; disabled check is in authenticate middleware
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('token');

      // The token contains the user ID that the middleware uses to check disabled status
      const decoded = AuthUtils.verifyToken(body.token) as any;
      expect(decoded.id).toBe('u1');
    });
  });

  describe('Role Re-verification', () => {
    it('should include role in token that can be re-verified against DB', () => {
      const payload = { id: 'user-1', email: 'test@test.com', role: 'admin' };
      const token = AuthUtils.signToken(payload);
      const decoded = AuthUtils.verifyToken(token) as any;

      // Token contains role that middleware now re-verifies against DB
      expect(decoded.role).toBe('admin');
      // The middleware (auth.ts) now queries SELECT disabled, role FROM users
      // and updates request.user.role from DB value
    });
  });

});