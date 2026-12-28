---
title: Server SDKs
description: Capture backend errors from PHP, Node.js, Python, and .NET applications with automatic batching, retry, and framework middleware.
---

# Server SDKs

Usage Tracker provides official server SDKs for capturing backend errors and sending them to the same dashboard where your client-side analytics live. When an error occurs, you see it in context — the affected user session, the pages they visited, and what they were doing. No more asking users to reproduce problems or piecing together logs from multiple systems.

## How they work

All four SDKs follow the same design:

1. **Initialize** with your project API key and Usage Tracker endpoint.
2. **Register global error handlers** to automatically capture uncaught exceptions.
3. **Use framework middleware** (Express, Fastify, Flask, Django, FastAPI, ASP.NET Core) for automatic error capture with HTTP context.
4. **Call `captureException()` manually** when you catch and handle errors yourself.

Events are queued locally and sent in batches to minimize overhead. Failed requests are retried with exponential backoff. Graceful shutdown ensures no events are lost when your application stops.

## Available SDKs

<FeatureGrid>
  <FeatureCard icon="code" iconColor="purple" title="PHP SDK">
    PHP 8.1+. Global error, exception, and shutdown handlers. Auto-detects HTTP method/URI from <code>$_SERVER</code>. Zero dependencies.
  </FeatureCard>
  <FeatureCard icon="code" iconColor="green" title="Node.js SDK">
    Node.js 18+. Express middleware and Fastify plugin. Uses native <code>fetch</code>. Zero dependencies.
  </FeatureCard>
  <FeatureCard icon="code" iconColor="blue" title="Python SDK">
    Python 3.8+. WSGI and ASGI middleware for Flask, Django, FastAPI, and Starlette. Uses only the standard library. Zero dependencies.
  </FeatureCard>
  <FeatureCard icon="code" iconColor="orange" title=".NET SDK">
    Targets <code>netstandard2.0</code> (.NET Core 2+, .NET 5+, .NET Framework 4.6.1+). ASP.NET Core middleware. Zero dependencies.
  </FeatureCard>
</FeatureGrid>

| SDK | Language | Min. Version | Middleware | Docs |
|---|---|---|---|---|
| **PHP** | PHP | 8.1+ | Global handlers | [PHP SDK](/en/manual/sdk-php) |
| **Node.js** | JavaScript | Node.js 18+ | Express, Fastify | [Node.js SDK](/en/manual/sdk-node) |
| **Python** | Python | 3.8+ | WSGI, ASGI | [Python SDK](/en/manual/sdk-python) |
| **.NET** | C# | netstandard2.0 | ASP.NET Core | [.NET SDK](/en/manual/sdk-dotnet) |

## Common features

All SDKs share these capabilities:

- **Automatic batching** — Events are queued and flushed after 50 events or every 30 seconds (configurable).
- **Retry with backoff** — Exponential backoff (1s, 2s, 4s) on HTTP 429 and 503 responses.
- **Deduplication** — Identical error messages within a 5-second window are sent only once.
- **Runtime detection** — The SDK version and runtime (e.g. `php-8.2`, `node-20.11.0`, `python-3.12.1`, `dotnet-.NET 8.0.1`) are reported automatically.
- **Non-blocking** — Error capture methods never throw or block your application.
- **Graceful shutdown** — Remaining events are flushed when your application exits.
- **Zero dependencies** — Every SDK uses only built-in language features.
- **Environment & release tags** — Optionally tag events with environment and release version for filtering in the dashboard.

## Build your own

If your backend uses a language not covered by the official SDKs, you can send events directly via the [Server-Side Event API](/en/manual/server-side-api). The API accepts JSON payloads with API key authentication and supports batching up to 500 events per request. All you need is an HTTP client — the payload format is straightforward:

```bash
curl -X POST https://your-domain.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR-PROJECT-API-KEY" \
  -d '{
    "events": [{
      "type": "error",
      "payload": {
        "message": "NullPointerException in UserService",
        "stack": "...",
        "source": "server",
        "error_class": "NullPointerException",
        "severity": "error",
        "endpoint": "POST /api/users",
        "http_status": 500,
        "runtime": "java-21"
      }
    }]
  }'
```

See the [Server-Side Event API](/en/manual/server-side-api) documentation for the full payload specification, field reference, and error event requirements.
