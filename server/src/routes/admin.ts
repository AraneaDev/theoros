import type { FastifyInstance } from 'fastify';
import { query, withTransaction } from '../db.js';
import { authenticate, requireAdmin, invalidateAuthCache, type AuthRequest } from '../middleware/auth.js';
import { hashPassword } from '../auth.js';
import { internalError, badRequest, forbidden, conflict, notFound } from '../utils/errors.js';
import { DEMO_USER_EMAIL } from '../middleware/demo-protection.js';
import { validateUUID, escapeLikePattern, validateEmail, validatePasswordStrength } from '../utils/validation.js';
import { getSetting } from '../settings.js';
import { parsePagination, createPaginatedResponse, type PaginationQuery } from '../utils/pagination.js';
import { queryCache } from '../cache.js';
import { ingestBuffer } from '../services/ingestBuffer.js';
import { isPartitioned, getPartitions, detachAndDropPartition } from '../services/partitionManager.js';

const MAX_RETENTION_DAYS = 365;
const MIN_RETENTION_DAYS = 7;

// Audit log for sensitive admin operations
function auditLog(request: AuthRequest, action: string, details: Record<string, unknown>) {
  const adminUser = request.user;
  request.log.info({
    audit: true,
    action,
    adminId: adminUser?.id,
    adminEmail: adminUser?.email,
    ip: request.ip,
    timestamp: new Date().toISOString(),
    ...details
  }, `AUDIT: ${action}`);
}

