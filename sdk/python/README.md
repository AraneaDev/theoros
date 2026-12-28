# Usage Tracker Python SDK

Server-side error tracking SDK for [Usage Tracker](https://github.com/your-org/usage-tracker). Captures Python exceptions and error messages and sends them to your Usage Tracker instance.

**Zero external dependencies** — uses only the Python standard library. Supports Python 3.8+.

## Installation

Copy this directory into your project, or install from source:

```bash
cd sdk/python
pip install .
```

## Quick Start

```python
from usage_tracker import UsageTracker

tracker = UsageTracker.init(
    api_key="ut_your_api_key",
    endpoint="https://tracker.example.com/api/v1/events",
    environment="production",
    release="1.2.3",
)

# Automatically capture unhandled exceptions
tracker.setup_excepthook()
```

## Manual Error Capture

### Capture exceptions

```python
try:
    result = do_something_risky()
except Exception as exc:
    tracker.capture_exception(exc, context={
        "endpoint": "POST /api/users",
        "http_status": 500,
        "request_id": "req-abc123",
        "severity": "fatal",
    })
```

### Capture messages

```python
tracker.capture_message(
    "Database connection pool exhausted",
    severity="warning",
    context={
        "endpoint": "GET /api/data",
    },
)
```

## Framework Integration

### WSGI (Flask, Django, etc.)

```python
from usage_tracker import UsageTracker
from usage_tracker.middleware.wsgi import UsageTrackerWSGIMiddleware

tracker = UsageTracker.init(
    api_key="ut_your_api_key",
    endpoint="https://tracker.example.com/api/v1/events",
)

# Flask example
from flask import Flask
app = Flask(__name__)
app.wsgi_app = UsageTrackerWSGIMiddleware(app.wsgi_app, tracker)
```

### ASGI (FastAPI, Starlette, etc.)

```python
from usage_tracker import UsageTracker
from usage_tracker.middleware.asgi import UsageTrackerASGIMiddleware

tracker = UsageTracker.init(
    api_key="ut_your_api_key",
    endpoint="https://tracker.example.com/api/v1/events",
)

# FastAPI example
from fastapi import FastAPI
app = FastAPI()
app.add_middleware(UsageTrackerASGIMiddleware, tracker=tracker)

# Or wrap manually:
app = UsageTrackerASGIMiddleware(app, tracker)
```

## Configuration Reference

| Parameter        | Type    | Default | Description                                      |
|-----------------|---------|---------|--------------------------------------------------|
| `api_key`       | `str`   | —       | Project API key (required)                       |
| `endpoint`      | `str`   | —       | Full URL to `POST /api/v1/events` (required)     |
| `batch_size`    | `int`   | `50`    | Events buffered before auto-flush                |
| `flush_interval`| `float` | `30.0`  | Seconds between periodic flushes                 |
| `max_retries`   | `int`   | `3`     | Max retry attempts on 429/503                    |
| `environment`   | `str`   | `None`  | Environment label (e.g. `"production"`)          |
| `release`       | `str`   | `None`  | Release/version tag (e.g. `"1.2.3"`)            |

## Error Payload Fields

Each captured error is sent with these payload fields:

| Field         | Type          | Description                              |
|--------------|---------------|------------------------------------------|
| `source`     | `"server"`    | Always `"server"` for this SDK           |
| `message`    | `str`         | Error message (max 500 chars)            |
| `stack`      | `str \| null` | Stack trace (max 2048 chars)             |
| `filename`   | `str`         | Source file from stack trace             |
| `lineno`     | `int`         | Line number from stack trace             |
| `error_class`| `str`         | Exception class name (e.g. `ValueError`) |
| `runtime`    | `str`         | e.g. `"python-3.12.1"`                  |
| `endpoint`   | `str`         | e.g. `"POST /api/users"`                |
| `http_status`| `int \| null` | HTTP status code                         |
| `severity`   | `str`         | `"fatal"`, `"error"`, or `"warning"`    |
| `request_id` | `str \| null` | Request correlation ID                   |
| `url`        | `str`         | Same as endpoint (for dashboard queries) |

## Behaviour

- **Batching**: Events are queued in memory and flushed when the batch size is reached or the flush interval fires.
- **Non-blocking**: `capture_exception` and `capture_message` never throw or block the calling thread.
- **Retry**: Transient failures (HTTP 429, 503) are retried with exponential backoff (1s, 2s, 4s). Other 4xx errors are not retried.
- **Graceful shutdown**: `atexit` is registered automatically. Call `tracker.close()` for explicit shutdown.
- **Thread safety**: The internal queue is protected by a lock. All flushes run on daemon threads.

## Development

```bash
cd sdk/python
pip install -e ".[dev]"
pytest
```
