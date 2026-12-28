import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import accountRoutes from '../routes/account.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock auth module
vi.mock('../auth.js', () => ({
  hashPassword: vi.fn().mockResolvedValue('hashed_new_password'),
  comparePassword: vi.fn().mockResolvedValue(true),
  signToken: vi.fn().mockReturnValue('mock-token'),
  verifyToken: vi.fn(),
  getSetting: vi.fn().mockReturnValue(12)
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(12),
  loadSettings: vi.fn()
}));

// Mock Middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = req.headers['x-user'] === 'demo' ? { id: 'demo-id', email: 'demo@example.com', role: 'user' } : { id: 'u1', email: 'user@test.com', role: 'user' };
  },
  invalidateAuthCache: vi.fn().mockResolvedValue(undefined)
}));

import { query } from '../db.js';
import { comparePassword } from '../auth.js';

describe('Account Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(accountRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    (comparePassword as any).mockResolvedValue(true);
  });

  afterAll(() => {
    app.close();
  });

  describe('GET /account/profile', () => {
    it('should return current user profile', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'u1', email: 'user@test.com', role: 'user', totp_enabled: false, created_at: '2024-01-01' }]
      });

      const response = await app.inject({
        method: 'GET',
        url: '/account/profile'
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.data.email).toBe('user@test.com');
    });
  });

  describe('PUT /account/password', () => {
    it('should change password successfully', async () => {
      // Mock: get current password hash
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ password_hash: 'old_hash' }]
      });
      // Mock: update password
      (query as any).mockResolvedValueOnce({ rowCount: 1 });

      const response = await app.inject({
        method: 'PUT',
        url: '/account/password',
        payload: { currentPassword: 'OldPass123456', newPassword: 'NewSecurePass1' }
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body).success).toBe(true);
    });

    it('should reject if current password is wrong', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ password_hash: 'old_hash' }]
      });
      (comparePassword as any).mockResolvedValue(false);

      const response = await app.inject({
        method: 'PUT',
        url: '/account/password',
        payload: { currentPassword: 'WrongPassword1', newPassword: 'NewSecurePass1' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('Current password is incorrect');
    });

    it('should reject weak new password', async () => {
      (query as any).mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ password_hash: 'old_hash' }]
      });

      const response = await app.inject({
        method: 'PUT',
        url: '/account/password',
        payload: { currentPassword: 'OldPass123456', newPassword: 'short' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toContain('Password must be at least');
    });

    it('should block demo user from changing password', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: '/account/password',
        headers: { 'x-user': 'demo' },
        payload: { currentPassword: 'OldPass123456', newPassword: 'NewSecurePass1' }
      });

      expect(response.statusCode).toBe(403);
    });

    it('should require both passwords', async () => {
      const response = await app.inject({
        method: 'PUT',
        url: '/account/password',
        payload: { currentPassword: 'OldPass123456' }
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).error).toBe('Current password and new password are required');
    });
  });
});
