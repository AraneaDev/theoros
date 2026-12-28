import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import Fastify from 'fastify';
import eventDefinitionRoutes from '../routes/event-definitions.js';

// Mock DB
vi.mock('../db.js', () => ({
  query: vi.fn(),
  default: {}
}));

// Mock settings
vi.mock('../settings.js', () => ({
  getSetting: vi.fn().mockReturnValue(true),
}));

// Mock Middleware
vi.mock('../middleware/auth.js', () => ({
  authenticate: async (req: any) => {
    if (req.headers['x-role'] === 'unauthorized') {
      throw new Error('Unauthorized');
    }
    req.user = { id: 'u1', role: 'admin' };
  },
}));

vi.mock('../middleware/project-access.js', () => ({
  checkProjectAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
  hasMinimumRole: vi.fn().mockReturnValue(true),
}));

vi.mock('../utils/errors.js', () => ({
  internalError: (_req: any, reply: any, msg: string) => reply.code(500).send({ error: msg }),
  badRequest: (_reply: any, msg: string) => _reply.code(400).send({ error: msg }),
  notFound: (reply: any, resource: string) => reply.code(404).send({ error: `${resource} not found` }),
  forbidden: (reply: any, msg = 'Access denied') => reply.code(403).send({ error: msg }),
}));

vi.mock('../utils/validation.js', () => ({
  validateUUID: vi.fn((id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
}));

import { query } from '../db.js';
import { checkProjectAccess } from '../middleware/project-access.js';

const PROJECT_ID = 'test-project';

describe('Event Definitions Routes', () => {
  let app: any;

  beforeAll(async () => {
    app = Fastify();
    app.register(eventDefinitionRoutes);
    await app.ready();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkProjectAccess).mockResolvedValue({ hasAccess: true } as any);
  });

  afterAll(() => {
    app.close();
  });

  // ===== GET list =====
  it('should list event definitions for a project', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [
        { id: 'ed1', project_id: PROJECT_ID, name: 'purchase', display_name: 'Purchase' },
        { id: 'ed2', project_id: PROJECT_ID, name: 'signup', display_name: 'Sign Up' },
      ]
    } as any);

    const response = await app.inject({
      method: 'GET',
      url: `/event-definitions/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveLength(2);
    expect(body.data[0].name).toBe('purchase');
  });

  // ===== POST create =====
  it('should create an event definition', async () => {
    vi.mocked(query).mockResolvedValue({
      rows: [{ id: 'ed1', project_id: PROJECT_ID, name: 'checkout', display_name: 'Checkout', is_conversion: true }]
    } as any);

    const response = await app.inject({
      method: 'POST',
      url: `/event-definitions/${PROJECT_ID}`,
      payload: {
        name: 'checkout',
        display_name: 'Checkout',
        description: 'User completes checkout',
        category: 'conversion',
        is_conversion: true,
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.name).toBe('checkout');
    expect(body.data.is_conversion).toBe(true);
  });

  it('should reject creation without name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/event-definitions/${PROJECT_ID}`,
      payload: { display_name: 'No Name' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Name is required');
  });

  it('should reject creation with empty name', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/event-definitions/${PROJECT_ID}`,
      payload: { name: '   ' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Name is required');
  });

  it('should reject creation with name exceeding 255 characters', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/event-definitions/${PROJECT_ID}`,
      payload: { name: 'a'.repeat(256) },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('255 characters');
  });

  // ===== PUT update =====
  it('should update an event definition', async () => {
    vi.mocked(query).mockResolvedValue({
      rowCount: 1,
      rows: [{ id: 'ed1', name: 'purchase_v2', display_name: 'Purchase v2' }]
    } as any);

    const response = await app.inject({
      method: 'PUT',
      url: `/event-definitions/${PROJECT_ID}/00000000-0000-0000-0000-000000000001`,
      payload: { name: 'purchase_v2', display_name: 'Purchase v2' },
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).data.name).toBe('purchase_v2');
  });

  it('should return 404 when updating non-existent definition', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'PUT',
      url: `/event-definitions/${PROJECT_ID}/00000000-0000-0000-0000-000000000099`,
      payload: { name: 'Updated' },
    });

    expect(response.statusCode).toBe(404);
  });

  it('should reject update with empty name', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: `/event-definitions/${PROJECT_ID}/00000000-0000-0000-0000-000000000001`,
      payload: { name: '' },
    });

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error).toContain('Name must be a non-empty string');
  });

  // ===== DELETE =====
  it('should delete an event definition', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 1, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/event-definitions/${PROJECT_ID}/00000000-0000-0000-0000-000000000001`,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.payload).success).toBe(true);
  });

  it('should return 404 when deleting non-existent definition', async () => {
    vi.mocked(query).mockResolvedValue({ rowCount: 0, rows: [] } as any);

    const response = await app.inject({
      method: 'DELETE',
      url: `/event-definitions/${PROJECT_ID}/00000000-0000-0000-0000-000000000099`,
    });

    expect(response.statusCode).toBe(404);
  });

  // ===== Auth and project access =====
  it('should deny access when project access check fails', async () => {
    vi.mocked(checkProjectAccess).mockImplementation(async (_pid, _user, reply) => {
      reply.code(403).send({ error: 'Access denied' });
      return { hasAccess: false } as any;
    });

    const response = await app.inject({
      method: 'GET',
      url: `/event-definitions/${PROJECT_ID}`,
    });

    expect(response.statusCode).toBe(403);
  });
});
