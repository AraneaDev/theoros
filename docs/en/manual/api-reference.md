---
title: API reference
description: Complete REST API reference for Usage Tracker, covering authentication, event ingestion, statistics, goals, webhooks, annotations, funnels, and administration endpoints.
---

# API reference

Usage Tracker exposes a versioned REST API under `/api/v1/`. All authenticated endpoints require a valid JWT token in the `Authorization: Bearer <token>` header unless noted otherwise. Event ingestion endpoints use API key authentication instead.

## Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | None | Authenticate with email and password. Returns a JWT token or a pending 2FA token. |
| `POST` | `/api/v1/auth/logout` | JWT | Invalidate all tokens for the current user. |
| `POST` | `/api/v1/auth/refresh` | JWT | Issue a fresh JWT token with an extended expiration. |
| `POST` | `/api/v1/auth/register` | None | Register a new user account. Requires open registration or a valid invite token. |
| `GET` | `/api/v1/auth/registration-status` | None | Check if public registration is enabled. |
| `GET` | `/api/v1/auth/demo-exists` | None | Check if a demo account exists. |

## Two-Factor Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/auth/2fa/setup` | Pending 2FA | Generate a TOTP secret and QR code for 2FA setup. |
| `POST` | `/api/v1/auth/2fa/verify-setup` | Pending 2FA | Verify the first TOTP code and enable 2FA. Returns backup codes. |
| `POST` | `/api/v1/auth/2fa/verify` | Pending 2FA | Verify a TOTP code or backup code during login. |

## Account

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/account/profile` | JWT | Get the current user's profile (id, email, role, totp_enabled, created_at). |
| `PUT` | `/api/v1/account/password` | JWT | Change the current user's password. Requires the current password for verification. |

## Projects

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/projects` | JWT | List all projects accessible to the current user. |
| `POST` | `/api/v1/projects` | JWT | Create a new project with a generated API key. |
| `DELETE` | `/api/v1/projects/:id` | JWT (owner) | Delete a project and all its data. |
| `GET` | `/api/v1/projects/:id/settings` | JWT | Get project settings (name, silence threshold). |
| `PUT` | `/api/v1/projects/:id/name` | JWT (owner) | Rename a project. |
| `PUT` | `/api/v1/projects/:id/silence-threshold` | JWT (owner) | Update the silence threshold (5-1440 minutes). |
| `GET` | `/api/v1/projects/:id/api-key` | JWT (owner) | Retrieve the project API key. |
| `POST` | `/api/v1/projects/:id/rotate-key` | JWT (owner) | Rotate the API key with an optional grace period (0-168 hours). |
| `DELETE` | `/api/v1/projects/:id/revoke-previous-key` | JWT (owner) | Immediately revoke the previous API key. |
| `GET` | `/api/v1/projects/:id/key-status` | JWT (owner) | Get API key rotation status and expiration info. |
| `GET` | `/api/v1/projects/:id/health` | JWT | Get project health/uptime status (active/silent/inactive). |
| `GET` | `/api/v1/projects/health` | JWT | Get health status for all accessible projects. |
| `POST` | `/api/v1/projects/:id/test-event` | JWT | Send a synthetic test event for onboarding verification. |

