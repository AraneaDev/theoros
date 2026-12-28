---
title: Server-Side Event API
description: Verstuur events vanuit je backend-services via de Server-Side Event API, met API-key-authenticatie en batchondersteuning voor maximaal 500 events per verzoek.
---

# Server-Side Event API

De browser-SDK regelt het verzamelen van events aan de client-kant. Met de Server-Side Event API kun je daarnaast ook events versturen vanuit je backend-services. Denk aan het tracken van server-rendered pagina's, backend-workflows, webhook-callbacks, mobiele app-events die via je server lopen, of andere situaties waarin browser-tracking niet mogelijk is.

## Endpoint

```
POST /api/v1/events
```

## Authenticatie

Server-side event-ingestie gebruikt **API-key-authenticatie** via de `X-API-Key` header. Gebruik dezelfde project-API-key als die de browser-SDK gebruikt. JWT-tokens worden niet geaccepteerd op dit endpoint.

```bash
curl -X POST https://jouw-domein.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: JOUW-PROJECT-API-KEY" \
  -d '{
    "events": [
      {
        "type": "pageview",
        "payload": { "url": "/pricing", "referrer": "https://google.com" },
        "session_id": "abc-123",
        "visitor_id": "bezoeker-456",
        "user_agent": "Mozilla/5.0 ..."
      },
      {
        "type": "custom",
        "payload": { "action": "signup", "plan": "enterprise" },
        "timestamp": "2026-02-28T12:00:00Z"
      }
    ]
  }'
```

## Verzoekformaat

De request body moet een JSON-object zijn met een `events`-array. Elk event in de array accepteert de volgende velden:

| Veld | Type | Verplicht | Beschrijving |
|---|---|---|---|
| `type` | string | Nee | Het event-type (bijvoorbeeld `pageview`, `click`, `custom`). Standaard `custom` als je het weglaat. Max 50 tekens. |
| `payload` | object | Nee | Willekeurige sleutel-waardemetadata bij het event (bijvoorbeeld URL, referrer, plantype, transactie-ID). Max 10KB. |
| `timestamp` | string | Nee | ISO 8601 timestamp. Moet binnen +/-1 jaar van de huidige tijd vallen. Als je het weglaat wordt de huidige servertijd gebruikt. |
| `session_id` | string | Nee | Een sessie-identificator (alfanumeriek, koppeltekens, underscores; max 128 tekens). Standaard `server` als je het weglaat. |
| `visitor_id` | string | Nee | Een persistente bezoeker-identificator voor nieuwe/terugkerende bezoeker-analyse (alfanumeriek, koppeltekens, underscores; max 64 tekens). |
| `user_agent` | string | Nee | De User-Agent string van de browser of client van de eindgebruiker. Wordt opgeslagen in de event-payload. Max 500 tekens. |
| `user_ip` | string | Nee | Het IP-adres van de eindgebruiker. Wordt alleen tijdelijk verwerkt voor GeoIP-landdetectie en daarna direct weggegooid. Wordt nooit opgeslagen. |

## Batchondersteuning

Een enkel verzoek kan maximaal **500 events** bevatten in de `events`-array. Bij high-volume ingestie kun je events batchen om HTTP-overhead te verminderen. Verzoeken met meer dan 500 events worden geweigerd met een `400 Bad Request` response. Lege arrays geven een succesvol antwoord terug met `count: 0`.

## Responsformaat

Succesvolle responses bevatten het aantal geaccepteerde events en eventuele per-event validatiefouten:

```json
{
  "success": true,
  "count": 2,
  "errors": ["events[3]: payload exceeds 10KB limit"]
}
```

Geldige events worden geaccepteerd, ook als andere events in dezelfde batch de validatie niet doorstaan.

## Responscodes

| Status | Betekenis |
|---|---|
| `200 OK` | Events zijn geaccepteerd en in de wachtrij geplaatst voor verwerking. |
| `400 Bad Request` | Ongeldige payload (batch te groot, events geen array, of misvormde JSON). |
| `401 Unauthorized` | Ontbrekende API-key. |
| `403 Forbidden` | Ongeldige API-key of demoproject (demoprojecten kunnen geen events versturen). |
| `429 Too Many Requests` | Rate limited (100 verzoeken per minuut per API-key). |
| `503 Service Unavailable` | Ingest-buffer is vol (backpressure). Probeer opnieuw na de duur in de `Retry-After` header. |

## Server-fouten versturen

Om backend-fouten te tracken stuur je events met `type: "error"` en `payload.source: "server"`. Het dashboard toont deze apart van client-side JavaScript-fouten.

```bash
curl -X POST https://jouw-domein.com/api/v1/events \
  -H "Content-Type: application/json" \
  -H "X-API-Key: JOUW-PROJECT-API-KEY" \
  -d '{
    "events": [
      {
        "type": "error",
        "payload": {
          "source": "server",
          "message": "Connection refused",
          "stack": "PDOException: Connection refused\n  at /app/db.php:85",
          "filename": "/app/db.php",
          "lineno": 85,
          "error_class": "PDOException",
          "runtime": "php-8.2",
          "endpoint": "POST /api/users",
          "http_status": 500,
          "severity": "error",
          "request_id": "req-abc123",
          "url": "POST /api/users"
        },
        "session_id": "server-session-1"
      }
    ]
  }'
```

### Server-fout payload-velden

| Veld | Type | Beschrijving |
|---|---|---|
| `source` | `"server"` | **Verplicht.** Maakt het onderscheid met clientfouten. |
| `message` | string | Foutmelding (max 500 tekens). |
| `stack` | string\|null | Stack trace (max 2048 tekens). |
| `filename` | string | Bronbestand uit de stack trace. |
| `lineno` | number | Regelnummer uit de stack trace. |
| `error_class` | string | Exception-klassenaam (bijvoorbeeld `PDOException`, `TypeError`). |
| `runtime` | string | Runtime-identificatie (bijvoorbeeld `php-8.2`, `node-20.11.0`, `python-3.12.1`). |
| `endpoint` | string | HTTP-methode en pad (bijvoorbeeld `POST /api/users`). |
| `http_status` | number\|null | HTTP-responsstatuscode. |
| `severity` | string | `fatal`, `error`, of `warning`. |
| `request_id` | string\|null | Correlatie-ID voor gedistribueerde tracing. |
| `url` | string | Zelfde als `endpoint` (maakt de "Fouten per pagina"-groepering mogelijk). |

Wil je het jezelf makkelijker maken? Gebruik dan de officiele [server-SDK's](/nl/manual/server-sdks) (PHP, Node.js, Python, .NET). Die regelen payload-constructie, batching, retry en graceful shutdown automatisch.

<HighlightBox type="warning" title="Geen botfiltering">
Anders dan de browser-SDK past de Server-Side Event API geen botfiltering toe. Omdat verzoeken van je eigen server komen, worden alle events ongewijzigd geaccepteerd. Wil je botverkeer uitsluiten, dan moet je dat zelf filteren in je backend voordat je events naar dit endpoint stuurt.
</HighlightBox>
