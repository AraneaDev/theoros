# Event API

Send events from any language with one request. There are ready-made [SDKs](../sdk/servers.md) for Node.js, PHP, Python and .NET.

## Endpoint

```
POST /api/v1/events
```

## Authentication

Put the project key in the `X-API-Key` header. It is the key from the script tag.

```bash
curl -X POST https://stats.example.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_PROJECT_KEY" \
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
        "timestamp": "2027-02-28T12:00:00Z"
      }
    ]
  }'
```

## Request

The request body must be a JSON object with an `events` array. Each event in the array accepts the following fields:

| Field | Type | Required | Description |
|---|---|---|---|
| `type` | string | No | The event type (e.g., `pageview`, `click`, `custom`). Defaults to `custom` if omitted. Max 50 characters. |
| `payload` | object | No | Arbitrary key-value metadata attached to the event (e.g., URL, referrer, plan type, transaction ID). Max 10KB. |
| `timestamp` | string | No | ISO 8601 timestamp. Must be within +/-1 year of the current time. Defaults to the current server time if omitted. |
| `session_id` | string | No | A session identifier (alphanumeric, hyphens, underscores; max 128 chars). Defaults to `server` if omitted. |
| `visitor_id` | string | No | A persistent visitor identifier for new/returning visitor analytics (alphanumeric, hyphens, underscores; max 64 chars). |
| `user_agent` | string | No | The User-Agent string of the end user's browser or client. Stored in the event payload. Max 500 characters. |
| `user_ip` | string | No | The end user's IP address. Used to find the country and not stored. |

## Several events at once

A request can hold up to 500 events. With more, all of it is refused with a 400.

## Answer

Successful responses include the number of accepted events and any per-event validation errors:

```json
{
  "success": true,
  "count": 2,
  "errors": ["events[3]: payload exceeds 10KB limit"]
}
```

Valid events are accepted even when other events in the same batch fail validation.

## Status codes

| Status | Meaning |
|---|---|
| `200 OK` | Events were accepted and queued for processing. |
| `400 Bad Request` | Invalid payload (batch too large, events not an array, or malformed JSON). |
| `401 Unauthorized` | Missing API key. |
| `403 Forbidden` | Invalid API key, or a demo project (demo projects cannot ingest events). |
| `429 Too Many Requests` | Rate limited (100 requests per minute per API key). |
| `503 Service Unavailable` | Ingest buffer is full (backpressure). Retry after the duration indicated in the `Retry-After` header. |

## Sending server errors

Send an event with `type: "error"` and `payload.source: "server"`. The dashboard shows it under **Server**.

```bash
curl -X POST https://stats.example.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_PROJECT_KEY" \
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

### Fields of a server error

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

> [!WARNING]
> This address does not recognise bots. Leave their events out before sending.
