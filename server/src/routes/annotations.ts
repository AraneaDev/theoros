import type { FastifyInstance } from 'fastify';
import { sanitizeText } from '../utils/sanitize.js';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { badRequest, internalError, notFound, forbidden } from '../utils/errors.js';
import { validateUUID, validateDateRange } from '../utils/validation.js';

/** Register annotation CRUD routes for project timeline markers. */
export default async function annotationRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  // GET /annotations/:projectId - List annotations
  fastify.get<{ Params: { projectId: string }; Querystring: { startDate?: string; endDate?: string } }>(
    '/annotations/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const { startDate, endDate } = request.query;

        const dateValidation = validateDateRange(startDate, endDate);
        if (!dateValidation.valid) return badRequest(reply, dateValidation.error!);

        let sql = 'SELECT id, project_id, user_id, timestamp, content, category, created_at FROM annotations WHERE project_id = $1';
        const params: unknown[] = [projectId];
        let idx = 2;

        if (dateValidation.start) {
          sql += ` AND timestamp >= $${idx}`;
          params.push(dateValidation.start.toISOString());
          idx++;
        }
        if (dateValidation.end) {
          sql += ` AND timestamp < $${idx}`;
          params.push(dateValidation.end.toISOString());
          idx++;
        }

        sql += ' ORDER BY timestamp ASC';

        const result = await query(sql, params);
        return { data: result.rows };
      } catch (error) {
        return internalError(request, reply, 'Annotations error', error);
      }
    }
  );

  // POST /annotations/:projectId - Create annotation
  fastify.post<{ Params: { projectId: string }; Body: { timestamp: string; content: string } }>(
    '/annotations/:projectId',
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute'
        }
      }
    },
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        if (!hasMinimumRole(access.role, 'editor')) {
          return forbidden(reply, 'Editor role or higher required to create annotations');
        }

        const { timestamp, content } = request.body || {};

        if (!timestamp || !content) {
          return badRequest(reply, 'timestamp and content are required');
        }

        if (typeof content !== 'string' || content.length > 500) {
          return badRequest(reply, 'content must be a string of 500 characters or less');
        }

        // Sanitize content (defense-in-depth, matches ingest sanitization)
        const sanitizedContent = sanitizeText(content)
          .trim();

        const ts = new Date(timestamp);
        if (Number.isNaN(ts.getTime())) {
          return badRequest(reply, 'Invalid timestamp');
        }

        const result = await query(
          `INSERT INTO annotations (project_id, user_id, timestamp, content)
           VALUES ($1, $2, $3, $4)
           RETURNING id, project_id, user_id, timestamp, content, category, created_at`,
          [projectId, user.id, ts.toISOString(), sanitizedContent]
        );

        return reply.code(201).send({ data: result.rows[0] });
      } catch (error) {
        return internalError(request, reply, 'Annotations error', error);
      }
    }
  );

  // PUT /annotations/:projectId/:annotationId - Update annotation
  fastify.put<{ Params: { projectId: string; annotationId: string }; Body: { timestamp?: string; content?: string; category?: string | null } }>(
    '/annotations/:projectId/:annotationId',
    async (request, reply) => {
      try {
        const { projectId, annotationId } = request.params;
        const user = (request as AuthRequest).user!;

        if (!validateUUID(annotationId)) {
          return badRequest(reply, 'Invalid annotation ID format');
        }

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const annotation = await query(
          'SELECT id, user_id FROM annotations WHERE id = $1 AND project_id = $2',
          [annotationId, projectId]
        );

        if ((annotation.rowCount ?? 0) === 0) {
          return notFound(reply, 'Annotation');
        }

        const isAnnotationOwner = annotation.rows[0].user_id === user.id;
        const isAdminOrOwner = hasMinimumRole(access.role, 'owner');

        if (!isAnnotationOwner && !isAdminOrOwner) {
          return forbidden(reply, 'Only the annotation creator, project owner, or admin can edit annotations');
        }

        const { timestamp, content, category } = request.body || {};

        const updates: string[] = [];
        const params: unknown[] = [];
        let idx = 1;

        if (content !== undefined) {
          if (typeof content !== 'string' || content.length > 500) {
            return badRequest(reply, 'content must be a string of 500 characters or less');
          }
          const sanitizedContent = sanitizeText(content)
            .trim();
          updates.push(`content = $${idx}`);
          params.push(sanitizedContent);
          idx++;
        }

        if (timestamp !== undefined) {
          const ts = new Date(timestamp);
          if (Number.isNaN(ts.getTime())) {
            return badRequest(reply, 'Invalid timestamp');
          }
          updates.push(`timestamp = $${idx}`);
          params.push(ts.toISOString());
          idx++;
        }

        if (category !== undefined) {
          if (category !== null && (typeof category !== 'string' || category.length > 50)) {
            return badRequest(reply, 'category must be a string of 50 characters or less');
          }
          updates.push(`category = $${idx}`);
          params.push(category);
          idx++;
        }

        if (updates.length === 0) {
          return badRequest(reply, 'No fields to update');
        }

        params.push(annotationId);
        const result = await query(
          `UPDATE annotations SET ${updates.join(', ')} WHERE id = $${idx} RETURNING id, project_id, user_id, timestamp, content, category, created_at`,
          params
        );

        return { data: result.rows[0] };
      } catch (error) {
        return internalError(request, reply, 'Annotations error', error);
      }
    }
  );

  // DELETE /annotations/:projectId/:annotationId - Delete annotation
  fastify.delete<{ Params: { projectId: string; annotationId: string } }>(
    '/annotations/:projectId/:annotationId',
    async (request, reply) => {
      try {
        const { projectId, annotationId } = request.params;
        const user = (request as AuthRequest).user!;

        if (!validateUUID(annotationId)) {
          return badRequest(reply, 'Invalid annotation ID format');
        }

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        // Check annotation exists and belongs to project
        const annotation = await query(
          'SELECT id, user_id FROM annotations WHERE id = $1 AND project_id = $2',
          [annotationId, projectId]
        );

        if ((annotation.rowCount ?? 0) === 0) {
          return notFound(reply, 'Annotation');
        }

        // Allow deletion by owner of annotation, project owner, or admin
        const isAnnotationOwner = annotation.rows[0].user_id === user.id;
        const isAdminOrOwner = hasMinimumRole(access.role, 'owner');

        if (!isAnnotationOwner && !isAdminOrOwner) {
          return forbidden(reply, 'Only the annotation creator, project owner, or admin can delete annotations');
        }

        await query('DELETE FROM annotations WHERE id = $1', [annotationId]);
        return { success: true };
      } catch (error) {
        return internalError(request, reply, 'Annotations error', error);
      }
    }
  );
}