/** Register admin user management, retention, and system administration routes. */
export default async function adminRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireAdmin);

  /** GET /admin/users - List all users with pagination. Auth required, admin only.
   * @param {string} [query.search] - Filter by email (ILIKE)
   * @param {string} [query.role] - Filter by role (admin|user)
   * @param {number} [query.page] - Page number
   * @param {number} [query.limit] - Items per page
   * @returns {{ data: User[], pagination: { page, limit, total, totalPages } }} */
  fastify.get<{ Querystring: { search?: string; role?: string } & PaginationQuery }>('/admin/users', async (request, reply) => {
    try {
      const { search, role: roleFilter } = request.query;
      const { page, limit, offset } = parsePagination(request.query);

      const conditions: string[] = [];
      const params: (string | number)[] = [];
      let paramIndex = 1;

      if (search) {
        if (search.length > 255) {
          return badRequest(reply, 'Search term too long');
        }
        conditions.push(`email ILIKE $${paramIndex}`);
        params.push(`%${escapeLikePattern(search)}%`);
        paramIndex++;
      }

      if (roleFilter && (roleFilter === 'admin' || roleFilter === 'user')) {
        conditions.push(`role = $${paramIndex}`);
        params.push(roleFilter);
        paramIndex++;
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      // Get total count
      const countResult = await query(
        `SELECT COUNT(*) as total FROM users ${whereClause}`,
        params
      );
      const total = Number.parseInt(countResult.rows[0]?.total || '0', 10);

      // Get paginated data
      const dataParams = [...params, limit, offset];
      const result = await query(
        `SELECT id, email, role, disabled, totp_enabled, created_at FROM users ${whereClause} ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        dataParams
      );

      return createPaginatedResponse(result.rows, total, page, limit);
    } catch (error) {
      return internalError(request, reply, 'Error fetching users', error);
    }
  });

  /** POST /admin/users - Create a new user. Auth required, admin only.
   * @param {string} body.email - User email
   * @param {string} body.password - User password (strength validated)
   * @param {string} [body.role=user] - admin | user
   * @returns {{ id, email, role, created_at }}
   * @throws {400} Invalid email/password; {409} Email already exists */
  fastify.post<{ Body: { email: string; password: string; role?: string } }>('/admin/users', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { email, password, role } = request.body;

      if (!email || !password) {
        return badRequest(reply, 'Email and password required');
      }

      // Email validation
      const trimmedEmail = email.trim().toLowerCase();
      if (!validateEmail(trimmedEmail)) {
        return badRequest(reply, 'Invalid email format');
      }

      // Password validation (length + complexity)
      const passwordCheck = validatePasswordStrength(password);
      if (!passwordCheck.valid) {
        return badRequest(reply, passwordCheck.error!);
      }

      const existing = await query('SELECT id FROM users WHERE email = $1', [trimmedEmail]);
      if ((existing.rowCount ?? 0) > 0) {
        // Generic message to prevent email enumeration
        return conflict(reply, 'Unable to create user with this email');
      }

      const hash = await hashPassword(password);
      const userRole = role === 'admin' ? 'admin' : 'user';

      const result = await query(
        'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, email, role, created_at',
        [trimmedEmail, hash, userRole]
      );

      const newUser = result.rows[0];
      if (!newUser) {
        return internalError(request, reply, 'Failed to create user - no row returned');
      }

      auditLog(request, 'USER_CREATED', {
        targetUserId: newUser.id,
        targetEmail: newUser.email,
        targetRole: newUser.role
      });

      return newUser;
    } catch (error) {
      return internalError(request, reply, 'Error creating user', error);
    }
  });

  /** DELETE /admin/users/:id - Delete a user and cascade all owned data. Auth required, admin only.
   * @param {string} params.id - User UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} Demo user protected */
  fastify.delete<{ Params: { id: string } }>('/admin/users/:id', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;

      // Validate UUID format
      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid user ID format');
      }

      // Check if target is demo user (protected)
      const targetUser = await query('SELECT email FROM users WHERE id = $1', [id]);
      if ((targetUser.rowCount ?? 0) > 0 && targetUser.rows[0].email === DEMO_USER_EMAIL) {
        // Generic message - don't reveal why deletion is forbidden
        return forbidden(reply, 'This user cannot be deleted');
      }

      const targetEmail = targetUser.rows[0]?.email;

      // Cascade delete in transaction
      // Events on partitioned table need explicit DELETE; project children and
      // user-referencing columns (settings.updated_by, funnels.created_by,
      // invite_tokens.created_by/used_by) are handled by CASCADE / SET NULL FKs.
      await withTransaction(async (client) => {
        await client.query(`DELETE FROM events WHERE project_id IN (SELECT id FROM projects WHERE owner_id = $1)`, [id]);
        await client.query('DELETE FROM projects WHERE owner_id = $1', [id]);
        await client.query('DELETE FROM users WHERE id = $1', [id]);
      });

      auditLog(request, 'USER_DELETED', {
        targetUserId: id,
        targetEmail
      });

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting user', error);
    }
  });

  /** POST /admin/users/:id/reset-2fa - Clear TOTP secret and backup codes. Auth required, admin only.
   * @param {string} params.id - User UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} Demo user protected; {404} User not found */
  fastify.post<{ Params: { id: string } }>('/admin/users/:id/reset-2fa', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;

      // Validate UUID format
      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid user ID format');
      }

      // Check if user exists
      const targetUser = await query('SELECT id, email FROM users WHERE id = $1', [id]);
      if ((targetUser.rowCount ?? 0) === 0) {
        return notFound(reply, 'User');
      }

      // Prevent resetting 2FA for demo user
      if (targetUser.rows[0].email === DEMO_USER_EMAIL) {
        return forbidden(reply, 'Cannot reset 2FA for this user');
      }

      await query(
        'UPDATE users SET totp_secret = NULL, totp_enabled = FALSE, backup_codes = NULL, token_valid_after = NOW() WHERE id = $1',
        [id]
      );
      await invalidateAuthCache(id);

      auditLog(request as AuthRequest, 'USER_2FA_RESET', {
        targetUserId: id,
        targetEmail: targetUser.rows[0].email
      });

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error resetting 2FA', error);
    }
  });

  /** PUT /admin/users/:id - Update user email, role, or disabled status. Auth required, admin only.
   * @param {string} params.id - User UUID
   * @param {string} [body.email] - New email
   * @param {string} [body.role] - New role (admin|user)
   * @param {boolean} [body.disabled] - Disable/enable user
   * @returns {{ data: User }}
   * @throws {400} Invalid fields or last admin demotion; {403} Demo user; {404} Not found; {409} Email conflict */
  fastify.put<{ Params: { id: string }; Body: { email?: string; role?: string; disabled?: boolean } }>('/admin/users/:id', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;
      const { email, role, disabled } = request.body || {};

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid user ID format');
      }

      // Check if user exists
      const targetUser = await query('SELECT id, email, role FROM users WHERE id = $1', [id]);
      if ((targetUser.rowCount ?? 0) === 0) {
        return notFound(reply, 'User');
      }

      const currentUser = targetUser.rows[0];

      // Cannot change demo user's email/role
      if (currentUser.email === DEMO_USER_EMAIL && (email || role)) {
        return forbidden(reply, 'Cannot modify this user');
      }

      const updates: string[] = [];
      const params: (string | boolean)[] = [];
      let paramIndex = 1;

      if (email !== undefined) {
        const trimmedEmail = email.trim().toLowerCase();
        if (!validateEmail(trimmedEmail)) {
          return badRequest(reply, 'Invalid email format');
        }
        // Check email uniqueness
        const existing = await query('SELECT id FROM users WHERE email = $1 AND id != $2', [trimmedEmail, id]);
        if ((existing.rowCount ?? 0) > 0) {
          return conflict(reply, 'Unable to update user with this email');
        }
        updates.push(`email = $${paramIndex}`);
        params.push(trimmedEmail);
        paramIndex++;
      }

      if (role !== undefined) {
        const newRole = role === 'admin' ? 'admin' : 'user';
        // Cannot demote the last admin
        if (currentUser.role === 'admin' && newRole === 'user') {
          const adminCount = await query("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
          if (Number.parseInt(adminCount.rows[0]?.count || '0', 10) <= 1) {
            return badRequest(reply, 'Cannot demote the last admin');
          }
        }
        updates.push(`role = $${paramIndex}`);
        params.push(newRole);
        paramIndex++;
      }

      if (disabled !== undefined) {
        updates.push(`disabled = $${paramIndex}`);
        params.push(!!disabled);
        paramIndex++;
      }

      // Invalidate existing tokens when role or disabled status changes
      if (role !== undefined || (disabled !== undefined && !!disabled)) {
        updates.push(`token_valid_after = NOW()`);
      }

      if (updates.length === 0) {
        return badRequest(reply, 'No fields to update');
      }

      params.push(id as any);
      const result = await query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING id, email, role, disabled, totp_enabled, created_at`,
        params as any[]
      );
      await invalidateAuthCache(id);

      auditLog(request, 'USER_UPDATED', {
        targetUserId: id,
        changes: { email, role, disabled }
      });

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error updating user', error);
    }
  });

  /** POST /admin/users/:id/reset-password - Reset a user's password. Auth required, admin only.
   * @param {string} params.id - User UUID
   * @param {string} body.password - New password (strength validated)
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID or weak password; {403} Demo user; {404} Not found */
  fastify.post<{ Params: { id: string }; Body: { password: string } }>('/admin/users/:id/reset-password', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;
      const { password } = request.body || {};

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid user ID format');
      }

      if (!password || typeof password !== 'string') {
        return badRequest(reply, 'Password is required');
      }

      // Validate password strength
      const passwordCheck = validatePasswordStrength(password);
      if (!passwordCheck.valid) {
        return badRequest(reply, passwordCheck.error!);
      }

      // Check if user exists
      const targetUser = await query('SELECT id, email FROM users WHERE id = $1', [id]);
      if ((targetUser.rowCount ?? 0) === 0) {
        return notFound(reply, 'User');
      }

      // Cannot reset demo user password
      if (targetUser.rows[0].email === DEMO_USER_EMAIL) {
        return forbidden(reply, 'Cannot reset password for this user');
      }

      const hash = await hashPassword(password);
      await query('UPDATE users SET password_hash = $1, token_valid_after = NOW() WHERE id = $2', [hash, id]);
      await invalidateAuthCache(id);

      auditLog(request, 'USER_PASSWORD_RESET', {
        targetUserId: id,
        targetEmail: targetUser.rows[0].email
      });

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error resetting password', error);
    }
  });

  /** GET /admin/retention - Get data retention settings and event age stats. Auth required, admin only.
   * @returns {{ retention_days: number, stats: { last_7_days, last_30_days, last_90_days, total, oldest_event, newest_event } }} */
  fastify.get('/admin/retention', async (request, reply) => {
    try {
      // Get counts of events by age bucket
      const stats = await query(`
        SELECT
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days') as last_7_days,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '30 days') as last_30_days,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '90 days') as last_90_days,
          COUNT(*) as total,
          MIN(created_at) as oldest_event,
          MAX(created_at) as newest_event
        FROM events
      `);

      return {
        retention_days: getSetting<number>('data_retention_days'),
        stats: stats.rows[0] || {}
      };
    } catch (error) {
      return internalError(request, reply, 'Error fetching retention stats', error);
    }
  });

  /** POST /admin/retention/cleanup - Delete events older than retention_days. Auth required, admin only.
   * @param {number} [body.retention_days] - Days to retain (7-365, default from settings)
   * @param {boolean} [body.dry_run=false] - If true, only count without deleting
   * @returns {{ dry_run, retention_days, events_deleted|events_to_delete, message }} */
  fastify.post<{ Body: { retention_days?: number; dry_run?: boolean } }>('/admin/retention/cleanup', {
    config: {
      rateLimit: {
        max: 2,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const defaultRetentionDays = getSetting<number>('data_retention_days');
      const { retention_days = defaultRetentionDays, dry_run = false } = request.body || {};

      // Validate retention days
      const days = Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, retention_days));
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const partitioned = await isPartitioned();

      if (partitioned) {
        // Use fast partition drops
        const partitions = await getPartitions();
        const expiredPartitions = partitions.filter(p => new Date(p.rangeEnd) <= cutoff);

        if (dry_run) {
          const estimatedRows = expiredPartitions.reduce((sum, p) => sum + p.rowCountEstimate, 0);
          return {
            dry_run: true,
            retention_days: days,
            partitions_to_drop: expiredPartitions.length,
            events_to_delete: estimatedRows,
            message: `Would drop ${expiredPartitions.length} partition(s) with ~${estimatedRows} events older than ${days} days`
          };
        }

        let droppedCount = 0;
        for (const partition of expiredPartitions) {
          const dropped = await detachAndDropPartition(partition.name);
          if (dropped) droppedCount++;
        }

        auditLog(request, 'DATA_RETENTION_CLEANUP', {
          retention_days: days,
          partitions_dropped: droppedCount,
          method: 'partition_drop'
        });

        return {
          dry_run: false,
          retention_days: days,
          partitions_dropped: droppedCount,
          message: `Dropped ${droppedCount} partition(s) older than ${days} days`
        };
      }

      // Fallback: row-level DELETE for non-partitioned tables
      const countResult = await query(
        `SELECT COUNT(*) as count FROM events WHERE created_at < NOW() - INTERVAL '1 day' * $1`,
        [days]
      );
      const eventsToDelete = Number.parseInt(countResult.rows[0]?.count || '0', 10);

      if (dry_run) {
        return {
          dry_run: true,
          retention_days: days,
          events_to_delete: eventsToDelete,
          message: `Would delete ${eventsToDelete} events older than ${days} days`
        };
      }

      const deleteResult = await query(
        `DELETE FROM events WHERE created_at < NOW() - INTERVAL '1 day' * $1`,
        [days]
      );

      auditLog(request, 'DATA_RETENTION_CLEANUP', {
        retention_days: days,
        events_deleted: deleteResult.rowCount || 0,
        method: 'row_delete'
      });

      return {
        dry_run: false,
        retention_days: days,
        events_deleted: deleteResult.rowCount || 0,
        message: `Deleted ${deleteResult.rowCount || 0} events older than ${days} days`
      };
    } catch (error) {
      return internalError(request, reply, 'Error during retention cleanup', error);
    }
  });

  /** GET /admin/cache/stats - Get query cache statistics. Auth required, admin only.
   * @returns {CacheStats} hits, misses, size, etc. */
  fastify.get('/admin/cache/stats', async (_request, _reply) => {
    return queryCache.getStats();
  });

  /** POST /admin/cache/clear - Clear the entire query cache. Auth required, admin only.
   * @returns {{ success: boolean, message: string }} */
  fastify.post('/admin/cache/clear', async (request, _reply) => {
    queryCache.clear();
    auditLog(request as AuthRequest, 'CACHE_CLEARED', {});
    return { success: true, message: 'Cache cleared' };
  });

  /** GET /admin/buffer-stats - Get ingest buffer statistics. Auth required, admin only.
   * @returns {BufferStats} pending events, flush count, etc. */
  fastify.get('/admin/buffer-stats', async (_request, _reply) => {
    return await ingestBuffer.getStats();
  });
}