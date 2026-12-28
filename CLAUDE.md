# Theoros - Developer Guide

## Project Structure

```
theoros/
├── server/          # Fastify + TypeScript API server
├── dashboard/       # Vue 3 + Tailwind SPA
├── sdk/             # All SDKs (browser, node, php, python)
├── shared/          # Shared TypeScript types
├── scripts/         # manage.sh CLI + helper scripts
├── docker/          # Scripts that run inside the container (start, backup, ut)
├── deploy/          # staging/ and prod/ docker-compose configs
├── docs/            # VitePress docs (EN + NL), served at /docs/
└── e2e/             # Playwright end-to-end tests
```

## Common Commands

```bash
# Development
npm run dev                          # Build and start the container on :9000
npm run dev:dashboard                # Vite with hot reload on :5173, API from the container
npm run stop                         # Stop services
npm run logs                         # Follow logs

# Staging/Production
npm run staging                      # Start staging
npm run staging:build                # Build and start staging
npm run staging:stop                 # Stop staging
npm run prod                         # Start production
npm run prod:build                   # Build and start production
npm run prod:stop                    # Stop production
./scripts/manage.sh <cmd> [--env=staging|prod]  # Unified CLI

# Testing
npm test                             # All unit tests (via scripts/test-all.sh)
npm run test:server                  # Server only
npm run test:dashboard               # Dashboard only
npm run test:sdk                     # SDK only
npm run test:e2e                     # Playwright e2e

# Code Quality
cd server && npm run lint            # Server lint
cd dashboard && npm run lint         # Dashboard lint
cd server && npm run typecheck       # Server type check
cd dashboard && npx vue-tsc -b --noEmit  # Dashboard type check

# Build
npm run sdk:build                    # Build SDK
npm run build:all                    # Build all packages
npm run install:all                  # Install deps in all packages

npm run setup-hooks                  # Lint + typecheck on commit
```

## manage.sh CLI

`./scripts/manage.sh <command> [--env=dev|staging|prod] [-- extra args...]`

| Command | Description |
|---|---|
| `seed` | Seed database with demo data (creates users, project, events) |
| `demo` | Run continuous demo event generator (`-- --once` for single batch) |
| `logs` | Follow logs from all services |
| `stop` | Stop all services |
| `ps` | Show container status |
| `build` | Build and start services (detached) |
| `up` | Start services without rebuilding (detached) |
| `health` | Check API health endpoint |
| `admin:create` | Create an admin user (`-- email "password"`) |
| `reset-password` | Reset a user's password (`-- email "password"`) |
| `reset-2fa` | Reset a user's two-factor authentication |
| `db:reset` | Truncate all database tables |
| `screenshots` | Capture dashboard screenshots |
| `install` | Install dependencies for all packages |
| `backup` | Write a database backup now |
| `setup-hooks` | Lint and typecheck on commit (`core.hooksPath`) |

Default environment is `dev`. Use `--env=staging` or `--env=prod` to target other environments.

## Key Architecture Decisions

- **One container, one port**: The root `Dockerfile` builds an image with PostgreSQL 18 and the Node server, which also serves the dashboard, SDK and docs (`server/src/static.ts`). Compose publishes it on 9000. Setting `DATABASE_URL` skips the bundled database.
- **Data directory is sacred**: PostgreSQL 18 lives in `18/` below the mounted directory. `docker/ut-upgrade-db` converts a version 15 directory on first start and keeps it in `15/`. Never run two containers on one data directory.
- **State in memory**: Query cache, ingest buffer and session tracking live in the server, with a WAL in `/data/wal` for crash recovery. Redis is optional (`REDIS_HOST`).
- **CORS**: `/ingest` and `/t.js` are open to every origin, the rest only to `CORS_ORIGINS` (`server/src/cors.ts`).
- **Strict CSP**: No inline scripts in the dashboard.
- **No session replay**: Privacy-first positioning. Session-level analytics is the ceiling.
- **Dark/light theme**: Toggle in header, defaults to system preference.
- **Parameterized SQL only**: All queries use $1, $2, etc. Never interpolate user input.
- **Monthly partitioning**: Events table is range-partitioned by `created_at`. Retention uses partition drops.
- **Webhook alerting over email**: More flexible, no SMTP infrastructure needed.

## Database

- PostgreSQL with monthly range partitions on `events` table
- Migrations auto-run on server startup (`server/src/migrations/`)
- Key tables: `users`, `projects`, `events` (partitioned), `goals`, `webhooks`

## Server Services (auto-start on boot)

- Ingest buffer: batch writes, backpressure (503 + Retry-After)
- Partition manager: auto-creates monthly partitions
- Retention scheduler: drops old partitions
- Uptime checker: monitors project activity
- Webhook dispatcher: fires on uptime/error/goal events

## Testing Patterns

- Vitest for all tests
- Server tests mock `../db.js` with `vi.mock`
- Dashboard tests use `@vue/test-utils` with `mount`/`shallowMount`
- All server, dashboard, and SDK tests should pass (no known pre-existing failures)

## Environment Files

- `deploy/staging/.env` — staging config
- `deploy/prod/.env` — production config
- Docker compose files reference these via `--env-file`
