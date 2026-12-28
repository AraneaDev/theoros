# @usage-tracker/node

Node.js server-side error tracking SDK for [Usage Tracker](https://github.com/your-org/usage-tracker). Captures exceptions from your Node.js backend and sends them to the Usage Tracker API alongside your client-side analytics.

**Zero dependencies.** Uses native `fetch` (Node >= 18).

## Installation

Copy this directory into your project, or install via npm if you host a private package:

```bash
npm install @usage-tracker/node
```

## Quick Start

```ts
import { UsageTracker } from '@usage-tracker/node';

const tracker = new UsageTracker({
  apiKey: 'your-project-api-key',
  endpoint: 'https://analytics.example.com/api/v1/events',
});

// Capture an exception
try {
  riskyOperation();
} catch (err) {
  tracker.captureException(err, {
    endpoint: 'POST /api/users',
    httpStatus: 500,
  });
}

// Capture a plain message
tracker.captureMessage('Disk usage above 90%', 'warning');
```

## Express Middleware

```ts
import express from 'express';
import { UsageTracker } from '@usage-tracker/node';

const app = express();
const tracker = new UsageTracker({
  apiKey: 'your-api-key',
  endpoint: 'https://analytics.example.com/api/v1/events',
});

// ... your routes ...

// Register AFTER all routes (Express error middleware convention)
app.use(tracker.expressErrorHandler());
```

The middleware captures the error with context derived from the request (method, path, status code, request ID) and calls `next(err)` so your own error handler still runs.

## Fastify Plugin

```ts
import Fastify from 'fastify';
import { UsageTracker } from '@usage-tracker/node';

const fastify = Fastify();
const tracker = new UsageTracker({
  apiKey: 'your-api-key',
  endpoint: 'https://analytics.example.com/api/v1/events',
});

fastify.register(tracker.fastifyPlugin());
```

Registers a Fastify `onError` hook. Does not interfere with Fastify's error response handling.

## Manual Capture

```ts
// Capture an Error with full context
tracker.captureException(error, {
  endpoint: 'POST /api/checkout',
  httpStatus: 502,
  severity: 'fatal',
  requestId: 'abc-123',
});

// Capture a warning message
tracker.captureMessage('Cache miss rate exceeded threshold', 'warning', {
  endpoint: 'GET /api/products',
});
```

## Global Error Handlers

Catch unhandled errors at the process level:

```ts
tracker.setupUncaughtExceptionHandler();
tracker.setupUnhandledRejectionHandler();
```

Uncaught exceptions are captured with `severity: 'fatal'`. Both handlers chain with any previously registered listeners.

## Configuration Reference

| Option | Type | Default | Description |
|---|---|---|---|
| `apiKey` | `string` | *required* | Your project's API key |
| `endpoint` | `string` | *required* | Full URL of the ingest endpoint |
| `batchSize` | `number` | `50` | Events queued before an automatic flush |
| `flushIntervalMs` | `number` | `30000` | Milliseconds between periodic flushes |
| `maxRetries` | `number` | `3` | Max retry attempts on 429/503 responses |
| `environment` | `string` | — | Deployment environment (e.g. `'production'`) |
| `release` | `string` | — | Application version (e.g. `'1.2.3'`) |

## Error Payload Fields

Each error event includes the following fields in its payload:

| Field | Type | Description |
|---|---|---|
| `source` | `'server'` | Always `'server'` for this SDK |
| `message` | `string` | Error message (max 500 chars) |
| `stack` | `string\|null` | Stack trace (max 2048 chars) |
| `filename` | `string` | Source file from stack trace |
| `lineno` | `number` | Line number from stack trace |
| `error_class` | `string` | Error constructor name (e.g. `'TypeError'`) |
| `runtime` | `string` | Node.js version (e.g. `'node-20.11.0'`) |
| `endpoint` | `string` | HTTP method + path (e.g. `'POST /api/users'`) |
| `http_status` | `number\|null` | HTTP response status code |
| `severity` | `string` | `'fatal'`, `'error'`, or `'warning'` |
| `request_id` | `string\|null` | Correlation ID for distributed tracing |
| `url` | `string` | Same as endpoint (for dashboard byPage queries) |

## Graceful Shutdown

The SDK automatically attempts to flush remaining events on process exit signals (`SIGTERM`, `SIGINT`, `beforeExit`). For explicit control:

```ts
// In your shutdown handler
process.on('SIGTERM', async () => {
  await tracker.close();
  process.exit(0);
});
```

`close()` clears the flush timer and sends any queued events.

## Retry Behaviour

- **429 (Too Many Requests)** and **503 (Service Unavailable)**: retried with exponential backoff (1s, 2s, 4s, ...) up to `maxRetries` attempts.
- **Other 4xx errors**: not retried (indicates a client-side issue like invalid API key).
- **Network errors**: retried with the same backoff schedule.
- All capture and flush operations are non-blocking and will never throw or crash your application.

## License

MIT
