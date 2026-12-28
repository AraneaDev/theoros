# PHP

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh -s -- php
```

It adds the package to `composer.json` with its address on GitHub, and runs `composer require`.

```php
use Theoros\ErrorHandler;
use Theoros\Theoros;

require 'vendor/autoload.php';

Theoros::init([
    'apiKey' => 'YOUR_PROJECT_KEY',
    'endpoint' => 'https://stats.example.com',
]);
ErrorHandler::register();
```

Uncaught exceptions, PHP errors and fatal errors are now sent at the end of the request. Handlers that were there before still run. The method and path come from `$_SERVER`.

## Choose what to catch

`register()` does all three. You can also call them one by one:

| Method | Catches |
|---|---|
| `ErrorHandler::registerExceptionHandler()` | Uncaught exceptions |
| `ErrorHandler::registerErrorHandler()` | Warnings and notices |
| `ErrorHandler::registerShutdownHandler()` | Fatal errors. Also sends what is left. |

## Report something yourself

```php
Theoros::captureException($e, ['endpoint' => 'POST /orders', 'http_status' => 500]);
Theoros::captureMessage('Payment provider is slow', 'warning');
Theoros::flush(); // send now, for example in a long-running worker
```

These calls never throw.

## Options

| Option | Default | |
|---|---|---|
| `apiKey`, `endpoint` | | Required |
| `batchSize` | `50` | Events for each batch |
| `flushInterval` | `30` | Seconds between batches |
| `maxRetries` | `3` | Attempts after a 429 or 503 |
| `environment`, `release` | | Labels |
