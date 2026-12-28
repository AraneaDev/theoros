---
title: What You Get
description: Complete analytics ecosystem with 13+ integrated modules replacing 7 different tools
---

# What You Get

Usage Tracker delivers a complete analytics ecosystem with 13+ integrated modules. In the age of AI, where new web applications can go from idea to production in days, having a single tool that covers analytics, error tracking, performance monitoring, funnels, attribution, and more is not a luxury — it is a necessity. That includes privacy-safe GeoIP country tracking, outbound link analysis, and returning visitor recognition, all replacing functionality that would normally require 7 separate tools.

### Real-time Dashboard & Statistics

Live visitors, page views, bounce rate, session duration, and more, all updating in real time via WebSocket connections. No delay, no sampling. Just exact numbers the moment they happen.

### User Journey Maps

Visualize how visitors navigate through your website with interactive 2D and 3D graphs. Quickly spot the most popular paths, pinpoint drop-off points, and identify your highest-converting routes.

<FeatureGrid>

<Screenshot src="/screenshots/journey-2d-sankey.png" caption="2D flow with Sankey diagram" />

<Screenshot src="/screenshots/journey-3d-none.png" caption="3D interactive graph" />

</FeatureGrid>

### Session Analysis & Timelines

View individual sessions with detailed timelines: which pages were visited, for how long, what interactions occurred, and where errors happened.

<ScreenshotPair dark="/screenshots/sessions-expanded.png" light="/screenshots/sessions-expanded-light.png" caption="Detailed session timeline with events, navigation, and time progression." />

### Performance Monitoring & Core Web Vitals

Track your website's performance with Core Web Vitals (LCP, FCP, CLS), load times, and other technical metrics. Identify slow pages before they start costing you conversions.

<ScreenshotPair dark="/screenshots/performance.png" light="/screenshots/performance-light.png" caption="Core Web Vitals and performance metrics per page." />

### Error Tracking

Automatically capture JavaScript errors with full stack traces, browser information, and session context — built into the same tool you already use for analytics, with no separate subscription required. Because errors live in the same analytics context as all other user activity, you see exactly where the user was and what they were doing when the error occurred, giving you the full picture without needing to ask users to reproduce the issue. The SDK automatically scrubs PII (emails, file paths, IPs, credentials) from error payloads before they leave the browser and generates deterministic fingerprints for accurate grouping. Error spike detection automatically flags unusual increases in error rates.

<ScreenshotPair dark="/screenshots/errors.png" light="/screenshots/errors-light.png" caption="Error analysis with stack traces, frequency, and browser context." />

### Error Detail Pages

