import { randomUUID } from 'node:crypto';
import type { EventEnvelope, BatchRequestBody } from './types.js';

const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_FLUSH_INTERVAL_MS = 30_000;
const DEFAULT_MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 30_000;

/** Retryable HTTP status codes (rate-limited or temporarily unavailable). */
const RETRYABLE_STATUS_CODES = new Set([429, 503]);

export interface TransportOptions {
  apiKey: string;
  endpoint: string;
  batchSize?: number;
  flushIntervalMs?: number;
  maxRetries?: number;
}

/** The address of the server is enough; a URL with a path is used as it is. */
function eventsUrl(endpoint: string): string {
  const url = endpoint.replace(/\/$/, '');
  return /^https?:\/\/[^/]+$/i.test(url) ? `${url}/api/v1/events` : url;
}

/**
 * Transport handles queuing, batching, and HTTP delivery of error events.
 *
 * Events are queued in memory and flushed either when the batch size is reached
 * or on a periodic timer. Failed requests to 429/503 endpoints are retried with
 * exponential backoff. Other 4xx errors are not retried.
 */
export class Transport {
  private queue: EventEnvelope[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly batchSize: number;
  private readonly maxRetries: number;
  private readonly sessionId: string;
  private closed = false;

  constructor(options: TransportOptions) {
    this.apiKey = options.apiKey;
    this.endpoint = eventsUrl(options.endpoint);
    this.batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.sessionId = randomUUID();

    const interval = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.timer = setInterval(() => {
      void this.flush();
    }, interval);

    // Allow the Node.js process to exit even if the timer is still running.
    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  /** Add an event to the queue. Automatically flushes when batchSize is reached. */
  enqueue(event: EventEnvelope): void {
    if (this.closed) return;
    this.queue.push(event);
    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }

  /** Flush all queued events to the API. Safe to call multiple times. */
  async flush(): Promise<void> {
    if (this.queue.length === 0) return;

    const batch = this.queue.splice(0);
    try {
      await this.sendBatch(batch);
    } catch {
      // Non-blocking: swallow errors so the app is never affected.
    }
  }

  /**
   * Send a batch of events via HTTP POST with retry logic.
   *
   * Retries with exponential backoff (1s, 2s, 4s, ...) on 429 and 503
   * responses. Other 4xx responses are not retried. Network errors are
   * retried up to maxRetries.
   */
  async sendBatch(events: EventEnvelope[]): Promise<void> {
    const body: BatchRequestBody = {
      events,
      sessionId: this.sessionId,
      visitorId: null,
    };

    const payload = JSON.stringify(body);

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await fetch(this.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': this.apiKey,
          },
          body: payload,
        });

        // Success
        if (response.ok) return;

        // Non-retryable client error (4xx except 429)
        if (response.status >= 400 && response.status < 500 && !RETRYABLE_STATUS_CODES.has(response.status)) {
          return;
        }

        // Retryable — wait with exponential backoff before next attempt
        if (attempt < this.maxRetries) {
          const delay = Math.min(BASE_RETRY_DELAY_MS * Math.pow(2, attempt), MAX_RETRY_DELAY_MS);
          await this.sleep(delay);
        }
      } catch {
        // Network error — retry if attempts remain
        if (attempt < this.maxRetries) {
          const delay = Math.min(BASE_RETRY_DELAY_MS * Math.pow(2, attempt), MAX_RETRY_DELAY_MS);
          await this.sleep(delay);
        }
      }
    }
  }

  /** Stop the flush timer and flush any remaining events. */
  async close(): Promise<void> {
    this.closed = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.flush();
  }

  /** Returns the number of events currently in the queue (for testing). */
  get pending(): number {
    return this.queue.length;
  }

  /** Returns the session ID for this transport instance. */
  getSessionId(): string {
    return this.sessionId;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
