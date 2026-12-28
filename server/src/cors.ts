import type { FastifyCorsOptions } from '@fastify/cors';
import type { FastifyRequest } from 'fastify';

/** Endpoints called by the browser SDK, from any website that embeds it. */
const PUBLIC_ENDPOINTS = new Set(['/ingest', '/t.js']);

/**
 * CORS per request: SDK endpoints are open to every origin (they authenticate
 * with an API key, never with cookies), everything else only to the dashboard.
 */
export function corsOptionsFor(allowedOrigins: string[]) {
  return (request: FastifyRequest, callback: (error: Error | null, options?: FastifyCorsOptions) => void) => {
    const url = request.url.split('?', 1)[0]!;
    if (PUBLIC_ENDPOINTS.has(url)) {
      callback(null, {
        origin: '*',
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'X-API-Key', 'Content-Encoding'],
        maxAge: 86400,
        strictPreflight: false,
      });
    } else {
      callback(null, {
        origin: allowedOrigins,
        credentials: true,
        methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
        strictPreflight: false,
      });
    }
  };
}
