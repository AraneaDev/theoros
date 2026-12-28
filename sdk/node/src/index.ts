import type { Config, ErrorContext, ErrorPayload, EventEnvelope, Severity } from './types.js';
import { Transport } from './transport.js';
import { setupUncaughtExceptionHandler, setupUnhandledRejectionHandler } from './handlers.js';
import { createExpressErrorHandler } from './middleware/express.js';
import { createFastifyPlugin } from './middleware/fastify.js';

export type { Config, ErrorContext, Severity, ErrorPayload } from './types.js';

const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LENGTH = 2048;

/** Deduplication window in milliseconds — skip identical error messages within this period. */
const DEDUP_WINDOW_MS = 5_000;

/** Regex to extract filename and line number from a V8 stack frame. */
const STACK_FRAME_REGEX = /at\s+(?:.+?\s+)?\(?(.+?):(\d+):\d+\)?/;

/**
 * Detect the Node.js runtime version string, e.g. 'node-20.11.0'.
 */
function detectRuntime(): string {
  return `node-${process.versions.node}`;
}

/**
 * Parse the first relevant (non-node_modules, non-internal) stack frame
 * to extract the source filename and line number.
 */
function parseStack(stack: string | undefined): { filename: string; lineno: number } {
  if (!stack) return { filename: 'unknown', lineno: 0 };

  const lines = stack.split('\n');
  for (const line of lines) {
    // Skip node_modules frames and Node.js internal frames.
    if (line.includes('node_modules') || line.includes('node:internal')) continue;

    const match = STACK_FRAME_REGEX.exec(line);
    if (match) {
      return {
        filename: match[1] ?? 'unknown',
        lineno: parseInt(match[2] ?? '0', 10),
      };
    }
  }

  // Fallback: try the first frame with any match at all.
  for (const line of lines) {
    const match = STACK_FRAME_REGEX.exec(line);
    if (match) {
      return {
        filename: match[1] ?? 'unknown',
        lineno: parseInt(match[2] ?? '0', 10),
      };
    }
  }

  return { filename: 'unknown', lineno: 0 };
}

/**
 * Extract the error class name from an Error (e.g. 'TypeError', 'RangeError').
 * Falls back to 'Error' when the constructor name is unavailable.
 */
function errorClassName(error: Error): string {
  return error.constructor?.name || error.name || 'Error';
}

/**
 * Simple djb2 string hash. Returns a hex string.
 * Used for code-structural error fingerprinting (no crypto needed).
 */
