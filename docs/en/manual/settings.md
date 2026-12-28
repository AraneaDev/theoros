---
title: Settings
description: Project-level configuration including renaming, monitoring, API key management, webhooks, anomaly detection, and scheduled reports.
---

# Settings

The Settings tab is where project owners and administrators configure their project. It's the last tab in the dashboard sidebar and is decomposed into six sub-components, each handling a distinct area of configuration: General, API Key, Anomaly Detection, Uptime, Scheduled Reports, and Danger Zone.

## General (GeneralSettings)

View and edit basic project information:

- **Project name**: click the edit icon to rename the project. The name updates across the entire dashboard immediately.
- **Description**: an optional project description for your reference.
- **Timezone**: configure the project timezone used for date display and report scheduling.
- **Project ID**: the unique identifier for the project, useful for API integrations. Can be copied to the clipboard.
- **Created date**: when the project was first created.

## Uptime monitoring (UptimeSettings)

Configure the silence threshold for uptime monitoring. If no events come in within this period, the project gets flagged as "silent", which can trigger a webhook notification. Quick-select presets are available (15 minutes, 1 hour, 6 hours, 12 hours, 24 hours), or you can set a custom value with the slider or numeric input (range: 5 to 1440 minutes).

## API key management (ApiKeySettings)

Manage the API key that the tracking SDK uses to send events:

- **View and copy**: the current API key is displayed and can be copied to the clipboard.
- **Rotate key**: generate a new API key with a configurable grace period. During the grace period both the old and new keys are accepted, giving you time to update your tracking code. Available grace periods are immediate, 1 hour, 24 hours, or 7 days.
- **Revoke previous key**: if a previous key is still active during its grace period, you can revoke it immediately. A banner shows the remaining time on the grace period.

## Webhooks & Chat Alerts

Configure webhook endpoints to receive real-time notifications when important events occur. Webhooks support error spike, uptime silence, and goal completion event types. Native integrations are included for **Slack**, **Discord**, **Microsoft Teams**, and **Google Chat**. The platform is auto-detected from the webhook URL, and payloads are formatted accordingly (Block Kit, Embeds, Adaptive Cards, Cards V2). Generic webhooks are also supported for custom integrations. All payloads are signed with HMAC-SHA256 for security. Webhooks require HTTPS URLs (or http://localhost for development) and include SSRF protection with DNS rebinding defense.

## Anomaly Detection (AnomalySettings)

Anomaly Detection builds on the existing webhook alerting system, going beyond simple error spike notifications. It continuously monitors your project for unusual patterns and sends webhook alerts when anomalies are detected. The AnomalySettings sub-component lets you enable or disable detection on a per-metric basis, set the threshold percentage, and configure the cooldown interval between alerts.

### Detection types

Three types of anomaly detection are available, each targeting a different metric:

| Type | Description |
|---|---|
| **Traffic Volume** | Detects unusual spikes or drops in overall traffic compared to the baseline. Useful for catching outages, bot attacks, or viral surges. |
| **Conversion Rate** | Monitors goal conversion rates for significant deviations. Alerts you when conversions unexpectedly rise or fall, which could indicate a broken checkout flow or a successful campaign. |
| **Performance (LCP)** | Tracks Largest Contentful Paint values and alerts when they deviate significantly from the norm. Catches performance regressions caused by deployments, CDN issues, or third-party scripts. |

### Configuration

Each anomaly rule is configured per project with these parameters:

| Parameter | Description |
|---|---|
| **Enable/Disable** | Toggle detection on or off for each individual metric. |
| **Detection type** | Which metric to monitor: traffic volume, conversion rate, or performance (LCP). |
| **Threshold %** | The percentage deviation from the baseline that triggers an alert (e.g., 30% means a 30% increase or decrease from normal). |
| **Cooldown (minutes)** | Minimum time in minutes between repeated alerts of the same type, to prevent notification fatigue (15 minutes, 30 minutes, 1 hour, 2 hours, 4 hours). |

### How it works

The anomaly detection engine runs every **15 minutes**. For each configured rule, it compares the current metric value against a **7-day rolling baseline**. If the current value deviates from the baseline by more than the configured threshold percentage, a webhook alert is sent to all active webhooks on the project. The cooldown period prevents the same anomaly from firing repeated alerts.

<HighlightBox type="warning" title="Baseline requirement">Anomaly detection requires at least 7 days of historical data to establish a meaningful baseline. Rules configured on new projects won't generate alerts until enough data has been collected.</HighlightBox>

## Scheduled Report Digests (ScheduledReports)

Scheduled Report Digests deliver automated periodic summaries of your project's analytics directly to your configured webhook endpoints. Instead of checking the dashboard manually, you get a report at whatever cadence suits your workflow.

### Frequency options

Each schedule supports one of three frequencies:

- **Daily** covers the previous 24 hours, delivered each morning.
- **Weekly** covers the previous 7 days, delivered every Monday morning.
- **Monthly** covers the previous calendar month, delivered on the 1st of each month.

### Report contents

Each digest includes the following metrics for the reporting period:

- **Total sessions**, the number of unique visitor sessions.
- **Unique visitors**, the count of distinct visitors.
- **Top pages**, the most-viewed pages ranked by pageview count.
- **Error count**, the total JavaScript errors captured.
- **Comparison deltas**, percentage change for each metric compared to the previous equivalent period (e.g., this week vs. last week), making it easy to spot trends at a glance.

### Managing schedules

Report schedules are configured in the **Settings tab** alongside webhooks. You can create up to **5 schedules per project**. Each schedule can target a different webhook endpoint and frequency. Reports are delivered as formatted payloads compatible with Slack, Discord, Microsoft Teams, Google Chat, and generic webhook endpoints.

## Danger zone (DangerZone)

The danger zone at the bottom of the settings page contains destructive actions:

- **Delete project** permanently deletes the project and all associated data. A confirmation dialog appears before deletion proceeds. This action cannot be undone.
- **Reset data** removes all event data for the project while keeping the project configuration, API key, and settings intact. A confirmation dialog appears before the reset proceeds.

<ScreenshotPair dark="/screenshots/settings.png" light="/screenshots/settings-light.png" caption="The Settings tab showing general settings, uptime monitoring, API key management, and the danger zone." />
