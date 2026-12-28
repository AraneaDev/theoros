---
title: Deployment handleiding
description: Draai Usage Tracker in één Docker-container, zet er HTTPS voor, maak back-ups en werk bij.
---

# Deployment handleiding

Usage Tracker draait in één Docker-container en luistert op één poort. In die container zitten de API, het dashboard, het trackingscript, deze documentatie en PostgreSQL.

```mermaid
graph LR
    Browser["Browser"] -->|HTTPS| Proxy["Je reverse proxy"]
    Proxy -->|"poort 9000"| Server
    subgraph Container["Usage Tracker-container"]
        Server["Node-server"] --> Postgres["PostgreSQL"]
    end
```

## Vereisten

- Docker met Docker Compose 2.17 of nieuwer
- Ongeveer 2 GB geheugen
- Een domeinnaam en een reverse proxy die HTTPS regelt, zoals Apache, nginx of Caddy

## Installeren

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
cp .env.example deploy/prod/.env
```

Vul `deploy/prod/.env` in:

```bash
POSTGRES_USER=tracker
POSTGRES_PASSWORD=<openssl rand -hex 24>
POSTGRES_DB=tracker
JWT_SECRET=<openssl rand -base64 48>
TOTP_ENCRYPTION_KEY=<openssl rand -hex 32>
CORS_ORIGINS=https://analytics.example.com
ADMIN_EMAIL=jij@example.com
ADMIN_PASSWORD=<minstens 12 tekens>
```

Bouw en start daarna:

```bash
npm run prod:build
./scripts/manage.sh health --env=prod
```

Bij de eerste start worden de database en je adminaccount aangemaakt. Als je voor het eerst inlogt, stel je tweefactorauthenticatie in.

<HighlightBox type="warning" title="Bewaar TOTP_ENCRYPTION_KEY goed">
Hiermee worden de tweefactorgeheimen in de database versleuteld. Raak je de sleutel kwijt, dan moet iedere gebruiker tweefactorauthenticatie opnieuw instellen.
</HighlightBox>

## Instellingen

| Variabele | Standaard | Beschrijving |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | | Gegevens van de meegeleverde database. Ze gelden vanaf het moment dat de database wordt aangemaakt. |
| `JWT_SECRET` | | Ondertekent logintokens. Minstens 32 tekens. |
| `TOTP_ENCRYPTION_KEY` | | 64 hexadecimale tekens. |
| `CORS_ORIGINS` | | Adressen waarop je het dashboard opent, gescheiden door komma's. Websites die je meet hoeven er niet bij. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | | Eerste adminaccount. |
| `DATA_RETENTION_DAYS` | `90` | Oudere events worden verwijderd. |
| `BACKUP_RETENTION_DAYS` | `30` (staging `7`) | Oudere back-ups worden verwijderd. |
| `MAXMIND_LICENSE_KEY` | | Zet landdetectie aan, zie [Landdetectie](#landdetectie). |

## HTTPS met een reverse proxy

Alles zit op poort 9000, dus de proxy heeft één regel nodig. De proxy moet WebSocket-verbindingen doorlaten en het adres van de bezoeker meesturen in `X-Forwarded-For`.

### Apache

Vereist Apache 2.4.47 of nieuwer.

```bash
sudo a2enmod proxy proxy_http proxy_wstunnel ssl headers
```

```apache
<VirtualHost *:443>
    ServerName analytics.example.com

    SSLEngine on
    SSLCertificateFile /etc/letsencrypt/live/analytics.example.com/fullchain.pem
    SSLCertificateKeyFile /etc/letsencrypt/live/analytics.example.com/privkey.pem

    ProxyPreserveHost On
    RequestHeader set X-Forwarded-For "expr=%{REMOTE_ADDR}"
    RequestHeader set X-Forwarded-Proto "https"
    ProxyPass / http://127.0.0.1:9000/ upgrade=websocket
    ProxyPassReverse / http://127.0.0.1:9000/
