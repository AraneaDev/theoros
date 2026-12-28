import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { internalError, badRequest } from '../utils/errors.js';
import { parsePagination, createPaginatedResponse, type PaginationQuery } from '../utils/pagination.js';
import { escapeLikePattern } from '../utils/validation.js';

/** Register admin log viewing routes. */
export default async function adminLogRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireAdmin);

  /** GET /admin/logs — paginated system logs with optional filters.
   * @param {string} [query.level]   — Filter by level (debug|info|warn|error|fatal)
   * @param {string} [query.service] — Filter by service name (ILIKE)
   * @param {string} [query.search]  — Full-text search in message (ILIKE)
   * @param {string} [query.from]    — ISO date lower bound
   * @param {string} [query.to]      — ISO date upper bound
   */
  fastify.get<{
    Querystring: {
      level?: string;
      service?: string;
      search?: string;
      from?: string;
      to?: string;
    } & PaginationQuery;
  }>('/admin/logs', async (request, reply) => {
    try {
      const { level, service, search, from, to } = request.query;
      const { page, limit, offset } = parsePagination(request.query);

      const conditions: string[] = [];
      const params: unknown[] = [];
      let idx = 1;

      if (level) {
        const validLevels = ['debug', 'info', 'warn', 'error', 'fatal'];
        if (!validLevels.includes(level)) {
          return badRequest(reply, `Invalid level. Must be one of: ${validLevels.join(', ')}`);
        }
        conditions.push(`level = $${idx}`);
        params.push(level);
        idx++;
      }

      if (service) {
        if (service.length > 100) return badRequest(reply, 'Service filter too long');
        conditions.push(`service ILIKE $${idx}`);
        params.push(`%${escapeLikePattern(service)}%`);
        idx++;
      }

      if (search) {
        if (search.length > 255) return badRequest(reply, 'Search term too long');
        conditions.push(`(message ILIKE $${idx} OR meta::text ILIKE $${idx})`);
        params.push(`%${escapeLikePattern(search)}%`);
        idx++;
      }

      if (from) {
        conditions.push(`created_at >= $${idx}`);
        params.push(from);
        idx++;
      }

      if (to) {
        conditions.push(`created_at <= $${idx}`);
        params.push(to);
        idx++;
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countResult = await query(
        `SELECT COUNT(*) as total FROM system_logs ${where}`,
        params
      );
      const total = Number.parseInt(countResult.rows[0]?.total || '0', 10);

      const dataParams = [...params, limit, offset];
      const result = await query(
        `SELECT id, level, service, message, meta, created_at FROM system_logs ${where} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
        dataParams
      );

      return createPaginatedResponse(result.rows, total, page, limit);
    } catch (error) {
      return internalError(request, reply, 'Error fetching logs', error);
    }
  });

  /** GET /admin/logs/services — list distinct service names for filter dropdown. */
  fastify.get('/admin/logs/services', async (request, reply) => {
    try {
      const result = await query('SELECT DISTINCT service FROM system_logs ORDER BY service');
      return result.rows.map((r: { service: string }) => r.service);
    } catch (error) {
      return internalError(request, reply, 'Error fetching log services', error);
    }
  });
}
