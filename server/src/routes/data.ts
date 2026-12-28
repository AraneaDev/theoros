import type { FastifyInstance } from 'fastify';
import QueryStream from 'pg-query-stream';
import pool, { query, withTransaction } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, forbidden } from '../utils/errors.js';
import { isDemoUser, isDemoProject } from '../middleware/demo-protection.js';
import { validateUUID } from '../utils/validation.js';
import { parsePagination, createPaginatedResponse, type PaginationQuery } from '../utils/pagination.js';
import { getSetting } from '../settings.js';

interface DataStats {
  totalEvents: number;
  eventsByAge: {
    last7Days: number;
    last30Days: number;
    last90Days: number;
    older: number;
  };
}

// Sanitize CSV cell to prevent formula injection (=, +, -, @, tab, carriage return)
function sanitizeCSVCell(value: string): string {
  const escaped = value.replaceAll('"', '""');
  // Prefix with single quote if cell starts with formula-triggering character
  if (/^[=+\-@\t\r]/.test(escaped)) {
    return `"'${escaped}"`;
  }
  return `"${escaped}"`;
}

/** Register data export and deletion routes for project events. */
export default async function dataRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  // Use shared checkProjectAccess from middleware

  // GET /data/:projectId/stats - Get event counts by age for deletion preview
  fastify.get<{ Params: { projectId: string } }>('/data/:projectId/stats', {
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
      const user = (request as AuthRequest).user!;

      // Validate UUID format
      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const { hasAccess } = await checkProjectAccess(projectId, user, reply);
      if (!hasAccess) return;

      // Get total event count
      const totalResult = await query(
        'SELECT count(*) as count FROM events WHERE project_id = $1',
        [projectId]
      );

      // Get event counts by age
      const ageResult = await query(`
        SELECT
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') as last_7_days,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days' AND created_at < NOW() - INTERVAL '7 days') as last_30_days,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '90 days' AND created_at < NOW() - INTERVAL '30 days') as last_90_days,
          COUNT(*) FILTER (WHERE created_at < NOW() - INTERVAL '90 days') as older
        FROM events
        WHERE project_id = $1
      `, [projectId]);

      const stats: DataStats = {
        totalEvents: Number.parseInt(totalResult.rows[0]?.count || '0', 10),
        eventsByAge: {
          last7Days: Number.parseInt(ageResult.rows[0]?.last_7_days || '0', 10),
          last30Days: Number.parseInt(ageResult.rows[0]?.last_30_days || '0', 10),
          last90Days: Number.parseInt(ageResult.rows[0]?.last_90_days || '0', 10),
          older: Number.parseInt(ageResult.rows[0]?.older || '0', 10)
        }
      };

      return stats;
    } catch (error) {
      return internalError(request, reply, 'Error fetching data stats', error);
    }
  });

  // GET /data/:projectId/events - Browse events with filters and pagination
  fastify.get<{
    Params: { projectId: string };
    Querystring: {
      eventTypes?: string;
      startDate?: string;
      endDate?: string;
    } & PaginationQuery;
  }>('/data/:projectId/events', {
    config: {
      rateLimit: {
        max: 60,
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
      const { eventTypes, startDate, endDate } = request.query;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const { hasAccess } = await checkProjectAccess(projectId, user, reply);
      if (!hasAccess) return;

      const { page, limit, offset } = parsePagination(request.query);

      // Build query conditions
      const conditions = ['project_id = $1'];
      const params: (string | string[] | number)[] = [projectId];
      let paramIndex = 2;

      // Filter by event types (comma-separated, max 20)
      if (eventTypes) {
        const types = eventTypes.split(',').map(t => t.trim()).filter(Boolean);
        if (types.length > 20) {
          return badRequest(reply, 'Too many event types (max 20)');
        }
        if (types.length > 0) {
          conditions.push(`event_type = ANY($${paramIndex})`);
          params.push(types);
          paramIndex++;
        }
      }

      // Filter by date range
      if (startDate) {
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) {
          return badRequest(reply, 'Invalid startDate format');
        }
        conditions.push(`created_at >= $${paramIndex}`);
        params.push(start.toISOString());
        paramIndex++;
      }

      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) {
          return badRequest(reply, 'Invalid endDate format');
        }
        // Add 1 day to include the end date
        end.setDate(end.getDate() + 1);
        conditions.push(`created_at < $${paramIndex}`);
        params.push(end.toISOString());
        paramIndex++;
      }

      const whereClause = conditions.join(' AND ');

      // Get total count
      const countResult = await query(
        `SELECT COUNT(*) as total FROM events WHERE ${whereClause}`,
        params.slice(0, paramIndex - 1)
      );
      const total = Number.parseInt(countResult.rows[0]?.total || '0', 10);

      // Get paginated events
      params.push(limit, offset);
      const eventsResult = await query(
        `SELECT id, event_type, element_selector, payload, session_id, visitor_id, created_at
         FROM events
         WHERE ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        params
      );

      return createPaginatedResponse(eventsResult.rows, total, page, limit);
    } catch (error) {
      return internalError(request, reply, 'Error fetching events', error);
    }
  });

  // GET /data/:projectId/metrics - Get data size metrics and storage info
  fastify.get<{ Params: { projectId: string } }>('/data/:projectId/metrics', {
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
      const user = (request as AuthRequest).user!;

      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const { hasAccess } = await checkProjectAccess(projectId, user, reply);
      if (!hasAccess) return;

      // Get event counts by type
      const byTypeResult = await query(`
        SELECT event_type, COUNT(*) as count
        FROM events
        WHERE project_id = $1
        GROUP BY event_type
        ORDER BY count DESC
      `, [projectId]);

      // Get storage estimate (approximate row size * count)
      const storageResult = await query(`
        SELECT
          COUNT(*) as event_count,
          pg_size_pretty(SUM(pg_column_size(payload))) as payload_size,
          SUM(pg_column_size(payload)) as payload_bytes
        FROM events
        WHERE project_id = $1
      `, [projectId]);

      // Get daily event counts for last 30 days
      const dailyResult = await query(`
        SELECT
          to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date,
          COUNT(*) as count
        FROM events
        WHERE project_id = $1 AND created_at >= NOW() - INTERVAL '30 days'
        GROUP BY 1
        ORDER BY 1
      `, [projectId]);

      // Calculate average events per day
      const eventsPerDay = dailyResult.rows.length > 0
        ? Math.round(dailyResult.rows.reduce((acc: number, r: { count: string }) => acc + Number.parseInt(r.count, 10), 0) / dailyResult.rows.length)
        : 0;

      const storage = storageResult.rows[0];

      return {
        eventCount: Number.parseInt(storage?.event_count || '0', 10),
        payloadSize: storage?.payload_size || '0 bytes',
        payloadBytes: Number.parseInt(storage?.payload_bytes || '0', 10),
        estimatedTotalSize: storage?.payload_bytes
          ? Math.round(Number.parseInt(storage.payload_bytes, 10) * 1.5) // Rough estimate including overhead
          : 0,
        byType: byTypeResult.rows,
        dailyTrend: dailyResult.rows,
        avgEventsPerDay: eventsPerDay
      };
    } catch (error) {
      return internalError(request, reply, 'Error fetching data metrics', error);
    }
  });

  // GET /data/:projectId/export - Stream export as JSON or CSV
  fastify.get<{ Params: { projectId: string }; Querystring: { format?: string; startDate?: string; endDate?: string; eventTypes?: string } }>('/data/:projectId/export', {
    config: {
      rateLimit: {
        max: 5,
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
      const { format: fmt, startDate, endDate, eventTypes } = request.query;
      const format = fmt || 'json';
      const user = (request as AuthRequest).user!;

      // Validate UUID format
      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      // Validate format
      if (format !== 'json' && format !== 'csv') {
        return badRequest(reply, 'Format must be json or csv');
      }

      const { hasAccess, projectName } = await checkProjectAccess(projectId, user, reply);
      if (!hasAccess) return;

      const MAX_EXPORT_ROWS = getSetting<number>('max_export_rows');
      const safeName = (projectName || 'project').replaceAll(/[^a-zA-Z0-9-_]/g, '_');
      const timestamp = new Date().toISOString().split('T')[0];

      // Build filter conditions
      const conditions = ['project_id = $1'];
      const queryParams: (string | string[] | number)[] = [projectId];
      let paramIndex = 2;

      if (startDate) {
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) {
          return badRequest(reply, 'Invalid startDate format');
        }
        conditions.push(`created_at >= $${paramIndex}`);
        queryParams.push(start.toISOString());
        paramIndex++;
      }

      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) {
          return badRequest(reply, 'Invalid endDate format');
        }
        end.setDate(end.getDate() + 1);
        conditions.push(`created_at < $${paramIndex}`);
        queryParams.push(end.toISOString());
        paramIndex++;
      }

      if (eventTypes) {
        const types = eventTypes.split(',').map(t => t.trim()).filter(Boolean);
        if (types.length > 20) {
          return badRequest(reply, 'Too many event types (max 20)');
        }
        if (types.length > 0) {
          conditions.push(`event_type = ANY($${paramIndex})`);
          queryParams.push(types);
          paramIndex++;
        }
      }

      queryParams.push(MAX_EXPORT_ROWS);
      const whereClause = conditions.join(' AND ');
      const exportSQL = `SELECT id, event_type, element_selector, payload, session_id, visitor_id, created_at FROM events WHERE ${whereClause} ORDER BY created_at DESC LIMIT $${paramIndex}`;

      // Stream export using pg-query-stream to keep memory constant
      const client = await pool.connect();
      try {
        const qs = new QueryStream(
          exportSQL,
          queryParams,
          { batchSize: 500 }
        );
        const stream = client.query(qs);

        if (format === 'csv') {
          reply.raw.writeHead(200, {
            'Content-Type': 'text/csv',
            'Content-Disposition': `attachment; filename="${safeName}_events_${timestamp}.csv"`,
            'Transfer-Encoding': 'chunked',
          });

          reply.raw.write('id,event_type,element_selector,session_id,visitor_id,created_at,payload\n');

          for await (const row of stream) {
            const values = [
              sanitizeCSVCell(row.id),
              sanitizeCSVCell(row.event_type || ''),
              sanitizeCSVCell(row.element_selector || ''),
              sanitizeCSVCell(row.session_id || ''),
              sanitizeCSVCell(row.visitor_id || ''),
              sanitizeCSVCell(String(row.created_at)),
              sanitizeCSVCell(JSON.stringify(row.payload || {}))
            ];
            reply.raw.write(values.join(',') + '\n');
          }

          reply.raw.end();
        } else {
          reply.raw.writeHead(200, {
            'Content-Type': 'application/json',
            'Content-Disposition': `attachment; filename="${safeName}_events_${timestamp}.json"`,
            'Transfer-Encoding': 'chunked',
          });

          const meta = JSON.stringify({ projectId, projectName, exportedAt: new Date().toISOString() });
          // Write opening: { ...meta, "events": [
          reply.raw.write(meta.slice(0, -1) + ',"events":[');

          let first = true;
          for await (const row of stream) {
            reply.raw.write((first ? '' : ',') + JSON.stringify(row));
            first = false;
          }

          reply.raw.write(']}');
          reply.raw.end();
        }
      } finally {
        client.release();
      }
      // Return undefined — we've already written to reply.raw
      return;
    } catch (error) {
      if (reply.raw.headersSent) {
        // Headers already sent — cannot change status code; end the stream and log
        request.log.error(error, 'Error during streaming export (headers already sent)');
        reply.raw.end();
        return;
      }
      return internalError(request, reply, 'Error exporting data', error);
    }
  });

  // DELETE /data/:projectId/events - Wipe events (with options)
  fastify.delete<{ Params: { projectId: string }; Body: { olderThanDays?: number } }>('/data/:projectId/events', {
    config: {
      rateLimit: {
        max: 2,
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
      const { olderThanDays } = request.body || {};
      const user = (request as AuthRequest).user!;

      // Validate UUID format
      if (!validateUUID(projectId)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      // Block demo user from wiping data
      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot delete data');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      const { projectName } = access;

      // Require editor+ role to wipe data
      if (!hasMinimumRole(access.role, 'editor')) {
        return forbidden(reply, 'Insufficient permissions to delete data');
      }

      // Block wiping demo project
      if (isDemoProject({ name: projectName || '', ...(access.isDemo != null && { is_demo: access.isDemo }) })) {
        return forbidden(reply, 'Demo project data cannot be deleted');
      }

      // Validate olderThanDays if provided
      if (olderThanDays !== undefined && (typeof olderThanDays !== 'number' || olderThanDays < 1 || olderThanDays > 365)) {
          return badRequest(reply, 'olderThanDays must be a number between 1 and 365');
        }

      // Perform deletion in transaction
      const deletedCount = await withTransaction(async (client) => {
        let deleteQuery: string;
        let deleteParams: (string | number)[];

        if (olderThanDays === undefined) {
          deleteQuery = 'DELETE FROM events WHERE project_id = $1';
          deleteParams = [projectId];
        } else {
          deleteQuery = `DELETE FROM events WHERE project_id = $1 AND created_at < NOW() - INTERVAL '1 day' * $2`;
          deleteParams = [projectId, olderThanDays];
        }

        const result = await client.query(deleteQuery, deleteParams);
        return result.rowCount ?? 0;
      });

      // Audit log
      request.log.info({
        action: 'data_wipe',
        projectId,
        projectName,
        userId: user.id,
        userEmail: user.email,
        olderThanDays: olderThanDays ?? 'all',
        deletedCount
      }, 'Project data wiped');

      return { deleted: deletedCount };
    } catch (error) {
      return internalError(request, reply, 'Error wiping data', error);
    }
  });
}
