# Contributing

## Setup

You need Docker with Docker Compose and Node.js 26 or newer.

```bash
git clone https://github.com/AraneaDev/theoros.git
cd theoros
cp .env.example .env       # fill in the empty values
npm run install:all
npm run setup-hooks        # lint and type-check on commit

npm run dev                # the whole app on http://localhost:9000
./scripts/manage.sh seed   # demo data, in a second terminal
```

For hot reload in the dashboard, leave the container running and start Vite. It sends API calls to the container:

```bash
npm run dev:dashboard      # http://localhost:5173
```

To run the server from source, point it at the database in the container:

```bash
DATABASE_URL="postgres://tracker:<POSTGRES_PASSWORD>@localhost:5433/tracker" \
JWT_SECRET=<JWT_SECRET> TOTP_ENCRYPTION_KEY=<TOTP_ENCRYPTION_KEY> PORT=3000 \
npm run dev:server
```

`./scripts/manage.sh --help` lists the commands for seeding, logs, backups and accounts. Add `--env=staging` or `--env=prod` for the setups in `deploy/`.

| Folder | Contents |
|---|---|
| `server/` | Fastify API, background jobs, migrations |
| `dashboard/` | Vue 3 app |
| `sdk/` | Browser, Node.js, PHP, Python and .NET SDKs |
| `docs/` | The pages of [theoros.aranea.dev](https://theoros.aranea.dev), in Markdown |
| `website/` | VitePress settings that turn `docs/` into that site |
| `docker/` | Scripts that run inside the container |
| `deploy/` | Installers, and Compose files for building from source |
| `e2e/` | Playwright tests |

## Tests

```bash
npm test                   # server, dashboard, browser SDK and Node SDK
npm run test:server        # or test:dashboard, test:sdk, test:sdk:node

cd server && npm run lint && npm run typecheck
cd server && npm run test:integration          # migrations on a real PostgreSQL
cd dashboard && npm run lint && npx vue-tsc -b --noEmit
scripts/test-db-upgrade.sh <image>             # PostgreSQL 15 to 18
```

The end-to-end tests log in more often than the rate limit allows, so start the app without it. `ADMIN_PASSWORD` must be the one from `.env`:

```bash
DISABLE_RATE_LIMIT=true docker compose up -d --build
./scripts/manage.sh seed
ADMIN_PASSWORD=<ADMIN_PASSWORD> npm run test:e2e
```

They clear the admin's two-factor setup, so do not run them against real data.

## Code

- TypeScript, except for the SDKs in other languages
- SQL uses parameters (`$1`, `$2`), never values pasted into the query
- No cookies, no fingerprinting, no session replay, no personal data
- Every screen works in dark and light

## Documentation

`npm run docs:dev` shows the site while you write. Add a new page to `docs/README.md`, which is also the menu. `node scripts/check-doc-kit.mjs` checks the texts against the [writing rules](https://ui-kit.aranea.dev/writing.html).

The banner, the marked parts of `README.md` and `website/kit/` come from [aranea-marketplace](https://github.com/AraneaDev/aranea-marketplace). Change them there.

## Pull requests

Branch from `main` and add tests for what you change. The title and every commit start with a type, as in `fix: keep the filter after a reload`. `feat` and `fix` end up in the changelog. Add `!` when somebody has to change something after updating, and say what.

## Releases

Release-please keeps a pull request open with the next version and its changelog. Merging it builds the image and the packages, and publishes them together.
