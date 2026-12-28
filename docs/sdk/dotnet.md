# .NET

Run this in the folder with your `.csproj`:

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh -s -- dotnet
```

It puts the package in `packages/` and names that folder in `nuget.config`. Commit both, so that others can build too.

```csharp
using TheorosSdk;

var tracker = new Theoros(new TheorosConfig
{
    ApiKey = "YOUR_PROJECT_KEY",
    Endpoint = "https://stats.example.com",
});
tracker.SetupGlobalHandlers();
```

Call `await tracker.CloseAsync()` when the application stops, to send what is left.

## ASP.NET Core

```csharp
using TheorosSdk.Middleware;

var app = builder.Build();
app.UseTheoros(tracker); // before the other middleware
```

It records the exception with the method and path, and throws it again for your own handler. This part needs .NET 8 or newer. The rest works from .NET Standard 2.0, and there uses `System.Text.Json`.

## Report something yourself

```csharp
tracker.CaptureException(ex, new ErrorContext { Endpoint = "POST /orders", HttpStatus = 500 });
tracker.CaptureMessage("Cache is almost full", "warning");
await tracker.FlushAsync(); // send now
```

These calls never throw.

## Options

| Option | Default | |
|---|---|---|
| `ApiKey`, `Endpoint` | | Required |
| `BatchSize` | `50` | Events for each batch |
| `FlushIntervalMs` | `30000` | Milliseconds between batches |
| `MaxRetries` | `3` | Attempts after a 429 or 503 |
| `Environment`, `Release` | | Labels |
