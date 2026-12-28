/**
 * Project-level authorisation middleware.
 *
 * Role hierarchy (higher number = more privilege):
 *   admin (4) > owner (3) > editor (2) > viewer (1)
 *
 * `checkProjectAccess` resolves the caller's effective role for a given project
 * and returns `{ hasAccess, role }`. When access is denied it sends a 404
 * response (to avoid leaking project existence) and returns `hasAccess: false`.
 *
 * `hasMinimumRole` is a pure comparison helper for route-level checks
 * (e.g. "only owners can delete").
 */
import type { FastifyReply } from 'fastify';
import { query } from '../db.js';
import { notFound, badRequest } from '../utils/errors.js';
import { validateUUID } from '../utils/validation.js';

export type ProjectRole = 'owner' | 'editor' | 'viewer';

export interface ProjectAccessResult {
  hasAccess: boolean;
  role: ProjectRole | 'admin';
  projectName?: string;
  isDemo?: boolean;
}

/**
 * Check if a user has access to a project.
 * Returns the user's effective role: admin > owner > editor > viewer.
 * Sends a 404 response and returns { hasAccess: false } if no access.
 */
export async function checkProjectAccess(
  projectId: string,
  user: { id: string; role: string },
  reply: FastifyReply
): Promise<ProjectAccessResult> {
  // Validate projectId format first
  if (!validateUUID(projectId)) {
    badRequest(reply, 'Invalid project ID format');
    return { hasAccess: false, role: 'viewer' };
  }

  // Admin has full access to any project
  if (user.role === 'admin') {
    const check = await query('SELECT id, name, is_demo FROM projects WHERE id = $1', [projectId]);
    if ((check.rowCount ?? 0) === 0) {
      notFound(reply, 'Project');
      return { hasAccess: false, role: 'viewer' };
    }
    return { hasAccess: true, role: 'admin', projectName: check.rows[0].name, isDemo: check.rows[0].is_demo };
  }

  // Single query: check ownership + membership via LEFT JOIN
  const accessCheck = await query(
    `SELECT p.id, p.name, p.is_demo,
            CASE WHEN p.owner_id = $2 THEN 'owner' ELSE pm.role END AS role
     FROM projects p
     LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = $2
     WHERE p.id = $1 AND (p.owner_id = $2 OR pm.user_id = $2)`,
    [projectId, user.id]
  );

  if ((accessCheck.rowCount ?? 0) > 0) {
    return {
      hasAccess: true,
      role: accessCheck.rows[0].role as ProjectRole,
      projectName: accessCheck.rows[0].name,
      isDemo: accessCheck.rows[0].is_demo
    };
  }

  // No access — return 404 to avoid leaking project existence
  notFound(reply, 'Project');
  return { hasAccess: false, role: 'viewer' };
}

const ROLE_HIERARCHY: Record<string, number> = {
  admin: 4,
  owner: 3,
  editor: 2,
  viewer: 1
};

/**
 * Check if the actual role meets the minimum required role.
 * Hierarchy: admin > owner > editor > viewer
 */
export function hasMinimumRole(actual: ProjectRole | 'admin', required: ProjectRole | 'admin'): boolean {
  return (ROLE_HIERARCHY[actual] ?? 0) >= (ROLE_HIERARCHY[required] ?? 0);
}
