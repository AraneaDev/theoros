# Usage Tracker .NET SDK

.NET server-side error tracking SDK for [Usage Tracker](https://github.com/your-org/usage-tracker). Captures exceptions from your .NET backend and sends them to the Usage Tracker API alongside your client-side analytics.

**Zero external dependencies.** Targets `netstandard2.0` for broad compatibility (.NET Core 2+, .NET 5+, .NET Framework 4.6.1+).

## Installation

Copy the `sdk/dotnet/` directory into your project and add a project reference, or install via NuGet if you host a private package:

```bash
dotnet add package UsageTrackerSdk
```

## Quick Start

```csharp
using UsageTrackerSdk;

var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "your-project-api-key",
    Endpoint = "https://analytics.example.com/api/v1/events",
});

// Capture an exception
try
{
    RiskyOperation();
}
catch (Exception ex)
{
    tracker.CaptureException(ex, new ErrorContext
    {
        Endpoint = "POST /api/users",
        HttpStatus = 500,
    });
}

// Capture a plain message
tracker.CaptureMessage("Disk usage above 90%", "warning");
```

## ASP.NET Core Middleware

```csharp
using UsageTrackerSdk;
using UsageTrackerSdk.Middleware;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "your-api-key",
    Endpoint = "https://analytics.example.com/api/v1/events",
});

// Add early in the pipeline to catch all errors
app.UseUsageTracker(tracker);

app.MapGet("/", () => "Hello World");
app.Run();
```

The middleware captures the exception with context derived from the request (method, path, status code, request ID) and re-throws so your own error handler still runs.

## Manual Capture

```csharp
// Capture an Exception with full context
tracker.CaptureException(error, new ErrorContext
{
    Endpoint = "POST /api/checkout",
    HttpStatus = 502,
    Severity = "fatal",
    RequestId = "abc-123",
});

// Capture a warning message
tracker.CaptureMessage("Cache miss rate exceeded threshold", "warning", new ErrorContext
{
    Endpoint = "GET /api/products",
});
```

## Global Error Handlers

Catch unhandled errors at the application level:

```csharp
tracker.SetupGlobalHandlers();
```

This installs handlers for `AppDomain.CurrentDomain.UnhandledException` (captured with `severity: "fatal"`) and `TaskScheduler.UnobservedTaskException`.

## Configuration Reference

| Option | Type | Default | Description |
|---|---|---|---|
| `ApiKey` | `string` | *required* | Your project's API key |
| `Endpoint` | `string` | *required* | Full URL of the ingest endpoint |
| `BatchSize` | `int` | `50` | Events queued before an automatic flush |
| `FlushIntervalMs` | `int` | `30000` | Milliseconds between periodic flushes |
| `MaxRetries` | `int` | `3` | Max retry attempts on 429/503 responses |
| `Environment` | `string` | — | Deployment environment (e.g. `"production"`) |
| `Release` | `string` | — | Application version (e.g. `"1.2.3"`) |

## Error Payload Fields

Each error event includes the following fields in its payload:

| Field | Type | Description |
|---|---|---|
| `source` | `"server"` | Always `"server"` for this SDK |
| `message` | `string` | Error message (max 500 chars) |
| `stack` | `string\|null` | Stack trace (max 2048 chars) |
| `filename` | `string` | Source file from stack trace |
| `lineno` | `int` | Line number from stack trace |
| `error_class` | `string` | Exception type name (e.g. `"NullReferenceException"`) |
| `runtime` | `string` | .NET version (e.g. `"dotnet-.NET 8.0.1"`) |
| `endpoint` | `string` | HTTP method + path (e.g. `"POST /api/users"`) |
| `http_status` | `int\|null` | HTTP response status code |
| `severity` | `string` | `"fatal"`, `"error"`, or `"warning"` |
| `request_id` | `string\|null` | Correlation ID for distributed tracing |
| `url` | `string` | Same as endpoint (for dashboard byPage queries) |

## Graceful Shutdown

For explicit control over shutdown:

```csharp
await tracker.CloseAsync();
```

`CloseAsync()` stops the flush timer and sends any queued events.

## Retry Behaviour

- **429 (Too Many Requests)** and **503 (Service Unavailable)**: retried with exponential backoff (1s, 2s, 4s, ...) up to `MaxRetries` attempts.
- **Other 4xx errors**: not retried (indicates a client-side issue like invalid API key).
- **Network errors**: retried with the same backoff schedule.
- All capture and flush operations are non-blocking and will never throw or crash your application.

## License

MIT
