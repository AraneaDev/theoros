import type { FastifyInstance } from 'fastify';
import { authenticate, requireAdmin, type AuthRequest } from '../middleware/auth.js';
import { getAllSettings, updateSetting, resetSetting } from '../settings.js';
import { badRequest, internalError } from '../utils/errors.js';

/** Register admin application settings routes. */
export default async function settingsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);
  fastify.addHook('preHandler', requireAdmin);

  /** GET /admin/settings - List all settings with values, defaults, and categories. Auth required, admin only.
   * @returns {Setting[]} Array of setting objects with key, value, default, category */
  fastify.get('/admin/settings', async (request, reply) => {
    try {
      return getAllSettings();
    } catch (error) {
      return internalError(request, reply, 'Error fetching settings', error);
    }
  });

  /** PUT /admin/settings/:key - Update a setting value. Auth required, admin only.
   * @param {string} params.key - Setting key (lowercase snake_case)
   * @param {unknown} body.value - New value (type validated per setting)
   * @returns {Setting} Updated setting
   * @throws {400} Unknown key, invalid value, or missing value */
  fastify.put<{ Params: { key: string }; Body: { value: unknown } }>('/admin/settings/:key', async (request, reply) => {
    try {
      const { key } = request.params;
      const { value } = request.body || {};
      const user = (request as AuthRequest).user!;

      if (!key || key.length > 100 || !/^[a-z][a-z0-9_]*$/.test(key)) {
        return badRequest(reply, 'Invalid setting key');
      }

      if (value === undefined) {
        return badRequest(reply, 'Value is required');
      }

      const result = await updateSetting(key, value, user.id);

      request.log.info({
        audit: true,
        action: 'SETTING_UPDATED',
        adminId: user.id,
        setting: key,
        value
      }, `AUDIT: Setting ${key} updated`);

      return result;
    } catch (error) {
      if (error instanceof Error && (error.message.startsWith('Unknown setting') || error.message.startsWith('Value must') || error.message.startsWith('Must be'))) {
        return badRequest(reply, error.message);
      }
      return internalError(request, reply, 'Error updating setting', error);
    }
  });

  /** DELETE /admin/settings/:key - Reset a setting to its default value. Auth required, admin only.
   * @param {string} params.key - Setting key (lowercase snake_case)
   * @returns {Setting} Setting with restored default
   * @throws {400} Unknown key */
  fastify.delete<{ Params: { key: string } }>('/admin/settings/:key', async (request, reply) => {
    try {
      const { key } = request.params;
      const user = (request as AuthRequest).user!;

      if (!key || key.length > 100 || !/^[a-z][a-z0-9_]*$/.test(key)) {
        return badRequest(reply, 'Invalid setting key');
      }

      const result = await resetSetting(key);

      request.log.info({
        audit: true,
        action: 'SETTING_RESET',
        adminId: user.id,
        setting: key
      }, `AUDIT: Setting ${key} reset to default`);

      return result;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Unknown setting')) {
        return badRequest(reply, error.message);
      }
      return internalError(request, reply, 'Error resetting setting', error);
    }
  });
}
