import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, forbidden } from '../utils/errors.js';
import { validateUUID } from '../utils/validation.js';

const VALID_IDENTIFIER_TYPES = ['session_id', 'visitor_id'] as const;
type IdentifierType = typeof VALID_IDENTIFIER_TYPES[number];

/** Register GDPR data subject access and erasure routes. */
export default async function dataSubjectRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  // GET /data-subject/:projectId/access — Art. 15 data access
  fastify.get<{
    Params: { projectId: string };
    Querystring: { identifier?: string; type?: string };
  }>('/data-subject/:projectId/access', {
    config: {
      rateLimit: {
        max: 30,
        timeWindow: '1 minute',
        keyGenerator: (request) => {
          const user = (request as AuthRequest).user;
          return user?.id || request.ip;
        }
      }
    }
  }, async (request, reply) => {
    try {
      const { projectId } = request.params;
      const { identifier, type } = request.query;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      if (!identifier || typeof identifier !== 'string' || identifier.trim() === '') {
        return badRequest(reply, 'Missing or empty identifier parameter');
      }

      if (!type || !VALID_IDENTIFIER_TYPES.includes(type as IdentifierType)) {
        return badRequest(reply, 'Invalid type parameter. Must be session_id or visitor_id');
      }

      const { hasAccess } = await checkProjectAccess(projectId, user, reply);
      if (!hasAccess) return;

      // Use parameterised column reference — type is validated against a whitelist above
      const column = type as IdentifierType;
      const result = await query(
        `SELECT id, event_type, element_selector, payload, session_id, visitor_id, created_at
         FROM events
         WHERE project_id = $1 AND ${column} = $2
         ORDER BY created_at DESC
         LIMIT 10000`,
        [projectId, identifier.trim()]
      );

      return { events: result.rows, count: result.rows.length };
    } catch (error) {
      return internalError(request, reply, 'Error fetching data subject events', error);
    }
  });

  // DELETE /data-subject/:projectId/erase — Art. 17 right to erasure
  fastify.delete<{
    Params: { projectId: string };
    Querystring: { identifier?: string; type?: string };
  }>('/data-subject/:projectId/erase', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute',
        keyGenerator: (request) => {
          const user = (request as AuthRequest).user;
          return user?.id || request.ip;
        }
      }
    }
  }, async (request, reply) => {
    try {
      const { projectId } = request.params;
      const { identifier, type } = request.query;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      if (!identifier || typeof identifier !== 'string' || identifier.trim() === '') {
        return badRequest(reply, 'Missing or empty identifier parameter');
      }

      if (!type || !VALID_IDENTIFIER_TYPES.includes(type as IdentifierType)) {
        return badRequest(reply, 'Invalid type parameter. Must be session_id or visitor_id');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;

      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Insufficient permissions to erase data');
      }

      const column = type as IdentifierType;
      const result = await query(
        `DELETE FROM events WHERE project_id = $1 AND ${column} = $2`,
        [projectId, identifier.trim()]
      );
      const deleted = result.rowCount ?? 0;

      // Audit log
      request.log.info({
        action: 'data_subject_erase',
        projectId,
        userId: user.id,
        userEmail: user.email,
        identifierType: type,
        deletedCount: deleted
      }, 'Data subject erasure completed');

      return { deleted };
    } catch (error) {
      return internalError(request, reply, 'Error erasing data subject events', error);
    }
  });
}
