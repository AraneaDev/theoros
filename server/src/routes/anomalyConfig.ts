import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { badRequest, internalError } from '../utils/errors.js';

const VALID_METRICS = ['traffic', 'conversion', 'performance'] as const;

const DEFAULT_CONFIGS = [
  { metric: 'traffic', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
  { metric: 'conversion', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
  { metric: 'performance', enabled: true, threshold_pct: 50, cooldown_minutes: 60 },
];

/** Register anomaly detection configuration routes. */
export default async function anomalyConfigRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /anomaly-config/:projectId - Get anomaly detection config. Auth required (viewer+).
   * @param {string} params.projectId - Project UUID
   * @returns {{ data: { configs: Array<{ metric: string, enabled: boolean, threshold_pct: number, cooldown_minutes: number }> } }}
   * @throws {404} No access */
  fastify.get<{
    Params: { projectId: string };
  }>('/anomaly-config/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      if (!(await checkProjectAccess(projectId, user, reply)).hasAccess) return;

      const result = await query(
        'SELECT metric, enabled, threshold_pct, cooldown_minutes FROM anomaly_config WHERE project_id = $1',
        [projectId]
      );

      if (result.rows.length === 0) {
        return { data: { configs: DEFAULT_CONFIGS } };
      }

      return { data: { configs: result.rows } };
    } catch (error) {
      return internalError(request, reply, 'Error fetching anomaly config', error);
    }
  });

  /** PUT /anomaly-config/:projectId - Update anomaly detection config. Auth required (owner+).
   * @param {string} params.projectId - Project UUID
   * @param {Array<{ metric: string, enabled: boolean, threshold_pct: number, cooldown_minutes: number }>} body.configs
   * @returns {{ data: { configs: Array } }}
   * @throws {400} Validation error; {403} Not owner; {404} No access */
  fastify.put<{
    Params: { projectId: string };
    Body: { configs: Array<{ metric: string; enabled: boolean; threshold_pct: number; cooldown_minutes: number }> };
  }>('/anomaly-config/:projectId', async (request, reply) => {
    try {
      const { projectId } = request.params;
      const user = (request as AuthRequest).user!;
      const access = await checkProjectAccess(projectId, user, reply);
      if (!access.hasAccess) return;

      if (!hasMinimumRole(access.role, 'owner')) {
        return reply.code(403).send({ error: 'Owner role required' });
      }

      const { configs } = request.body || {};

      if (!Array.isArray(configs) || configs.length === 0) {
        return badRequest(reply, 'configs array is required');
      }

      for (const config of configs) {
        if (!config.metric || !VALID_METRICS.includes(config.metric as typeof VALID_METRICS[number])) {
          return badRequest(reply, `Invalid metric. Must be one of: ${VALID_METRICS.join(', ')}`);
        }

        if (typeof config.enabled !== 'boolean') {
          return badRequest(reply, 'enabled must be a boolean');
        }

        if (typeof config.threshold_pct !== 'number' || config.threshold_pct < 10 || config.threshold_pct > 90) {
          return badRequest(reply, 'threshold_pct must be a number between 10 and 90');
        }

        if (typeof config.cooldown_minutes !== 'number' || config.cooldown_minutes < 15 || config.cooldown_minutes > 1440) {
          return badRequest(reply, 'cooldown_minutes must be a number between 15 and 1440');
        }
      }

      for (const config of configs) {
        await query(
          `INSERT INTO anomaly_config (project_id, metric, enabled, threshold_pct, cooldown_minutes)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (project_id, metric)
           DO UPDATE SET enabled = $3, threshold_pct = $4, cooldown_minutes = $5`,
          [projectId, config.metric, config.enabled, config.threshold_pct, config.cooldown_minutes]
        );
      }

      // Return updated configs
      const result = await query(
        'SELECT metric, enabled, threshold_pct, cooldown_minutes FROM anomaly_config WHERE project_id = $1',
        [projectId]
      );

      return { data: { configs: result.rows } };
    } catch (error) {
      return internalError(request, reply, 'Error updating anomaly config', error);
    }
  });
}
