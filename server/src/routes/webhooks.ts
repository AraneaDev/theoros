import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { internalError, badRequest, notFound, forbidden } from '../utils/errors.js';
import { validateUUID } from '../utils/validation.js';
import { ALLOWED_EVENTS, sendTestWebhook, reEnableWebhook } from '../services/webhookDispatcher.js';
import { WEBHOOK_TYPES, detectWebhookType, type WebhookType } from '../services/webhookFormatter.js';
import { encrypt } from '../crypto.js';
import { isInternalHostname } from '../utils/ssrf.js';

/**
 * Validate a webhook URL:
 * - Must be https:// in production
 * - http://localhost is allowed for development only
 * - Blocks internal/private IP ranges to prevent SSRF
 */
function isValidWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    // In production, block all internal hostnames
    if (process.env.NODE_ENV === 'production') {
      if (isInternalHostname(parsed.hostname)) {
        return false;
      }
      return parsed.protocol === 'https:';
    }
    // In development, allow http://localhost
    if (parsed.protocol === 'https:') {
      return !isInternalHostname(parsed.hostname) || parsed.hostname === 'localhost';
    }
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Register webhook CRUD, test delivery, and re-enable routes. */
export default async function webhookRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /webhooks/:projectId - List webhooks for a project. Auth required.
   * @param {string} params.projectId - Project UUID
   * @returns {{ data: Webhook[] }}
   * @throws {403} No access */
  fastify.get<{
    Params: { projectId: string };
  }>('/webhooks/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const result = await query(
        'SELECT id, project_id, url, events, enabled, consecutive_failures, last_failure_at, disabled_at, recovery_attempts, type, created_at FROM webhooks WHERE project_id = $1 ORDER BY created_at DESC',
        [projectId]
      );

      return { data: result.rows };
    } catch (error) {
      return internalError(request, reply, 'Error fetching webhooks', error);
    }
  });

  /** POST /webhooks/:projectId - Create a webhook. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} body.url - Webhook URL (https required in prod)
   * @param {string[]} body.events - Events to subscribe to
   * @param {string} [body.secret] - Optional signing secret
   * @returns {201} {{ data: Webhook }}
   * @throws {400} Invalid URL, events, or secret; {403} No access */
  fastify.post<{
    Params: { projectId: string };
    Body: { url: string; secret?: string; events: string[]; type?: string };
  }>('/webhooks/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Owner role required');
      }

      const { url, secret, events, type } = request.body || {};

      // Validate URL
      if (!url || typeof url !== 'string') {
        return badRequest(reply, 'URL is required');
      }
      if (url.length > 2000) {
        return badRequest(reply, 'URL must be 2000 characters or less');
      }
      if (!isValidWebhookUrl(url)) {
        return badRequest(reply, 'URL must use https:// (or http://localhost for development)');
      }

      // Validate events array
      if (!events || !Array.isArray(events) || events.length === 0) {
        return badRequest(reply, 'At least one event is required');
      }
      const invalidEvents = events.filter(e => !ALLOWED_EVENTS.includes(e as any));
      if (invalidEvents.length > 0) {
        return badRequest(reply, `Invalid events: ${invalidEvents.join(', ')}. Allowed: ${ALLOWED_EVENTS.join(', ')}`);
      }

      // Resolve webhook type: explicit, auto-detect from URL, or default to generic
      const webhookType: WebhookType = type && WEBHOOK_TYPES.includes(type as WebhookType)
        ? type as WebhookType
        : detectWebhookType(url);

      // Validate secret (optional)
      if (secret !== undefined && secret !== null && typeof secret !== 'string') {
        return badRequest(reply, 'Secret must be a string');
      }
      if (secret && secret.length > 255) {
        return badRequest(reply, 'Secret must be 255 characters or less');
      }

      // Encrypt the secret at rest if provided
      const encryptedSecret = secret ? encrypt(secret) : null;

      const result = await query(
        `INSERT INTO webhooks (project_id, url, secret, events, type)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, project_id, url, events, enabled, consecutive_failures, last_failure_at, type, created_at`,
        [projectId, url, encryptedSecret, events, webhookType]
      );

      return reply.code(201).send({ data: result.rows[0] });
    } catch (error) {
      return internalError(request, reply, 'Error creating webhook', error);
    }
  });

  /** DELETE /webhooks/:projectId/:webhookId - Delete a webhook. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} params.webhookId - Webhook UUID
   * @returns {{ success: boolean }}
   * @throws {400} Invalid ID; {403} No access; {404} Webhook not found */
  fastify.delete<{
    Params: { projectId: string; webhookId: string };
  }>('/webhooks/:projectId/:webhookId', async (request, reply) => {
    try {
      const { projectId, webhookId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Owner role required');
      }

      if (!validateUUID(webhookId)) {
        return badRequest(reply, 'Invalid webhook ID format');
      }

      const result = await query(
        'DELETE FROM webhooks WHERE id = $1 AND project_id = $2',
        [webhookId, projectId]
      );

      if ((result.rowCount ?? 0) === 0) {
        return notFound(reply, 'Webhook');
      }

      return { success: true };
    } catch (error) {
      return internalError(request, reply, 'Error deleting webhook', error);
    }
  });

  /** POST /webhooks/:projectId/:webhookId/test - Send a test payload to a webhook. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} params.webhookId - Webhook UUID
   * @returns {{ success: boolean, message: string }}
   * @throws {400} Invalid ID; {403} No access; {422} Delivery failed */
  fastify.post<{
    Params: { projectId: string; webhookId: string };
  }>('/webhooks/:projectId/:webhookId/test', async (request, reply) => {
    try {
      const { projectId, webhookId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Owner role required');
      }

      if (!validateUUID(webhookId)) {
        return badRequest(reply, 'Invalid webhook ID format');
      }

      const success = await sendTestWebhook(webhookId, projectId);
      if (!success) {
        return reply.code(422).send({ error: 'Webhook test failed — could not reach the URL or webhook not found' });
      }

      return { success: true, message: 'Test webhook sent successfully' };
    } catch (error) {
      return internalError(request, reply, 'Error testing webhook', error);
    }
  });

  /** PATCH /webhooks/:projectId/:webhookId/enable - Re-enable a disabled webhook. Auth required.
   * @param {string} params.projectId - Project UUID
   * @param {string} params.webhookId - Webhook UUID
   * @returns {{ success: boolean, message: string }}
   * @throws {400} Invalid ID or already enabled; {403} No access; {404} Webhook not found */
  fastify.patch<{
    Params: { projectId: string; webhookId: string };
  }>('/webhooks/:projectId/:webhookId/enable', async (request, reply) => {
    try {
      const { projectId, webhookId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;
      if (!hasMinimumRole(access.role, 'owner')) {
        return forbidden(reply, 'Owner role required');
      }

      if (!validateUUID(webhookId)) {
        return badRequest(reply, 'Invalid webhook ID format');
      }

      // Verify webhook exists and is disabled
      const result = await query(
        'SELECT id, enabled FROM webhooks WHERE id = $1 AND project_id = $2',
        [webhookId, projectId]
      );

      if (result.rows.length === 0) {
        return notFound(reply, 'Webhook');
      }

      if (result.rows[0].enabled) {
        return badRequest(reply, 'Webhook is already enabled');
      }

      await reEnableWebhook(webhookId);
      return { success: true, message: 'Webhook re-enabled' };
    } catch (error) {
      return internalError(request, reply, 'Error re-enabling webhook', error);
    }
  });
}