## Project Members

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/projects/:id/members` | JWT | List the project owner and shared members. |
| `POST` | `/api/v1/projects/:id/members` | JWT (owner) | Add a member by email with a role (viewer or editor). |
| `PUT` | `/api/v1/projects/:id/members/:userId` | JWT (owner) | Change a member's role. |
| `DELETE` | `/api/v1/projects/:id/members/:userId` | JWT (owner) | Remove a member from the project. |

## Statistics

All statistics endpoints require JWT authentication and project access.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/stats/:projectId` | Overview statistics (total events, sessions, bounce rate, pages, etc.). Prior-period comparison data is now merged into the single response. |
| `GET` | `/api/v1/stats/:projectId/pages` | Page analytics (views, bounce rate, exit rate, scroll depth). |
| `GET` | `/api/v1/stats/:projectId/page-details` | Detailed per-page statistics. Query param: `url`. |
| `GET` | `/api/v1/stats/:projectId/sessions` | Session list with filtering and pagination. Query params: `sort` (duration, error_count, page_count), `session_id` (filter to specific session), `url` (filter by visited page). |
| `GET` | `/api/v1/stats/:projectId/sessions/:sessionId` | Individual session detail with the full event timeline. |
| `GET` | `/api/v1/stats/:projectId/performance` | Performance metrics (load time, FCP, LCP, CLS). Response includes `crossTab` (device + URL matrix), `slowestDelta` (performance degradation ranking), and `regressions` (baseline vs current comparison). |
| `GET` | `/api/v1/stats/:projectId/errors` | Error analysis (totals, trends, per-page breakdown, recent errors). Response includes `priorTotal` for prior-period comparison, error session rate, and `byPage` entries with pageviews and error_rate. |
| `GET` | `/api/v1/stats/:projectId/engagement` | Engagement metrics (scroll depth, clicks, form interactions). Includes form field metrics. |
| `GET` | `/api/v1/stats/:projectId/engagement/form-abandonment` | Form abandonment data by field. |
| `GET` | `/api/v1/stats/:projectId/flow` | User journey flow data for Sankey diagrams and path analysis. |
| `GET` | `/api/v1/stats/:projectId/attribution` | Attribution data (UTM parameters, referrers, channel grouping). Includes source quality scoring. |
| `GET` | `/api/v1/stats/:projectId/attribution/campaigns` | Campaign performance with conversion metrics. |
| `GET` | `/api/v1/stats/:projectId/visitors` | Visitor analytics (new vs returning, visit frequency). Response includes prior-period deltas. |
| `GET` | `/api/v1/stats/:projectId/click-patterns` | Click pattern analysis (rage clicks, dead clicks, quick clicks). |
| `GET` | `/api/v1/stats/:projectId/custom-events` | Custom event counts and attribute breakdowns. Includes prior-period comparison. |
| `GET` | `/api/v1/stats/:projectId/custom-events/trend` | Custom event trend over time. Query params: `name`, `granularity`. |
| `GET` | `/api/v1/stats/:projectId/custom-events/correlation` | Cross-event correlation analysis. Query param: `events`. |
| `GET` | `/api/v1/stats/:projectId/trends` | Time-series trend data with configurable granularity (day, week, month). Includes configurable breakdowns. |
| `GET` | `/api/v1/stats/:projectId/cohorts/:segment` | Retention cohort data. The `:segment` parameter accepts `week`, `source`, or `device` to segment the cohort matrix. |
| `GET` | `/api/v1/stats/:projectId/attribution/source-quality` | Traffic source quality ranking with engagement metrics per source. |
| `GET` | `/api/v1/stats/:projectId/engagement/form-fields` | Form-specific engagement metrics (form name, completion rate, time-to-submit). |
| `GET` | `/api/v1/stats/:projectId/page-details` | Expanded per-page statistics including scroll depth, performance metrics, error counts, top clicks, and form interactions. Query param: `url`. |
| `GET` | `/api/v1/stats/:projectId/sessions/duration-distribution` | Session duration histogram bucketed into time ranges. |
| `GET` | `/api/v1/stats/:projectId/errors/spikes` | Error spike detection results based on anomaly analysis. |
| `GET` | `/api/v1/stats/:projectId/errors/:fingerprint` | Error detail for a specific fingerprint, including trend data, affected sessions, related errors, and stack traces. |

## Funnels

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/stats/:projectId/funnels` | JWT | List all saved funnels for the project. |
| `POST` | `/api/v1/stats/:projectId/funnels` | JWT (project member) | Create a new funnel with defined steps. |
| `PUT` | `/api/v1/stats/:projectId/funnels/:funnelId` | JWT (project member) | Update a funnel's name, steps, or configuration. |
| `DELETE` | `/api/v1/stats/:projectId/funnels/:funnelId` | JWT (project member) | Delete a funnel. |
| `POST` | `/api/v1/stats/:projectId/funnels/analyze` | JWT | Run an ad-hoc funnel analysis without saving. |
| `GET` | `/api/v1/stats/:projectId/funnels/:funnelId/results` | JWT | Get results for a saved funnel with date/filter params. Response includes enhanced step analytics. |

## Goals

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/goals/:projectId` | JWT | List all goals with current statistics. |
| `POST` | `/api/v1/goals/:projectId` | JWT (editor+) | Create a conversion goal (pageview, click, or custom_event type). |
| `DELETE` | `/api/v1/goals/:projectId/:goalId` | JWT (editor+) | Delete a goal. |

