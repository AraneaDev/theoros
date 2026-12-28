---
title: Server-Side Event API
description: Ingest events from backend services using the Server-Side Event API, with API key authentication and batch support for up to 500 events per request.
---

# Server-Side Event API

While the browser SDK handles client-side event collection, the Server-Side Event API lets you ingest events from your backend services. This is useful for tracking server-rendered pages, backend workflows, webhook callbacks, mobile app events relayed through your server, or any scenario where browser-based tracking isn't an option.

## Endpoint

```
POST /api/v1/events
```

## Authentication

Server-side event ingestion uses **API key authentication** via the `X-API-Key` header. Use the same project API key that the browser SDK uses. JWT tokens are not accepted on this endpoint.

```bash
curl -X POST https://your-domain.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR-PROJECT-API-KEY" \
  -d '{
    "events": [
      {
        "type": "pageview",
        "payload": { "url": "/pricing", "referrer": "https://google.com" },
        "session_id": "abc-123",
        "visitor_id": "visitor-456",
        "user_agent": "Mozilla/5.0 ..."
      },
      {
        "type": "custom",
        "payload": { "action": "signup", "plan": "enterprise" },
        "timestamp": "2026-02-28T12:00:00Z"
      }
    ]
  }'
```

## Request format

The request body must be a JSON object with an `events` array. Each event in the array accepts the following fields:

| Field | Type | Required | Description |
|---|---|---|---|
| `type` | string | No | The event type (e.g., `pageview`, `click`, `custom`). Defaults to `custom` if omitted. Max 50 characters. |
| `payload` | object | No | Arbitrary key-value metadata attached to the event (e.g., URL, referrer, plan type, transaction ID). Max 10KB. |
| `timestamp` | string | No | ISO 8601 timestamp. Must be within +/-1 year of the current time. Defaults to the current server time if omitted. |
| `session_id` | string | No | A session identifier (alphanumeric, hyphens, underscores; max 128 chars). Defaults to `server` if omitted. |
| `visitor_id` | string | No | A persistent visitor identifier for new/returning visitor analytics (alphanumeric, hyphens, underscores; max 64 chars). |
| `user_agent` | string | No | The User-Agent string of the end user's browser or client. Stored in the event payload. Max 500 characters. |
| `user_ip` | string | No | The end user's IP address. Used transiently for GeoIP country detection and then immediately discarded. It is never stored. |

## Batch support

A single request can contain up to **500 events** in the `events` array. For high-volume ingestion, batching your events reduces HTTP overhead. Requests with more than 500 events are rejected with a `400 Bad Request` response. Empty arrays return a success response with `count: 0`.

## Response format

Successful responses include the number of accepted events and any per-event validation errors:

```json
{
  "success": true,
  "count": 2,
  "errors": ["events[3]: payload exceeds 10KB limit"]
}
```

Valid events are accepted even when other events in the same batch fail validation.

## Response codes

| Status | Meaning |
|---|---|
| `200 OK` | Events were accepted and queued for processing. |
| `400 Bad Request` | Invalid payload (batch too large, events not an array, or malformed JSON). |
| `401 Unauthorized` | Missing API key. |
| `403 Forbidden` | Invalid API key, or a demo project (demo projects cannot ingest events). |
| `429 Too Many Requests` | Rate limited (100 requests per minute per API key). |
| `503 Service Unavailable` | Ingest buffer is full (backpressure). Retry after the duration indicated in the `Retry-After` header. |

## Sending server errors

To track backend errors, send events with `type: "error"` and `payload.source: "server"`. The dashboard will show these separately from client-side JavaScript errors.

```bash
curl -X POST https://your-domain.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR-PROJECT-API-KEY" \
  -d '{
    "events": [
      {
        "type": "error",
        "payload": {
          "source": "server",
          "message": "Connection refused",
          "stack": "PDOException: Connection refused\n  at /app/db.php:85",
          "filename": "/app/db.php",
          "lineno": 85,
          "error_class": "PDOException",
          "runtime": "php-8.2",
          "endpoint": "POST /api/users",
          "http_status": 500,
          "severity": "error",
          "request_id": "req-abc123",
          "url": "POST /api/users"
        },
        "session_id": "server-session-1"
      }
    ]
  }'
```

### Server error payload fields

| Field | Type | Description |
|---|---|---|
| `source` | `"server"` | **Required.** This is what distinguishes a server error from a client error. |
| `message` | string | Error message (max 500 chars). |
| `stack` | string\|null | Stack trace (max 2048 chars). |
| `filename` | string | Source file from the stack trace. |
| `lineno` | number | Line number from the stack trace. |
| `error_class` | string | Exception class name (e.g. `PDOException`, `TypeError`). |
| `runtime` | string | Runtime identifier (e.g. `php-8.2`, `node-20.11.0`, `python-3.12.1`). |
| `endpoint` | string | HTTP method and path (e.g. `POST /api/users`). |
| `http_status` | number\|null | HTTP response status code. |
| `severity` | string | `fatal`, `error`, or `warning`. |
| `request_id` | string\|null | Correlation ID for distributed tracing. |
| `url` | string | Same as `endpoint` (enables "Errors by Page" grouping). |

For easier integration, the official [server SDKs](/en/manual/server-sdks) (PHP, Node.js, Python, .NET) handle payload construction, batching, retry, and graceful shutdown for you.

<HighlightBox type="warning" title="No bot filtering">
Unlike the browser SDK, the Server-Side Event API does not perform bot filtering. Since requests come from your server, all events are accepted as-is. If you need to exclude bot traffic, filter it in your backend before sending events to this endpoint.
</HighlightBox>
