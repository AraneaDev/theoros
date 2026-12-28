import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import authRoutes from '../routes/auth.js';
import { signToken, signPending2FAToken, verifyToken } from '../auth.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(8),
  loadSettings: vi.fn()
}));

import { query } from '../db.js';

describe('POST /auth/refresh', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    await app.register(authRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset query mock's return value queue to prevent leaks between tests
    // (some tests set up mocks that aren't consumed, e.g. pending_2fa rejects before DB query)
    (query as any).mockReset();
  });

  afterAll(() => {
    app.close();
  });

  it('should return a fresh token for a valid authenticated user', async () => {
    const token = signToken({ id: 'u1', email: 'test@test.com', role: 'user' });

    // Mock the middleware's DB check (disabled, role, token_valid_after)
    (query as any).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ disabled: false, role: 'user', token_valid_after: null }]
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('token');
    expect(typeof body.token).toBe('string');
    expect(body.token.split('.')).toHaveLength(3); // valid JWT
    expect(body.user).toEqual({ id: 'u1', email: 'test@test.com', role: 'user' });

    // Verify the returned token is a valid JWT
    const decoded = verifyToken(body.token) as any;
    expect(decoded).toBeTruthy();
    expect(decoded.id).toBe('u1');
  });

  it('should reject request without token (401)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh'
    });

    expect(response.statusCode).toBe(401);
  });

  it('should reject invalid token (401)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { authorization: 'Bearer invalid.token.value' }
    });

    expect(response.statusCode).toBe(401);
  });

  it('should reject token for disabled account (401)', async () => {
    const token = signToken({ id: 'u-disabled', email: 'disabled@test.com', role: 'user' });

    (query as any).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ disabled: true, role: 'user', token_valid_after: null }]
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('should reject token issued before token_valid_after (401)', async () => {
    const token = signToken({ id: 'u-revoked', email: 'revoked@test.com', role: 'user' });

    (query as any).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ disabled: false, role: 'user', token_valid_after: new Date(Date.now() + 60000).toISOString() }]
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('should reject pending_2fa token (401)', async () => {
    const pendingToken = signPending2FAToken({ id: 'u-2fa', email: '2fa@test.com', role: 'user' });

    // No DB mock needed — pending_2fa is rejected before the DB query

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { authorization: `Bearer ${pendingToken}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('should re-verify role from DB and return updated role', async () => {
    // Token says 'user' but DB says 'admin' (role was promoted)
    const token = signToken({ id: 'u-promoted', email: 'promoted@test.com', role: 'user' });

    (query as any).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ disabled: false, role: 'admin', token_valid_after: null }]
    });

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // The middleware updates request.user.role from DB, so the new token should reflect 'admin'
    expect(body.user.role).toBe('admin');
    // Verify the new token also has the correct role
    const decoded = verifyToken(body.token) as any;
    expect(decoded.role).toBe('admin');
  });
});
