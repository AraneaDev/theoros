import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, forbidden, notFound, conflict } from '../utils/errors.js';
import { validateUUID, validateEmail } from '../utils/validation.js';
import { isDemoUser } from '../middleware/demo-protection.js';

const VALID_MEMBER_ROLES = new Set(['viewer', 'editor']);

/** Register project member listing and role management routes. */
export default async function memberRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /projects/:id/members - List project owner and shared members. Auth required.
   * @param {string} params.id - Project UUID
   * @returns {{ owner: { user_id, email, role }, members: Member[] }}
   * @throws {403} No access */
  fastify.get<{ Params: { id: string } }>('/projects/:id/members', async (request, reply) => {
    try {
      const { id: projectId } = request.params;
      const user = (request as AuthRequest).user!;

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;

      // Get owner info
      const ownerResult = await query(
        `SELECT u.id as user_id, u.email, 'owner' as role, p.created_at
         FROM projects p JOIN users u ON p.owner_id = u.id
         WHERE p.id = $1`,
        [projectId]
      );

      // Get members
      const membersResult = await query(
        `SELECT pm.id, pm.user_id, u.email, pm.role, pm.created_at
         FROM project_members pm JOIN users u ON pm.user_id = u.id
         WHERE pm.project_id = $1
         ORDER BY pm.created_at ASC`,
        [projectId]
      );

      return {
        owner: ownerResult.rows[0] || null,
        members: membersResult.rows
      };
    } catch (error) {
      return internalError(request, reply, 'Error fetching members', error);
    }
  });

  /** POST /projects/:id/members - Add a member to a project. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @param {string} body.email - User email to invite
   * @param {string} body.role - viewer | editor
   * @returns {{ id, user_id, role, created_at, email }}
   * @throws {400} Invalid email/role or already owner; {403} Not owner or demo; {404} User not found; {409} Already member */
  fastify.post<{ Params: { id: string }; Body: { email: string; role: string } }>('/projects/:id/members', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id: projectId } = request.params;
      const { email, role } = request.body || {};
      const user = (request as AuthRequest).user!;

      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot share projects');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;

      // Only owner or admin can add members
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can add members');
      }

      if (!email || !role) {
        return badRequest(reply, 'Email and role are required');
      }

      if (typeof email !== 'string' || !validateEmail(email)) {
        return badRequest(reply, 'Invalid email format');
      }

      if (!VALID_MEMBER_ROLES.has(role)) {
        return badRequest(reply, 'Role must be viewer or editor');
      }

      // Find target user by email
      const targetUser = await query('SELECT id, email FROM users WHERE email = $1', [email.trim().toLowerCase()]);
      if ((targetUser.rowCount ?? 0) === 0) {
        return notFound(reply, 'User');
      }

      const targetUserId = targetUser.rows[0].id;

      // Cannot add owner as member
      const ownerCheck = await query('SELECT owner_id FROM projects WHERE id = $1', [projectId]);
      if (ownerCheck.rows[0]?.owner_id === targetUserId) {
        return badRequest(reply, 'User is already the project owner');
      }

      // Check if already a member
      const existing = await query(
        'SELECT id FROM project_members WHERE project_id = $1 AND user_id = $2',
        [projectId, targetUserId]
      );
      if ((existing.rowCount ?? 0) > 0) {
        return conflict(reply, 'User is already a member');
      }

      const result = await query(
        `INSERT INTO project_members (project_id, user_id, role, invited_by)
         VALUES ($1, $2, $3, $4)
         RETURNING id, user_id, role, created_at`,
        [projectId, targetUserId, role, user.id]
      );

      return {
        ...result.rows[0],
        email: targetUser.rows[0].email
      };
    } catch (error) {
      return internalError(request, reply, 'Error adding member', error);
    }
  });

  /** PUT /projects/:id/members/:userId - Change a member's role. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @param {string} params.userId - Member user UUID
   * @param {string} body.role - viewer | editor
   * @returns {{ data: { id, user_id, role, created_at } }}
   * @throws {400} Invalid role; {403} Not owner or demo; {404} Member not found */
  fastify.put<{ Params: { id: string; userId: string }; Body: { role: string } }>('/projects/:id/members/:userId', async (request, reply) => {
    try {
      const { id: projectId, userId } = request.params;
      const { role } = request.body || {};
      const user = (request as AuthRequest).user!;

      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot modify project members');
      }

      if (!validateUUID(userId)) {
        return badRequest(reply, 'Invalid user ID format');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;

      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can change member roles');
      }

      if (!role || !VALID_MEMBER_ROLES.has(role)) {
        return badRequest(reply, 'Role must be viewer or editor');
      }

      const result = await query(
        `UPDATE project_members SET role = $1
         WHERE project_id = $2 AND user_id = $3
         RETURNING id, user_id, role, created_at`,
        [role, projectId, userId]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Member');
      }

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error updating member role', error);
    }
  });

  /** DELETE /projects/:id/members/:userId - Remove a member from a project. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @param {string} params.userId - Member user UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} Not owner or demo; {404} Member not found */
  fastify.delete<{ Params: { id: string; userId: string } }>('/projects/:id/members/:userId', async (request, reply) => {
    try {
      const { id: projectId, userId } = request.params;
      const user = (request as AuthRequest).user!;

      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot modify project members');
      }

      if (!validateUUID(userId)) {
        return badRequest(reply, 'Invalid user ID format');
      }

      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;

      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can remove members');
      }

      const result = await query(
        'DELETE FROM project_members WHERE project_id = $1 AND user_id = $2',
        [projectId, userId]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Member');
      }

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error removing member', error);
    }
  });
}
