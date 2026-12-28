# Node.js

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh -s -- node
```

It uses npm, pnpm, Yarn or Bun, depending on your lockfile.

```js
import { Theoros } from '@araneadev/theoros-node';

export const tracker = new Theoros({
  apiKey: 'YOUR_PROJECT_KEY',
  endpoint: 'https://stats.example.com',
});

tracker.setupUncaughtExceptionHandler();
tracker.setupUnhandledRejectionHandler();

process.on('SIGTERM', async () => {
  await tracker.close(); // sends what is left
  process.exit(0);
});
```

The package is an ES module.

## Express

```js
// After all routes
app.use(tracker.expressErrorHandler());
```

It records the error with the method and path, then passes it on to your own error handler.

## Fastify

```js
fastify.register(tracker.fastifyPlugin());
```

## Report something yourself

```js
tracker.captureException(error, { endpoint: 'POST /orders', httpStatus: 500, requestId });
tracker.captureMessage('Stock is almost empty', 'warning');
await tracker.flush(); // send now
```

These calls never throw.

## Options

| Option | Default | |
|---|---|---|
| `apiKey`, `endpoint` | | Required |
| `batchSize` | `50` | Events for each batch |
| `flushIntervalMs` | `30000` | Milliseconds between batches |
| `maxRetries` | `3` | Attempts after a 429 or 503 |
| `environment`, `release` | | Labels |
