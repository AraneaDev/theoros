import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { badRequest, internalError, notFound } from '../utils/errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_VIEWS_PER_USER_PROJECT = 20;
const MAX_CONFIG_SIZE = 10 * 1024; // 10KB

/** Register saved dashboard view CRUD routes. */
export default async function savedViewsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  // GET /saved-views/:projectId - List saved views for the current user
  fastify.get<{ Params: { projectId: string } }>(
    '/saved-views/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const result = await query(
          'SELECT id, user_id, project_id, name, config, is_default, created_at, updated_at FROM saved_views WHERE user_id = $1 AND project_id = $2 ORDER BY created_at DESC',
          [user.id, projectId]
        );

        return { data: result.rows };
      } catch (error) {
        return internalError(request, reply, 'Saved views error', error);
      }
    }
  );

  // POST /saved-views/:projectId - Create a saved view
  fastify.post<{
    Params: { projectId: string };
    Body: { name: string; config: object; is_default?: boolean };
  }>(
    '/saved-views/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const { name, config, is_default } = request.body || {};

        // Validate name
        if (!name || typeof name !== 'string' || name.trim().length === 0) {
          return badRequest(reply, 'Name is required');
        }
        if (name.trim().length > 100) {
          return badRequest(reply, 'Name must be 100 characters or less');
        }

        // Validate config
        if (!config || typeof config !== 'object' || Array.isArray(config)) {
          return badRequest(reply, 'Config must be an object');
        }
        if (typeof (config as Record<string, unknown>).tab !== 'string') {
          return badRequest(reply, 'Config must have a tab string property');
        }
        if (JSON.stringify(config).length > MAX_CONFIG_SIZE) {
          return badRequest(reply, 'Config must be 10KB or less when serialized');
        }

        // Enforce view count limit
        const countResult = await query(
          'SELECT COUNT(*) as count FROM saved_views WHERE user_id = $1 AND project_id = $2',
          [user.id, projectId]
        );
        if (Number.parseInt(countResult.rows[0]?.count || '0', 10) >= MAX_VIEWS_PER_USER_PROJECT) {
          return badRequest(reply, `Maximum of ${MAX_VIEWS_PER_USER_PROJECT} saved views per project`);
        }

        // If is_default, clear other defaults first
        if (is_default) {
          await query(
            'UPDATE saved_views SET is_default = false WHERE user_id = $1 AND project_id = $2',
            [user.id, projectId]
          );
        }

        const result = await query(
          `INSERT INTO saved_views (user_id, project_id, name, config, is_default)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [user.id, projectId, name.trim(), JSON.stringify(config), is_default ?? false]
        );

        return reply.code(201).send({ data: result.rows[0] });
      } catch (error) {
        return internalError(request, reply, 'Saved views error', error);
      }
    }
  );

  // PUT /saved-views/:viewId - Update a saved view
  fastify.put<{
    Params: { viewId: string };
    Body: { name?: string; config?: object; is_default?: boolean };
  }>(
    '/saved-views/:viewId',
    async (request, reply) => {
      try {
        const { viewId } = request.params;
        const user = (request as AuthRequest).user!;

        if (!UUID_RE.test(viewId)) {
          return badRequest(reply, 'Invalid view ID format');
        }

        // Look up the view
        const existing = await query(
          'SELECT * FROM saved_views WHERE id = $1',
          [viewId]
        );
        if ((existing.rowCount ?? 0) === 0 || existing.rows[0].user_id !== user.id) {
          return notFound(reply, 'Saved view');
        }

        const view = existing.rows[0];
        const { name, config, is_default } = request.body || {};

        // Validate name if provided
        if (name !== undefined) {
          if (typeof name !== 'string' || name.trim().length === 0) {
            return badRequest(reply, 'Name is required');
          }
          if (name.trim().length > 100) {
            return badRequest(reply, 'Name must be 100 characters or less');
          }
        }

        // Validate config if provided
        if (config !== undefined) {
          if (!config || typeof config !== 'object' || Array.isArray(config)) {
            return badRequest(reply, 'Config must be an object');
          }
          if (typeof (config as Record<string, unknown>).tab !== 'string') {
            return badRequest(reply, 'Config must have a tab string property');
          }
          if (JSON.stringify(config).length > MAX_CONFIG_SIZE) {
            return badRequest(reply, 'Config must be 10KB or less when serialized');
          }
        }

        // If is_default is true, clear other defaults first
        if (is_default) {
          await query(
            'UPDATE saved_views SET is_default = false WHERE user_id = $1 AND project_id = $2',
            [user.id, view.project_id]
          );
        }

        // COALESCE-style: use new values if provided, fall back to existing
        const resolvedName = name === undefined ? view.name : name.trim();
        const resolvedConfig = config === undefined ? view.config : JSON.stringify(config);
        const resolvedDefault = is_default === undefined ? view.is_default : is_default;

        const result = await query(
          'UPDATE saved_views SET name = $1, config = $2, is_default = $3, updated_at = NOW() WHERE id = $4 RETURNING *',
          [resolvedName, resolvedConfig, resolvedDefault, viewId]
        );

        return { data: result.rows[0] };
      } catch (error) {
        return internalError(request, reply, 'Saved views error', error);
      }
    }
  );

  // DELETE /saved-views/:viewId - Delete a saved view
  fastify.delete<{ Params: { viewId: string } }>(
    '/saved-views/:viewId',
    async (request, reply) => {
      try {
        const { viewId } = request.params;
        const user = (request as AuthRequest).user!;

        if (!UUID_RE.test(viewId)) {
          return badRequest(reply, 'Invalid view ID format');
        }

        // Look up the view and check ownership
        const existing = await query(
          'SELECT * FROM saved_views WHERE id = $1',
          [viewId]
        );
        if ((existing.rowCount ?? 0) === 0 || existing.rows[0].user_id !== user.id) {
          return notFound(reply, 'Saved view');
        }

        await query('DELETE FROM saved_views WHERE id = $1', [viewId]);

        return { success: true };
      } catch (error) {
        return internalError(request, reply, 'Saved views error', error);
      }
    }
  );
}
