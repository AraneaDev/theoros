---
title: Python SDK
description: Vang backend-fouten op vanuit Python-applicaties met WSGI/ASGI middleware, automatische batching en retry.
---

# Python SDK

::: tip Download
[Download usage-tracker-python.zip](/downloads/usage-tracker-python.zip)
:::

De Python SDK vangt fouten op in Python 3.8+ applicaties en stuurt ze naar Usage Tracker. De SDK heeft geen externe afhankelijkheden en wordt geleverd met WSGI- en ASGI-middleware voor Flask, Django, FastAPI en Starlette.

## Installatie

Kopieer de `sdk/python/` map uit de Usage Tracker repository naar je project, of installeer via pip als je een privaat pakket host:

```bash
pip install usage-tracker-python
```

## Snel starten

```python
from usage_tracker import UsageTracker

tracker = UsageTracker.init(
    api_key='JOUW-PROJECT-API-KEY',
    endpoint='https://jouw-domein.com',
)

# Installeer globale exception hook
tracker.setup_excepthook()

# atexit handler wordt automatisch geregistreerd
```

## WSGI middleware (Flask / Django)

```python
from flask import Flask
from usage_tracker.middleware.wsgi import UsageTrackerWSGIMiddleware

app = Flask(__name__)
app.wsgi_app = UsageTrackerWSGIMiddleware(app.wsgi_app, tracker)
```

Voor Django wrap je de WSGI-applicatie in `wsgi.py`:

```python
from usage_tracker.middleware.wsgi import UsageTrackerWSGIMiddleware
application = UsageTrackerWSGIMiddleware(application, tracker)
```

## ASGI middleware (FastAPI / Starlette)

```python
from fastapi import FastAPI
from usage_tracker.middleware.asgi import UsageTrackerASGIMiddleware

app = FastAPI()
app.add_middleware(UsageTrackerASGIMiddleware, tracker=tracker)
```

## Handmatig vastleggen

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

# Vang een waarschuwingsbericht
tracker.capture_message('Database connection pool uitgeput', 'warning', context={
    'endpoint': 'GET /api/products',
})

# Forceer flush
tracker.flush()
```

## Configuratie

```python
tracker = UsageTracker.init(
    api_key='JOUW-API-KEY',           # Verplicht
    endpoint='https://...',            # Verplicht
    batch_size=50,                     # Flush na N events (standaard: 50)
    flush_interval=30,                 # Flush-interval in seconden (standaard: 30)
    max_retries=3,                     # Max retries bij 429/503 (standaard: 3)
    environment='production',          # Optioneel
    release='v2.1.0',                 # Optioneel
)
```

## Gedrag

- **Batching**: Events worden gebufferd en in batches verstuurd (standaard 50 events of elke 30 seconden).
- **Retry**: Bij HTTP 429 en 503 responses wordt exponential backoff toegepast (1s, 2s, 4s). Bij andere 4xx fouten wordt niet opnieuw geprobeerd.
- **Non-blocking**: `capture_exception()` en `capture_message()` gooien nooit exceptions.
- **Graceful shutdown**: Er wordt automatisch een `atexit` handler geregistreerd. Roep `tracker.close()` aan voor een expliciete shutdown.
- **Runtime-detectie**: de Python-versie wordt automatisch gedetecteerd (bijv. `python-3.12.1`).
- **Deduplicatie**: Identieke foutmeldingen binnen een venster van 5 seconden worden slechts eenmaal verstuurd.
- **Geen afhankelijkheden**: gebruikt alleen de Python standaardbibliotheek (`urllib.request`, `threading`, `json`).
