---
title: .NET SDK
description: Capture backend errors from .NET applications with ASP.NET Core middleware, automatic batching, and retry.
---

# .NET SDK

::: tip Download
[Download usage-tracker-dotnet.zip](/downloads/usage-tracker-dotnet.zip)
:::

The .NET SDK captures errors from .NET applications and sends them to Usage Tracker. It targets `netstandard2.0` for broad compatibility (.NET Core 2+, .NET 5+, .NET Framework 4.6.1+) and has zero external dependencies.

## Installation

Copy the `sdk/dotnet/` directory from the Usage Tracker repository into your project and add a project reference, or install via NuGet if you host a private package:

```bash
dotnet add package UsageTrackerSdk
```

## Quick start

```csharp
using UsageTrackerSdk;

var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "YOUR-PROJECT-API-KEY",
    Endpoint = "https://your-domain.com",
});

// Catch unhandled exceptions and unobserved task exceptions
tracker.SetupGlobalHandlers();

// Graceful shutdown on application exit
AppDomain.CurrentDomain.ProcessExit += async (s, e) =>
{
    await tracker.CloseAsync();
};
```

## ASP.NET Core middleware

```csharp
using UsageTrackerSdk;
using UsageTrackerSdk.Middleware;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "YOUR-API-KEY",
    Endpoint = "https://your-domain.com",
});

// Add early in the pipeline to catch all errors
app.UseUsageTracker(tracker);

app.MapGet("/", () => "Hello World");
app.Run();
```

The middleware captures the exception along with the request's method and path as context, then re-throws so your own error handler still runs.

## Manual capture

```csharp
try
{
    await ProcessOrder(orderId);
}
catch (Exception ex)
{
    tracker.CaptureException(ex, new ErrorContext
    {
        Endpoint = "POST /api/orders",
        HttpStatus = 500,
        RequestId = Request.Headers["X-Request-Id"],
    });
    throw;
}

// Capture a warning message
tracker.CaptureMessage("Cache miss rate above threshold", "warning", new ErrorContext
{
    Endpoint = "GET /api/products",
});

// Force flush
await tracker.FlushAsync();
```

## Global error handlers

```csharp
tracker.SetupGlobalHandlers();
```

This installs handlers for:
- `AppDomain.CurrentDomain.UnhandledException` — captured with `severity: "fatal"`
- `TaskScheduler.UnobservedTaskException` — captured with `severity: "error"`

## Configuration

```csharp
var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "YOUR-API-KEY",             // Required
    Endpoint = "https://...",             // Required
    BatchSize = 50,                       // Flush after N events (default: 50)
    FlushIntervalMs = 30000,             // Flush interval in ms (default: 30000)
    MaxRetries = 3,                       // Max retries on 429/503 (default: 3)
    Environment = "production",           // Optional environment tag
    Release = "v2.1.0",                  // Optional release tag
});
```

## Event fields

Each event sent by the .NET SDK includes the following fields:

| Field | Type | Description |
|---|---|---|
| `type` | string | The event type, e.g. `error` or `message`. |
| `session_id` | string | A unique identifier for the current session. Generated automatically per SDK instance. |
| `message` | string | The error message or custom message text. |
| `severity` | string | Severity level: `error`, `warning`, or `fatal`. |
| `stack` | string | Stack trace (for error events). |
| `errorClass` | string | The exception type name, e.g. `NullReferenceException`, `InvalidOperationException`. |
| `httpStatus` | number | HTTP status code, if applicable (e.g., from middleware-captured errors). |
| `source` | string | Set to `server` for all .NET SDK events. |
| `runtime` | string | Auto-detected .NET runtime identifier, e.g. `dotnet-.NET 8.0.1`. |
| `environment` | string | The environment tag from configuration, if set. |
| `release` | string | The release tag from configuration, if set. |
| `context` | object | Additional context passed to `CaptureException` or `CaptureMessage`. |

## Behaviour

- **Batching**: Events are queued and sent in batches. By default, the SDK flushes after 50 events or every 30 seconds, whichever comes first.
- **Retry**: Uses exponential backoff (1s, 2s, 4s) on HTTP 429 and 503 responses. Other 4xx errors are not retried.
- **Non-blocking**: `CaptureException()` and `CaptureMessage()` never throw.
- **Graceful shutdown**: Call `await tracker.CloseAsync()` to flush any remaining events and stop the timer.
- **Runtime detection**: The .NET version is auto-detected (e.g., `dotnet-.NET 8.0.1`).
- **Deduplication**: Identical error messages within a 5-second window are sent only once.
- **Zero dependencies**: Targets `netstandard2.0` using only built-in BCL types.
