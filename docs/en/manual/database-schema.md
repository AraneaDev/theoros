---
title: Database schema
description: Complete database schema reference for Usage Tracker, covering all tables, columns, types, and relationships.
---

# Database schema

Usage Tracker uses PostgreSQL with migrations that run automatically on server startup. The `events` table uses monthly range partitioning on `created_at` for efficient data retention. When it is time to clean up old data, entire partitions are dropped rather than running row-level deletes.

## Tables

### users

User accounts for dashboard access.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primary key |
| `email` | VARCHAR(255) | | Unique email address |
| `password_hash` | VARCHAR(255) | | Bcrypt hash (12 rounds) |
| `role` | VARCHAR(50) | `'user'` | `admin` or `user` |
| `disabled` | BOOLEAN | `false` | Account disabled by admin |
| `totp_secret` | VARCHAR(255) | `NULL` | Encrypted TOTP secret for 2FA |
| `totp_enabled` | BOOLEAN | `false` | Whether 2FA is active |
| `backup_codes` | TEXT | `NULL` | JSON array of hashed backup codes |
| `token_valid_after` | TIMESTAMPTZ | `NULL` | Tokens issued before this time are invalid |
| `failed_login_attempts` | INT | `0` | Consecutive failed login attempts |
| `locked_until` | TIMESTAMPTZ | `NULL` | Account locked until this time (after 10 failures) |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Account creation time |

### projects

Tracked websites/applications.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primary key |
| `name` | VARCHAR(255) | | Project name |
| `api_key` | VARCHAR(255) | | Unique API key for SDK/ingestion |
| `owner_id` | UUID | | FK to `users.id` |
| `previous_api_key` | VARCHAR(255) | `NULL` | Previous key during rotation grace period |
| `previous_key_expires_at` | TIMESTAMPTZ | `NULL` | When the previous key expires |
| `key_rotated_at` | TIMESTAMPTZ | `NULL` | Last key rotation timestamp |
| `silence_threshold_minutes` | INT | `360` | Minutes without events before marked "silent" (5-1440) |
| `is_demo` | BOOLEAN | `false` | Demo project flag |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Project creation time |

### events (partitioned)

All tracked events. Range-partitioned by `created_at` into monthly partitions (e.g., `events_2026_01`, `events_2026_02`). New partitions are created automatically by the partition manager service.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` |
| `session_id` | VARCHAR(255) | | Session identifier |
| `event_type` | VARCHAR(50) | | Event type (pageview, click, scroll, form, error, custom, etc.) |
| `element_selector` | TEXT | `NULL` | CSS selector of interacted element |
| `payload` | JSONB | `NULL` | Event-specific data (URL, coordinates, metrics, etc.) |
| `country_code` | VARCHAR(2) | `NULL` | ISO country code from GeoIP lookup |
| `visitor_id` | VARCHAR(64) | `NULL` | Persistent visitor identifier |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Event timestamp (partition key) |

15 event types: `pageview`, `click`, `scroll`, `form`, `input`, `change`, `focus`, `blur`, `submit`, `error`, `custom`, `context`, `performance`, `outbound`, `unknown`.

### project_members

Shared project access (role-based).

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `user_id` | UUID | | FK to `users.id` (CASCADE) |
| `role` | VARCHAR(50) | `'viewer'` | `viewer` or `editor` |
| `invited_by` | UUID | `NULL` | FK to `users.id` |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Membership creation time |

Unique constraint on `(project_id, user_id)`.

### goals

Conversion goals.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `name` | VARCHAR(255) | | Goal name |
| `goal_type` | VARCHAR(50) | | `pageview`, `click`, or `custom_event` |
| `match_pattern` | TEXT | | Pattern to match against |
| `match_mode` | VARCHAR(20) | `'contains'` | `exact`, `contains`, or `regex` |
| `target` | INT | `NULL` | Target count for completion |
| `completed_at` | TIMESTAMPTZ | `NULL` | When the goal target was reached |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |

### funnels

Saved conversion funnels.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `name` | VARCHAR(255) | | Funnel name |
| `description` | TEXT | `NULL` | Optional description |
| `steps` | JSONB | | Array of funnel step definitions |
| `time_window_seconds` | INT | `1800` | Max time between first and last step (default 30 min) |
| `strict_order` | BOOLEAN | `true` | Whether steps must occur in exact order |
| `created_by` | UUID | `NULL` | FK to `users.id` |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Creation time |
| `updated_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Last update time |

### event_definitions

