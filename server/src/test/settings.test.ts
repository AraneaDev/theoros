import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import settingsRoutes from '../routes/settings.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings module
vi.mock('../settings.js', () => ({
  getAllSettings: vi.fn(),
  updateSetting: vi.fn(),
  resetSetting: vi.fn(),
  getSetting: vi.fn().mockReturnValue(12),
  loadSettings: vi.fn()
}));

// Mock Middleware - Default to Admin
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    req.user = req.headers['x-role'] === 'user'
      ? { id: 'u2', role: 'user' }
      : { id: 'u1', role: 'admin' };
  },
  requireAdmin: async (req: any, reply: any) => {
    if (req.user?.role !== 'admin') {
      return reply.code(403).send({ error: 'Access denied' });
    }
  }
}));

import { getAllSettings, updateSetting, resetSetting } from '../settings.js';

describe('Settings Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(settingsRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    app.close();
  });

  it('should list all settings for admin', async () => {
    const mockSettings = [
      { key: 'data_retention_days', value: 90, default: 90, type: 'number', category: 'Data', label: 'Data Retention Days', description: 'test', requiresRestart: false, isDefault: true },
      { key: 'password_min_length', value: 12, default: 12, type: 'number', category: 'Security', label: 'Min Password Length', description: 'test', requiresRestart: false, isDefault: true }
    ];
    (getAllSettings as any).mockReturnValue(mockSettings);

    const response = await app.inject({
      method: 'GET',
      url: '/admin/settings'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toHaveLength(2);
    expect(body[0].key).toBe('data_retention_days');
  });

  it('should deny non-admin settings access', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/admin/settings',
      headers: { 'x-role': 'user' }
    });

    expect(response.statusCode).toBe(403);
  });

  it('should update a setting', async () => {
    const mockResult = {
      key: 'data_retention_days',
      value: 60,
      default: 90,
      type: 'number',
      category: 'Data',
      label: 'Data Retention Days',
      description: 'test',
      requiresRestart: false,
      isDefault: false
    };
    (updateSetting as any).mockResolvedValue(mockResult);

    const response = await app.inject({
      method: 'PUT',
      url: '/admin/settings/data_retention_days',
      payload: { value: 60 }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.value).toBe(60);
    expect(body.isDefault).toBe(false);
    expect(updateSetting).toHaveBeenCalledWith('data_retention_days', 60, 'u1');
  });

  it('should reject update without value', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/admin/settings/data_retention_days',
      payload: {}
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Value is required');
  });

  it('should reject update for unknown setting', async () => {
    (updateSetting as any).mockRejectedValue(new Error('Unknown setting: nonexistent'));

    const response = await app.inject({
      method: 'PUT',
      url: '/admin/settings/nonexistent',
      payload: { value: 42 }
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).error).toBe('Unknown setting: nonexistent');
  });

  it('should reset a setting to default', async () => {
    const mockResult = {
      key: 'data_retention_days',
      value: 90,
      default: 90,
      type: 'number',
      category: 'Data',
      label: 'Data Retention Days',
      description: 'test',
      requiresRestart: false,
      isDefault: true
    };
    (resetSetting as any).mockResolvedValue(mockResult);

    const response = await app.inject({
      method: 'DELETE',
      url: '/admin/settings/data_retention_days'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.isDefault).toBe(true);
    expect(body.value).toBe(90);
  });

  it('should reject reset for unknown setting', async () => {
    (resetSetting as any).mockRejectedValue(new Error('Unknown setting: nonexistent'));

    const response = await app.inject({
      method: 'DELETE',
      url: '/admin/settings/nonexistent'
    });

    expect(response.statusCode).toBe(400);
  });
});
