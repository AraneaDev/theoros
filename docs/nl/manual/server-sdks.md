---
title: Server SDK's
description: Vang backend-fouten op vanuit PHP, Node.js, Python en .NET applicaties met automatische batching, retry en framework-middleware.
---

# Server SDK's

Usage Tracker biedt officiele server-SDK's voor het opvangen van backend-fouten en het versturen ervan naar hetzelfde dashboard waar je client-side analytics staan. Wanneer er een fout optreedt, zie je die in context — de getroffen gebruikerssessie, de pagina's die ze bezochten en wat ze aan het doen waren. Geen gebruikers meer vragen om problemen te reproduceren of logs uit meerdere systemen bij elkaar zoeken.

## Hoe ze werken

Alle vier de SDK's volgen hetzelfde ontwerp:

1. **Initialiseer** met je project-API-key en Usage Tracker-endpoint.
2. **Registreer globale error handlers** om automatisch uncaught exceptions op te vangen.
3. **Gebruik framework-middleware** (Express, Fastify, Flask, Django, FastAPI, ASP.NET Core) voor automatische foutopvang met HTTP-context.
4. **Roep `captureException()` handmatig aan** wanneer je fouten zelf opvangt en afhandelt.

Events worden lokaal in de wachtrij geplaatst en in batches verstuurd om overhead te minimaliseren. Mislukte verzoeken worden opnieuw geprobeerd met exponential backoff. Graceful shutdown zorgt ervoor dat er geen events verloren gaan wanneer je applicatie stopt.

## Beschikbare SDK's

<FeatureGrid>
  <FeatureCard icon="code" iconColor="purple" title="PHP SDK">
    PHP 8.1+. Globale error-, exception- en shutdown-handlers. Detecteert automatisch HTTP-methode/URI uit <code>$_SERVER</code>. Geen dependencies.
  </FeatureCard>
  <FeatureCard icon="code" iconColor="green" title="Node.js SDK">
    Node.js 18+. Express-middleware en Fastify-plugin. Gebruikt native <code>fetch</code>. Geen dependencies.
  </FeatureCard>
  <FeatureCard icon="code" iconColor="blue" title="Python SDK">
    Python 3.8+. WSGI- en ASGI-middleware voor Flask, Django, FastAPI en Starlette. Gebruikt alleen de standaardbibliotheek. Geen dependencies.
  </FeatureCard>
  <FeatureCard icon="code" iconColor="orange" title=".NET SDK">
    Target <code>netstandard2.0</code> (.NET Core 2+, .NET 5+, .NET Framework 4.6.1+). ASP.NET Core-middleware. Geen dependencies.
  </FeatureCard>
</FeatureGrid>

| SDK | Taal | Min. versie | Middleware | Documentatie |
|---|---|---|---|---|
| **PHP** | PHP | 8.1+ | Globale handlers | [PHP SDK](/nl/manual/sdk-php) |
| **Node.js** | JavaScript | Node.js 18+ | Express, Fastify | [Node.js SDK](/nl/manual/sdk-node) |
| **Python** | Python | 3.8+ | WSGI, ASGI | [Python SDK](/nl/manual/sdk-python) |
| **.NET** | C# | netstandard2.0 | ASP.NET Core | [.NET SDK](/nl/manual/sdk-dotnet) |

## Gedeelde functionaliteit

Alle SDK's delen deze mogelijkheden:

- **Automatische batching** — Events worden in de wachtrij geplaatst en geflusht na 50 events of elke 30 seconden (configureerbaar).
- **Retry met backoff** — Exponential backoff (1s, 2s, 4s) bij HTTP 429- en 503-responses.
- **Deduplicatie** — Identieke foutmeldingen binnen een venster van 5 seconden worden slechts eenmaal verstuurd.
- **Runtime-detectie** — De SDK-versie en runtime (bijv. `php-8.2`, `node-20.11.0`, `python-3.12.1`, `dotnet-.NET 8.0.1`) worden automatisch gerapporteerd.
- **Non-blocking** — Foutopvang-methoden gooien nooit exceptions en blokkeren je applicatie niet.
- **Graceful shutdown** — Resterende events worden geflusht wanneer je applicatie stopt.
- **Geen dependencies** — Elke SDK gebruikt alleen ingebouwde taalfuncties.
- **Environment- & release-tags** — Tag events optioneel met environment en releaseversie voor filtering in het dashboard.

## Zelf bouwen

Als je backend een taal gebruikt die niet door de officiele SDK's wordt gedekt, kun je events rechtstreeks versturen via de [Server-Side Event API](/nl/manual/server-side-api). De API accepteert JSON-payloads met API-key-authenticatie en ondersteunt batching tot 500 events per request. Je hebt alleen een HTTP-client nodig — het payloadformaat is eenvoudig:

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

Zie de documentatie van de [Server-Side Event API](/nl/manual/server-side-api) voor de volledige payloadspecificatie, veldreferentie en vereisten voor error-events.
