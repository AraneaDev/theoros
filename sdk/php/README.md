# Usage Tracker PHP SDK

Server-side error tracking SDK for PHP applications. Captures exceptions, errors, and manual messages and sends them to your Usage Tracker API.

## Requirements

- PHP >= 8.1
- ext-curl
- ext-json

## Installation

Copy this directory into your project and require the autoloader, or use Composer if you host a private package:

```bash
composer require usage-tracker/sdk-php
```

## Quick Start

```php
<?php

use UsageTracker\UsageTracker;
use UsageTracker\ErrorHandler;

// Initialize the SDK (once, early in your bootstrap)
UsageTracker::init([
    'apiKey'   => 'your-project-api-key',
    'endpoint' => 'https://analytics.example.com',
]);

// Register global error handlers (recommended)
ErrorHandler::register();
```

This will automatically capture:

- Uncaught exceptions (via `set_exception_handler`)
- PHP errors and warnings (via `set_error_handler`)
- Fatal errors (via `register_shutdown_function`)
- All events flush on process exit

## Manual Capture

### Capture Exceptions

```php
try {
    $db->query('SELECT ...');
} catch (\PDOException $e) {
    UsageTracker::captureException($e, [
        'endpoint'   => 'POST /api/users',
        'http_status' => 500,
        'severity'   => 'error',
        'request_id' => $requestId,
    ]);
    throw $e; // re-throw if needed
}
```

### Capture Messages

```php
UsageTracker::captureMessage('Cache server unreachable', 'warning', [
    'endpoint'   => 'GET /api/products',
    'http_status' => 200, // request may have succeeded with a fallback
    'request_id' => $requestId,
]);
```

### Manual Flush

Events are batched and sent automatically. To force an immediate send:

```php
UsageTracker::flush();
```

## Error Handler Setup

`ErrorHandler::register()` is a convenience method that registers all three handlers at once. You can also register them individually:

```php
use UsageTracker\ErrorHandler;

// Register only the exception handler
ErrorHandler::registerExceptionHandler();

// Register only the error handler (converts PHP errors to ErrorException)
ErrorHandler::registerErrorHandler();

// Register only the shutdown handler (catches fatal errors + flushes on exit)
ErrorHandler::registerShutdownHandler();
```

All handlers chain with previously registered handlers, so they will not break existing error handling in your application.

## Framework Integration

### Laravel

In your `bootstrap/app.php` or a service provider:

```php
use UsageTracker\UsageTracker;
use UsageTracker\ErrorHandler;

UsageTracker::init([
    'apiKey'      => config('services.usage_tracker.key'),
    'endpoint'    => config('services.usage_tracker.endpoint'),
    'environment' => app()->environment(),
    'release'     => config('app.version'),
]);

ErrorHandler::register();
```

### Symfony

In your kernel boot or a compiler pass:

```php
UsageTracker::init([
    'apiKey'      => $_ENV['USAGE_TRACKER_API_KEY'],
    'endpoint'    => $_ENV['USAGE_TRACKER_ENDPOINT'],
    'environment' => $_ENV['APP_ENV'],
]);

ErrorHandler::register();
```

### Plain PHP

```php
require_once __DIR__ . '/vendor/autoload.php';

UsageTracker::init([
    'apiKey'   => 'your-api-key',
    'endpoint' => 'https://analytics.example.com',
]);

ErrorHandler::register();

// Your application code here
```

## Configuration Reference

| Option          | Type        | Default | Description                                      |
|-----------------|-------------|---------|--------------------------------------------------|
| `apiKey`        | `string`    | —       | **Required.** Your project API key.              |
| `endpoint`      | `string`    | —       | **Required.** Usage Tracker API base URL.        |
| `batchSize`     | `int`       | `50`    | Number of events before auto-flush.              |
| `flushInterval` | `int`       | `30`    | Seconds between interval-based flushes.          |
| `maxRetries`    | `int`       | `3`     | Max retry attempts on 429/503 responses.         |
| `environment`   | `string`    | `null`  | Environment tag (e.g. `production`, `staging`).  |
| `release`       | `string`    | `null`  | Release/version tag (e.g. `v1.2.3`).            |

## Error Payload

Each captured error sends the following payload to `POST /api/v1/events`:

| Field         | Type          | Description                                          |
|---------------|---------------|------------------------------------------------------|
| `source`      | `string`      | Always `"server"`.                                   |
| `message`     | `string`      | Error message (max 500 chars).                       |
| `stack`       | `string|null` | Stack trace (max 2048 chars).                        |
| `filename`    | `string`      | Source file where the error occurred.                |
| `lineno`      | `int`         | Line number in the source file.                      |
| `error_class` | `string`      | Exception class name (e.g. `PDOException`).          |
| `runtime`     | `string`      | PHP version (e.g. `php-8.2`).                        |
| `endpoint`    | `string`      | HTTP method and path (e.g. `POST /api/users`).       |
| `http_status` | `int|null`    | HTTP response status code.                           |
| `severity`    | `string`      | One of `fatal`, `error`, `warning`.                  |
| `request_id`  | `string|null` | Request correlation ID.                              |
| `url`         | `string`      | Same as `endpoint` (for dashboard compatibility).    |

## Retry Behavior

- **429 Too Many Requests**: retries with exponential backoff (1s, 2s, 4s).
- **503 Service Unavailable**: retries with exponential backoff (1s, 2s, 4s).
- **Other 4xx**: no retry (client errors like 401, 403 are not transient).
- **5xx**: retries with exponential backoff.
- **Network errors**: retries with exponential backoff.

Maximum retry attempts default to 3 (configurable via `maxRetries`).

## Running Tests

```bash
cd sdk/php
composer install
vendor/bin/phpunit tests/
```

## License

MIT
