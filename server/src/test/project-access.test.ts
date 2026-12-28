import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock errors (used by project-access.ts)
vi.mock('../utils/errors.js', () => ({
  notFound: vi.fn((reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` })),
  badRequest: vi.fn((reply: any, message: string) => reply.code(400).send({ error: message })),
}));

// Mock validation (used by project-access.ts)
vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

import { query } from '../db.js';
import { validateUUID } from '../utils/validation.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';

describe('Project Access Middleware', () => {
  let mockReply: any;

  beforeEach(() => {
    vi.clearAllMocks();
    // Re-set implementations after clearAllMocks
    vi.mocked(validateUUID).mockImplementation((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));

    mockReply = {
      code: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis()
    };
  });

  describe('checkProjectAccess', () => {
    it('should grant admin full access', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'p1', name: 'Test' }] });

      const result = await checkProjectAccess('00000000-0000-0000-0000-000000000001', { id: 'u1', role: 'admin' }, mockReply);

      expect(result.hasAccess).toBe(true);
      expect(result.role).toBe('admin');
      expect(result.projectName).toBe('Test');
    });

    it('should grant owner access', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'p1', name: 'Test', role: 'owner' }] });

      const result = await checkProjectAccess('00000000-0000-0000-0000-000000000001', { id: 'u1', role: 'user' }, mockReply);

      expect(result.hasAccess).toBe(true);
      expect(result.role).toBe('owner');
    });

    it('should grant member access (viewer)', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'p1', name: 'Test', role: 'viewer' }] });

      const result = await checkProjectAccess('00000000-0000-0000-0000-000000000001', { id: 'u2', role: 'user' }, mockReply);

      expect(result.hasAccess).toBe(true);
      expect(result.role).toBe('viewer');
    });

    it('should grant member access (editor)', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'p1', name: 'Test', role: 'editor' }] });

      const result = await checkProjectAccess('00000000-0000-0000-0000-000000000001', { id: 'u2', role: 'user' }, mockReply);

      expect(result.hasAccess).toBe(true);
      expect(result.role).toBe('editor');
    });

    it('should deny access if no relationship', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0, rows: [] });

      const result = await checkProjectAccess('00000000-0000-0000-0000-000000000001', { id: 'u3', role: 'user' }, mockReply);

      expect(result.hasAccess).toBe(false);
      expect(mockReply.code).toHaveBeenCalledWith(404);
    });

    it('should deny access for invalid UUID', async () => {
      const result = await checkProjectAccess('not-a-uuid', { id: 'u1', role: 'admin' }, mockReply);

      expect(result.hasAccess).toBe(false);
      expect(mockReply.code).toHaveBeenCalledWith(400);
    });

    it('should return 404 for admin if project does not exist', async () => {
      (query as any).mockResolvedValueOnce({ rowCount: 0, rows: [] });

      const result = await checkProjectAccess('00000000-0000-0000-0000-000000000099', { id: 'u1', role: 'admin' }, mockReply);

      expect(result.hasAccess).toBe(false);
      expect(mockReply.code).toHaveBeenCalledWith(404);
    });
  });

  describe('hasMinimumRole', () => {
    it('admin meets any requirement', () => {
      expect(hasMinimumRole('admin', 'viewer')).toBe(true);
      expect(hasMinimumRole('admin', 'editor')).toBe(true);
      expect(hasMinimumRole('admin', 'owner')).toBe(true);
      expect(hasMinimumRole('admin', 'admin')).toBe(true);
    });

    it('owner meets owner and below', () => {
      expect(hasMinimumRole('owner', 'viewer')).toBe(true);
      expect(hasMinimumRole('owner', 'editor')).toBe(true);
      expect(hasMinimumRole('owner', 'owner')).toBe(true);
      expect(hasMinimumRole('owner', 'admin')).toBe(false);
    });

    it('editor meets editor and below', () => {
      expect(hasMinimumRole('editor', 'viewer')).toBe(true);
      expect(hasMinimumRole('editor', 'editor')).toBe(true);
      expect(hasMinimumRole('editor', 'owner')).toBe(false);
      expect(hasMinimumRole('editor', 'admin')).toBe(false);
    });

    it('viewer only meets viewer', () => {
      expect(hasMinimumRole('viewer', 'viewer')).toBe(true);
      expect(hasMinimumRole('viewer', 'editor')).toBe(false);
      expect(hasMinimumRole('viewer', 'owner')).toBe(false);
    });
  });
});
