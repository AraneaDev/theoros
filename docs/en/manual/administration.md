---
title: Administration
description: Admin-only tools for user management, system configuration, invite tokens, data retention, and system health monitoring.
---

# Administration

The Administration section is only available to users with admin privileges. It covers user management, system configuration, and data retention.

## Dashboard

The **Dashboard** tab gives administrators a quick overview of the system: total users, projects, admin count and pending invites. It also shows the five most recent user registrations and a service status summary for the database, Redis and backend.

<ScreenshotPair dark="/screenshots/admin-dashboard.png" light="/screenshots/admin-dashboard-light.png" caption="The admin dashboard with key metrics and service status." />

## User management

Administrators can manage all user accounts from a central panel:

- **Create user** adds a new account with email and password.
- **Edit user** lets you modify user details such as name and role.
- **Reset password** forces a password reset for any user account.
- **Reset 2FA** removes two-factor authentication from a user's account so they can set it up again on their next login.
- **Enable/Disable** temporarily disables a user account without deleting it. Disabled accounts cannot log in.
- **Delete user** permanently removes a user account.

<ScreenshotPair dark="/screenshots/admin-users.png" light="/screenshots/admin-users-light.png" caption="The admin user management panel showing all accounts and available actions." />

## Invite tokens

The **Invites** tab lets administrators create invite links for onboarding new users. Each invite can optionally be locked to a specific email address and assigned a role (user or admin). Invites expire after a configurable number of hours.

<ScreenshotPair dark="/screenshots/admin-invites.png" light="/screenshots/admin-invites-light.png" caption="The invite management panel for creating and managing invite tokens." />

## System settings

Administrators can configure the following system-wide settings:

| Setting | Description |
|---|---|
| `data_retention_days` | How many days to keep event data before it becomes eligible for automatic cleanup. |
| `session_timeout_hours` | How long authentication tokens (JWT) stay valid before requiring re-login. |
| `password_min_length` | Minimum password length for all user accounts (default: 12). Passwords must also contain uppercase, lowercase, and numeric characters. |
| `require_2fa` | When enabled, all users must set up two-factor authentication. |
| Rate limits | Rate limiting thresholds for API endpoints to prevent abuse. |
| Cache | Server-side caching behavior for dashboard queries. |

<ScreenshotPair dark="/screenshots/admin-settings.png" light="/screenshots/admin-settings-light.png" caption="The admin settings panel for configuring system-wide parameters." />

## Data retention

The data retention tool helps you manage storage by cleaning up old event data. Before running a cleanup, you can preview exactly how many events will be affected, so you know what you're removing before anything is permanently deleted.

The retention period is controlled by the `data_retention_days` setting. Events older than this threshold show up in the "eligible for cleanup" count and can be removed with a single action.

<ScreenshotPair dark="/screenshots/admin-system.png" light="/screenshots/admin-system-light.png" caption="The System tab with pipeline health, data retention and cache statistics." />

## Logs

The **Logs** tab provides a real-time view of server-side log output. Administrators can filter by log level, search log messages and follow new entries as they arrive. This is useful for diagnosing issues without needing direct server access.

<ScreenshotPair dark="/screenshots/admin-logs.png" light="/screenshots/admin-logs-light.png" caption="The log viewer with level filtering and real-time log streaming." />

## System Health

The **System Health** tab in the Admin Panel gives you a real-time operational overview of the Usage Tracker infrastructure. It's designed for administrators who need to monitor the data pipeline and quickly diagnose issues without SSHing into the server.

### Service status indicators

Three status indicators at the top of the panel show the current health of each core component:

<FeatureGrid>
  <FeatureCard icon="DB" iconColor="icon-green" title="Database (PostgreSQL)">Shows whether the database connection is active and responsive. Displays connection pool utilization.</FeatureCard>
  <FeatureCard icon="RD" iconColor="icon-red" title="Redis">Shows whether Redis is connected and operational. Indicates cache hit rate and memory usage.</FeatureCard>
  <FeatureCard icon="BE" iconColor="icon-blue" title="Backend">Shows the API server status, uptime, and current request throughput.</FeatureCard>
  <FeatureCard icon="IB" iconColor="icon-orange" title="Ingest Pipeline">Shows the current fill level of the event ingest buffer, flush rate, and WAL status. Color-coded gauge indicates normal, elevated, or critical load.</FeatureCard>
</FeatureGrid>

### Ingest buffer gauge

A prominent gauge shows the current fill level of the ingest buffer, which batches incoming events before writing them to the database. The gauge is color-coded for quick assessment:

- **Green (0-60%)** means normal operation. The buffer is processing events at a healthy rate.
- **Yellow (60-85%)** means elevated load. The buffer is filling faster than usual but is not yet at capacity.
- **Red (85-100%)** means critical. The buffer is near capacity and may start returning `503` responses with backpressure.

### Buffer and WAL statistics

Below the gauge, you'll find detailed statistics:

- **Buffer size** is the current number of events waiting in the ingest buffer.
- **Buffer capacity** is the maximum buffer size before backpressure kicks in.
- **Flush rate** is how frequently the buffer writes batches to the database.
- **Flush errors** is the count of recent flush failures, which may point to database connectivity issues.
- **WAL entries** is the number of events in the Write-Ahead Log (the crash recovery fallback).
- **WAL size** is the disk space used by the WAL file.

### Auto-refresh

The System Health panel automatically refreshes every **10 seconds**, giving you a near-real-time view of the data pipeline without manual intervention. A timestamp in the header shows when the data was last updated.
