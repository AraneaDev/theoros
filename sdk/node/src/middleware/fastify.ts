import type { UsageTracker } from '../index.js';
import type { ErrorContext } from '../types.js';

/**
 * Minimal Fastify-compatible type definitions.
 * We avoid importing fastify types to maintain zero dependencies.
 */
interface FastifyRequest {
  method: string;
  url: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface FastifyReply {
  statusCode: number;
}

interface FastifyInstance {
  addHook(
    name: 'onError',
    handler: (request: FastifyRequest, reply: FastifyReply, error: Error) => void,
  ): void;
}

type FastifyPluginCallback = (
  instance: FastifyInstance,
  opts: Record<string, unknown>,
  done: (err?: Error) => void,
) => void;

/**
 * Create a Fastify plugin that captures errors via the Usage Tracker SDK.
 *
 * Registers an `onError` hook. Does not interfere with Fastify's built-in
 * error handling or reply serialisation.
 *
 * Usage:
 * ```ts
 * fastify.register(tracker.fastifyPlugin());
 * ```
 */
export function createFastifyPlugin(tracker: UsageTracker): FastifyPluginCallback {
  const plugin: FastifyPluginCallback = (instance, _opts, done) => {
    instance.addHook('onError', (request, reply, error) => {
      const endpoint = `${request.method} ${request.url}`;
      const httpStatus = reply.statusCode >= 400 ? reply.statusCode : 500;

      const context: ErrorContext = {
        endpoint,
        httpStatus,
        severity: httpStatus >= 500 ? 'error' : 'warning',
      };

      // Extract request ID from common headers.
      const requestId = request.headers?.['x-request-id'];
      if (typeof requestId === 'string') {
        context.requestId = requestId;
      }

      try {
        tracker.captureException(error, context);
      } catch {
        // Never interfere with Fastify's error handling.
      }
    });

    done();
  };

  return plugin;
}
