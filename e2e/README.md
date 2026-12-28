# E2E Tests

End-to-end tests and visual regression testing using Playwright.

## Tech Stack

- **Playwright** for browser automation
- **TypeScript** for test scripts

## Project Structure

```
e2e/
├── tests/
│   ├── screenshots.spec.ts        # Demo user screenshot tests
│   ├── screenshots-admin.spec.ts  # Admin screenshot tests (requires 2FA)
│   └── journey.spec.ts            # User journey tests
├── screenshots/                   # Captured screenshots
├── test-results/                  # Test artifacts
└── playwright.config.ts           # Playwright config
```

## Prerequisites

- The app running with `DISABLE_RATE_LIMIT=true` and demo data (see [CONTRIBUTING.md](../CONTRIBUTING.md))
- `ADMIN_PASSWORD` set to the admin password of that app
- `BASE_URL` if it is not on `http://localhost:9000`

## Running Tests

```bash
# Install dependencies
npm install

# Run all tests
npx playwright test

# Run demo screenshots only (no 2FA needed)
npx playwright test tests/screenshots.spec.ts

# Run admin screenshots only (requires 2FA backup/restore)
npx playwright test tests/screenshots-admin.spec.ts

# Run with UI mode
npx playwright test --ui

# Run headed (visible browser)
npx playwright test --headed

# Generate report
npx playwright show-report
```

## Test Viewport

All screenshots are captured at 2560x1440 (1440p / QHD).

## Test Scenarios

### Demo Screenshot Tests (`screenshots.spec.ts`)

Runs as the demo user — no 2FA manipulation needed.

- **All tabs** - Overview, Pages, Sessions, Engagement, Attribution, Custom Events, Funnels, Analytics, Journey Map, Performance, Errors, Data, Settings
- **Expanded details** - Page and session expansion
- **Journey map** - 2D and 3D views with Sankey/Table panels
- **Modals** - Share, Change Password, API Key, Date Range Picker
- **Login page**

### Admin Screenshot Tests (`screenshots-admin.spec.ts`)

Runs as the admin user — requires 2FA backup/restore (handled by `scripts/screenshots.sh`).

- **2FA setup** - TOTP enrollment screen
- **Admin Users** - User management tab
- **Admin Invites** - Invite token management tab
- **Admin Settings** - System settings tab
- **Admin Data Retention** - Retention management tab

### Journey Tests

- Login flow
- Project selection
- Tab navigation
- Data visualization

## Screenshot output

Screenshots are written to `docs/public/screenshots/`.

## Debugging

```bash
# Debug mode
npx playwright test --debug

# Trace viewer
npx playwright test --trace on
npx playwright show-trace trace.zip

# Slow motion
npx playwright test --headed --slow-mo=500
```

## Test Accounts

| Role | Email | Password |
|------|-------|----------|
| Demo | demo@example.com | demo |
| Admin | admin@example.com | `ADMIN_PASSWORD` |
