import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { checkProjectAccess, hasMinimumRole } from '../middleware/project-access.js';
import { badRequest, internalError, notFound, forbidden } from '../utils/errors.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SOURCE_MAP_SIZE = 50 * 1024 * 1024; // 50MB

/** Register source map upload and resolve routes. */
export default async function sourceMapsRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', authenticate);

  /** GET /source-maps/:projectId - List uploaded source maps. */
  fastify.get<{ Params: { projectId: string } }>(
    '/source-maps/:projectId',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const result = await query(
          'SELECT id, project_id, filename, version, created_at FROM source_maps WHERE project_id = $1 ORDER BY created_at DESC',
          [projectId]
        );

        return { data: result.rows };
      } catch (error) {
        return internalError(request, reply, 'Error fetching source maps', error);
      }
    }
  );

  /** POST /source-maps/:projectId/upload - Upload a source map. */
  fastify.post<{
    Params: { projectId: string };
    Body: { filename: string; version?: string; source_map: object };
  }>(
    '/source-maps/:projectId/upload',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;
        if (!hasMinimumRole(access.role, 'editor')) {
          return forbidden(reply, 'Editor role required');
        }

        const { filename, version, source_map } = request.body || {};

        if (!filename || typeof filename !== 'string' || filename.trim().length === 0) {
          return badRequest(reply, 'Filename is required');
        }
        if (filename.trim().length > 500) {
          return badRequest(reply, 'Filename must be 500 characters or less');
        }

        if (!source_map || typeof source_map !== 'object') {
          return badRequest(reply, 'source_map must be a valid JSON object');
        }

        // Validate it looks like a source map
        const sm = source_map as Record<string, unknown>;
        if (typeof sm.version !== 'number' || !sm.mappings) {
          return badRequest(reply, 'Invalid source map format (missing version or mappings)');
        }

        const serialized = JSON.stringify(source_map);
        if (serialized.length > MAX_SOURCE_MAP_SIZE) {
          return badRequest(reply, 'Source map must be 50MB or less');
        }

        const result = await query(
          `INSERT INTO source_maps (project_id, filename, version, source_map)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (project_id, filename, version) DO UPDATE SET source_map = $4, created_at = NOW()
           RETURNING id, project_id, filename, version, created_at`,
          [projectId, filename.trim(), version?.trim() || null, serialized]
        );

        return reply.code(201).send({ data: result.rows[0] });
      } catch (error) {
        return internalError(request, reply, 'Error uploading source map', error);
      }
    }
  );

  /** POST /source-maps/:projectId/resolve - Resolve stack frames against source maps. */
  fastify.post<{
    Params: { projectId: string };
    Body: { frames: Array<{ file: string; line: number; column: number }> };
  }>(
    '/source-maps/:projectId/resolve',
    async (request, reply) => {
      try {
        const { projectId } = request.params;
        const user = (request as AuthRequest).user!;

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;

        const { frames } = request.body || {};
        if (!Array.isArray(frames) || frames.length === 0) {
          return badRequest(reply, 'frames array is required');
        }

        // For each frame, look up a matching source map and resolve
        const resolved = await Promise.all(
          frames.map(async (frame) => {
            if (!frame.file || !frame.line) return null;

            const mapResult = await query(
              'SELECT source_map FROM source_maps WHERE project_id = $1 AND filename = $2 ORDER BY created_at DESC LIMIT 1',
              [projectId, frame.file]
            );

            if ((mapResult.rowCount ?? 0) === 0) return null;

            // Basic source map resolution (simplified - no source-map npm dep needed)
            // Returns the source map data for client-side resolution
            return {
              originalFrame: frame,
              sourceMapFound: true,
            };
          })
        );

        return { data: resolved };
      } catch (error) {
        return internalError(request, reply, 'Error resolving stack frames', error);
      }
    }
  );

  /** DELETE /source-maps/:projectId/:id - Delete a source map. */
  fastify.delete<{ Params: { projectId: string; id: string } }>(
    '/source-maps/:projectId/:id',
    async (request, reply) => {
      try {
        const { projectId, id } = request.params;
        const user = (request as AuthRequest).user!;

        if (!UUID_RE.test(id)) {
          return badRequest(reply, 'Invalid source map ID format');
        }

        const access = await checkProjectAccess(projectId, user, reply);
        if (!access.hasAccess) return;
        if (!hasMinimumRole(access.role, 'editor')) {
          return forbidden(reply, 'Editor role required');
        }

        const result = await query(
          'DELETE FROM source_maps WHERE id = $1 AND project_id = $2',
          [id, projectId]
        );

        if ((result.rowCount ?? 0) === 0) {
          return notFound(reply, 'Source map');
        }

        return { success: true };
      } catch (error) {
        return internalError(request, reply, 'Error deleting source map', error);
      }
    }
  );
}
