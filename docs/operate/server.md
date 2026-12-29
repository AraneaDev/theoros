# Run a server

## HTTPS

Put a web server in front of Theoros for HTTPS. Everything is on one port, so it needs one rule. It has to pass WebSocket connections through and send the address of the visitor in `X-Forwarded-For`.

**Caddy** does all of that by itself, including the certificate:

```text
stats.example.com {
    reverse_proxy 127.0.0.1:9000
}
```

**nginx**:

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

**Apache** 2.4.47 or newer, with `a2enmod proxy proxy_http proxy_wstunnel ssl headers`:

```apache
ProxyPreserveHost On
RequestHeader set X-Forwarded-For "expr=%{REMOTE_ADDR}"
RequestHeader set X-Forwarded-Proto "https"
ProxyPass / http://127.0.0.1:9000/ upgrade=websocket
ProxyPassReverse / http://127.0.0.1:9000/
```

Did you install without `--url`? Then set these in `.env` and run `docker compose up -d`:

```sh
CORS_ORIGINS=https://stats.example.com
THEOROS_LISTEN=127.0.0.1:9000
```

Theoros believes `X-Forwarded-For` only from a private or local address. A web server elsewhere on the internet does not count.

## Who can reach the port

`THEOROS_LISTEN` in `.env` decides that, not the address you open the dashboard on:

| Value | Who can reach it |
|---|---|
| `127.0.0.1:9000` | Only the machine itself |
| `9000` | Everyone who can reach the machine, on all its addresses. [Docker goes past firewalls such as ufw](https://docs.docker.com/engine/network/packet-filtering-firewalls/#docker-and-ufw). |

The installer picks the first one, unless `--url` is an `http://` address other than `localhost`. Version 1.1.1 and older also picked the second one without `--url`, and an update keeps your value. Run `docker compose up -d` after a change, and check it with:

```sh
docker compose port app 3000
```

It has to print `127.0.0.1:9000`, and not `0.0.0.0:9000`.

## Settings

They are in `.env`. Run `docker compose up -d` after a change.

| Setting | Default | What it does |
|---|---|---|
| `CORS_ORIGINS` | | Addresses the dashboard is opened on, separated by commas. Websites you track do not belong here. |
| `THEOROS_LISTEN` | `127.0.0.1:9000` | Address and port on this machine. A port alone is [open to the network](#who-can-reach-the-port). |
| `THEOROS_VERSION` | | Version of the image. The installer changes it. |
| `DATA_RETENTION_DAYS` | `90` | Days until events are deleted. The value in [System settings](users.md#system-settings) goes first. |
| `BACKUP_RETENTION_DAYS` | `30` | Days until backups are deleted |
| `MAXMIND_LICENSE_KEY` | | Turns on [country detection](#country-detection) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | | The first account. Has no effect once that account exists. |
| `POSTGRES_PASSWORD` | | Set when the database is made. Changing it here later breaks the connection. |
| `JWT_SECRET` | | Signs logins. A new value logs everyone out. |
| `TOTP_ENCRYPTION_KEY` | | Encrypts two-factor secrets. Do not lose or change it. |

## Backups

A compressed dump goes to `backups/` at every start and every 24 hours. Make one now with:

```sh
docker compose exec app ut backup
```

Copy them to another machine. A backup on the same disk is lost together with the disk.

To restore one, which **replaces the current data**:

```sh
gunzip -c backups/tracker_20270101_020000.sql.gz | docker compose exec -T app \
  bash -c '. ut-env && pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL"'
```

## Country detection

1. Make a free account at [MaxMind](https://www.maxmind.com/en/geolite2/signup) and create a licence key.
2. Set `MAXMIND_LICENSE_KEY` in `.env` and run `docker compose up -d`.

The container downloads the list of addresses and refreshes it at a start when it is older than 30 days. Only the code of the country is stored with an event.

## Your own PostgreSQL

With `DATABASE_URL` the database in the container stays off. Create `compose.override.yaml`:

```yaml
services:
  app:
    environment:
      DATABASE_URL: postgres://user:password@db.example.com:5432/tracker
```

Tests run on PostgreSQL 18. The dump in `backups/` is made with version 18 tools, so a newer server needs its own backups.

## Is it healthy?

`/health` answers with the state of the database, the buffer and the background jobs. `docker compose ps` shows the same in one word, and `docker compose logs -f` follows the log.

| Problem | Look at |
|---|---|
| The web server says 502 | `docker compose ps` and the log |
| No live updates, or a CORS error | `CORS_ORIGINS` has to be the exact address in your browser, with `https://`. The web server has to pass WebSocket connections. |
| No events from a website | The console of the browser. Do Not Track, an ad blocker, a wrong key or a plain `http://` address are the usual causes. |
| Every visitor has the same country | The web server does not send `X-Forwarded-For` |

> [!WARNING]
> Never start two containers on the same `data/` folder. Two databases writing to the same files destroy them.
