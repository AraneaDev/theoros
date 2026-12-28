import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { internalError } from '../utils/errors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory cache: recompute only when file mtime changes
let cached: { hash: string; mtimeMs: number } | null = null;

function getSdkRoot(): string {
  return process.env.SDK_PATH
    ? path.resolve(process.env.SDK_PATH)
    : path.join(__dirname, '../../../sdk/browser/dist');
}

/** Register SDK subresource integrity hash route. */
export default async function sdkSriRoutes(fastify: FastifyInstance) {
  /** GET /sdk/sri - Return SRI hash for the SDK bundle. No auth required.
   * @returns {{ hash: string }} The sha384 SRI hash for t.js */
  fastify.get('/sdk/sri', async (request, reply) => {
    try {
      const sdkPath = path.join(getSdkRoot(), 't.js');
      const fileStat = await stat(sdkPath);

      // Return cached hash if file hasn't changed
      if (cached && cached.mtimeMs === fileStat.mtimeMs) {
        return { hash: cached.hash };
      }

      // Read file and compute sha384 hash
      const content = await readFile(sdkPath);
      const digest = createHash('sha384').update(content).digest('base64');
      const hash = `sha384-${digest}`;

      // Cache the result
      cached = { hash, mtimeMs: fileStat.mtimeMs };

      return { hash };
    } catch (error) {
      return internalError(request, reply, 'Failed to compute SRI hash for SDK', error);
    }
  });
}
