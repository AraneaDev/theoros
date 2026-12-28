---
title: PHP SDK
description: Vang backend-fouten op vanuit PHP-applicaties met automatische exception-afhandeling, batching en retry.
---

# PHP SDK

::: tip Download
[Download usage-tracker-php.zip](/downloads/usage-tracker-php.zip)
:::

De PHP SDK vangt fouten op in PHP 8.1+ applicaties en stuurt ze naar Usage Tracker, met automatische batching, retry en graceful shutdown.

## Installatie

Kopieer de `sdk/php/` map uit de Usage Tracker repository naar je project, of installeer via Composer als je een privaat pakket host:

```bash
composer require usage-tracker/sdk-php
```

## Snel starten

```php
<?php
require_once 'vendor/autoload.php';

use UsageTracker\UsageTracker;
use UsageTracker\ErrorHandler;

// Initialiseer de tracker
UsageTracker::init([
    'apiKey'   => 'JOUW-PROJECT-API-KEY',
    'endpoint' => 'https://jouw-domein.com',
]);

// Registreer globale error handlers
ErrorHandler::register();
```

Alle onafgevangen exceptions en PHP-fouten worden nu automatisch opgepikt en naar je Usage Tracker dashboard gestuurd.

## Handmatig vastleggen

```php
// Vang een exception met context
try {
    $db->query('SELECT ...');
} catch (\Throwable $e) {
    UsageTracker::captureException($e, [
        'endpoint'    => 'POST /api/users',
        'http_status' => 500,
        'request_id'  => $_SERVER['HTTP_X_REQUEST_ID'] ?? null,
    ]);
    throw $e;
}

// Vang een bericht
UsageTracker::captureMessage(
    'Payment gateway timeout',
    'warning',
    ['endpoint' => 'POST /api/checkout']
);

// Forceer flush
UsageTracker::flush();
```

## Error handler configuratie

| Handler | Methode | Wat het vangt |
|---|---|---|
| Exception handler | `ErrorHandler::registerExceptionHandler()` | Onafgevangen exceptions (`\Throwable`) |
| Error handler | `ErrorHandler::registerErrorHandler()` | PHP-fouten (`E_WARNING`, `E_NOTICE`, etc.) omgezet naar `ErrorException` |
| Shutdown handler | `ErrorHandler::registerShutdownHandler()` | Fatale fouten (`E_ERROR`, `E_PARSE`) + flush van resterende events |

`ErrorHandler::register()` registreert alle drie de handlers in een keer.

Alle handlers schakelen door naar eerder geregistreerde handlers.

## Configuratie

```php
UsageTracker::init([
    'apiKey'        => 'JOUW-API-KEY',       // Verplicht
    'endpoint'      => 'https://...',         // Verplicht
    'batchSize'     => 50,                    // Flush na N events (standaard: 50)
    'flushInterval' => 30,                    // Flush elke N seconden (standaard: 30)
    'maxRetries'    => 3,                     // Max retries bij 429/503 (standaard: 3)
    'environment'   => 'production',          // Optioneel
    'release'       => 'v2.1.0',             // Optioneel
]);
```

## Gedrag

- **Batching**: Events worden gebufferd en in batches verstuurd (standaard 50 events of elke 30 seconden).
- **Retry**: Bij HTTP 429 en 503 responses wordt exponential backoff toegepast (1s, 2s, 4s). Bij andere 4xx fouten wordt niet opnieuw geprobeerd.
- **Non-blocking**: `captureException()` en `captureMessage()` gooien nooit exceptions.
- **Deduplicatie**: Identieke foutmeldingen binnen een venster van 5 seconden worden slechts eenmaal verstuurd.
- **Graceful shutdown**: Resterende events worden bij shutdown geflusht wanneer `ErrorHandler::register()` of `ErrorHandler::registerShutdownHandler()` is aangeroepen.
- **Runtime-detectie**: de PHP-versie wordt automatisch gedetecteerd (bijv. `php-8.2`).
- **Endpoint-detectie**: HTTP-methode en URI worden automatisch uit `$_SERVER` gehaald.
