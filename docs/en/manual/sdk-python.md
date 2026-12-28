---
title: Python SDK
description: Capture backend errors from Python applications with WSGI/ASGI middleware, automatic batching, and retry.
---

# Python SDK

::: tip Download
[Download theoros-python.zip](/downloads/theoros-python.zip)
:::

The Python SDK captures errors from Python 3.8+ applications and sends them to Theoros. It has zero external dependencies and comes with WSGI and ASGI middleware for Flask, Django, FastAPI, and Starlette.

## Installation

Copy the `sdk/python/` directory from the Theoros repository into your project, or install via pip if you host a private package:

```bash
pip install theoros-python
```

## Quick start

```python
from theoros import Theoros

tracker = Theoros.init(
    api_key='YOUR-PROJECT-API-KEY',
    endpoint='https://your-domain.com',
)

# Install global exception hook
tracker.setup_excepthook()

# atexit handler is registered automatically
```

## WSGI middleware (Flask / Django)

```python
from flask import Flask
from theoros.middleware.wsgi import TheorosWSGIMiddleware

app = Flask(__name__)
app.wsgi_app = TheorosWSGIMiddleware(app.wsgi_app, tracker)
```

For Django, wrap the WSGI application in `wsgi.py`:

```python
from theoros.middleware.wsgi import TheorosWSGIMiddleware
application = TheorosWSGIMiddleware(application, tracker)
```

## ASGI middleware (FastAPI / Starlette)

```python
from fastapi import FastAPI
from theoros.middleware.asgi import TheorosASGIMiddleware

app = FastAPI()
app.add_middleware(TheorosASGIMiddleware, tracker=tracker)
```

## Manual capture

```python
try:
    process_payment(order_id)
except Exception as e:
    tracker.capture_exception(e, context={
        'endpoint': 'POST /api/payments',
        'http_status': 500,
        'request_id': request.headers.get('x-request-id'),
    })
    raise

# Capture a warning message
tracker.capture_message('Database connection pool exhausted', 'warning', context={
    'endpoint': 'GET /api/products',
})

# Force flush
tracker.flush()
```

## Configuration

```python
tracker = Theoros.init(
    api_key='YOUR-API-KEY',           # Required
    endpoint='https://...',            # Required
    batch_size=50,                     # Flush after N events (default: 50)
    flush_interval=30,                 # Flush interval in seconds (default: 30)
    max_retries=3,                     # Max retries on 429/503 (default: 3)
    environment='production',          # Optional environment tag
    release='v2.1.0',                 # Optional release tag
)
```

## Behaviour

- **Batching**: Events are queued and sent in batches. By default, the SDK flushes after 50 events or every 30 seconds, whichever comes first.
- **Retry**: Uses exponential backoff (1s, 2s, 4s) on HTTP 429 and 503 responses. Other 4xx errors are not retried.
- **Non-blocking**: `capture_exception()` and `capture_message()` never raise.
- **Graceful shutdown**: An `atexit` handler is registered automatically. You can also call `tracker.close()` for explicit shutdown.
- **Runtime detection**: The Python version is auto-detected (e.g., `python-3.12.1`).
- **Deduplication**: Identical error messages within a 5-second window are sent only once.
- **Zero dependencies**: Uses only the Python standard library (`urllib.request`, `threading`, `json`).
