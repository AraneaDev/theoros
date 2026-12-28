# Contributing

## Setup

You need Docker with Docker Compose and Node.js 22 or newer.

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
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

## Tests

```bash
npm test                   # server, dashboard, browser SDK and Node SDK
npm run test:server        # or test:dashboard, test:sdk, test:sdk:node

cd server && npm run lint && npm run typecheck
cd dashboard && npm run lint && npx vue-tsc -b --noEmit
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
- Documentation exists in English and Dutch. Change both.

## Pull requests

Branch from `master`, add tests for what you change and describe what the change does. CI runs the checks above.
