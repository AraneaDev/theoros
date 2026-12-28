/**
 * Structured logging utility with DB persistence.
 *
 * Creates child loggers with a fixed `service` field.
 * Uses pino-compatible JSON when a Fastify/pino logger is set via `setLogger()`,
 * otherwise falls back to structured console output.
 *
 * LogBuffer batches log entries and flushes them to the `system_logs` table
 * periodically. A broadcaster hook allows real-time streaming to admin WS clients.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface LogEntry {
  level: LogLevel;
  service: string;
  message: string | undefined;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface Logger {
  debug(obj: Record<string, unknown>, msg?: string): void;
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
  fatal(obj: Record<string, unknown>, msg?: string): void;
}

interface RootLogger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

let rootLogger: RootLogger | null = null;

/**
 * Set the root logger instance (call once from server start with fastify.log).
 */
export function setLogger(logger: RootLogger): void {
  rootLogger = logger;
}

// ---------------------------------------------------------------------------
// LogBuffer — batches log entries and flushes to DB
// ---------------------------------------------------------------------------

type QueryFn = (text: string, params?: unknown[]) => Promise<unknown>;
type BroadcastFn = (entry: LogEntry) => void;

let queryFn: QueryFn | null = null;
let broadcastFn: BroadcastFn | null = null;

const buffer: LogEntry[] = [];
const PRE_BOOT_MAX = 500;
const FLUSH_INTERVAL_MS = 2000;
const FLUSH_BATCH_SIZE = 200;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let flushing = false;

/**
 * Initialise the log buffer. Call after migrations so the system_logs table exists.
 * @param qFn - parameterised query function (from db.ts)
 * @param bFn - optional broadcast callback for real-time WS streaming
 */
export function initLogBuffer(qFn: QueryFn, bFn?: BroadcastFn): void {
  queryFn = qFn;
  broadcastFn = bFn ?? null;

  if (flushTimer) clearInterval(flushTimer);
  flushTimer = setInterval(() => { void flushLogs(); }, FLUSH_INTERVAL_MS);
}

/** Flush buffered log entries to DB. */
export async function flushLogs(): Promise<void> {
  if (flushing || buffer.length === 0 || !queryFn) return;
  flushing = true;

  const batch = buffer.splice(0, FLUSH_BATCH_SIZE);
  try {
    // Build multi-row INSERT
    const values: unknown[] = [];
    const placeholders: string[] = [];
    let idx = 1;
    for (const entry of batch) {
      placeholders.push(`($${idx}, $${idx + 1}, $${idx + 2}, $${idx + 3}, $${idx + 4})`);
      values.push(entry.level, entry.service, entry.message ?? null, JSON.stringify(entry.meta), entry.created_at);
      idx += 5;
    }
    await queryFn(
      `INSERT INTO system_logs (level, service, message, meta, created_at) VALUES ${placeholders.join(', ')}`,
      values
    );
  } catch {
    // Put entries back at the front so they aren't lost
    buffer.unshift(...batch);
    // Trim to prevent unbounded growth if DB is down
    while (buffer.length > PRE_BOOT_MAX) buffer.pop();
  } finally {
    flushing = false;
  }
}

/** Drain all buffered logs and stop the flush timer. Call during graceful shutdown. */
export async function shutdownLogBuffer(): Promise<void> {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  // Flush remaining entries (up to 3 attempts)
  for (let i = 0; i < 3 && buffer.length > 0; i++) {
    await flushLogs();
  }
}

// ---------------------------------------------------------------------------
// Internal push — adds entry to buffer and optionally broadcasts
// ---------------------------------------------------------------------------

function pushEntry(entry: LogEntry): void {
  buffer.push(entry);

  // Before initLogBuffer is called, cap at PRE_BOOT_MAX
  if (!queryFn && buffer.length > PRE_BOOT_MAX) {
    buffer.shift();
  }

  if (broadcastFn) {
    try { broadcastFn(entry); } catch { /* ignore broadcast errors */ }
  }
}

// ---------------------------------------------------------------------------
// Service logger factory
// ---------------------------------------------------------------------------

/**
 * Create a child logger for a specific service.
 * All log calls are buffered for DB persistence and optionally streamed via WS.
 */
export function createServiceLogger(service: string): Logger {
  function log(level: LogLevel, obj: Record<string, unknown>, msg?: string) {
    const entry: LogEntry = {
      level,
      service,
      message: msg,
      meta: obj,
      created_at: new Date().toISOString(),
    };

    pushEntry(entry);

    // Also emit through pino (if available) for stdout/file logging
    if (rootLogger) {
      switch (level) {
        case 'debug':
        case 'info':
          rootLogger.info({ service, ...obj }, msg);
          break;
        case 'warn':
          rootLogger.warn({ service, ...obj }, msg);
          break;
        case 'error':
        case 'fatal':
          rootLogger.error({ service, ...obj }, msg);
          break;
      }
    }
  }

  return {
    debug(obj, msg) { log('debug', obj, msg); },
    info(obj, msg) { log('info', obj, msg); },
    warn(obj, msg) { log('warn', obj, msg); },
    error(obj, msg) { log('error', obj, msg); },
    fatal(obj, msg) { log('fatal', obj, msg); },
  };
}
