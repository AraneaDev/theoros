import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  withTransaction: vi.fn().mockImplementation(async (fn: any) => {
    const mockClient = {
      query: vi.fn().mockResolvedValue({ rows: [] })
    };
    return fn(mockClient);
  }),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(12),
  loadSettings: vi.fn()
}));

// Mock project-access
vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn(),
  hasMinimumRole: vi.fn()
}));

import { query } from '../db.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';

describe('Projects Route', () => {
  let app: any;

  beforeAll(async () => {
    // Mock Auth Middleware for regular user
    vi.doMock('../middleware/auth.js', () => ({
      authenticate: async (request: any, _reply: any) => {
        request.user = { id: 'user-123', email: 'test@test.com', role: 'user' };
      }
    }));

    const projectRoutes = (await import('../routes/projects.js')).default;
    app = Fastify();
    app.register(projectRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: owner access for delete/rotate operations
    (checkProjectAccess as any).mockResolvedValue({ hasAccess: true, role: 'owner', projectName: 'Test' });
    (hasMinimumRole as any).mockReturnValue(true);
  });

  afterAll(() => {
    app.close();
    vi.resetModules();
  });

  it('should list projects (owned + shared)', async () => {
    const mockProjects = [{ id: '1', name: 'Test', owner_id: 'user-123', user_role: 'owner' }];
    (query as any).mockResolvedValueOnce({ rows: mockProjects });

    const response = await app.inject({
      method: 'GET',
      url: '/projects'
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ data: mockProjects });
    // Check that query includes JOIN for project_members
    expect(query).toHaveBeenCalledWith(expect.stringContaining('project_members'), ['user-123']);
  });

  it('should NOT include api_key in GET /projects response', async () => {
    const mockProjects = [{ id: '1', name: 'Test', owner_id: 'user-123', user_role: 'owner' }];
    (query as any).mockResolvedValueOnce({ rows: mockProjects });

    const response = await app.inject({
      method: 'GET',
      url: '/projects'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    // The SQL query should not select api_key
    const calledSql = (query as any).mock.calls[0][0] as string;
    expect(calledSql).not.toContain('api_key');
    // Response should not contain api_key
    for (const project of body.data) {
      expect(project).not.toHaveProperty('api_key');
    }
  });

  it('should return api_key via dedicated GET /projects/:id/api-key endpoint', async () => {
    (checkProjectAccess as any).mockResolvedValue({ hasAccess: true, role: 'owner', projectName: 'Test' });
    (query as any).mockResolvedValueOnce({ rowCount: 1, rows: [{ api_key: 'secret-key-123' }] });

    const response = await app.inject({
      method: 'GET',
      url: '/projects/550e8400-e29b-41d4-a716-446655440000/api-key'
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.api_key).toBe('secret-key-123');
  });

  it('should create a project', async () => {
    const newProject = { id: '2', name: 'New Proj', api_key: 'new-key', owner_id: 'user-123' };
    (query as any).mockResolvedValueOnce({ rows: [newProject] });

    const response = await app.inject({
      method: 'POST',
      url: '/projects',
      payload: { name: 'New Proj' }
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ data: newProject });
    // Check if INSERT used owner_id
    expect(query).toHaveBeenCalledWith(expect.stringContaining('owner_id'), expect.arrayContaining(['New Proj', 'user-123']));
  });

  it('should fail creation if name missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/projects',
      payload: {}
    });

    expect(response.statusCode).toBe(400);
  });

  it('should delete a project', async () => {
    const projectId = '550e8400-e29b-41d4-a716-446655440000';

    const response = await app.inject({
      method: 'DELETE',
      url: `/projects/${projectId}`
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).success).toBe(true);
    expect(checkProjectAccess).toHaveBeenCalled();
  });

  it('should return 404 if project not found or not owned', async () => {
    const projectId = '550e8400-e29b-41d4-a716-446655440001';
    (checkProjectAccess as any).mockImplementation(async (_id: string, _user: any, reply: any) => {
      reply.code(404).send({ error: 'Project not found' });
      return { hasAccess: false, role: 'viewer' };
    });

    const response = await app.inject({
      method: 'DELETE',
      url: `/projects/${projectId}`
    });

    expect(response.statusCode).toBe(404);
    expect(JSON.parse(response.body).error).toBe('Project not found');
  });

  it('should reject API key retrieval from non-owner member', async () => {
    (checkProjectAccess as any).mockResolvedValue({ hasAccess: true, role: 'viewer', projectName: 'Test' });
    (hasMinimumRole as any).mockReturnValue(false);

    const response = await app.inject({
      method: 'GET',
      url: '/projects/550e8400-e29b-41d4-a716-446655440000/api-key'
    });

    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body).error).toBe('Only project owners can view API keys');
  });

  it('should reject API key retrieval from editor member', async () => {
    (checkProjectAccess as any).mockResolvedValue({ hasAccess: true, role: 'editor', projectName: 'Test' });
    (hasMinimumRole as any).mockReturnValue(false);

    const response = await app.inject({
      method: 'GET',
      url: '/projects/550e8400-e29b-41d4-a716-446655440000/api-key'
    });

    expect(response.statusCode).toBe(403);
  });

  it('should reject delete from non-owner member', async () => {
    const projectId = '550e8400-e29b-41d4-a716-446655440000';
    (checkProjectAccess as any).mockResolvedValue({ hasAccess: true, role: 'editor', projectName: 'Test' });
    (hasMinimumRole as any).mockReturnValue(false);

    const response = await app.inject({
      method: 'DELETE',
      url: `/projects/${projectId}`
    });

    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body).error).toBe('Only project owners can delete projects');
  });

});

describe('Projects Route - Demo User Protection', () => {
  let app: any;

  beforeAll(async () => {
    // Reset modules to get fresh imports with new mock
    vi.resetModules();

    // Mock Auth Middleware for demo user
    vi.doMock('../middleware/auth.js', () => ({
      authenticate: async (request: any, _reply: any) => {
        request.user = { id: 'demo-123', email: 'demo@example.com', role: 'user' };
      }
    }));

    const projectRoutes = (await import('../routes/projects.js')).default;
    app = Fastify();
    app.register(projectRoutes);
    await app.ready();
  });

  afterAll(() => {
    app.close();
    vi.resetModules();
  });

  it('should protect demo user projects from deletion', async () => {
    const projectId = '550e8400-e29b-41d4-a716-446655440002';
    const response = await app.inject({
      method: 'DELETE',
      url: `/projects/${projectId}`
    });

    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body).error).toBe('This project cannot be deleted');
  });

});