</VirtualHost>
```

Zet in Virtualmin de laatste vijf regels onder **Services > Configure SSL Website > Edit Directives**.

### nginx

```nginx
location / {
    proxy_pass http://127.0.0.1:9000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

### Caddy

```
analytics.example.com {
    reverse_proxy 127.0.0.1:9000
}
```

### Adressen van bezoekers

De server vertrouwt `X-Forwarded-For` alleen als het verzoek van een loopback- of privéadres komt. Een proxy op dezelfde machine of in hetzelfde netwerk valt daaronder. Het adres wordt gebruikt voor rate limiting en landdetectie en wordt niet bij events opgeslagen.

Draait de proxy op dezelfde machine, verander de poortkoppeling dan in `"127.0.0.1:9000:3000"`, zodat niemand eromheen kan.

## Staging

`deploy/staging` is een tweede opstelling met een eigen `.env`. De database staat in `data/postgres` en PostgreSQL is ook bereikbaar op `127.0.0.1:5433`.

```bash
cp .env.example deploy/staging/.env   # zet NODE_ENV=staging
npm run staging:build
./scripts/manage.sh seed --env=staging
./scripts/manage.sh demo --env=staging
```

`seed` maakt een demoproject met de login `demo@example.com` / `demo` en zet het adminwachtwoord op `ADMIN_PASSWORD`. Zonder die variabele wordt een wachtwoord gegenereerd en getoond. `demo` stuurt live events tot je het stopt.

## Back-ups

Bij elke start en daarna elke 24 uur komt er een gecomprimeerde dump in `backups/`. Zelf een back-up maken:

```bash
./scripts/manage.sh backup --env=prod
```

Terugzetten vervangt de huidige data:

```bash
gunzip -c backups/tracker_20260101_020000.sql.gz | \
  docker compose -f deploy/prod/docker-compose.yml --env-file deploy/prod/.env exec -T app \
  sh -c '. ut-env && pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL"'
```

Kopieer de back-ups ook naar een andere machine. Aan een back-up op dezelfde schijf heb je niets als die schijf stukgaat.

## Bijwerken

```bash
git pull
npm run prod:build
```

Databasemigraties draaien bij het starten. Events in de buffer worden weggeschreven voordat de oude container stopt.

### Vanaf de opstelling met meerdere containers

Eerdere versies draaiden nginx, de server, het dashboard, PostgreSQL en Redis apart. De nieuwe container gebruikt dezelfde databasebestanden, dus er hoeft niets te worden omgezet. Voer dit uit terwijl de oude containers nog draaien:

```bash
bash scripts/migrate-to-single-container.sh --env=prod
```

Het script bouwt de nieuwe image, maakt een back-up, stopt de oude containers, start de nieuwe en vergelijkt de aantallen rijen. Reken op een minuut onderbreking. Instellingen die met `REDIS_` beginnen worden niet meer gebruikt.

## Je eigen PostgreSQL gebruiken

Zet `DATABASE_URL` op de container en de meegeleverde database wordt niet gestart. Maak een `docker-compose.override.yml`:

```yaml
services:
  app:
    environment:
      DATABASE_URL: postgres://user:password@db.example.com:5432/tracker
```

We testen met PostgreSQL 15.

## Landdetectie

Maak een gratis [MaxMind GeoLite2](https://www.maxmind.com/en/geolite2/signup)-licentiesleutel, stel `MAXMIND_LICENSE_KEY` in en bouw opnieuw. Alleen de landcode van twee letters wordt opgeslagen. Zonder sleutel hebben events geen land.

Wil je de landendatabase later bijwerken, vervang dan `GeoLite2-Country.mmdb` in het volume `geoip_data` en herstart de container.

## Problemen oplossen

| Probleem | Wat je controleert |
|---|---|
| 502 van de proxy | `./scripts/manage.sh ps --env=prod` en `./scripts/manage.sh logs --env=prod` |
| Live updates werken niet | `CORS_ORIGINS` moet het exacte adres van het dashboard bevatten en de proxy moet WebSocket-verbindingen doorlaten |
| Inloggen lukt, maar de pagina meldt een CORS-fout | Dezelfde instelling: `CORS_ORIGINS`, inclusief `https://` |
| Alle bezoekers hebben hetzelfde adres | De proxy stuurt `X-Forwarded-For` niet mee |
| Iets in de database | `docker compose -f deploy/prod/docker-compose.yml --env-file deploy/prod/.env exec app ut psql` |

## Achtergrondtaken

| Taak | Wanneer | Wat het doet |
|---|---|---|
| Ingest-buffer | Elke 2 seconden of 500 events | Schrijft events in batches weg. Antwoordt met 503 en `Retry-After` als de buffer vol is. |
| Partitiebeheer | Dagelijks | Maakt de maandpartities van de eventstabel aan |
| Retentie | Dagelijks | Verwijdert partities die ouder zijn dan de bewaartermijn |
| Uptime-controle | Elke 5 minuten | Merkt projecten op die stil zijn gevallen |
| Anomalie- en foutpiekdetectie | Periodiek | Vergelijkt de huidige cijfers met de afgelopen tijd en stuurt meldingen |
| Webhooks | Bij events | Levert meldingen af en probeert mislukte webhooks opnieuw |

`/health` toont de status van elke taak.
