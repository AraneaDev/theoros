import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { query } from '../db.js';
import { ingestBuffer } from '../services/ingestBuffer.js';
import { queryCache } from '../cache.js';
import { lookupCountry } from '../services/geoip.js';
import { sanitizePayload } from '../utils/sanitize.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ServerEvent {
  type: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
  session_id?: string;
  visitor_id?: string;
  user_ip?: string;
  user_agent?: string;
}

interface ServerEventBody {
  events: ServerEvent[];
}

// ---------------------------------------------------------------------------
// Validation constants
// ---------------------------------------------------------------------------

const MAX_EVENTS_PER_REQUEST = 500;
const MAX_TYPE_LENGTH = 50;
const MAX_PAYLOAD_SIZE = 10 * 1024; // 10KB per event payload

/** Alphanumeric, hyphens, underscores — 1 to 128 characters. */
const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Validate and normalise a single server-side event.
 * Returns an error string if the event is invalid, otherwise null.
 */
function validateServerEvent(
  event: unknown,
  index: number
): { error: string } | { buffered: ReturnType<typeof buildBufferedEvent>; error?: undefined } {
  if (!event || typeof event !== 'object') {
    return { error: `events[${index}]: must be an object` };
  }

  const raw = event as Record<string, unknown>;

  // -- type ------------------------------------------------------------------
  let type = typeof raw.type === 'string' ? raw.type.toLowerCase().trim() : '';
  if (!type) type = 'custom';
  if (type.length > MAX_TYPE_LENGTH) {
    type = type.slice(0, MAX_TYPE_LENGTH);
  }

  // -- payload ---------------------------------------------------------------
  let payload: Record<string, unknown> = {};
  if (raw.payload !== undefined && raw.payload !== null) {
    if (typeof raw.payload !== 'object' || Array.isArray(raw.payload)) {
      return { error: `events[${index}]: payload must be an object` };
    }
    const payloadStr = JSON.stringify(raw.payload);
    if (payloadStr.length > MAX_PAYLOAD_SIZE) {
      return { error: `events[${index}]: payload exceeds 10KB limit` };
    }
    payload = sanitizePayload(raw.payload as Record<string, unknown>);
  }

  // -- timestamp -------------------------------------------------------------
  let timestamp: string;
  if (raw.timestamp !== undefined && raw.timestamp !== null) {
    if (typeof raw.timestamp !== 'string') {
      return { error: `events[${index}]: timestamp must be an ISO 8601 string` };
    }
    const parsed = new Date(raw.timestamp);
    if (Number.isNaN(parsed.getTime())) {
      return { error: `events[${index}]: invalid timestamp format` };
    }
    const now = Date.now();
    if (parsed.getTime() > now + ONE_YEAR_MS || parsed.getTime() < now - ONE_YEAR_MS) {
      return { error: `events[${index}]: timestamp out of valid range (±1 year)` };
    }
    timestamp = parsed.toISOString();
  } else {
    timestamp = new Date().toISOString();
  }

  // -- session_id ------------------------------------------------------------
  if (raw.session_id !== undefined && raw.session_id !== null && (typeof raw.session_id !== 'string' || !ID_RE.test(raw.session_id))) {
      return { error: `events[${index}]: invalid session_id (alphanumeric, hyphens, underscores; max 128 chars)` };
    }

  // -- visitor_id ------------------------------------------------------------
  if (raw.visitor_id !== undefined && raw.visitor_id !== null && (typeof raw.visitor_id !== 'string' || !ID_RE.test(raw.visitor_id))) {
      return { error: `events[${index}]: invalid visitor_id (alphanumeric, hyphens, underscores; max 128 chars)` };
    }

  // -- user_agent → merge into payload ---------------------------------------
  const finalPayload = { ...payload };
  if (typeof raw.user_agent === 'string' && raw.user_agent.length > 0) {
    finalPayload.user_agent = raw.user_agent.slice(0, 500);
  }

  // -- GeoIP from user_ip (NOT stored) ---------------------------------------
  let countryCode: string | null = null;
  if (typeof raw.user_ip === 'string' && raw.user_ip.length > 0) {
    countryCode = lookupCountry(raw.user_ip);
  }

  return {
    buffered: buildBufferedEvent({
      type,
      payload: finalPayload,
      timestamp,
      sessionId: typeof raw.session_id === 'string' ? raw.session_id : 'server',
      visitorId: typeof raw.visitor_id === 'string' ? raw.visitor_id : null,
      countryCode,
    }),
  };
}