## Webhooks

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/webhooks/:projectId` | JWT | List all webhooks for the project. |
| `POST` | `/api/v1/webhooks/:projectId` | JWT (owner) | Create a webhook. The type is auto-detected from the URL (slack, discord, teams, google_chat, generic). |
| `DELETE` | `/api/v1/webhooks/:projectId/:webhookId` | JWT (owner) | Delete a webhook. |
| `POST` | `/api/v1/webhooks/:projectId/:webhookId/test` | JWT (owner) | Send a test payload, formatted for the detected platform type. |
| `PATCH` | `/api/v1/webhooks/:projectId/:webhookId/enable` | JWT (owner) | Re-enable a disabled webhook and reset its failure count. |

## Annotations

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/annotations/:projectId` | JWT | List annotations within a date range. |
| `POST` | `/api/v1/annotations/:projectId` | JWT (editor+) | Create a chart annotation (max 500 characters). Accepts an optional `category` field (e.g., deployment, incident, experiment). |
| `PUT` | `/api/v1/annotations/:projectId/:annotationId` | JWT (annotation creator, project owner, or admin) | Update an annotation (timestamp, content, and/or category). |
| `DELETE` | `/api/v1/annotations/:projectId/:annotationId` | JWT (annotation creator, project owner, or admin) | Delete an annotation. |

## Event Definitions

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/event-definitions/:projectId` | JWT | List all event definitions for the project. |
| `POST` | `/api/v1/event-definitions/:projectId` | JWT (editor+) | Create an event definition (name, display_name, category, color, expected_attributes, is_conversion). |
| `PUT` | `/api/v1/event-definitions/:projectId/:id` | JWT (editor+) | Update an existing event definition. |
| `DELETE` | `/api/v1/event-definitions/:projectId/:id` | JWT (editor+) | Delete an event definition. |

## Saved Views

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/saved-views/:projectId` | JWT | List saved views for the current user in this project. |
| `POST` | `/api/v1/saved-views/:projectId` | JWT | Create a saved view (name, tab, date range, filters). Max 20 per user per project. |
| `PUT` | `/api/v1/saved-views/:viewId` | JWT | Update a saved view (rename or change default status). |
| `DELETE` | `/api/v1/saved-views/:viewId` | JWT | Delete a saved view. |

## Anomaly Detection

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/anomaly-config/:projectId` | JWT | Get anomaly detection config (traffic, conversion, performance thresholds). |
| `PUT` | `/api/v1/anomaly-config/:projectId` | JWT (owner) | Bulk-update anomaly detection configs. Accepts an array of `configs` with metric, enabled, threshold_pct, and cooldown_minutes. |

## Scheduled Reports

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/report-schedules/:projectId` | JWT | List report schedules for the project. |
| `POST` | `/api/v1/report-schedules/:projectId` | JWT (owner) | Create a report schedule (frequency, webhook target, day/hour). Max 5 per project. |
| `DELETE` | `/api/v1/report-schedules/:scheduleId` | JWT (owner) | Delete a report schedule. |

## GDPR / Data Subject Rights

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/data-subject/:projectId/access` | JWT | Data access request (Art. 15). Query params: `identifier`, `type` (session_id or visitor_id). Returns all events matching the identifier. |
| `DELETE` | `/api/v1/data-subject/:projectId/erase` | JWT | Data erasure request (Art. 17). Query params: `identifier`, `type` (session_id or visitor_id). Deletes all events matching the identifier and returns the count. |

## Data Management

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/data/:projectId/stats` | JWT | Event age distribution and storage overview. |
| `GET` | `/api/v1/data/:projectId/events` | JWT | Event browser with type and date filtering, plus pagination. |
| `GET` | `/api/v1/data/:projectId/metrics` | JWT | Storage metrics (payload size, event type distribution). |
| `GET` | `/api/v1/data/:projectId/export` | JWT (editor+) | Export events as JSON or CSV. Query params: `format`, `startDate`, `endDate`, `eventTypes`. |
| `DELETE` | `/api/v1/data/:projectId/events` | JWT (editor+) | Delete events (all, or older than N days). |

## Administration