Custom event type definitions.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `name` | VARCHAR(255) | | Event name (unique per project) |
| `display_name` | VARCHAR(255) | `NULL` | Human-readable display name |
| `description` | TEXT | `NULL` | Description of the event |
| `category` | VARCHAR(100) | `NULL` | Event category |
| `color` | VARCHAR(7) | `NULL` | Hex color code for charts |
| `expected_attributes` | JSONB | `NULL` | Array of `{key, type}` defining expected payload attributes |
| `is_conversion` | BOOLEAN | `false` | Whether this event counts as a conversion |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Creation time |
| `updated_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Last update time |

Unique constraint on `(project_id, name)`.

### webhooks

Webhook configurations for notifications.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `url` | TEXT | | Webhook delivery URL |
| `secret` | VARCHAR(255) | `NULL` | HMAC-SHA256 signing secret |
| `events` | TEXT[] | | Array of event triggers (e.g., `error_spike`, `uptime_silent`) |
| `enabled` | BOOLEAN | `true` | Whether the webhook is active |
| `consecutive_failures` | INT | `0` | Failure count (circuit breaker at 10) |
| `last_failure_at` | TIMESTAMPTZ | `NULL` | Last failure timestamp |
| `disabled_at` | TIMESTAMPTZ | `NULL` | When auto-disabled due to failures |
| `recovery_attempts` | INT | `0` | Recovery probe attempts |
| `type` | VARCHAR(20) | `'generic'` | Platform type: `slack`, `discord`, `teams`, `google_chat`, `generic` |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |

### annotations

Chart annotations for marking events on trend charts.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `user_id` | UUID | | FK to `users.id` (CASCADE) |
| `timestamp` | TIMESTAMPTZ | | Annotation date/time |
| `content` | TEXT | | Annotation text (max 500 characters) |
| `category` | TEXT | `NULL` | Annotation category (e.g., deployment, incident, experiment). Added in migration 035. |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |

### saved_views

Saved dashboard views (filters, date range, tab).

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `user_id` | UUID | | FK to `users.id` (CASCADE) |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `name` | VARCHAR(100) | | View name |
| `config` | JSONB | | Saved filters, date range, active tab |
| `is_default` | BOOLEAN | `false` | Whether this is the user's default view for this project |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |
| `updated_at` | TIMESTAMPTZ | `NOW()` | Last update time |

### anomaly_config

Anomaly detection thresholds per project.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `metric` | VARCHAR(50) | | Metric type: `traffic`, `conversion`, or `performance` |
| `enabled` | BOOLEAN | `true` | Whether detection is active for this metric |
| `threshold_pct` | INT | `50` | Percentage change threshold to trigger alert |
| `cooldown_minutes` | INT | `60` | Minimum minutes between alerts |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |

Unique constraint on `(project_id, metric)`.

### report_schedules

Scheduled report delivery via webhooks.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `webhook_id` | UUID | | FK to `webhooks.id` (CASCADE) |
| `frequency` | VARCHAR(20) | | `daily`, `weekly`, or `monthly` |
| `day_of_week` | INT | `NULL` | Day of week for weekly reports (0=Sunday) |
| `day_of_month` | INT | `NULL` | Day of month for monthly reports |
| `hour_utc` | INT | `9` | Hour in UTC to send the report |
| `enabled` | BOOLEAN | `true` | Whether the schedule is active |
| `last_sent_at` | TIMESTAMPTZ | `NULL` | Last delivery timestamp |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |

### invite_tokens

Invitation tokens for onboarding new users.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primary key |
| `token` | VARCHAR(64) | | Unique token (32 random hex bytes) |
| `email` | VARCHAR(255) | `NULL` | Optional: lock invite to a specific email |
| `role` | VARCHAR(50) | `'user'` | Role assigned to the invited user |
| `created_by` | UUID | `NULL` | FK to `users.id` |
| `expires_at` | TIMESTAMPTZ | | Token expiration time |
| `used_at` | TIMESTAMPTZ | `NULL` | When the token was used |
| `used_by` | UUID | `NULL` | FK to `users.id` |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Creation time |

### settings

System-level admin settings (key-value store).

| Column | Type | Default | Description |
|---|---|---|---|
| `key` | VARCHAR(100) | | Primary key (setting name) |
| `value` | JSONB | | Setting value |
| `updated_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Last update time |
| `updated_by` | UUID | `NULL` | FK to `users.id` |

### bug_reports

Bug reports linked to error fingerprints.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `user_id` | UUID | | FK to `users.id` (CASCADE) |
| `title` | VARCHAR(255) | | Report title |
| `markdown` | TEXT | | Report body in Markdown |
| `error_fingerprint` | VARCHAR(255) | `NULL` | Linked error fingerprint |
| `error_message` | TEXT | `NULL` | Associated error message |
| `error_filename` | TEXT | `NULL` | Source filename of the error |
| `status` | VARCHAR(50) | `'open'` | `open`, `in_progress`, `resolved`, or `wont_fix` |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |
| `updated_at` | TIMESTAMPTZ | `NOW()` | Last update time |

### source_maps

Uploaded source maps for error stack trace resolution.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `filename` | VARCHAR(500) | | Source file name |
| `version` | VARCHAR(100) | `NULL` | Release version tag |
| `source_map` | JSONB | | Source map JSON data |
| `created_at` | TIMESTAMPTZ | `NOW()` | Upload time |

Unique constraint on `(project_id, filename, version)`.

### fingerprint_rules

Custom error grouping rules by regex pattern.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primary key |
| `project_id` | UUID | | FK to `projects.id` (CASCADE) |
| `pattern` | VARCHAR(500) | | Regex pattern to match error messages |
| `group_name` | VARCHAR(200) | | Name assigned to matching errors |
| `priority` | INT | `0` | Higher priority rules are evaluated first |
| `created_at` | TIMESTAMPTZ | `NOW()` | Creation time |

### system_logs

Server-side system log entries.

| Column | Type | Default | Description |
|---|---|---|---|
| `id` | BIGSERIAL | | Primary key (auto-increment) |
| `level` | TEXT | `'info'` | Log level: `debug`, `info`, `warn`, `error`, `fatal` |
| `service` | TEXT | `'server'` | Service name |
| `message` | TEXT | `NULL` | Log message |
| `meta` | JSONB | `'{}'` | Structured metadata |
| `created_at` | TIMESTAMPTZ | `NOW()` | Log timestamp |

## Data Optimization

- **Monthly partitioning** - The events table is range-partitioned by month. Queries for specific date ranges only scan the relevant partitions. Old partitions are dropped (not row-level deleted) for fast retention cleanup.
- **Query cache** - An in-memory LRU cache stores expensive query results. It is cleared automatically when new data arrives.
- **Error payload indexes** - GIN indexes on error source/severity and fingerprint fields accelerate error filtering, grouping, and spike detection (see Migration 036 above).
