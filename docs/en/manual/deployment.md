---
title: Deployment Guide
description: Run Usage Tracker in one Docker container, put HTTPS in front of it, back it up and update it.
---

# Deployment Guide

Usage Tracker runs in one Docker container and listens on one port. That container holds the API, the dashboard, the tracking script, these docs and PostgreSQL.

```mermaid
graph LR
    Browser["Browser"] -->|HTTPS| Proxy["Your reverse proxy"]
    Proxy -->|"port 9000"| Server
    subgraph Container["Usage Tracker container"]
        Server["Node server"] --> Postgres["PostgreSQL"]
    end
```

## Requirements

- Docker with Docker Compose 2.17 or newer
- About 2 GB of memory
- A domain name and a reverse proxy that handles HTTPS, such as Apache, nginx or Caddy

## Install

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
cp .env.example deploy/prod/.env
```

Fill in `deploy/prod/.env`:

```bash
POSTGRES_USER=tracker
POSTGRES_PASSWORD=<openssl rand -hex 24>
POSTGRES_DB=tracker
JWT_SECRET=<openssl rand -base64 48>
TOTP_ENCRYPTION_KEY=<openssl rand -hex 32>
CORS_ORIGINS=https://analytics.example.com
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=<at least 12 characters>
```

Then build and start it:

```bash
npm run prod:build
./scripts/manage.sh health --env=prod
```

The first start creates the database and your admin account. You are asked to set up two-factor authentication when you first log in.

<HighlightBox type="warning" title="Keep TOTP_ENCRYPTION_KEY safe">
It encrypts the two-factor secrets in the database. If you lose it, every user has to set up two-factor authentication again.
</HighlightBox>

## Settings

| Variable | Default | Description |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | | Credentials of the bundled database. They are applied when the database is first created. |
| `JWT_SECRET` | | Signs login tokens. At least 32 characters. |
| `TOTP_ENCRYPTION_KEY` | | 64 hexadecimal characters. |
| `CORS_ORIGINS` | | Addresses the dashboard is opened on, separated by commas. Tracked websites do not need to be listed. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | | First admin account. |
| `DATA_RETENTION_DAYS` | `90` | Events older than this are deleted. |
| `BACKUP_RETENTION_DAYS` | `30` (staging `7`) | Backups older than this are deleted. |
| `MAXMIND_LICENSE_KEY` | | Turns on country detection, see [Country detection](#country-detection). |

## HTTPS with a reverse proxy

Everything is on port 9000, so the proxy needs one rule. It has to pass WebSocket connections through and send the visitor's address in `X-Forwarded-For`.

### Apache

Requires Apache 2.4.47 or newer.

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

In Virtualmin, add the last five directives under **Services > Configure SSL Website > Edit Directives**.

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

### Visitor addresses

The server believes `X-Forwarded-For` only when the request comes from a loopback or private address, which covers a proxy on the same machine or network. The visitor's address is used for rate limiting and country detection and is not stored with events.

If the proxy runs on the same machine, change the port mapping to `"127.0.0.1:9000:3000"` so that nobody can go around it.

## Staging

`deploy/staging` is a second setup with its own `.env`. It keeps its database in `data/postgres` and also opens PostgreSQL on `127.0.0.1:5433`.

```bash
cp .env.example deploy/staging/.env   # set NODE_ENV=staging
npm run staging:build
./scripts/manage.sh seed --env=staging
./scripts/manage.sh demo --env=staging
```

`seed` creates a demo project with the login `demo@example.com` / `demo`, and sets the admin password to `ADMIN_PASSWORD`. Without that variable it generates a password and prints it. `demo` sends live events until you stop it.

## Backups

A compressed dump is written to `backups/` at every start and every 24 hours after that. To make one now:

```bash
./scripts/manage.sh backup --env=prod
```

Restoring replaces the current data:

```bash
gunzip -c backups/tracker_20260101_020000.sql.gz | \
  docker compose -f deploy/prod/docker-compose.yml --env-file deploy/prod/.env exec -T app \
  sh -c '. ut-env && pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL"'
```

Copy the backups to another machine as well. A backup on the same disk does not help when that disk fails.

## Updating

```bash
git pull
npm run prod:build
```

Database migrations run on start. Buffered events are written to the database before the old container stops.

### From the setup with several containers

Earlier versions ran nginx, the server, the dashboard, PostgreSQL and Redis separately. The new container uses the same database files, so nothing has to be converted. With the old containers still running:

```bash
bash scripts/migrate-to-single-container.sh --env=prod
```

The script builds the new image, writes a backup, stops the old containers, starts the new one and compares the row counts. Expect a minute of downtime. Settings that start with `REDIS_` are no longer used.

## Using your own PostgreSQL

Set `DATABASE_URL` on the container and the bundled database is not started. Add a `docker-compose.override.yml`:

```yaml
services:
  app:
    environment:
      DATABASE_URL: postgres://user:password@db.example.com:5432/tracker
```

PostgreSQL 15 is the version we test with.

## Country detection

Create a free [MaxMind GeoLite2](https://www.maxmind.com/en/geolite2/signup) licence key, set `MAXMIND_LICENSE_KEY` and rebuild. Only the two-letter country code is stored. Without a key, events have no country.

To update the country database later, replace `GeoLite2-Country.mmdb` in the `geoip_data` volume and restart the container.

## Troubleshooting

| Problem | What to check |
|---|---|
| 502 from the proxy | `./scripts/manage.sh ps --env=prod` and `./scripts/manage.sh logs --env=prod` |
| Live updates do not work | `CORS_ORIGINS` must contain the exact address of the dashboard, and the proxy must pass WebSocket connections through |
| Login works but the page reports a CORS error | Same setting: `CORS_ORIGINS`, including `https://` |
| All visitors have the same address | The proxy does not send `X-Forwarded-For` |
| Something in the database | `docker compose -f deploy/prod/docker-compose.yml --env-file deploy/prod/.env exec app ut psql` |

## Background jobs

| Job | Runs | What it does |
|---|---|---|
| Ingest buffer | Every 2 seconds or 500 events | Writes events in batches. Answers 503 with `Retry-After` when it is full. |
| Partition manager | Daily | Creates the monthly partitions of the events table |
| Retention | Daily | Drops partitions older than the retention period |
| Uptime checker | Every 5 minutes | Notices projects that went silent |
| Anomaly and error spike detectors | Periodically | Compare current numbers with the recent past and send alerts |
| Webhook dispatcher | On events | Delivers alerts and retries webhooks that failed |

`/health` reports the state of each job.
