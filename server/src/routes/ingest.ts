import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { query } from '../db.js';
import { gunzipSync } from 'node:zlib';
import { wsManager } from '../websocket/manager.js';
import { isDemoProject } from '../middleware/demo-protection.js';
import { onProjectEvent } from '../services/uptimeChecker.js';
import { ingestBuffer } from '../services/ingestBuffer.js';
import { lookupCountry } from '../services/geoip.js';
import { badRequest } from '../utils/errors.js';
import { sanitizePayload } from '../utils/sanitize.js';
import { EVENT_TYPES } from '../../../shared/types.js';

interface EventPayload {
  url?: string;
  tagName?: string;
  id?: string;
  className?: string;
  text?: string;
  name?: string;
  type?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  [key: string]: unknown; // Allow additional properties
}

interface IngestEvent {
  type: string;
  selector?: string | undefined;
  payload?: EventPayload;
  timestamp?: string | undefined;
}

interface IngestBody {
  events: IngestEvent[];
  sessionId: string;
  visitorId?: string;
  apiKey?: string; // sendBeacon fallback: API key in body instead of query/header
}

const MAX_EVENTS_PER_REQUEST = 100;
const MAX_BODY_SIZE = 100 * 1024; // 100KB
const MAX_DECOMPRESSED_SIZE = 1024 * 1024; // 1MB max decompressed size
const MAX_SESSION_ID_LENGTH = 128;
const MAX_SELECTOR_LENGTH = 500;
const MAX_TYPE_LENGTH = 50;
const MAX_PAYLOAD_SIZE = 10 * 1024; // 10KB per event payload

// Allowed event types from shared definition
const ALLOWED_EVENT_TYPES = new Set<string>(EVENT_TYPES);

// Common bot/crawler user-agent patterns
const BOT_PATTERNS = /bot|crawler|spider|scraper|curl|wget|googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|linkedinbot|headlesschrome|phantomjs|selenium|puppeteer|lighthouse|pagespeed|pingdom|uptimerobot|site24x7|statuscake|ahrefsbot|semrushbot|mj12bot|dotbot|rogerbot|screaming frog/i;

function isBot(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return BOT_PATTERNS.test(userAgent);
}

// Input event type for validation (unknown input)
interface RawEvent {
  type?: unknown;
  selector?: unknown;
  payload?: unknown;
  timestamp?: unknown;
  event_type?: unknown; // Some events may use this key
}

/**
 * Validate and sanitize a single ingest event.
 *
 * Rules:
 * - `type` is lowercased, truncated to MAX_TYPE_LENGTH, and must be in ALLOWED_EVENT_TYPES
 *   (unrecognised types default to 'custom').
 * - `selector` must be a string (truncated to MAX_SELECTOR_LENGTH).
 * - `payload` size is limited to MAX_PAYLOAD_SIZE (10 KB).
 * - `timestamp`, if present, must parse to a Date within ±1 year of now.
 */
function validateEvent(event: unknown): { valid: boolean; error?: string; sanitized?: IngestEvent } {
  if (!event || typeof event !== 'object') {
    return { valid: false, error: 'Event must be an object' };
  }

  const rawEvent = event as RawEvent;

  // Validate and sanitize event type
  let eventType = String(rawEvent.type || 'unknown').toLowerCase().trim();
  if (eventType.length > MAX_TYPE_LENGTH) {
    eventType = eventType.slice(0, MAX_TYPE_LENGTH);
  }
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    eventType = 'custom'; // Default unknown types to 'custom'
  }

  // Validate selector
  let selector: string | undefined;
  if (rawEvent.selector !== undefined && rawEvent.selector !== null) {
    if (typeof rawEvent.selector !== 'string') {
      return { valid: false, error: 'Selector must be a string' };
    }
    selector = rawEvent.selector.slice(0, MAX_SELECTOR_LENGTH);
  }

  // Validate and limit payload size
  let payload: EventPayload = {};
  if (rawEvent.payload !== undefined && rawEvent.payload !== null) {
    if (typeof rawEvent.payload !== 'object') {
      return { valid: false, error: 'Payload must be an object' };
    }
    const payloadStr = JSON.stringify(rawEvent.payload);
    if (payloadStr.length > MAX_PAYLOAD_SIZE) {
      return { valid: false, error: 'Payload too large' };
    }
    // Sanitize payload strings to prevent stored XSS
    payload = sanitizePayload(rawEvent.payload as Record<string, unknown>) as EventPayload;
  }

  // Validate timestamp if provided
  let timestamp: string | undefined;
  if (rawEvent.timestamp !== undefined && rawEvent.timestamp !== null) {
    const parsedDate = new Date(rawEvent.timestamp as string);
    if (Number.isNaN(parsedDate.getTime())) {
      return { valid: false, error: 'Invalid timestamp format' };
    }
    // Don't allow timestamps too far in the future or past (1 year)
    const now = Date.now();
    const oneYear = 365 * 24 * 60 * 60 * 1000;
    if (parsedDate.getTime() > now + oneYear || parsedDate.getTime() < now - oneYear) {
      return { valid: false, error: 'Timestamp out of valid range' };
    }
    timestamp = parsedDate.toISOString();
  }

  return {
    valid: true,
    sanitized: {
      type: eventType,
      selector,
      payload,
      timestamp
    }
  };
}

