# Python

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install-sdk.sh | sh -s -- python
```

It uses uv or Poetry when the project has their lockfile, and otherwise pip. Activate your virtual environment first. A `requirements.txt` gets a line for the package.

```python
from theoros import Theoros

tracker = Theoros.init(
    api_key="YOUR_PROJECT_KEY",
    endpoint="https://stats.example.com",
)
tracker.setup_excepthook()
```

What is left is sent when Python exits.

## Flask and Django

```python
from theoros.middleware.wsgi import TheorosWSGIMiddleware

app.wsgi_app = TheorosWSGIMiddleware(app.wsgi_app, tracker)      # Flask
application = TheorosWSGIMiddleware(application, tracker)         # Django, in wsgi.py
```

## FastAPI and Starlette

```python
from theoros.middleware.asgi import TheorosASGIMiddleware

app.add_middleware(TheorosASGIMiddleware, tracker=tracker)
```

## Report something yourself

```python
tracker.capture_exception(error, context={"endpoint": "POST /orders", "http_status": 500})
tracker.capture_message("Connection pool is full", "warning")
tracker.flush()  # send now
```

These calls never raise.

## Options

| Option | Default | |
|---|---|---|
| `api_key`, `endpoint` | | Required |
| `batch_size` | `50` | Events for each batch |
| `flush_interval` | `30` | Seconds between batches |
| `max_retries` | `3` | Attempts after a 429 or 503 |
| `environment`, `release` | | Labels |
