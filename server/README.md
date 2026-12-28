# Server

Fastify REST API and WebSocket server for event ingestion and analytics.

## Tech Stack

- **Fastify** for HTTP server
- **PostgreSQL 15** for data storage
- **TypeScript** for type safety
- **WebSocket** for real-time updates
- **JWT** for authentication
- **Vitest** for testing

## Project Structure

```
server/
├── src/
│   ├── routes/
│   │   ├── auth.ts          # Login/register endpoints
│   │   ├── projects.ts      # Project CRUD
│   │   ├── stats.ts         # Analytics queries
│   │   ├── ingest.ts        # Event ingestion
│   │   └── admin.ts         # Admin endpoints
│   ├── websocket/
│   │   └── manager.ts       # WebSocket pub/sub
│   ├── middleware/
│   │   └── auth.ts          # JWT verification
│   ├── scripts/
│   │   ├── seed-demo.ts     # Demo data seeder
│   │   └── create-admin.ts  # Admin creation
│   ├── db.ts               # Database connection
│   ├── migrate.ts          # Schema migrations
│   ├── index.ts            # App entry point
│   └── test/               # Test files
├── scripts/
│   └── demo-events.ts      # Fake event generator
└── package.json
```

## Development

```bash
# Install dependencies
npm install

# Start dev server (with hot reload)
npm run dev

# Type check
npm run typecheck

# Lint
npm run lint

# Run tests
npm test

# Build for production
npm run build
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | - | PostgreSQL connection string |
| `JWT_SECRET` | Yes | - | JWT signing secret (32+ chars) |
| `PORT` | No | `3000` | Server port |
| `NODE_ENV` | No | `development` | Environment |
| `CORS_ORIGINS` | No | `localhost` | Allowed origins |
| `ADMIN_EMAIL` | Prod | - | Initial admin email |
| `ADMIN_PASSWORD` | Prod | - | Initial admin password |
| `DATA_RETENTION_DAYS` | No | `90` | Auto-delete threshold |
| `SDK_PATH` | No | - | Custom SDK dist path |

## API Routes

### Authentication
```
POST /api/v1/auth/login      # Login
POST /api/v1/auth/register   # Register (if enabled)
GET  /api/v1/auth/me         # Current user
```

### Projects
```
GET    /api/v1/projects      # List projects
POST   /api/v1/projects      # Create project
DELETE /api/v1/projects/:id  # Delete project
```

### Stats
```
GET /api/v1/stats/:id                    # Overview
GET /api/v1/stats/:id/pages              # Pages
GET /api/v1/stats/:id/sessions           # Sessions
GET /api/v1/stats/:id/sessions/:sid      # Session detail
GET /api/v1/stats/:id/flow               # Journey flow
GET /api/v1/stats/:id/errors             # Errors
GET /api/v1/stats/:id/performance        # Performance
GET /api/v1/stats/:id/engagement         # Engagement
```

### Admin
```
GET    /api/v1/admin/users   # List users
POST   /api/v1/admin/users   # Create user
DELETE /api/v1/admin/users/:id
GET    /api/v1/admin/stats   # System stats
```

### Event Ingestion
```
POST /ingest
Header: X-API-Key: <project_api_key>
Body: { events: [...], sessionId: "..." }
```

## WebSocket

Connect to `/ws` for real-time updates:

```javascript
ws.send(JSON.stringify({ type: 'authenticate', token: 'jwt...' }));
ws.send(JSON.stringify({ type: 'subscribe', projectId: 'uuid' }));
```

Message types received:
- `stats:quick` - Quick stats update
- `stats:full` - Full stats update
- `error:new` - New error event
- `active_sessions` - Active session count

## Database

### Migrations

Migrations run automatically on startup. Manual run:

```bash
DATABASE_URL="..." npm run migrate
```

### Schema

```mermaid
erDiagram
    users ||--o{ projects : owns
    projects ||--o{ events : contains
```

## Testing

```bash
# Run all tests
npm test

# Single test file
npx vitest run src/test/stats.test.ts

# Watch mode
npm test -- --watch
```

Tests use mocked database (see `src/test/setup.ts`).

## Scripts

### Create Admin

```bash
DATABASE_URL="..." npx tsx src/scripts/create-admin.ts email password
```

### Seed Demo Data

```bash
DATABASE_URL="..." JWT_SECRET="..." npx tsx src/scripts/seed-demo.ts
```

### Generate Demo Events

```bash
npx tsx scripts/demo-events.ts --key API_KEY --interval 2000
```

## Security

- Rate limiting: 100 req/min global, 10/min login
- CORS with configurable origins
- CSRF validation
- Input validation (UUID, email formats)
- Parameterized SQL queries
- Security headers (CSP, X-Frame-Options, etc.)