// Validate session ID format
function isValidSessionId(sessionId: unknown): boolean {
  if (!sessionId || typeof sessionId !== 'string') {
    return false;
  }
  if (sessionId.length > MAX_SESSION_ID_LENGTH) {
    return false;
  }
  // Allow alphanumeric, hyphens, underscores
  return /^[a-zA-Z0-9_-]+$/.test(sessionId);
}

// Validate visitor ID format (same rules as session ID — alphanumeric, hyphens, underscores)
function isValidVisitorId(visitorId: unknown): boolean {
  if (!visitorId || typeof visitorId !== 'string') {
    return false;
  }
  if (visitorId.length > MAX_SESSION_ID_LENGTH) {
    return false;
  }
  return /^[a-zA-Z0-9_-]+$/.test(visitorId);
}

// Look up a project by API key, returning project id or an error reply
async function lookupProject(
  apiKey: string,
  reply: FastifyReply,
  request: FastifyRequest
): Promise<{ id: string; name: string } | null> {
  if (!apiKey) {
    reply.code(401).send({ error: 'Missing API Key' });
    return null;
  }

  const projectResult = await query(
    `SELECT id, name, is_demo,
       CASE WHEN api_key = $1 THEN 'current' ELSE 'previous' END as matched_key
     FROM projects
     WHERE api_key = $1 OR (previous_api_key = $1 AND previous_key_expires_at > NOW())
     LIMIT 1`,
    [apiKey]
  );
  if ((projectResult.rowCount ?? 0) === 0) {
    reply.code(403).send({ error: 'Invalid API Key' });
    return null;
  }

  const project = projectResult.rows[0];

  // Audit log when events arrive using a rotated (previous) API key
  if (project.matched_key === 'previous') {
    request.log.warn({ projectId: project.id, projectName: project.name }, 'Ingest using expired (previous) API key — key rotation grace period active');
  }

  if (isDemoProject(project)) {
    reply.code(403).send({ error: 'Demo project cannot ingest events' });
    return null;
  }

  return project;
}

// Push regular events to ingestion buffer and broadcast real-time updates via WebSocket.
// DB INSERT happens asynchronously when the buffer flushes (batched for efficiency).
// WebSocket broadcasts happen immediately so the dashboard stays real-time.
async function processRegularEvents(
  regularEvents: IngestEvent[],
  projectId: string,
  sessionId: string,
  reply: FastifyReply,
  countryCode: string | null,
  visitorId: string | null
): Promise<boolean> {
  // Convert validated events into BufferedEvent entries for the buffer.
  const bufferedEvents = regularEvents.map(event => ({
    project_id: projectId,
    session_id: sessionId,
    event_type: event.type,
    element_selector: event.selector || null,
    payload: (event.payload || {}) as Record<string, unknown>,
    created_at: event.timestamp || new Date(),
    country_code: countryCode,
    visitor_id: visitorId,
  }));

  // Push to the buffer. Returns false if the buffer is full.
  const accepted = await ingestBuffer.push(bufferedEvents);
  if (!accepted) {
    reply
      .code(503)
      .header('Retry-After', '5')
      .send({ error: 'Event buffer full, please retry shortly' });
    return false;
  }

  // --- Immediate WebSocket broadcasts (not deferred) ---

  wsManager.broadcast(projectId, {
    type: 'event:new',
    projectId,
    payload: {
      events: regularEvents.map((event, i) => ({
        id: `temp-${Date.now()}-${i}`,
        project_id: projectId,
        session_id: sessionId,
        event_type: event.type,
        element_selector: event.selector || null,
        payload: event.payload || {},
        created_at: event.timestamp || new Date().toISOString()
      })),
      sessionId
    },
    timestamp: new Date().toISOString()
  });

  // Process events for real-time features
  for (const event of regularEvents) {
    const payload = event.payload as EventPayload;

    if (event.type === 'error' && payload.message) {
      const errorData: { message: string; url: string; filename?: string; lineno?: number; source?: string } = {
        message: String(payload.message).slice(0, 500),
        url: (payload.url as string) || 'unknown',
        source: (payload.source as string) || 'client'
      };
      if (payload.filename) errorData.filename = payload.filename as string;
      if (payload.lineno) errorData.lineno = payload.lineno as number;
      wsManager.broadcastError(projectId, errorData);
    }

    const eventUrl = payload.url as string | undefined;
    if (eventUrl) {
      void wsManager.updateSessionActivity(projectId, sessionId, eventUrl);
    }
  }

  wsManager.scheduleStatsUpdate(projectId);

  // Cache invalidation is handled by the buffer on flush (not per-request).
  // Uptime badge update is still immediate (in-memory, no DB).
  onProjectEvent(projectId);
  return true;
}

