import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess } from '../middleware/project-access.js';
import { badRequest, internalError, notFound, forbidden } from '../utils/errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REPORTS_PER_PROJECT = 100;
const MAX_MARKDOWN_SIZE = 50 * 1024; // 50KB
const VALID_STATUSES = ['open', 'in_progress', 'resolved', 'wont_fix'] as const;

/** Register bug report CRUD routes. */
export default async function bugReportsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /bug-reports/:projectId - List bug reports for a project. */
  fastify.get<{ Params: { projectId: string }; Querystring: { status?: string; fingerprint?: string } }>(
    '/bug-reports/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const { status, fingerprint } = request.query;
        const conditions: string[] = ['project_id = $1'];
        const params: unknown[] = [projectId];
        let paramIdx = 2;

        if (status && VALID_STATUSES.includes(status as typeof VALID_STATUSES[number])) {
          conditions.push(`status = $${paramIdx}`);
          params.push(status);
          paramIdx++;
        }

        if (fingerprint) {
          conditions.push(`error_fingerprint = $${paramIdx}`);
          params.push(fingerprint);
          paramIdx++;
        }

        const result = await query(
          `SELECT * FROM bug_reports WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC`,
          params
        );

        return { data: result.rows };
      } catch (error) {
        return internalError(request, reply, 'Error fetching bug reports', error);
      }
    }
  );

  /** POST /bug-reports/:projectId - Create a bug report. */
  fastify.post<{
    Params: { projectId: string };
    Body: { title: string; markdown: string; error_fingerprint?: string; error_message?: string; error_filename?: string };
  }>(
    '/bug-reports/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const { title, markdown, error_fingerprint, error_message, error_filename } = request.body || {};

        if (!title || typeof title !== 'string' || title.trim().length === 0) {
          return badRequest(reply, 'Title is required');
        }
        if (title.trim().length > 255) {
          return badRequest(reply, 'Title must be 255 characters or less');
        }

        if (!markdown || typeof markdown !== 'string' || markdown.trim().length === 0) {
          return badRequest(reply, 'Markdown is required');
        }
        if (markdown.length > MAX_MARKDOWN_SIZE) {
          return badRequest(reply, 'Markdown must be 50KB or less');
        }

        // Enforce per-project limit
        const countResult = await query(
          'SELECT COUNT(*) as count FROM bug_reports WHERE project_id = $1',
          [projectId]
        );
        if (Number.parseInt(countResult.rows[0]?.count || '0', 10) >= MAX_REPORTS_PER_PROJECT) {
          return badRequest(reply, `Maximum of ${MAX_REPORTS_PER_PROJECT} bug reports per project`);
        }

        const result = await query(
          `INSERT INTO bug_reports (project_id, user_id, title, markdown, error_fingerprint, error_message, error_filename)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [projectId, user.id, title.trim(), markdown, error_fingerprint || null, error_message || null, error_filename || null]
        );

        return reply.code(201).send({ data: result.rows[0] });
      } catch (error) {
        return internalError(request, reply, 'Error creating bug report', error);
      }
    }
  );

  /** PATCH /bug-reports/:projectId/:id - Update bug report status. */
  fastify.patch<{
    Params: { projectId: string; id: string };
    Body: { status: string };
  }>(
    '/bug-reports/:projectId/:id',
    async (request, reply) => {
      try {
        const { projectId, id } = request.params;
        const user = (request as AuthRequest).user!;

        if (!UUID_RE.test(id)) {
          return badRequest(reply, 'Invalid bug report ID format');
        }

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const { status } = request.body || {};

        if (!status || !VALID_STATUSES.includes(status as typeof VALID_STATUSES[number])) {
          return badRequest(reply, `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`);
        }

        const result = await query(
          'UPDATE bug_reports SET status = $1, updated_at = NOW() WHERE id = $2 AND project_id = $3 RETURNING *',
          [status, id, projectId]
        );

        if ((result.rowCount ?? 0) === 0) {
          return notFound(reply, 'Bug report');
        }

        return { data: result.rows[0] };
      } catch (error) {
        return internalError(request, reply, 'Error updating bug report', error);
      }
    }
  );

  /** DELETE /bug-reports/:projectId/:id - Delete a bug report (owner or admin only). */
  fastify.delete<{ Params: { projectId: string; id: string } }>(
    '/bug-reports/:projectId/:id',
    async (request, reply) => {
      try {
        const { projectId, id } = request.params;
        const user = (request as AuthRequest).user!;

        if (!UUID_RE.test(id)) {
          return badRequest(reply, 'Invalid bug report ID format');
        }

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        // Check ownership
        const existing = await query(
          'SELECT user_id FROM bug_reports WHERE id = $1 AND project_id = $2',
          [id, projectId]
        );

        if ((existing.rowCount ?? 0) === 0) {
          return notFound(reply, 'Bug report');
        }

        if (existing.rows[0].user_id !== user.id && user.role !== 'admin') {
          return forbidden(reply, 'Only the owner or an admin can delete this report');
        }

        await query('DELETE FROM bug_reports WHERE id = $1', [id]);

        return { success: true };
      } catch (error) {
        return internalError(request, reply, 'Error deleting bug report', error);
      }
    }
  );
}
