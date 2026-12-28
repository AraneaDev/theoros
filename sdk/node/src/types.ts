/** Severity levels for error events. */
export type Severity = 'fatal' | 'error' | 'warning';

/** Configuration for the Usage Tracker Node.js SDK. */
export interface Config {
  /** Project API key (required). */
  apiKey: string;
  /** Full URL of the ingest endpoint, e.g. 'https://analytics.example.com/api/v1/events'. */
  endpoint: string;
  /** Max events in queue before an automatic flush (default: 50). */
  batchSize?: number;
  /** Milliseconds between automatic flushes (default: 30000). */
  flushIntervalMs?: number;
  /** Max retry attempts on 429/503 responses (default: 3). */
  maxRetries?: number;
  /** Deployment environment label, e.g. 'production', 'staging'. */
  environment?: string;
  /** Application release/version string. */
  release?: string;
}

/** Additional context attached to a captured error. */
export interface ErrorContext {
  /** HTTP method + path, e.g. 'POST /api/users'. */
  endpoint?: string;
  /** HTTP response status code. */
  httpStatus?: number;
  /** Error severity (default: 'error'). */
  severity?: Severity;
  /** Correlation ID for distributed tracing. */
  requestId?: string;
  /** Arbitrary key-value metadata. */
  [key: string]: unknown;
}

/** Shape of a single error event payload sent to the API. */
export interface ErrorPayload {
  source: 'server';
  message: string;
  stack: string | null;
  filename: string;
  lineno: number;
  error_class: string;
  fingerprint: string;
  runtime: string;
  endpoint: string;
  http_status: number | null;
  severity: Severity;
  request_id: string | null;
  url: string;
  environment?: string;
  release?: string;
}

/** Wire format for a single event in the batch request body. */
export interface EventEnvelope {
  type: 'error';
  payload: ErrorPayload;
}

/** Wire format for the full batch request body sent to POST /api/v1/events. */
export interface BatchRequestBody {
  events: EventEnvelope[];
  sessionId: string;
  visitorId: null;
}
