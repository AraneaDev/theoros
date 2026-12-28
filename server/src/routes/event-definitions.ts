import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, notFound, forbidden } from '../utils/errors.js';
import { validateUUID } from '../utils/validation.js';

/** Register event definition CRUD routes for custom event management. */
export default async function eventDefinitionRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /event-definitions/:projectId - List event definitions for a project. Auth required.
   * @param {string} params.projectId - Project UUID
   * @returns {{ data: EventDefinition[] }}
   * @throws {403} No access */
  fastify.get<{ Params: { projectId: string } }>('/event-definitions/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const result = await query(
        'SELECT id, project_id, name, display_name, description, category, color, expected_attributes, is_conversion, created_at FROM event_definitions WHERE project_id = $1 ORDER BY name',
        [projectId]
      );

      return { data: result.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching event definitions', error);
    }
  });

  /** POST /event-definitions/:projectId - Create an event definition. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} body.name - Event name (required, max 255)
   * @param {string} [body.display_name] - Human-readable name
   * @param {string} [body.description] - Description (max 1000)
   * @param {string} [body.category] - Category (max 100)
   * @param {string} [body.color] - Display color (max 30)
   * @returns {201} {{ data: EventDefinition }}
   * @throws {400} Validation error; {403} No access */
  fastify.post<{ Params: { projectId: string }; Body: { name: string; display_name?: string; description?: string; category?: string; color?: string; expected_attributes?: Array<{ key: string; type: string }>; is_conversion?: boolean } }>('/event-definitions/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Editor role required');
      }

      const { name, display_name, description, category, color, expected_attributes, is_conversion } = request.body || {};

      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return badRequest(reply, 'Name is required');
      }
      if (name.length > 255) {
        return badRequest(reply, 'Name must be 255 characters or less');
      }
      if (display_name !== undefined && (typeof display_name !== 'string' || display_name.length > 255)) {
        return badRequest(reply, 'Display name must be a string of 255 characters or less');
      }
      if (description !== undefined && (typeof description !== 'string' || description.length > 1000)) {
        return badRequest(reply, 'Description must be a string of 1000 characters or less');
      }
      if (category !== undefined && (typeof category !== 'string' || category.length > 100)) {
        return badRequest(reply, 'Category must be a string of 100 characters or less');
      }
      if (color !== undefined && (typeof color !== 'string' || color.length > 30)) {
        return badRequest(reply, 'Color must be a string of 30 characters or less');
      }

      const result = await query(
        `INSERT INTO event_definitions (project_id, name, display_name, description, category, color, expected_attributes, is_conversion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [projectId, name.trim(), display_name || null, description || null, category || null, color || null, expected_attributes ? JSON.stringify(expected_attributes) : null, is_conversion ?? false]
      );

      return reply.code(201).send({ data: result.rows[0] });
    } catch (error) {
      return internalError(request, reply, 'Error creating event definition', error);
    }
  });

  /** PUT /event-definitions/:projectId/:id - Update an event definition. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} params.id - Event definition UUID
   * @param {object} body - Fields to update (name, display_name, description, category, color, etc.)
   * @returns {{ data: EventDefinition }}
   * @throws {400} Invalid ID or name; {403} No access; {404} Not found */
  fastify.put<{ Params: { projectId: string; id: string }; Body: { name?: string; display_name?: string; description?: string; category?: string; color?: string; expected_attributes?: Array<{ key: string; type: string }>; is_conversion?: boolean } }>('/event-definitions/:projectId/:id', async (request, reply) => {
    try {
      const { projectId, id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid event definition ID format');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Editor role required');
      }

      const { name, display_name, description, category, color, expected_attributes, is_conversion } = request.body || {};

      if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0)) {
        return badRequest(reply, 'Name must be a non-empty string');
      }
      if (name !== undefined && name.length > 255) {
        return badRequest(reply, 'Name must be 255 characters or less');
      }

      const result = await query(
        `UPDATE event_definitions
         SET name = COALESCE($3, name),
             display_name = COALESCE($4, display_name),
             description = COALESCE($5, description),
             category = COALESCE($6, category),
             color = COALESCE($7, color),
             expected_attributes = COALESCE($8, expected_attributes),
             is_conversion = COALESCE($9, is_conversion),
             updated_at = NOW()
         WHERE id = $1 AND project_id = $2
         RETURNING *`,
        [id, projectId, name?.trim() ?? null, display_name ?? null, description ?? null, category ?? null, color ?? null, expected_attributes ? JSON.stringify(expected_attributes) : null, is_conversion ?? null]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Event definition');
      }

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error updating event definition', error);
    }
  });

  /** DELETE /event-definitions/:projectId/:id - Delete an event definition. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} params.id - Event definition UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} No access; {404} Not found */
  fastify.delete<{ Params: { projectId: string; id: string } }>('/event-definitions/:projectId/:id', async (request, reply) => {
    try {
      const { projectId, id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid event definition ID format');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Editor role required');
      }

      const result = await query(
        'DELETE FROM event_definitions WHERE id = $1 AND project_id = $2',
        [id, projectId]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Event definition');
      }

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting event definition', error);
    }
  });
}
