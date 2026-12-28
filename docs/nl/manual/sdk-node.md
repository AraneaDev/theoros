---
title: Node.js SDK
description: Vang backend-fouten op vanuit Node.js-applicaties met Express/Fastify middleware, automatische batching en retry.
---

# Node.js SDK

::: tip Download
[Download usage-tracker-node.zip](/downloads/usage-tracker-node.zip)
:::

De Node.js SDK vangt fouten op in Node.js 18+ applicaties en stuurt ze naar Usage Tracker. De SDK heeft geen externe afhankelijkheden en wordt geleverd met middleware voor Express en Fastify.

## Installatie

Kopieer de `sdk/node/` map uit de Usage Tracker repository naar je project, of installeer via npm als je een privaat pakket host:

```bash
npm install @usage-tracker/node
```

## Snel starten

```js
import { UsageTracker } from '@usage-tracker/node';

const tracker = new UsageTracker({
  apiKey: 'JOUW-PROJECT-API-KEY',
  endpoint: 'https://jouw-domein.com',
});

// Vang onafgevangen exceptions en afwijzingen op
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

// ... je routes ...

// Voeg error handler toe NA alle routes
app.use(tracker.expressErrorHandler());
```

De middleware vangt de fout op met de request-methode en het pad als context, en roept vervolgens `next(err)` aan zodat je eigen error handler nog steeds werkt.

## Fastify plugin

```js
import Fastify from 'fastify';

const fastify = Fastify();
fastify.register(tracker.fastifyPlugin());
```

De plugin registreert een `onError` hook die fouten vastlegt met request-context.

## Handmatig vastleggen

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

// Vang een waarschuwingsbericht
tracker.captureMessage('Cache miss rate boven drempel', 'warning', {
  endpoint: 'GET /api/products',
});

// Forceer flush
await tracker.flush();
```

## Configuratie

```js
const tracker = new UsageTracker({
  apiKey: 'JOUW-API-KEY',             // Verplicht
  endpoint: 'https://...',             // Verplicht
  batchSize: 50,                       // Flush na N events (standaard: 50)
  flushIntervalMs: 30000,             // Flush-interval in ms (standaard: 30000)
  maxRetries: 3,                       // Max retries bij 429/503 (standaard: 3)
  environment: 'production',           // Optioneel
  release: 'v2.1.0',                  // Optioneel
});
```

## Eventvelden

Elk event dat door de Node.js SDK wordt verstuurd bevat de volgende velden:

| Veld | Type | Beschrijving |
|---|---|---|
| `type` | string | Het eventtype, bijv. `error` of `message`. |
| `session_id` | string | Een unieke identifier voor de huidige sessie. Wordt automatisch gegenereerd per SDK-instantie. |
| `message` | string | De foutmelding of aangepaste berichttekst. |
| `severity` | string | Ernst-niveau: `error`, `warning` of `info`. |
| `stack` | string | Stack trace (voor error events). |
| `errorClass` | string | De error-constructornaam, bijv. `TypeError`, `RangeError`. |
| `httpStatus` | number | HTTP-statuscode, indien van toepassing (bijv. bij middleware-opgevangen fouten). |
| `source` | string | Ingesteld op `server` voor alle Node.js SDK events. |
| `runtime` | string | Automatisch gedetecteerde Node.js runtime-identifier, bijv. `node-20.11.0`. |
| `environment` | string | De environment-tag uit de configuratie, indien ingesteld. |
| `release` | string | De release-tag uit de configuratie, indien ingesteld. |
| `context` | object | Aanvullende context meegegeven aan `captureException` of `captureMessage`. |

## Gedrag

- **Batching**: Events worden gebufferd en in batches verstuurd (standaard 50 events of elke 30 seconden).
- **Retry**: Bij HTTP 429 en 503 responses wordt exponential backoff toegepast (1s, 2s, 4s). Bij andere 4xx fouten wordt niet opnieuw geprobeerd.
- **Non-blocking**: `captureException()` en `captureMessage()` gooien nooit exceptions.
- **Graceful shutdown**: Roep `await tracker.close()` aan om resterende events te flushen en de timer te stoppen.
- **Runtime-detectie**: de Node.js-versie wordt automatisch gedetecteerd (bijv. `node-20.11.0`).
- **Deduplicatie**: Identieke foutmeldingen binnen een venster van 5 seconden worden slechts eenmaal verstuurd.
- **Geen afhankelijkheden**: gebruikt native `fetch` (Node.js 18+).
