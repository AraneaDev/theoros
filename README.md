# Usage Tracker

Self-hosted web analytics and error tracking. One container, one port, your own database.

![Overview tab with visitors, page views and a trend chart](docs/public/screenshots/overview.png)

- **Analytics**: visitors, pages, sessions, devices, countries, referrers and UTM campaigns
- **Behaviour**: scroll depth, clicks, forms, funnels, cohorts and a map of the paths visitors take
- **Errors and speed**: JavaScript and server errors with stack traces, Core Web Vitals
- **Alerts**: goals, anomalies, error spikes and downtime, sent to webhooks
- **Privacy**: no cookies, no session replay, IP addresses are not stored with events, personal data is filtered in the browser

The browser script has no dependencies. There are server SDKs for Node.js, PHP, Python and .NET.

## Quick start

You need Docker with Docker Compose.

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker

cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 48)
TOTP_ENCRYPTION_KEY=$(openssl rand -hex 32)
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=$(openssl rand -hex 12)
EOF

docker compose up -d --build
```

Open http://localhost:9000 and log in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`. To look around with demo data first:

```bash
./scripts/manage.sh seed
```

For a real server, follow the [deployment guide](docs/en/manual/deployment.md). It covers HTTPS, backups, updates and moving over from the older setup with several containers.

## Track a website

Create a project in the dashboard and put its key in your pages:

```html
<script src="https://analytics.example.com/t.js" data-key="YOUR_PROJECT_KEY"></script>
```

Page views, clicks, scroll depth, forms, errors and Web Vitals are collected from then on, also in single-page apps. Your own events:

```js
window.tracker.track('signup', { plan: 'pro' });
```

All options are in the [SDK documentation](docs/en/manual/sdk-integration.md). For servers, see [Node.js](sdk/node), [PHP](sdk/php), [Python](sdk/python) and [.NET](sdk/dotnet).

## How it works

```mermaid
flowchart LR
    Site["Your website + t.js"] -->|"POST /ingest"| Server
    Dashboard["Dashboard in the browser"] <-->|"/api, /api/ws"| Server
    subgraph Container["One container, port 9000"]
        Server["Fastify server"] --> Buffer["Write buffer"] --> DB[("PostgreSQL 15")]
        Server --> DB
    end
```

The Node server handles the API and live updates, and serves the dashboard, `t.js` and the docs. Events are buffered, with a log on disk in case of a crash, and written in batches to a table that is partitioned by month. Old data is removed by dropping partitions.

| Folder | Contents |
|---|---|
| `server/` | Fastify API, background jobs, migrations |
| `dashboard/` | Vue 3 app |
| `sdk/` | Browser, Node.js, PHP, Python and .NET SDKs |
| `docs/` | Documentation in English and Dutch, served at `/docs/` |
| `docker/` | Scripts that run inside the container |
| `deploy/` | Compose files for staging and production |
| `e2e/` | Playwright tests |

## Everyday commands

Add `--env=staging` or `--env=prod` to target another environment.

```bash
./scripts/manage.sh logs                                    # follow the logs
./scripts/manage.sh health                                  # is it up?
./scripts/manage.sh backup                                  # write a backup now (staging and prod)
./scripts/manage.sh admin:create -- you@example.com "password"
./scripts/manage.sh reset-password -- you@example.com "password"
./scripts/manage.sh --help                                  # everything else
```

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup with hot reload, tests and code style. Report security problems as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
