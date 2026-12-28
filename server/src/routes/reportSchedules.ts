import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, notFound, forbidden } from '../utils/errors.js';
import { validateUUID } from '../utils/validation.js';

const VALID_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
const MAX_SCHEDULES_PER_PROJECT = 5;

/** Register scheduled report CRUD routes. */
export default async function reportScheduleRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /report-schedules/:projectId - List report schedules for a project. Auth required (viewer+).
   * @param {string} params.projectId - Project UUID
   * @returns {{ data: ReportSchedule[] }}
   * @throws {403} No access */
  fastify.get<{
    Params: { projectId: string };
  }>('/report-schedules/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const result = await query(
        `SELECT rs.*, w.url as webhook_url, w.type as webhook_type
         FROM report_schedules rs
         JOIN webhooks w ON rs.webhook_id = w.id
         WHERE rs.project_id = $1
         ORDER BY rs.created_at DESC`,
        [projectId]
      );

      return { data: result.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching report schedules', error);
    }
  });

  /** POST /report-schedules/:projectId - Create a report schedule. Auth required (owner+).
   * @param {string} params.projectId - Project UUID
   * @param {string} body.webhook_id - Webhook UUID to deliver to
   * @param {string} body.frequency - daily | weekly | monthly
   * @param {number} [body.day_of_week] - Day of week for weekly (0=Sunday..6=Saturday)
   * @param {number} [body.day_of_month] - Day of month for monthly (1-28)
   * @param {number} [body.hour_utc] - Hour in UTC to send (0-23, default 9)
   * @returns {201} {{ data: ReportSchedule }}
   * @throws {400} Validation error or max schedules reached; {403} No access */
  fastify.post<{
    Params: { projectId: string };
    Body: { webhook_id: string; frequency: string; day_of_week?: number; day_of_month?: number; hour_utc?: number };
  }>('/report-schedules/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Owner role required');
      }

      const { webhook_id, frequency, day_of_week, day_of_month, hour_utc } = request.body || {};

      // Validate webhook_id
      if (!webhook_id || typeof webhook_id !== 'string') {
        return badRequest(reply, 'webhook_id is required');
      }
      if (!validateUUID(webhook_id)) {
        return badRequest(reply, 'Invalid webhook_id format');
      }

      // Verify webhook belongs to this project
      const webhookCheck = await query(
        'SELECT id FROM webhooks WHERE id = $1 AND project_id = $2',
        [webhook_id, projectId]
      );
      if (webhookCheck.rows.length === 0) {
        return badRequest(reply, 'Webhook not found for this project');
      }

      // Validate frequency
      if (!frequency || !VALID_FREQUENCIES.includes(frequency as typeof VALID_FREQUENCIES[number])) {
        return badRequest(reply, `Invalid frequency. Must be one of: ${VALID_FREQUENCIES.join(', ')}`);
      }

      // Validate hour_utc (0-23, default 9)
      const resolvedHour = hour_utc ?? 9;
      if (typeof resolvedHour !== 'number' || !Number.isInteger(resolvedHour) || resolvedHour < 0 || resolvedHour > 23) {
        return badRequest(reply, 'hour_utc must be an integer between 0 and 23');
      }

      // Validate day_of_week (0-6, only relevant for weekly)
      let resolvedDayOfWeek: number | null = null;
      if (day_of_week != null) {
        if (typeof day_of_week !== 'number' || !Number.isInteger(day_of_week) || day_of_week < 0 || day_of_week > 6) {
          return badRequest(reply, 'day_of_week must be an integer between 0 (Sunday) and 6 (Saturday)');
        }
        resolvedDayOfWeek = day_of_week;
      }

      // Validate day_of_month (1-28, only relevant for monthly)
      let resolvedDayOfMonth: number | null = null;
      if (day_of_month != null) {
        if (typeof day_of_month !== 'number' || !Number.isInteger(day_of_month) || day_of_month < 1 || day_of_month > 28) {
          return badRequest(reply, 'day_of_month must be an integer between 1 and 28');
        }
        resolvedDayOfMonth = day_of_month;
      }

      // Enforce max schedules per project
      const countResult = await query(
        'SELECT COUNT(*) as count FROM report_schedules WHERE project_id = $1',
        [projectId]
      );
      if (Number.parseInt(countResult.rows[0]?.count || '0', 10) >= MAX_SCHEDULES_PER_PROJECT) {
        return badRequest(reply, `Maximum of ${MAX_SCHEDULES_PER_PROJECT} report schedules per project`);
      }

      const result = await query(
        `INSERT INTO report_schedules (project_id, webhook_id, frequency, hour_utc, day_of_week, day_of_month)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [projectId, webhook_id, frequency, resolvedHour, resolvedDayOfWeek, resolvedDayOfMonth]
      );

      return reply.code(201).send({ data: result.rows[0] });
    } catch (error) {
      return internalError(request, reply, 'Error creating report schedule', error);
    }
  });

  /** DELETE /report-schedules/:scheduleId - Delete a report schedule. Auth required (owner+).
   * @param {string} params.scheduleId - Schedule UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} No access; {404} Schedule not found */
  fastify.delete<{
    Params: { scheduleId: string };
  }>('/report-schedules/:scheduleId', async (request, reply) => {
    try {
      const { scheduleId } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(scheduleId)) {
        return badRequest(reply, 'Invalid schedule ID format');
      }

      // Look up the schedule to find its project
      const scheduleResult = await query(
        'SELECT id, project_id FROM report_schedules WHERE id = $1',
        [scheduleId]
      );
      if (scheduleResult.rows.length === 0) {
        return notFound(reply, 'Report schedule');
      }

      const schedule = scheduleResult.rows[0];

      // Check project access (owner+)
      const access = await checkProjectAccess(schedule.project_id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Owner role required');
      }

      await query('DELETE FROM report_schedules WHERE id = $1', [scheduleId]);

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting report schedule', error);
    }
  });
}
