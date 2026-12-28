---
title: PHP SDK
description: Capture backend errors from PHP applications with automatic exception handling, batching, and retry.
---

# PHP SDK

::: tip Download
[Download usage-tracker-php.zip](/downloads/usage-tracker-php.zip)
:::

The PHP SDK captures errors from PHP 8.1+ applications and sends them to Usage Tracker. It handles batching, retries, and graceful shutdown automatically.

## Installation

Copy the `sdk/php/` directory from the Usage Tracker repository into your project, or install via Composer if you host a private package:

```bash
composer require usage-tracker/sdk-php
```

## Quick start

```php
<?php
require_once 'vendor/autoload.php';

use UsageTracker\UsageTracker;
use UsageTracker\ErrorHandler;

// Initialize the tracker
UsageTracker::init([
    'apiKey'   => 'YOUR-PROJECT-API-KEY',
    'endpoint' => 'https://your-domain.com',
]);

// Register global error handlers
ErrorHandler::register();
```

After this setup, all uncaught exceptions and PHP errors are captured and sent to your Usage Tracker dashboard.

## Manual capture

```php
// Capture an exception with context
try {
    $db->query('SELECT ...');
} catch (\Throwable $e) {
    UsageTracker::captureException($e, [
        'endpoint'    => 'POST /api/users',
        'http_status' => 500,
        'request_id'  => $_SERVER['HTTP_X_REQUEST_ID'] ?? null,
    ]);
    throw $e; // Re-throw if needed
}

// Capture a message
UsageTracker::captureMessage(
    'Payment gateway timeout',
    'warning',
    ['endpoint' => 'POST /api/checkout']
);

// Force flush (e.g., before a long-running task)
UsageTracker::flush();
```

## Error handler setup

The SDK provides three handler types:

| Handler | Method | What it catches |
|---|---|---|
| Exception handler | `ErrorHandler::registerExceptionHandler()` | Uncaught exceptions (`\Throwable`) |
| Error handler | `ErrorHandler::registerErrorHandler()` | PHP errors (`E_WARNING`, `E_NOTICE`, etc.) converted to `ErrorException` |
| Shutdown handler | `ErrorHandler::registerShutdownHandler()` | Fatal errors (`E_ERROR`, `E_PARSE`) plus any remaining events that need flushing |

`ErrorHandler::register()` registers all three handlers at once.

All handlers chain with previously registered handlers, so nothing gets lost.

## Configuration

```php
UsageTracker::init([
    'apiKey'        => 'YOUR-API-KEY',       // Required
    'endpoint'      => 'https://...',         // Required
    'batchSize'     => 50,                    // Flush after N events (default: 50)
    'flushInterval' => 30,                    // Flush every N seconds (default: 30)
    'maxRetries'    => 3,                     // Max retries on 429/503 (default: 3)
    'environment'   => 'production',          // Optional environment tag
    'release'       => 'v2.1.0',             // Optional release tag
]);
```

## Behaviour

- **Batching**: Events are queued and sent in batches. By default, the SDK flushes after 50 events or every 30 seconds, whichever comes first.
- **Retry**: Uses exponential backoff (1s, 2s, 4s) on HTTP 429 and 503 responses. Other 4xx errors are not retried.
- **Non-blocking**: `captureException()` and `captureMessage()` never throw or block.
- **Deduplication**: Identical error messages within a 5-second window are sent only once.
- **Graceful shutdown**: Remaining events are flushed on shutdown when `ErrorHandler::register()` or `ErrorHandler::registerShutdownHandler()` has been called.
- **Runtime detection**: The PHP version is auto-detected (e.g., `php-8.2`).
- **Endpoint detection**: HTTP method and URI are auto-detected from `$_SERVER`.
