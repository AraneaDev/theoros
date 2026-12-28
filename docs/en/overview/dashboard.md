---
title: Overview
description: Main dashboard with KPI cards, real-time statistics, date range filtering, and segment filters
---

# Overview

The main dashboard gives you a complete picture of all website activity at a glance. Everything updates in real-time via WebSocket connections.

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="The main dashboard with KPI cards, activity chart, recent events, traffic sources, country distribution, and visitor types" />

### Visible Statistics

<FeatureGrid>
  <FeatureCard title="KPI Cards">
    Total events, events today, unique sessions, unique pages, bounce rate, average session duration, average events per session.
  </FeatureCard>
  <FeatureCard title="Event Trend Chart">
    Visual representation of the event trend over the selected date range (default 7 days) with gradient visualization.
  </FeatureCard>
  <FeatureCard title="Events by Type">
    Distribution of pageviews, clicks, scrolls, form interactions, and other event types.
  </FeatureCard>
  <FeatureCard title="Top Pages & Referrers">
    Most visited pages, top entry pages, top exit pages, and traffic sources.
  </FeatureCard>
  <FeatureCard title="Country Distribution">
    Geographic distribution of visitors by country with flag emojis. Based on privacy-safe GeoIP lookup (IP is not stored).
  </FeatureCard>
  <FeatureCard title="New vs. Returning">
    Distribution between new and returning visitors. Uses an anonymous UUID in <code>localStorage</code> - no cookies or fingerprinting.
  </FeatureCard>
</FeatureGrid>

<ScreenshotPair dark="/screenshots/overview-bottom.png" light="/screenshots/overview-bottom-light.png" caption="Bottom of the overview dashboard with goals, device distribution, browser chart, and activity patterns" />

- **Goals Panel** - Configurable goals with progress indicators
- **Hourly Activity** - Heatmap of activity per hour over the last 7 days
- **Day of Week** - Activity distribution by day of the week
- **Device Distribution** - Desktop / Mobile / Tablet breakdown
- **Top Clicked Elements** - Most clicked buttons and links
- **Recent Events** - Live stream of the last 100 events (WebSocket updates)
- **Average Scroll Depth** and **error count** (with improved display showing total errors and error session rate)
- **Country Distribution** - Top countries with flag emojis, based on GeoIP lookup
- **New vs. Returning** - Ratio of new and returning visitors

### Date Range, Segment Filters & Annotations

You can filter all statistics by time range using the built-in date picker. Choose from presets (24h, 7d, 14d, 30d, 90d, 180d) or define a custom range. On top of that, a segment filter bar lets you narrow data by **device type** (Desktop, Tablet, Mobile) and **traffic source** (Direct, Search, Social, Referral, Campaign). Annotations let you mark important moments (releases, campaigns, incidents) as markers on time series charts.

<ScreenshotPair dark="/screenshots/date-range-picker.png" light="/screenshots/date-range-picker-light.png" caption="Flexible date filtering with presets and custom range for all dashboard views" />

- **Presets** - 24h, 7d (default), 14d, 30d, 90d, 180d
- **Custom Range** - Choose start and end dates using the calendar picker
- **Segment Filters** - Filter all data by device type (Desktop, Tablet, Mobile) and traffic source (Direct, Search, Social, Referral, Campaign)
- **Annotations** - Add notes via the "+ Add Note" button, visible as markers on charts. Listed below charts with an "x" delete button and confirmation dialog
- **Persistence** - Selected range and filters are preserved across tab switches via URL query parameters

### Cohorts Tab

The Cohorts tab provides a weekly retention cohort matrix that shows how well you retain visitors over time. Segment cohorts by acquisition week, traffic source, or device type. Retention percentages are color-coded for quick visual scanning, and summary cards display week 1 through week 4 retention rates at a glance.

### Custom Events & Attributes

The overview tab also shows a panel with custom events sent via `tracker.track('event_name', { key: 'value' })`. Each event shows counts, trend sparklines, and an expandable attribute breakdown. For detailed custom event analysis, head to the dedicated [Custom Events tab](/en/overview/tracking#custom-event-tracking).
