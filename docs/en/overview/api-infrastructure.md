---
title: API & Infrastructure
description: REST API reference, deployment with Docker, and feature comparison with alternatives
---

# API & Infrastructure

## REST API Reference

The server exposes a comprehensive, versioned REST API (under `/api/v1/`) that powers the dashboard but is also available for integration with external tools.

### API Endpoints

| Category | Endpoint | Description |
| --- | --- | --- |
| **Auth** | `POST /auth/login` | Login with email/password |
| | `GET /auth/demo-exists` | Check if demo account exists |
| | `GET /auth/2fa/setup` | Set up 2FA (retrieve QR code and secret key) |
| | `POST /auth/2fa/verify-setup` | Verify 2FA setup with TOTP code |
| | `POST /auth/2fa/verify` | Verify 2FA login code |
| **Projects** | `GET /projects` | List all projects |
| | `POST /projects` | Create new project |
| | `DELETE /projects/:id` | Delete project |
| | `PUT /projects/:id/name` | Rename project |
| | `POST /projects/:id/rotate-key` | Rotate API key (optional: `gracePeriodHours`, 0-168 hours) |
| | `GET /projects/:id/health` | Project health (active/silent/inactive) |
| | `GET /projects/health` | Bulk health for all projects |
| | `POST /projects/:id/test-event` | Send synthetic test event |
| | `PUT /projects/:id/silence-threshold` | Set silence threshold |
| **Statistics** | `GET /stats/:id` | Complete overview |
| | `GET /stats/:id/pages` | Page statistics |
| | `GET /stats/:id/sessions` | Session list |
| | `GET /stats/:id/sessions/:sid` | Session details and timeline |
| | `GET /stats/:id/flow` | User journey flow |
| | `GET /stats/:id/performance` | Performance metrics |
| | `GET /stats/:id/errors` | Error analysis |
| | `GET /stats/:id/engagement` | Engagement metrics |
| | `GET /stats/:id/attribution` | Traffic source attribution & UTM analysis |
| | `GET /stats/:id/custom-events` | Custom event counts and attributes |
| | `GET /stats/:id/trends` | Trend analysis with configurable granularity |
| **Data** | `GET /data/:id/export` | Export (JSON/CSV) |
| | `GET /data/:id/events` | Event browser |
| | `GET /data/:id/metrics` | Storage metrics |
| | `DELETE /data/:id/events` | Delete events |
| **Admin** | `GET /admin/users` | All users |
| | `POST /admin/users` | Create user |
| | `PUT /admin/users/:id` | Edit user (change role, disable) |
| | `DELETE /admin/users/:id` | Delete user |
| | `POST /admin/users/:id/reset-password` | Reset password |
| | `POST /admin/users/:id/reset-2fa` | Reset 2FA |
| | `GET /admin/settings` | Get all system settings |
| | `PUT /admin/settings/:key` | Update setting |
| | `GET /admin/cache/stats` | Cache statistics |
| | `POST /admin/cache/clear` | Clear cache |
| **Account** | `GET /account/profile` | Get own profile |
| | `PUT /account/password` | Change own password |
| **Members** | `GET /projects/:id/members` | Get project members |
| | `POST /projects/:id/members` | Add member to project |
| | `PUT /projects/:id/members/:userId` | Change member role |
| | `DELETE /projects/:id/members/:userId` | Remove member from project |
| **Goals** | `GET /goals/:projectId` | Get goals (with statistics) |
| | `POST /goals/:projectId` | Create goal (pageview, click, custom event) |
| | `DELETE /goals/:projectId/:goalId` | Delete goal |
| **Webhooks** | `GET /webhooks/:projectId` | Get webhooks |
| | `POST /webhooks/:projectId` | Create webhook |
| | `DELETE /webhooks/:projectId/:webhookId` | Delete webhook |
| | `GET /stats/:id/cohorts/:segment` | Retention cohort data (week/source/device) |
| | `GET /stats/:id/attribution/source-quality` | Traffic source quality ranking |
| | `GET /stats/:id/engagement/form-fields` | Form-specific engagement metrics |
| | `GET /stats/:id/page-details` | Expanded page stats (scroll, perf, errors) |
| | `GET /stats/:id/sessions/duration-distribution` | Session duration histogram |
| | `GET /stats/:id/errors/spikes` | Error spike detection |
| | `GET /stats/:id/errors/:fingerprint` | Error detail (trend, sessions, related) |
| **Funnels** | `GET /stats/:id/funnels` | Get saved funnels |
| | `POST /stats/:id/funnels` | Save funnel |
| | `POST /stats/:id/funnels/analyze` | Analyze funnel |
| **Ingest** | `POST /ingest` | Receive events (SDK) |
| **Health** | `GET /health` | System health (checks DB and ingest buffer stats) |

### Ingest Specifications

- **Maximum 100 events** per request
- **Maximum 100KB** request size
- **Maximum 10KB** per event payload
- **Gzip support** - Automatic decompression of `Content-Encoding: gzip`
- **Timestamp validation** - Events must be within +/-1 year
- **15 event types** - pageview, click, scroll, form, input, change, focus, blur, submit, error, custom, context, performance, outbound, unknown

### Endpoint Highlights

Key capabilities across the stats endpoints:

| Endpoint | Capabilities |
| --- | --- |
| `GET /stats/:id/sessions` | Supports `sort`, `session_id`, `url` query params |
| `GET /stats/:id/errors` | Includes `priorTotal`, error rate, `byPage` with pageviews/error_rate |
| `GET /stats/:id/overview` | Prior-period comparison in a single response |
| `GET /stats/:id/performance` | Includes `crossTab`, `slowestDelta`, `regressions` |
| `GET /stats/:id/visitors` | Includes prior-period deltas |
| `GET /stats/:id/attribution` | Includes source quality scoring |
| `GET /stats/:id/engagement` | Includes form field metrics |
| `GET /stats/:id/funnels` | Per-step analytics |
| `GET /stats/:id/custom-events` | Prior-period comparison |
| `GET /stats/:id/trends` | Configurable breakdowns |
| `POST /annotations` | Supports `category` field |

## Deployment & Docker

Usage Tracker ships as one Docker container with PostgreSQL inside, on one port. You can have it running with a single command.

For full deployment instructions, environment variables and reverse proxy examples, see the [Deployment Guide](/en/manual/deployment). For available CLI commands, see [CLI Commands](/en/manual/cli-commands).

## Feature Comparison

For a detailed feature-by-feature comparison with Google Analytics, Plausible, and other alternatives, see the [Feature Comparison](/en/pitch/comparison).