function djb2Hash(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

/**
 * Theoros - Node.js server-side error tracking SDK.
 *
 * Captures exceptions and error messages, batches them, and sends them
 * to the Theoros API. Designed to be non-blocking and safe for
 * production use.
 *
 * Usage:
 * ```ts
 * import { Theoros } from '@araneadev/theoros-node';
 *
 * const tracker = new Theoros({
 *   apiKey: 'your-api-key',
 *   endpoint: 'https://analytics.example.com/api/v1/events',
 * });
 *
 * tracker.captureException(new Error('Something broke'));
 * ```
 */
export class Theoros {
  private readonly transport: Transport;
  private readonly runtime: string;
  private readonly environment?: string;
  private readonly release?: string;
  private exitHandlerInstalled = false;
  private exitHandlers: { event: string; handler: (...args: unknown[]) => void }[] = [];

  // Deduplication: skip repeated identical errors within DEDUP_WINDOW_MS
  private lastErrorMessage: string | null = null;
  private lastErrorTime = 0;

  constructor(config: Config) {
    if (!config.apiKey) throw new Error('Theoros: apiKey is required');
    if (!config.endpoint) throw new Error('Theoros: endpoint is required');

    this.transport = new Transport({
      apiKey: config.apiKey,
      endpoint: config.endpoint,
      batchSize: config.batchSize,
      flushIntervalMs: config.flushIntervalMs,
      maxRetries: config.maxRetries,
    });

    this.runtime = detectRuntime();
    this.environment = config.environment;
    this.release = config.release;

    this.installExitHandler();
  }

  /**
   * Capture an Error instance and queue it for delivery.
   *
   * Never throws. If payload construction or enqueue fails the error is
   * silently discarded.
   */
  captureException(error: Error, context?: ErrorContext): void {
    try {
      if (this.isDuplicateError(error.message)) return;
      const payload = this.buildPayload(error, context);
      const envelope: EventEnvelope = { type: 'error', payload };
      this.transport.enqueue(envelope);
    } catch {
      // Non-blocking: never throw from capture.
    }
  }

  /**
   * Capture a plain message string as an error event.
   *
   * Creates a synthetic Error to obtain a stack trace, then queues the event.
   */
  captureMessage(message: string, severity?: Severity, context?: ErrorContext): void {
    try {
      if (this.isDuplicateError(message)) return;
      const syntheticError = new Error(message);
      const payload = this.buildPayload(syntheticError, {
        ...context,
        severity: severity ?? context?.severity ?? 'error',
      });
      const envelope: EventEnvelope = { type: 'error', payload };
      this.transport.enqueue(envelope);
    } catch {
      // Non-blocking: never throw from capture.
    }
  }

  /** Flush all queued events immediately. */
  async flush(): Promise<void> {
    await this.transport.flush();
  }

  /** Stop the SDK: clear timers, remove process listeners, and flush remaining events. */
  async close(): Promise<void> {
    for (const { event, handler } of this.exitHandlers) {
      process.removeListener(event, handler);
    }
    this.exitHandlers = [];
    this.exitHandlerInstalled = false;
    await this.transport.close();
  }

  /** Install a global handler for uncaught exceptions. */
  setupUncaughtExceptionHandler(): void {
    setupUncaughtExceptionHandler(this);
  }

  /** Install a global handler for unhandled promise rejections. */
  setupUnhandledRejectionHandler(): void {
    setupUnhandledRejectionHandler(this);
  }

  /**
   * Returns an Express error-handling middleware.
   *
   * ```ts
   * app.use(tracker.expressErrorHandler());
   * ```
   */
  expressErrorHandler(): (err: Error, req: unknown, res: unknown, next: (err?: unknown) => void) => void {
    return createExpressErrorHandler(this) as (err: Error, req: unknown, res: unknown, next: (err?: unknown) => void) => void;
  }

  /**
   * Returns a Fastify plugin that registers an onError hook.
   *
   * ```ts
   * fastify.register(tracker.fastifyPlugin());
   * ```
   */
  fastifyPlugin(): (instance: unknown, opts: Record<string, unknown>, done: (err?: Error) => void) => void {
    return createFastifyPlugin(this) as (instance: unknown, opts: Record<string, unknown>, done: (err?: Error) => void) => void;
  }

  /**
   * Build the full error payload from an Error and optional context.
   * Exported for testing purposes.
   */
  buildPayload(error: Error, context?: ErrorContext): ErrorPayload {
    const { filename, lineno } = parseStack(error.stack);
    const endpointValue = (context?.endpoint as string) ?? '';
    const errClass = errorClassName(error);
    const fingerprint = djb2Hash(errClass + '|' + filename + '|' + lineno + '|' + 'server');

    const payload: ErrorPayload = {
      source: 'server',
      message: (error.message || 'Unknown error').slice(0, MAX_MESSAGE_LENGTH),
      stack: error.stack ? error.stack.slice(0, MAX_STACK_LENGTH) : null,
      filename,
      lineno,
      error_class: errClass,
      fingerprint,
      runtime: this.runtime,
      endpoint: endpointValue,
      http_status: (context?.httpStatus as number) ?? null,
      severity: (context?.severity as Severity) ?? 'error',
      request_id: (context?.requestId as string) ?? null,
      url: endpointValue,
    };

    if (this.environment) payload.environment = this.environment;
    if (this.release) payload.release = this.release;

    return payload;
  }

  /** Return true if the same error message was seen within DEDUP_WINDOW_MS. */
  private isDuplicateError(message: string): boolean {
    const now = Date.now();
    if (message === this.lastErrorMessage && now - this.lastErrorTime < DEDUP_WINDOW_MS) {
      return true;
    }
    this.lastErrorMessage = message;
    this.lastErrorTime = now;
    return false;
  }

  /** Install a process exit handler that flushes remaining events. */
  private installExitHandler(): void {
    if (this.exitHandlerInstalled) return;
    this.exitHandlerInstalled = true;

    const onExit = () => {
      // Cannot await in exit handlers. Fire and forget.
      void this.transport.close();
    };

    process.on('beforeExit', onExit);
    this.exitHandlers.push({ event: 'beforeExit', handler: onExit });

    // SIGTERM / SIGINT — attempt a final flush.
    const onSignal = () => {
      void this.transport.close().finally(() => {
        process.exit(0);
      });
    };

    process.once('SIGTERM', onSignal);
    process.once('SIGINT', onSignal);
    this.exitHandlers.push({ event: 'SIGTERM', handler: onSignal });
    this.exitHandlers.push({ event: 'SIGINT', handler: onSignal });
  }
}

let warnedOldName = false;

/** @deprecated Renamed to `Theoros`. Removed in 2.0. */
export class UsageTracker extends Theoros {
  constructor(config: Config) {
    super(config);
    if (!warnedOldName) {
      warnedOldName = true;
      console.warn('[Theoros] UsageTracker is now called Theoros. The old name stops working in 2.0.');
    }
  }
}