function buildBufferedEvent(opts: {
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
  sessionId: string;
  visitorId: string | null;
  countryCode: string | null;
}) {
  return {
    event_type: opts.type,
    session_id: opts.sessionId,
    element_selector: null,
    payload: opts.payload,
    created_at: opts.timestamp,
    country_code: opts.countryCode,
    visitor_id: opts.visitorId,
  };
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

/** Register server-side event ingestion routes authenticated via API key. */
export default async function serverEventsRoutes(fastify: FastifyInstance) {
  /**
   * POST /api/v1/events — Server-side event ingestion.
   *
   * Designed for backend callers (purchases, signups, server errors, etc.).
   * Authentication is via `X-API-Key` header rather than JWT.
   *
   * @param {string} header.x-api-key - Project API key (required)
   * @param {ServerEvent[]} body.events - Array of events (max 500)
   * @returns {{ success: boolean, count: number, errors?: string[] }}
   * @throws {400} Validation errors
   * @throws {401} Missing API key
   * @throws {403} Invalid API key or demo project
   * @throws {429} Rate limited
   * @throws {503} Buffer full
   */
  fastify.post<{ Body: ServerEventBody }>(
    '/api/v1/events',
    {
      config: {
        rateLimit: {
          max: 100,
          timeWindow: '1 minute',
          keyGenerator: (request: FastifyRequest) => {
            return (request.headers['x-api-key'] as string) || request.ip;
          },
        },
      },
    },
    async (request: FastifyRequest<{ Body: ServerEventBody }>, reply: FastifyReply) => {
      // ---- Auth: API key lookup -------------------------------------------
      const apiKey = request.headers['x-api-key'] as string;
      if (!apiKey) {
        return reply.code(401).send({ error: 'Missing API Key' });
      }

      const projectResult = await query(
        'SELECT id, is_demo FROM projects WHERE api_key = $1 OR (previous_api_key = $1 AND previous_key_expires_at > NOW())',
        [apiKey],
      );
      if (projectResult.rows.length === 0) {
        return reply.code(403).send({ error: 'Invalid API Key' });
      }
      const project = projectResult.rows[0];
      if (project.is_demo) {
        return reply.code(403).send({ error: 'Demo project cannot ingest events' });
      }

      // ---- Body-level validation ------------------------------------------
      const { events } = request.body ?? {};
      if (!Array.isArray(events)) {
        return reply.code(400).send({ error: 'events must be an array' });
      }
      if (events.length > MAX_EVENTS_PER_REQUEST) {
        return reply
          .code(400)
          .send({ error: `events array exceeds maximum of ${MAX_EVENTS_PER_REQUEST} items` });
      }
      if (events.length === 0) {
        return reply.send({ success: true, count: 0 });
      }

      // ---- Per-event validation -------------------------------------------
      const errors: string[] = [];
      const bufferedEvents: Array<ReturnType<typeof buildBufferedEvent> & { project_id: string }> = [];

      for (const [i, event] of events.entries()) {
        const result = validateServerEvent(event, i);
        if ('error' in result && result.error) {
          errors.push(result.error);
        } else if ('buffered' in result) {
          bufferedEvents.push({
            project_id: project.id,
            ...result.buffered,
          });
        }
      }

      // ---- Push to ingest buffer ------------------------------------------
      if (bufferedEvents.length > 0) {
        const accepted = await ingestBuffer.push(bufferedEvents);
        if (!accepted) {
          return reply
            .code(503)
            .header('Retry-After', '5')
            .send({ error: 'Event buffer full, please retry shortly' });
        }

        // Schedule cache invalidation for the project
        queryCache.scheduleInvalidation(project.id);
      }

      // ---- Response -------------------------------------------------------
      const response: { success: true; count: number; errors?: string[] } = {
        success: true,
        count: bufferedEvents.length,
      };
      if (errors.length > 0) {
        response.errors = errors;
      }

      return reply.send(response);
    },
  );
}
