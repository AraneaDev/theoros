---
title: CLI commands
description: Reference for all CLI commands available through npm scripts and the unified manage.sh script for managing Usage Tracker environments.
---

# CLI commands

Usage Tracker provides both npm scripts and a unified CLI (`manage.sh`) for common administrative and development tasks. Run these commands from the project root directory.

## Unified CLI (manage.sh)

The `manage.sh` script is the recommended way to manage all environments. It supports dev, staging, and production via the `--env` flag:

```bash
./scripts/manage.sh <command> [--env=dev|staging|prod] [-- extra args...]
```

| Command | Description |
|---|---|
| `seed` | Seed the database with demo data. |
| `demo` | Run continuous demo event generator. Pass `-- --once` for a single batch. |
| `logs` | Follow logs from all services. |
| `stop` | Stop all services. |
| `ps` | Show container status. |
| `build` | Build and start services (detached). |
| `up` | Start services without rebuilding (detached). |
| `health` | Check API health endpoint. |
| `admin:create` | Create an admin user. Usage: `-- email "password"` |
| `reset-password` | Reset a user's password. Usage: `-- email "password"` |
| `reset-2fa` | Reset a user's two-factor authentication. Usage: `-- email` |
| `backup` | Write a database backup to `backups/` now. |
| `db:reset` | Truncate all database tables (requires confirmation). |
| `screenshots` | Capture all dashboard screenshots (demo + admin). |
| `screenshots:demo` | Capture demo screenshots only. |
| `screenshots:admin` | Capture admin screenshots only. |
| `install` | Install dependencies for all packages. |
| `setup-hooks` | Lint and type-check on every commit (sets git `core.hooksPath`). |

### Examples

```bash
# Seed demo data in dev (default)
./scripts/manage.sh seed

# Seed demo data in staging
./scripts/manage.sh seed --env=staging

# Create admin in production
./scripts/manage.sh admin:create --env=prod -- admin@example.com "MyPass123!"

# Follow production logs
./scripts/manage.sh logs --env=prod

# Send one batch of demo events
./scripts/manage.sh demo -- --once

# Show staging container status
./scripts/manage.sh ps --env=staging

# Reset password in staging
./scripts/manage.sh reset-password --env=staging -- user@example.com "NewPass123!"
```

## npm scripts

### Development

| Command | Description |
|---|---|
| `npm run dev` | Start all services in development mode (docker compose with build). |
| `npm run stop` | Stop all dev services. |
| `npm run logs` | Follow live log output from all dev containers. |

### Staging

| Command | Description |
|---|---|
| `npm run staging` | Start staging services (detached, no rebuild). |
| `npm run staging:build` | Build and start staging services (detached). |
| `npm run staging:stop` | Stop staging services. |

### Production

| Command | Description |
|---|---|
| `npm run prod` | Start production services (detached, no rebuild). |
| `npm run prod:build` | Build and start production services (detached). |
| `npm run prod:stop` | Stop production services. |

### Testing

| Command | Description |
|---|---|
| `npm test` | Run the full test suite (server, dashboard, browser SDK, Node SDK). |
| `npm run test:server` | Run server unit tests only. |
| `npm run test:dashboard` | Run dashboard unit tests only. |
| `npm run test:sdk` | Run browser SDK unit tests only. |
| `npm run test:sdk:node` | Run Node SDK unit tests only. |
| `npm run test:e2e` | Run Playwright end-to-end tests. |

### Building

| Command | Description |
|---|---|
| `npm run sdk:build` | Build the browser tracking SDK (`t.js`). |
| `npm run sdk:zips` | Build SDK download zips (PHP, Node, Python, .NET). |
| `npm run build:all` | Build all packages (SDK, server, dashboard, docs, SDK zips). |
| `npm run install:all` | Install dependencies for all packages. |

### Documentation

| Command | Description |
|---|---|
| `npm run docs:dev` | Start VitePress dev server for docs. |
| `npm run docs:build` | Build the VitePress docs (output: `docs/.vitepress/dist`). |
| `npm run docs:preview` | Preview the built docs locally. |

### Code quality

These commands are run from the respective package directories:

| Command | Description |
|---|---|
| `cd server && npm run lint` | Lint server code. |
| `cd dashboard && npm run lint` | Lint dashboard code. |
| `cd server && npm run typecheck` | Type-check server code. |
| `cd dashboard && npx vue-tsc -b --noEmit` | Type-check dashboard code. |

<HighlightBox type="warning" title="Warning">
`./scripts/manage.sh db:reset` truncates all 12 database tables (funnel_results, funnels, goals, webhooks, event_definitions, daily_aggregates, annotations, project_members, settings, events, projects, users), permanently removing all data. This cannot be undone. Only use this command if you are certain you want to start from a completely clean state.
</HighlightBox>
