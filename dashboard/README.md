# Dashboard

Vue 3 SPA for analytics visualization and project management.

## Tech Stack

- **Vue 3** with Composition API
- **TypeScript** for type safety
- **Vite** for build tooling
- **Tailwind CSS** for styling
- **Chart.js** for data visualization
- **Vitest** for testing

## Project Structure

```
dashboard/
├── src/
│   ├── components/          # Vue components
│   │   ├── Dashboard.vue    # Main dashboard with tabs
│   │   ├── PageStats.vue    # Pages analytics
│   │   ├── SessionList.vue  # Session browser
│   │   ├── JourneyMap.vue   # User flow visualization
│   │   └── __tests__/       # Component tests
│   ├── composables/         # Reusable composition functions
│   │   ├── useWebSocket.ts  # WebSocket connection
│   │   └── useRealtimeStats.ts
│   ├── api.ts              # API client
│   ├── App.vue             # Root component
│   └── main.ts             # Entry point
├── public/                  # Static assets
└── index.html              # HTML template
```

## Development

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Type check
npx vue-tsc -b --noEmit

# Lint
npm run lint

# Run tests
npm test

# Run tests in watch mode
npm test -- --watch

# Build for production
npm run build
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_URL` | `/api` | API base URL |
| `VITE_TRACKER_PROJECT_KEY` | - | API key for self-tracking |

## Dashboard Tabs

| Tab | Description |
|-----|-------------|
| **Overview** | Key metrics, trends, event distribution |
| **Pages** | Page analytics with bounce rates, entry/exit pages |
| **Sessions** | Session browser with timeline and stats |
| **Engagement** | User engagement metrics and form analytics |
| **Journey Map** | User flow visualization (2D/3D) |
| **Performance** | Core Web Vitals and load times |
| **Errors** | JavaScript error tracking |
| **Data** | Raw event browser and data management |

## Testing

Tests use Vitest with happy-dom environment.

```bash
# Run all tests
npm test

# Run specific test file
npx vitest run src/components/__tests__/Dashboard.test.ts

# Run with coverage
npm test -- --coverage
```

## Build Output

Production build outputs to `dist/` folder:
- `index.html` - Entry HTML
- `assets/` - JS and CSS bundles

## Component Architecture

```mermaid
flowchart TB
    App[App.vue]
    App --> Login[Login.vue]
    App --> Projects[ProjectList.vue]
    App --> Dashboard[Dashboard.vue]

    Dashboard --> Overview[OverviewTab]
    Dashboard --> Pages[PageStats.vue]
    Dashboard --> Sessions[SessionList.vue]
    Dashboard --> Engagement[EngagementTab.vue]
    Dashboard --> Journey[JourneyMap.vue]
    Dashboard --> Performance[PerformanceTab.vue]
    Dashboard --> Errors[ErrorsTab.vue]
    Dashboard --> Data[DataTab.vue]

    Sessions --> Timeline[SessionTimeline.vue]
```