Each unique error has a dedicated detail page accessible by fingerprint. View the error trend over time, see which sessions were affected with timeline previews showing exactly what the user was doing before, during, and after the error, browse related errors by fingerprint group, and inspect the raw stack trace with copy-to-clipboard. Save structured bug reports directly from the detail page — each report includes full error context, stack trace, and environment metadata. Manage saved reports from the Errors tab with status tracking (open, in progress, resolved, won't fix), inline session timelines, and Markdown export for issue trackers like GitHub, Jira, or Linear.

### Cohort Analysis & Retention

The Cohorts tab provides a weekly retention cohort matrix that shows how well you retain visitors over time. Segment cohorts by acquisition week, traffic source, or device type. Retention percentages are color-coded for quick visual scanning, and summary cards display week 1 through week 4 retention rates.

### Anomaly Detection

Automatically spots unusual patterns in traffic volume, conversion rates, and page performance. Configure deviation thresholds per metric and set cooldown intervals to avoid notification fatigue. Alerts fire when metrics deviate significantly from expected baselines.

### Scheduled Reports

Set up automated daily, weekly, or monthly digest reports delivered via webhooks. Keep stakeholders informed with regular analytics summaries without any manual effort. Configure report schedules from the Settings tab.

### Service Health Monitoring

A background service tracker monitors the health of internal analytics services (anomaly detector, error spike detector, goal completion detector, and more). The `/health` endpoint reports successful runs and error counts, giving you visibility into whether the analytics pipeline is operating correctly.

### Engagement & Form Analysis

Scroll depth analysis, form interactions, traffic sources, and UTM campaign tracking. Everything you need to optimize conversions based on real data instead of guesswork.

<ScreenshotPair dark="/screenshots/engagement.png" light="/screenshots/engagement-light.png" caption="Scroll depth, form analysis, and traffic sources in one overview." />

### Flexible Date Range & Annotations

Filter all statistics by any time range with the built-in date picker. Choose from presets (Today, 7 days, 30 days, 90 days) or define a custom range. Add annotations to charts to mark releases, campaigns, or incidents, displayed as vertical marker lines with hover tooltips so your team always has context.

<ScreenshotPair dark="/screenshots/date-range-picker.png" light="/screenshots/date-range-picker-light.png" caption="Flexible date filtering with presets and custom ranges for all dashboard views." />

### Attribution & UTM Campaign Tracking

Understand where your visitors come from with comprehensive attribution analysis. Automatic recognition of traffic channels (Direct, Organic, Social, Referral, Campaign) and full UTM parameter tracking (source, medium, campaign, term, content).

<ScreenshotPair dark="/screenshots/attribution.png" light="/screenshots/attribution-light.png" caption="Channel groupings and UTM campaign analysis with trend views." />

### Custom Events & Attributes

Track custom events with `tracker.track('event_name', { key: 'value' })`. The dashboard displays event counts, trends, and attribute distributions, making it ideal for conversion tracking, feature usage monitoring, and measuring A/B test results.

<ScreenshotPair dark="/screenshots/custom-events.png" light="/screenshots/custom-events-light.png" caption="Custom event tracking with event definitions, counts, and attribute distributions." />

### Funnel Analysis

Define multi-step conversion funnels with a visual builder and see exactly where visitors drop off. View conversion rates per step, identify bottlenecks, and optimize your conversion path, all from the dashboard without external tools.

<ScreenshotPair dark="/screenshots/funnels.png" light="/screenshots/funnels-light.png" caption="Visual funnel analysis with step-by-step conversion rates and drop-off detection." />

### Click Pattern Analysis

Usage Tracker automatically detects **rage clicks** (frustrated rapid repeated clicks), **dead clicks** (clicks on non-interactive elements), and **quick clicks**. These patterns surface UX issues before they start hurting your conversion rates.

### Trend Analysis

Analyze your data over time with configurable granularity (day, week, month). Compare periods, discover seasonal patterns, and track the impact of changes with interactive trend charts.

<ScreenshotPair dark="/screenshots/analytics.png" light="/screenshots/analytics-light.png" caption="Comprehensive analytics with trend analysis, data aggregation, and configurable time periods." />

### Project Health & Uptime Awareness

Always know whether your websites are sending events as expected. Each project displays a clear status indicator (green = active, yellow = quiet, gray = inactive) with real-time WebSocket notifications when something changes. Thresholds are configurable per project so you can set the sensitivity that makes sense for each site.

### Project Settings & Management

Manage everything from one central Settings tab. Rename projects, configure uptime monitoring, set up webhook alerts to Slack, Discord, Microsoft Teams, Google Chat, or any generic endpoint. Rotate and revoke API keys, share projects with team members, and remove projects when they are no longer needed.

<ScreenshotPair dark="/screenshots/settings.png" light="/screenshots/settings-light.png" caption="Settings tab: project management, chat alert integrations (Slack, Discord, Teams, Google Chat), API key management, and team sharing from one overview." />

### GeoIP Country Tracking (Privacy-safe)

See where your visitors come from with a country breakdown on the dashboard, complete with flag emojis. IP addresses are processed in memory just long enough to determine the visitor's country and then immediately discarded. Only the 2-letter ISO country code is stored, using the MaxMind GeoLite2-Country database. You get geographic insight without storing a single IP address.

### Outbound Link Analysis

The SDK automatically records which external links visitors click, including the destination URL, link text, and source page. No PII involved. The Analytics tab shows outbound clicks as a trend chart, and the Pages tab includes a top outbound links sidebar, so you always know where your traffic is going.

### Returning Visitors (Privacy-safe, Opt-in)

Distinguish new from returning visitors via a random UUID stored in `localStorage`, not derived from personal data. No cookies, no fingerprinting. Persistent visitor tracking is **opt-in only** (disabled by default) and requires explicit user consent under GDPR/AVG. The dashboard displays the new vs. returning ratio per period, giving you a clear picture of audience loyalty.

### Full GDPR/AVG Compliance

Usage Tracker is fully GDPR/AVG compliant out of the box:

- **No cookie banner needed.** The default configuration uses session-only analytics with no persistent storage. No consent banner required.
- **DNT & Global Privacy Control.** Browser-level privacy signals are respected by default. Tracking is automatically disabled when DNT or GPC is active.
- **Data subject rights API.** Built-in endpoints for data access and erasure, with audit logging for compliance records.
- **Opt-in visitor tracking.** Persistent visitor IDs are disabled by default and require explicit consent to activate.
- **Automatic data retention.** Configurable retention periods with automatic cleanup of old event data.
- **Client-side PII filtering.** Sensitive data is stripped before it leaves the browser.

### Dark & Light Theme

The dashboard supports both a dark and a light theme, switchable via a toggle in the header. On first visit, it automatically detects the operating system's theme preference.

### Complete Overview

The Overview tab brings together core statistics, device and browser breakdowns, day-of-week patterns, hourly activity charts, country distribution, new/returning breakdown, and goal panels in one scrollable view. Everything your team needs to understand site performance at a glance.

<ScreenshotPair dark="/screenshots/overview-bottom.png" light="/screenshots/overview-bottom-light.png" caption="The complete overview with device analysis, browser breakdowns, and activity patterns." />
