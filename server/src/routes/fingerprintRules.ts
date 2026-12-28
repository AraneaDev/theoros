import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { badRequest, internalError, notFound, forbidden } from '../utils/errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_RULES_PER_PROJECT = 50;

/** Register fingerprint rule CRUD routes. */
export default async function fingerprintRulesRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /fingerprint-rules/:projectId - List fingerprint rules. */
  fastify.get<{ Params: { projectId: string } }>(
    '/fingerprint-rules/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const result = await query(
          'SELECT * FROM fingerprint_rules WHERE project_id = $1 ORDER BY priority DESC, created_at DESC',
          [projectId]
        );

        return { data: result.rows };
      } catch (error) {
        return internalError(request, reply, 'Error fetching fingerprint rules', error);
      }
    }
  );

  /** POST /fingerprint-rules/:projectId - Create a fingerprint rule. */
  fastify.post<{
    Params: { projectId: string };
    Body: { pattern: string; group_name: string; priority?: number };
  }>(
    '/fingerprint-rules/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;
        if (!hasMinimumRole(access.role, 'editor')) {
          return forbidden(reply, 'Editor role required');
        }

        const { pattern, group_name, priority } = request.body || {};

        if (!pattern || typeof pattern !== 'string' || pattern.trim().length === 0) {
          return badRequest(reply, 'Pattern is required');
        }
        if (pattern.trim().length > 500) {
          return badRequest(reply, 'Pattern must be 500 characters or less');
        }

        // Validate regex
        try {
          new RegExp(pattern.trim());
        } catch {
          return badRequest(reply, 'Invalid regex pattern');
        }

        if (!group_name || typeof group_name !== 'string' || group_name.trim().length === 0) {
          return badRequest(reply, 'Group name is required');
        }
        if (group_name.trim().length > 200) {
          return badRequest(reply, 'Group name must be 200 characters or less');
        }

        const resolvedPriority = priority != null ? Math.floor(Number(priority)) : 0;
        if (Number.isNaN(resolvedPriority)) {
          return badRequest(reply, 'Priority must be a number');
        }

        // Enforce per-project limit
        const countResult = await query(
          'SELECT COUNT(*) as count FROM fingerprint_rules WHERE project_id = $1',
          [projectId]
        );
        if (Number.parseInt(countResult.rows[0]?.count || '0', 10) >= MAX_RULES_PER_PROJECT) {
          return badRequest(reply, `Maximum of ${MAX_RULES_PER_PROJECT} fingerprint rules per project`);
        }

        const result = await query(
          `INSERT INTO fingerprint_rules (project_id, pattern, group_name, priority)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [projectId, pattern.trim(), group_name.trim(), resolvedPriority]
        );

        return reply.code(201).send({ data: result.rows[0] });
      } catch (error) {
        return internalError(request, reply, 'Error creating fingerprint rule', error);
      }
    }
  );

  /** DELETE /fingerprint-rules/:projectId/:ruleId - Delete a fingerprint rule. */
  fastify.delete<{ Params: { projectId: string; ruleId: string } }>(
    '/fingerprint-rules/:projectId/:ruleId',
    async (request, reply) => {
      try {
        const { projectId, ruleId } = request.params;
        const user = (request as AuthRequest).user!;

        if (!UUID_RE.test(ruleId)) {
          return badRequest(reply, 'Invalid rule ID format');
        }

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;
        if (!hasMinimumRole(access.role, 'editor')) {
          return forbidden(reply, 'Editor role required');
        }

        const result = await query(
          'DELETE FROM fingerprint_rules WHERE id = $1 AND project_id = $2',
          [ruleId, projectId]
        );

        if ((result.rowCount ?? 0) === 0) {
          return notFound(reply, 'Fingerprint rule');
        }

        return { success: true };
      } catch (error) {
        return internalError(request, reply, 'Error deleting fingerprint rule', error);
      }
    }
  );
}