/** Register client-side event ingestion routes with batching and backpressure. */
export default async function ingestRoutes(fastify: FastifyInstance) {
  // Custom content type parser to handle gzip
  fastify.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer', bodyLimit: MAX_BODY_SIZE },
    (req, body: Buffer, done) => {
      try {
        let data: string;

        if (req.headers['content-encoding'] === 'gzip') {
          try {
            const decompressed = gunzipSync(body);
            if (decompressed.length > MAX_DECOMPRESSED_SIZE) {
              done(new Error('Decompressed payload too large'));
              return;
            }
            data = decompressed.toString('utf8');
          } catch (error) {
            if (error instanceof Error && error.message === 'Decompressed payload too large') {
              done(error);
              return;
            }
            done(new Error('Invalid gzip data'));
            return;
          }
        } else {
          data = body.toString('utf8');
        }

        const parsed = JSON.parse(data);
        done(null, parsed);
      } catch (error) {
        done(error as Error);
      }
    }
  );

  /** POST /ingest - Ingest a batch of analytics events. No auth (API key based).
   * @param {string} header.x-api-key | query.key | body.apiKey - Project API key
   * @param {string} body.sessionId - Client session ID
   * @param {IngestEvent[]} body.events - Array of events (max 100)
   * @returns {{ success: boolean, count: number }}
   * @throws {400} Invalid events/sessionId; {401} Missing API key; {403} Invalid key or demo project; {429} Rate limited; {503} Buffer full */
  fastify.post<{ Body: IngestBody; Querystring: { key?: string } }>('/ingest', {
    config: {
      rateLimit: {
        max: 1000,
        timeWindow: '1 minute',
        keyGenerator: (request) => {
          const apiKey = request.headers['x-api-key'] as string
            || (request.query as { key?: string }).key
            || (request.body as IngestBody)?.apiKey;
          return apiKey || request.ip;
        },
        errorResponseBuilder: () => ({
          statusCode: 429,
          error: 'Too Many Requests',
          message: 'Rate limit exceeded for this API key. Please reduce event frequency.'
        })
      }
    }
  }, async (request, reply) => {
    // Accept API key from header, query param (legacy), or request body (sendBeacon)
    const apiKey = (request.headers['x-api-key'] as string) || request.query.key || request.body?.apiKey || '';
    const project = await lookupProject(apiKey, reply, request);
    if (!project) return;

    const projectId = project.id;
    const { events, sessionId, visitorId: rawVisitorId } = request.body;
    const visitorId = isValidVisitorId(rawVisitorId) ? rawVisitorId as string : null;

    if (!Array.isArray(events)) {
      return badRequest(reply, 'Events must be an array');
    }

    if (!isValidSessionId(sessionId)) {
      return badRequest(reply, 'Session ID is required');
    }

    // Filter out bot/crawler traffic to prevent inflated metrics
    const userAgent = request.headers['user-agent'];
    if (isBot(userAgent)) {
      return { success: true, count: 0, filtered: 'bot' };
    }

    const rawEvents = events.slice(0, MAX_EVENTS_PER_REQUEST);
    if (rawEvents.length === 0) {
      return { success: true, count: 0 };
    }

    // Validate and sanitize all events, tracking dropped events
    const validatedEvents: IngestEvent[] = [];
    const warnings: Array<{ index: number; reason: string }> = [];
    for (const [i, event] of rawEvents.entries()) {
      const result = validateEvent(event);
      if (result.valid && result.sanitized) {
        validatedEvents.push(result.sanitized);
      } else {
        request.log.warn({ eventIndex: i, eventType: (event as RawEvent)?.type, reason: result.error }, 'Skipping invalid event in batch');
        if (warnings.length < 10) {
          warnings.push({ index: i, reason: result.error || 'Invalid event' });
        }
      }
    }

    const dropped = rawEvents.length - validatedEvents.length;

    if (validatedEvents.length === 0) {
      return { success: true, accepted: 0, dropped, ...(warnings.length > 0 ? { warnings } : {}) };
    }

    // GeoIP lookup — resolve country from client IP (returns null if .mmdb not loaded)
    const countryCode = lookupCountry(request.ip);

    if (validatedEvents.length > 0) {
      const ok = await processRegularEvents(validatedEvents, projectId, sessionId, reply, countryCode, visitorId);
      if (!ok) return;
    }

    return {
      success: true,
      count: validatedEvents.length,
      accepted: validatedEvents.length,
      dropped,
      ...(warnings.length > 0 ? { warnings } : {})
    };
  });
}
