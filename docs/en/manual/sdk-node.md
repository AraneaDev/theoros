---
title: Node.js SDK
description: Capture backend errors from Node.js applications with Express/Fastify middleware, automatic batching, and retry.
---

# Node.js SDK

::: tip Download
[Download usage-tracker-node.zip](/downloads/usage-tracker-node.zip)
:::

The Node.js SDK captures errors from Node.js 18+ applications and sends them to Usage Tracker. It has zero dependencies and ships with middleware for Express and Fastify.

## Installation

Copy the `sdk/node/` directory from the Usage Tracker repository into your project, or install via npm if you host a private package:

```bash
npm install @usage-tracker/node
```

## Quick start

```js
import { UsageTracker } from '@usage-tracker/node';

const tracker = new UsageTracker({
  apiKey: 'YOUR-PROJECT-API-KEY',
  endpoint: 'https://your-domain.com',
});

// Capture uncaught exceptions and unhandled rejections
tracker.setupUncaughtExceptionHandler();
tracker.setupUnhandledRejectionHandler();

// Graceful shutdown
process.on('SIGTERM', async () => {
  await tracker.close();
  process.exit(0);
});
```

## Express middleware

```js
import express from 'express';

const app = express();

// ... your routes ...

// Add error handler AFTER all routes
app.use(tracker.expressErrorHandler());

app.listen(3000);
```

The middleware captures the error along with the request's method and path as context, then calls `next(err)` so your own error handler still runs.

## Fastify plugin

```js
import Fastify from 'fastify';

const fastify = Fastify();

// Register the plugin
fastify.register(tracker.fastifyPlugin());

fastify.listen({ port: 3000 });
```

The plugin registers an `onError` hook that captures errors with request context.

## Manual capture

```js
try {
  await processOrder(orderId);
} catch (err) {
  tracker.captureException(err, {
    endpoint: 'POST /api/orders',
    httpStatus: 500,
    requestId: req.headers['x-request-id'],
  });
  throw err;
}

// Capture a warning message
tracker.captureMessage('Cache miss rate above threshold', 'warning', {
  endpoint: 'GET /api/products',
});

// Force flush
await tracker.flush();
```

## Configuration

```js
const tracker = new UsageTracker({
  apiKey: 'YOUR-API-KEY',             // Required
  endpoint: 'https://...',             // Required
  batchSize: 50,                       // Flush after N events (default: 50)
  flushIntervalMs: 30000,             // Flush interval in ms (default: 30000)
  maxRetries: 3,                       // Max retries on 429/503 (default: 3)
  environment: 'production',           // Optional environment tag
  release: 'v2.1.0',                  // Optional release tag
});
```

## Event fields

Each event sent by the Node.js SDK includes the following fields:

| Field | Type | Description |
|---|---|---|
| `type` | string | The event type, e.g. `error` or `message`. |
| `session_id` | string | A unique identifier for the current session. Generated automatically per SDK instance. |
| `message` | string | The error message or custom message text. |
| `severity` | string | Severity level: `error`, `warning`, or `info`. |
| `stack` | string | Stack trace (for error events). |
| `errorClass` | string | The error constructor name, e.g. `TypeError`, `RangeError`. |
| `httpStatus` | number | HTTP status code, if applicable (e.g., from middleware-captured errors). |
| `source` | string | Set to `server` for all Node.js SDK events. |
| `runtime` | string | Auto-detected Node.js runtime identifier, e.g. `node-20.11.0`. |
| `environment` | string | The environment tag from configuration, if set. |
| `release` | string | The release tag from configuration, if set. |
| `context` | object | Additional context passed to `captureException` or `captureMessage`. |

## Behaviour

- **Batching**: Events are queued and sent in batches. By default, the SDK flushes after 50 events or every 30 seconds, whichever comes first.
- **Retry**: Uses exponential backoff (1s, 2s, 4s) on HTTP 429 and 503 responses. Other 4xx errors are not retried.
- **Non-blocking**: `captureException()` and `captureMessage()` never throw.
- **Graceful shutdown**: Call `await tracker.close()` to flush any remaining events and stop the timer.
- **Runtime detection**: The Node.js version is auto-detected (e.g., `node-20.11.0`).
- **Deduplication**: Identical error messages within a 5-second window are sent only once.
- **Zero dependencies**: Uses native `fetch` (Node.js 18+).