All admin endpoints require JWT authentication with the admin role.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/admin/users` | List all users with pagination, search, and role filtering. |
| `POST` | `/api/v1/admin/users` | Create a new user (email, password, role). |
| `PUT` | `/api/v1/admin/users/:id` | Update a user (email, role, disabled status). |
| `DELETE` | `/api/v1/admin/users/:id` | Delete a user and cascade-delete all their owned data. |
| `POST` | `/api/v1/admin/users/:id/reset-password` | Reset a user's password. |
| `POST` | `/api/v1/admin/users/:id/reset-2fa` | Clear a user's TOTP secret and backup codes. |
| `GET` | `/api/v1/admin/settings` | List all system settings with their values, defaults, and categories. |
| `PUT` | `/api/v1/admin/settings/:key` | Update a system setting by key. |
| `DELETE` | `/api/v1/admin/settings/:key` | Reset a setting to its default value. |
| `GET` | `/api/v1/admin/retention` | Get data retention settings and event age statistics. |
| `POST` | `/api/v1/admin/retention/cleanup` | Delete old events (supports dry_run mode and partition drops). |
| `GET` | `/api/v1/admin/cache/stats` | Get query cache statistics (hits, misses, size). |
| `POST` | `/api/v1/admin/cache/clear` | Clear the entire query cache. |
| `GET` | `/api/v1/admin/buffer-stats` | Get ingest buffer statistics (pending events, flush count). |

## Invite Tokens

All invite endpoints require JWT authentication with the admin role.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/admin/invites` | List all invite tokens. |
| `POST` | `/api/v1/admin/invites` | Create an invite token (optional email lock, role, expiration from 1 to 720 hours). |
| `DELETE` | `/api/v1/admin/invites/:id` | Delete an invite token. |

## Bug Reports

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/bug-reports/:projectId` | JWT | List bug reports. Optional query params: `status` (open, in_progress, resolved, wont_fix), `fingerprint`. |
| `POST` | `/api/v1/bug-reports/:projectId` | JWT | Create a bug report (title, markdown, optional error_fingerprint, error_message, error_filename). Max 100 per project. |
| `PATCH` | `/api/v1/bug-reports/:projectId/:id` | JWT | Update bug report status (open, in_progress, resolved, wont_fix). |
| `DELETE` | `/api/v1/bug-reports/:projectId/:id` | JWT (creator or admin) | Delete a bug report. |

## Source Maps

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/source-maps/:projectId` | JWT | List uploaded source maps (id, filename, version, created_at). |
| `POST` | `/api/v1/source-maps/:projectId/upload` | JWT (editor+) | Upload a source map (filename, version, source_map JSON). Max 50MB. Upserts on conflict. |
| `POST` | `/api/v1/source-maps/:projectId/resolve` | JWT | Resolve stack frames using uploaded source maps. Body: `{ frames: [{ file, line, column }] }`. |
| `DELETE` | `/api/v1/source-maps/:projectId/:id` | JWT (editor+) | Delete a source map. |

## Fingerprint Rules

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/fingerprint-rules/:projectId` | JWT | List custom error grouping rules (ordered by priority). |
| `POST` | `/api/v1/fingerprint-rules/:projectId` | JWT (editor+) | Create a fingerprint rule (pattern regex, group_name, optional priority). Max 50 per project. |
| `DELETE` | `/api/v1/fingerprint-rules/:projectId/:ruleId` | JWT (editor+) | Delete a fingerprint rule. |

## Admin System Logs

All admin log endpoints require JWT authentication with the admin role.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/admin/logs` | Query system logs with pagination. Optional filters: `level`, `service`, `search`, `from`, `to`. |
| `GET` | `/api/v1/admin/logs/services` | List distinct service names for log filtering. |

## Event Ingestion

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/ingest` | API Key | Ingest events from the browser SDK. Max 100 events, max 100KB. Supports gzip. Requires the `X-API-Key` header or `key` query param. |
| `POST` | `/api/v1/events` | API Key | Server-side event ingestion. Max 500 events. Requires the `X-API-Key` header. See [Server-Side API](/en/manual/server-side-api). |

## SDK & System

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/sdk/sri` | None | Returns the SHA-384 integrity hash for the SDK bundle. |
| `GET` | `/health` | None | System health check. Returns `{ status, database, redis, buffer: { size, max, flushRate }, services }`. Checks DB connectivity, Redis availability, ingest buffer stats, and background service health (anomaly detection, error spike detection, goal completion detection). |
