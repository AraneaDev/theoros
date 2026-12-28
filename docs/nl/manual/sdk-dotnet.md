---
title: .NET SDK
description: Vang backend-fouten op vanuit .NET-applicaties met ASP.NET Core middleware, automatische batching en retry.
---

# .NET SDK

::: tip Download
[Download usage-tracker-dotnet.zip](/downloads/usage-tracker-dotnet.zip)
:::

De .NET SDK vangt fouten op in .NET-applicaties en stuurt ze naar Usage Tracker. De SDK richt zich op `netstandard2.0` voor brede compatibiliteit (.NET Core 2+, .NET 5+, .NET Framework 4.6.1+) en heeft geen externe afhankelijkheden.

## Installatie

Kopieer de `sdk/dotnet/` map uit de Usage Tracker repository naar je project en voeg een projectreferentie toe, of installeer via NuGet als je een privaat pakket host:

```bash
dotnet add package UsageTrackerSdk
```

## Snel starten

```csharp
using UsageTrackerSdk;

var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "JOUW-PROJECT-API-KEY",
    Endpoint = "https://jouw-domein.com",
});

// Vang onafgevangen exceptions en ongeobserveerde task-exceptions op
tracker.SetupGlobalHandlers();

// Graceful shutdown bij afsluiten applicatie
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
    ApiKey = "JOUW-API-KEY",
    Endpoint = "https://jouw-domein.com",
});

// Voeg vroeg toe in de pipeline om alle fouten op te vangen
app.UseUsageTracker(tracker);

app.MapGet("/", () => "Hello World");
app.Run();
```

De middleware vangt de exception op met de request-methode en het pad als context, en gooit de exception opnieuw zodat je eigen error handler nog steeds werkt.

## Handmatig vastleggen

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

// Vang een waarschuwingsbericht
tracker.CaptureMessage("Cache miss rate boven drempel", "warning", new ErrorContext
{
    Endpoint = "GET /api/products",
});

// Forceer flush
await tracker.FlushAsync();
```

## Globale error handlers

```csharp
tracker.SetupGlobalHandlers();
```

Dit installeert handlers voor:
- `AppDomain.CurrentDomain.UnhandledException` — vastgelegd met `severity: "fatal"`
- `TaskScheduler.UnobservedTaskException` — vastgelegd met `severity: "error"`

## Configuratie

```csharp
var tracker = new UsageTracker(new UsageTrackerConfig
{
    ApiKey = "JOUW-API-KEY",             // Verplicht
    Endpoint = "https://...",             // Verplicht
    BatchSize = 50,                       // Flush na N events (standaard: 50)
    FlushIntervalMs = 30000,             // Flush-interval in ms (standaard: 30000)
    MaxRetries = 3,                       // Max retries bij 429/503 (standaard: 3)
    Environment = "production",           // Optioneel
    Release = "v2.1.0",                  // Optioneel
});
```

## Eventvelden

Elk event dat door de .NET SDK wordt verstuurd bevat de volgende velden:

| Veld | Type | Beschrijving |
|---|---|---|
| `type` | string | Het eventtype, bijv. `error` of `message`. |
| `session_id` | string | Een unieke identifier voor de huidige sessie. Wordt automatisch gegenereerd per SDK-instantie. |
| `message` | string | De foutmelding of aangepaste berichttekst. |
| `severity` | string | Ernst-niveau: `error`, `warning` of `fatal`. |
| `stack` | string | Stack trace (voor error events). |
| `errorClass` | string | De exception-typenaam, bijv. `NullReferenceException`, `InvalidOperationException`. |
| `httpStatus` | number | HTTP-statuscode, indien van toepassing (bijv. bij middleware-opgevangen fouten). |
| `source` | string | Ingesteld op `server` voor alle .NET SDK events. |
| `runtime` | string | Automatisch gedetecteerde .NET runtime-identifier, bijv. `dotnet-.NET 8.0.1`. |
| `environment` | string | De environment-tag uit de configuratie, indien ingesteld. |
| `release` | string | De release-tag uit de configuratie, indien ingesteld. |
| `context` | object | Aanvullende context meegegeven aan `CaptureException` of `CaptureMessage`. |

## Gedrag

- **Batching**: Events worden gebufferd en in batches verstuurd (standaard 50 events of elke 30 seconden).
- **Retry**: Bij HTTP 429 en 503 responses wordt exponential backoff toegepast (1s, 2s, 4s). Bij andere 4xx fouten wordt niet opnieuw geprobeerd.
- **Non-blocking**: `CaptureException()` en `CaptureMessage()` gooien nooit exceptions.
- **Graceful shutdown**: Roep `await tracker.CloseAsync()` aan om resterende events te flushen en de timer te stoppen.
- **Runtime-detectie**: de .NET-versie wordt automatisch gedetecteerd (bijv. `dotnet-.NET 8.0.1`).
- **Deduplicatie**: Identieke foutmeldingen binnen een venster van 5 seconden worden slechts eenmaal verstuurd.
- **Geen afhankelijkheden**: richt zich op `netstandard2.0` met alleen ingebouwde BCL-types.
