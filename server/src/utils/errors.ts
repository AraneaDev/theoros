import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Standard error response helper functions
 *
 * These helpers ensure consistent error responses across the API:
 * - Generic messages to prevent information leakage
 * - Request IDs included in 500 errors for debugging correlation
 * - Server-side logging preserved for detailed error tracking
 */

/**
 * Return a 500 Internal Server Error with request ID for correlation
 * Always use this for unexpected errors - never expose internal details
 */
export function internalError(request: FastifyRequest, reply: FastifyReply, logMessage: string, error?: unknown) {
  request.log.error(error, logMessage);
  return reply.code(500).send({
    error: 'Internal server error',
    requestId: request.id
  });
}

/**
 * Return a 400 Bad Request error
 * Safe to include validation details since they relate to user input
 */
export function badRequest(reply: FastifyReply, message: string) {
  return reply.code(400).send({ error: message });
}

/**
 * Return a 401 Unauthorized error
 * Use generic message - never reveal if user exists vs wrong password
 */
export function unauthorized(reply: FastifyReply, message = 'Unauthorized') {
  return reply.code(401).send({ error: message });
}

/**
 * Return a 403 Forbidden error
 * Use generic message - don't reveal why access is denied
 */
export function forbidden(reply: FastifyReply, message = 'Access denied') {
  return reply.code(403).send({ error: message });
}

/**
 * Return a 404 Not Found error
 * Combine "not found" and "access denied" to prevent enumeration
 */
export function notFound(reply: FastifyReply, resource = 'Resource') {
  return reply.code(404).send({ error: `${resource} not found` });
}

/**
 * Return a 409 Conflict error
 * Use for uniqueness violations - be careful not to leak info about what exists
 */
export function conflict(reply: FastifyReply, message = 'Conflict') {
  return reply.code(409).send({ error: message });
}
