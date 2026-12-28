---
title: Monitoring & Data
description: Performance monitoring, error tracking, data export, project settings, and real-time WebSocket updates
---

# Monitoring & Data

## Core Web Vitals & Performance

The performance tab automatically monitors Core Web Vitals and load times for all tracked pages, broken down by page and by device type.

<ScreenshotPair dark="/screenshots/performance.png" light="/screenshots/performance-light.png" caption="Performance dashboard with Core Web Vitals, performance trend, slowest pages, and performance by device" />

### Measured Metrics

| Metric | Abbreviation | Description |
| --- | --- | --- |
| **Load Time** | Load Time | Total page load time |
| **First Contentful Paint** | FCP | Time until first visible content |
| **Largest Contentful Paint** | LCP | Time until the largest content element is loaded |
| **Cumulative Layout Shift** | CLS | Measure of visual stability (unexpected layout shifts) |

### Analysis Capabilities

- **Performance trend chart** - Load time and LCP over the selected date range
- **Slowest pages** - Pages ranked by load time, with delta change percentage
- **Per-device performance** - Desktop vs. Mobile vs. Tablet comparison
- **Per-page details** - Table with samples, load time, FCP, LCP, and CLS per URL
- **Cross-tab comparison** - Performance breakdown by device type and URL
- **Regression detection** - Automatic comparison of baseline vs. current period to surface performance regressions

## Anomaly Detection

Usage Tracker continuously monitors key metrics and automatically alerts you when values deviate significantly from expected baselines.

### Monitored Metrics

- **Traffic volume** - Detects unusual spikes or drops in visitor traffic
- **Conversion rates** - Flags unexpected changes in goal completion rates
- **Page performance** - Identifies performance degradation across pages

### Configuration

- **Threshold percentages** - Configure the deviation percentage that triggers an alert for each metric
- **Cooldown intervals** - Set a minimum time between repeated alerts to avoid notification fatigue
- **Per-metric toggle** - Enable or disable anomaly detection independently for each metric

## Service Health Monitoring

A background service tracker monitors the health of internal services such as the anomaly detector, error spike detector, and goal completion detector. The `/health` endpoint reports successful runs and error counts for each service, giving you visibility into whether the analytics pipeline is operating correctly.

## Scheduled Reports

Set up automated daily, weekly, or monthly digest reports delivered via webhooks. Keep stakeholders informed with regular analytics summaries without manual effort. Configure report schedules from the Settings tab.

## JavaScript Error Tracking

The errors tab automatically captures all JavaScript errors on your website, groups them by type, and shows the impact on user sessions. Because errors are captured within the same analytics context as all other user activity, you can see exactly where the user was and what they were doing when the error occurred. This eliminates the need to ask users to reproduce issues and gives your team the full picture from the first report.

<ScreenshotPair dark="/screenshots/errors.png" light="/screenshots/errors-light.png" caption="Error dashboard with totals, error frequency trend, errors per page, recent errors with details, and error messages table" />

### Available Information

- **Summary cards** - Total errors, unique errors, affected pages, affected sessions
- **Error trend** - Trend chart of error frequency over the selected date range, with annotation support
- **Errors per page** - Which pages generate the most errors
- **Recent errors** - Expandable list with error message, file name, line number, and timestamp
- **Error messages table** - Grouped by error message with file, count, and affected sessions
- **Real-time notifications** - New errors appear instantly via WebSocket

## Data Export & Retention

The data tab gives you full control over all collected data: browse individual events, view storage statistics, export data, and manage data retention.

<ScreenshotPair dark="/screenshots/data.png" light="/screenshots/data-light.png" caption="Data management with event overview by age, storage metrics, event browser with type and date filters" />

### Data Overview

- **Events by age** - Distribution across 7 days, 30 days, 90 days, and older
- **Storage metrics** - Payload size, estimated total size, average events per day, number of event types
- **Event type distribution** - Visual breakdown of pageview, scroll, click, performance, context, form, input, and error events

### Event Browser

- **Type filtering** - Filter by specific event types via toggle buttons
- **Date range** - Filter by start and end date
- **Expandable details** - View the full JSON payload of each event
- **Pagination** - Navigate through large datasets (25 items per page)

### Export & Deletion

- **JSON export** - Structured data with metadata
- **CSV export** - Tabular format for spreadsheet analysis
- **Data purge** - Delete all events or events older than N days
- **File naming convention** - `{projectname}_events_{date}.{extension}`

## Project Settings & Webhooks

The settings tab gives project owners and editors full control over their project configuration, including uptime monitoring, API key management, webhook integrations, team sharing, and more.

<ScreenshotPair dark="/screenshots/settings.png" light="/screenshots/settings-light.png" caption="Settings tab with project name, uptime monitoring, API key management, webhooks, and danger zone" />

- **Uptime monitoring** - Configurable silence threshold with green/yellow/grey status indicators
- **API key management** - Key rotation with grace periods, revocation, and expiration tracking
- **Webhooks** - Slack, Discord, Teams, and Google Chat with HMAC-SHA256 signing, retry logic, and SSRF protection
- **Team sharing** - Role-based access (owner, editor, viewer) with member management
- **Danger zone** - Project deletion with confirmation

For full details, see [Settings](/en/manual/settings).

## Real-time WebSocket Updates

Usage Tracker provides full real-time functionality via WebSocket connections. All dashboard components update automatically when new data arrives.

### Real-time Event Types

| Event | Description | Debounce |
| --- | --- | --- |
| `event:new` | New event received | Instant |
| `session:active` | Session became active | Instant |
| `error:new` | New JavaScript error | Instant |
| `stats:quick` | Basic statistics (total, today, sessions) | 2 seconds |
| `stats:metrics` | Bounce rate, duration, averages | 5 seconds |
| `stats:breakdown` | Devices, top pages, referrers | 10 seconds |

### Reliability

- **Automatic reconnection** - WebSocket automatically recovers on connection loss
- **Polling fallback** - 30-second polling when WebSocket is unavailable
- **Keep-alive** - Ping/pong every 30 seconds to keep the connection active
- **Connection status** - Visual indicator ("Live") in the dashboard
