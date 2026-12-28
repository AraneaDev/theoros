import type { FastifyInstance } from 'fastify';
import { query, withTransaction } from '../db.js';
import crypto from 'node:crypto';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { internalError, badRequest, forbidden, notFound } from '../utils/errors.js';
import { isDemoUser } from '../middleware/demo-protection.js';
import { validateUUID } from '../utils/validation.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { getProjectHealth, getAllProjectHealth, onProjectEvent } from '../services/uptimeChecker.js';

const MAX_PROJECT_NAME_LENGTH = 100;
const MIN_PROJECT_NAME_LENGTH = 1;

// Generate secure API key (stored in plaintext - it's embedded in client-side JS anyway)
function generateApiKey(): string {
  return crypto.randomBytes(16).toString('hex');
}

/** Register project CRUD, API key management, and health status routes. */
export default async function projectRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /projects - List all projects accessible to the current user. Auth required.
   * @returns {{ data: Project[] }} with user_role per project */
  fastify.get('/projects', async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;

      if (user.role === 'admin') {
        // Admins see all projects with 'admin' role
        const result = await query(
          `SELECT id, name, owner_id, created_at, 'admin' as user_role FROM projects ORDER BY created_at DESC`
        );
        return { data: result.rows };
      }

      // Regular users: owned + shared projects
      const result = await query(
        `SELECT DISTINCT p.id, p.name, p.owner_id, p.created_at,
                CASE WHEN p.owner_id = $1 THEN 'owner' ELSE pm.role END as user_role
         FROM projects p
         LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = $1
         WHERE p.owner_id = $1 OR pm.user_id = $1
         ORDER BY p.created_at DESC`,
        [user.id]
      );
      return { data: result.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching projects', error);
    }
  });

  /** POST /projects - Create a new project with a generated API key. Auth required.
   * @param {string} body.name - Project name (1-100 chars)
   * @returns {{ data: Project }} with id, name, api_key, owner_id, created_at
   * @throws {400} Invalid name; {403} Demo user blocked */
  fastify.post<{ Body: { name: string } }>('/projects', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { name } = request.body;
      const user = (request as AuthRequest).user!;

      // Block demo user from creating projects
      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot create projects');
      }

      if (!name || typeof name !== 'string') {
        return badRequest(reply, 'Name is required');
      }

      const trimmedName = name.trim();
      if (trimmedName.length < MIN_PROJECT_NAME_LENGTH || trimmedName.length > MAX_PROJECT_NAME_LENGTH) {
        return badRequest(reply, `Name must be between ${MIN_PROJECT_NAME_LENGTH} and ${MAX_PROJECT_NAME_LENGTH} characters`);
      }

      // Generate API key (stored in plaintext - it's needed for SDK integration)
      const apiKey = generateApiKey();

      const result = await query(
        'INSERT INTO projects (name, api_key, owner_id) VALUES ($1, $2, $3) RETURNING id, name, api_key, owner_id, created_at',
        [trimmedName, apiKey, user.id]
      );

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error creating project', error);
    }
  });

  /** DELETE /projects/:id - Delete a project and all its data. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} Not owner or demo user; {404} Not found */
  fastify.delete<{ Params: { id: string } }>('/projects/:id', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      // Validate UUID format
      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      // Protect Demo User (generic message to avoid leaking info)
      if (isDemoUser(user)) {
        return forbidden(reply, 'This project cannot be deleted');
      }

      // Only owner or admin can delete
      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can delete projects');
      }

      // Delete in transaction for atomicity
      await withTransaction(async (client) => {
        await client.query('DELETE FROM project_members WHERE project_id = $1', [id]);
        await client.query('DELETE FROM events WHERE project_id = $1', [id]);
        await client.query('DELETE FROM projects WHERE id = $1', [id]);
      });
      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting project', error);
    }
  });

  /** GET /projects/:id/api-key - Retrieve the API key for a project. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @returns {{ api_key: string }}
   * @throws {400} Invalid ID; {403} Not owner; {404} Not found */
  fastify.get<{ Params: { id: string } }>('/projects/:id/api-key', async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;

      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can view API keys');
      }

      const result = await query('SELECT api_key FROM projects WHERE id = $1', [id]);
      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Project');
      }

      return { api_key: result.rows[0].api_key };
    } catch (error) {
      return internalError(request, reply, 'Error fetching API key', error);
    }
  });

  /** POST /projects/:id/rotate-key - Rotate API key with optional grace period. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @param {number} [body.gracePeriodHours=24] - Grace period 0-168h (0 = immediate)
   * @returns {{ api_key: string, gracePeriodHours: number }}
   * @throws {400} Invalid ID; {403} Not owner or demo user */
  fastify.post<{ Params: { id: string }; Body: { gracePeriodHours?: number } }>('/projects/:id/rotate-key', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      // Validate UUID format
      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      // Block demo user
      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot rotate API keys');
      }

      // Only owner or admin can rotate key
      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can rotate API keys');
      }

      // Parse grace period (default 24h, max 168h/7d, 0 = immediate)
      let gracePeriodHours = 24;
      if (request.body && typeof request.body.gracePeriodHours === 'number') {
        gracePeriodHours = Math.max(0, Math.min(168, Math.floor(request.body.gracePeriodHours)));
      }

      // Generate new API key
      const newApiKey = generateApiKey();

      if (gracePeriodHours > 0) {
        // Copy current key to previous_api_key with expiry
        await query(
          `UPDATE projects SET
            previous_api_key = api_key,
            previous_key_expires_at = NOW() + INTERVAL '1 hour' * $1,
            api_key = $2,
            key_rotated_at = NOW()
          WHERE id = $3`,
          [gracePeriodHours, newApiKey, id]
        );
      } else {
        // Immediate rotation, no grace period
        await query(
          `UPDATE projects SET
            previous_api_key = NULL,
            previous_key_expires_at = NULL,
            api_key = $1,
            key_rotated_at = NOW()
          WHERE id = $2`,
          [newApiKey, id]
        );
      }

      // Log the rotation for audit purposes
      request.log.info({ projectId: id, userId: user.id, projectName: access.projectName, gracePeriodHours }, 'API key rotated');

      return { api_key: newApiKey, gracePeriodHours };
    } catch (error) {
      return internalError(request, reply, 'Error rotating API key', error);
    }
  });

  /** DELETE /projects/:id/revoke-previous-key - Immediately revoke the previous API key. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} Not owner or demo user */
  fastify.delete<{ Params: { id: string } }>('/projects/:id/revoke-previous-key', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot manage API keys');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can revoke API keys');
      }

      await query(
        `UPDATE projects SET previous_api_key = NULL, previous_key_expires_at = NULL WHERE id = $1`,
        [id]
      );

      request.log.info({ projectId: id, userId: user.id }, 'Previous API key revoked');

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error revoking previous key', error);
    }
  });

  /** GET /projects/:id/key-status - Get API key rotation status. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @returns {{ key_rotated_at, previous_key_expires_at, has_previous_key }}
   * @throws {400} Invalid ID; {403} Not owner; {404} Not found */
  fastify.get<{ Params: { id: string } }>('/projects/:id/key-status', async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can view key status');
      }

      const result = await query(
        `SELECT key_rotated_at, previous_key_expires_at,
                previous_api_key IS NOT NULL as has_previous_key
         FROM projects WHERE id = $1`,
        [id]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Project');
      }

      const row = result.rows[0];
      return {
        key_rotated_at: row.key_rotated_at,
        previous_key_expires_at: row.previous_key_expires_at,
        has_previous_key: row.has_previous_key
      };
    } catch (error) {
      return internalError(request, reply, 'Error fetching key status', error);
    }
  });

  /** GET /projects/:id/health - Get project health/uptime status. Auth required.
   * @param {string} params.id - Project UUID
   * @returns {ProjectHealth} status, last_event_at, etc.
   * @throws {400} Invalid ID; {403} No access */
  fastify.get<{ Params: { id: string } }>('/projects/:id/health', async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;

      const health = await getProjectHealth(id);
      return health;
    } catch (error) {
      return internalError(request, reply, 'Error fetching project health', error);
    }
  });

  /** GET /projects/health - Get health status for all accessible projects. Auth required.
   * @returns {Record<string, ProjectHealth>} keyed by project ID */
  fastify.get('/projects/health', async (request, reply) => {
    try {
      const user = (request as AuthRequest).user!;

      // Get user's accessible projects first
      let projectIds: string[];
      if (user.role === 'admin') {
        const result = await query('SELECT id FROM projects');
        projectIds = result.rows.map((r: { id: string }) => r.id);
      } else {
        const result = await query(
          `SELECT DISTINCT p.id FROM projects p
           LEFT JOIN project_members pm ON p.id = pm.project_id AND pm.user_id = $1
           WHERE p.owner_id = $1 OR pm.user_id = $1`,
          [user.id]
        );
        projectIds = result.rows.map((r: { id: string }) => r.id);
      }

      const allHealth = await getAllProjectHealth();
      const defaultHealth = { status: 'inactive' as const, lastEventAt: null, silentForMinutes: 0 };
      const health: Record<string, Awaited<ReturnType<typeof getProjectHealth>>> = {};
      for (const pid of projectIds) {
        health[pid] = allHealth.get(pid) ?? defaultHealth;
      }
      return health;
    } catch (error) {
      return internalError(request, reply, 'Error fetching project health', error);
    }
  });

  /** POST /projects/:id/test-event - Insert a synthetic pageview for onboarding verification. Auth required.
   * @param {string} params.id - Project UUID
   * @returns {{ success: boolean, message: string }}
   * @throws {400} Invalid ID; {403} No access */
  fastify.post<{ Params: { id: string } }>('/projects/:id/test-event', {
    config: {
      rateLimit: {
        max: 1,
        timeWindow: '1 minute'
      }
    }
  }, async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;

      // Insert a synthetic pageview event
      const sessionId = `test-${Date.now()}`;
      const testPayload = { url: 'https://yoursite.com/', synthetic: true };
      const result = await query(
        `INSERT INTO events (project_id, session_id, event_type, payload, created_at)
         VALUES ($1, $2, 'pageview', $3, NOW())
         RETURNING id, created_at`,
        [id, sessionId, JSON.stringify(testPayload)]
      );

      // Trigger WebSocket updates + broadcast the event for Recent Activity
      const { wsManager } = await import('../websocket/manager.js');
      wsManager.broadcast(id, {
        type: 'event:new',
        projectId: id,
        payload: {
          events: [{
            id: result.rows[0].id,
            project_id: id,
            session_id: sessionId,
            event_type: 'pageview',
            element_selector: '',
            payload: testPayload,
            created_at: result.rows[0].created_at,
          }]
        },
        timestamp: new Date().toISOString()
      });
      wsManager.scheduleStatsUpdate(id);
      onProjectEvent(id);  // Update health badge in-memory

      // Auto-clean synthetic event after 10s (it served its purpose)
      const eventId = result.rows[0].id;
      const eventCreatedAt = result.rows[0].created_at;
      setTimeout(async () => {
        try {
          await query(
            `DELETE FROM events WHERE id = $1 AND created_at = $2`,
            [eventId, eventCreatedAt]
          );
        } catch { /* best-effort */ }
      }, 10_000);

      return { success: true, message: 'Test event sent' };
    } catch (error) {
      return internalError(request, reply, 'Error sending test event', error);
    }
  });

  /** GET /projects/:id/settings - Get project settings (name, silence threshold). Auth required.
   * @param {string} params.id - Project UUID
   * @returns {{ data: { name, silence_threshold_minutes, created_at, owner_id } }}
   * @throws {400} Invalid ID; {403} No access; {404} Not found */
  fastify.get<{ Params: { id: string } }>('/projects/:id/settings', async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;

      const result = await query(
        'SELECT name, silence_threshold_minutes, created_at, owner_id FROM projects WHERE id = $1',
        [id]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Project');
      }

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error fetching project settings', error);
    }
  });

  /** PUT /projects/:id/name - Rename a project. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @param {string} body.name - New project name (1-100 chars)
   * @returns {{ data: { id, name } }}
   * @throws {400} Invalid name; {403} Not owner or demo user; {404} Not found */
  fastify.put<{ Params: { id: string }; Body: { name: string } }>('/projects/:id/name', async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot rename projects');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can rename projects');
      }

      const { name } = request.body;
      if (!name || typeof name !== 'string') {
        return badRequest(reply, 'Name is required');
      }

      const trimmedName = name.trim();
      if (trimmedName.length < MIN_PROJECT_NAME_LENGTH || trimmedName.length > MAX_PROJECT_NAME_LENGTH) {
        return badRequest(reply, `Name must be between ${MIN_PROJECT_NAME_LENGTH} and ${MAX_PROJECT_NAME_LENGTH} characters`);
      }

      const result = await query(
        'UPDATE projects SET name = $1 WHERE id = $2 RETURNING id, name',
        [trimmedName, id]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Project');
      }

      return { data: result.rows[0] };
    } catch (error) {
      return internalError(request, reply, 'Error renaming project', error);
    }
  });

  /** PUT /projects/:id/silence-threshold - Update silence threshold. Auth required, owner only.
   * @param {string} params.id - Project UUID
   * @param {number} body.silenceThresholdMinutes - Integer 5-1440
   * @returns {{ success: boolean, silenceThresholdMinutes: number }}
   * @throws {400} Invalid value; {403} Not owner or demo user */
  fastify.put<{ Params: { id: string }; Body: { silenceThresholdMinutes: number } }>('/projects/:id/silence-threshold', async (request, reply) => {
    try {
      const { id } = request.params;
      const user = (request as AuthRequest).user!;

      if (!validateUUID(id)) {
        return badRequest(reply, 'Invalid project ID format');
      }

      if (isDemoUser(user)) {
        return forbidden(reply, 'Demo accounts cannot change settings');
      }

      const access = await checkProjectAccess(id, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Only project owners can change silence threshold');
      }

      const { silenceThresholdMinutes } = request.body;
      if (typeof silenceThresholdMinutes !== 'number' ||
          silenceThresholdMinutes < 5 || silenceThresholdMinutes > 1440 ||
          !Number.isInteger(silenceThresholdMinutes)) {
        return badRequest(reply, 'Silence threshold must be an integer between 5 and 1440 minutes');
      }

      await query(
        'UPDATE projects SET silence_threshold_minutes = $1 WHERE id = $2',
        [silenceThresholdMinutes, id]
      );

      return { success: true, silenceThresholdMinutes };
    } catch (error) {
      return internalError(request, reply, 'Error updating silence threshold', error);
    }
  });
}