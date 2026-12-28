---
title: Tracking & Attribution
description: Attribution analysis, custom events, funnel analysis, trend charts, and user journey visualization
---

# Tracking & Attribution

## Attribution & UTM Campaigns

The attribution tab gives you full attribution analysis with automatic channel recognition (Direct, Organic, Social, Referral, Campaign) and complete UTM parameter tracking. The SDK automatically captures `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, and `utm_content` and stores them per session.

<ScreenshotPair dark="/screenshots/attribution.png" light="/screenshots/attribution-light.png" caption="Attribution dashboard with channel groupings, UTM campaign analysis, and traffic source distribution" />

### Channel Grouping

- **Automatic classification** - Traffic is automatically categorized into Direct, Organic Search, Social, Referral, and Campaign
- **Visual distribution** - Pie chart with traffic source breakdown
- **Top referrers** - Individual referring domains with visitor counts

### UTM Campaign Tracking

- **UTM campaign table** - Overview of all active campaigns with visitor counts
- **UTM parameters** - Full support for source, medium, campaign, term, and content
- **Session persistence** - UTM parameters stay available throughout the entire session via `sessionStorage`

### Source Quality Scoring

The attribution tab includes a source quality ranking that evaluates each traffic source based on engagement quality metrics. This helps you identify which channels bring the most valuable visitors, not just the most visitors.

## Custom Event Tracking

The custom events tab gives you a full overview of all custom events sent via `tracker.track('event_name', { key: 'value' })`. Define event definitions, view counts, and analyze attribute breakdowns.

<ScreenshotPair dark="/screenshots/custom-events.png" light="/screenshots/custom-events-light.png" caption="Custom Events tab with event definitions, counts, trend sparklines, and attribute analysis per event" />

### Event Definitions

- **Event names** - Overview of all unique custom event names with counts
- **Trend sparklines** - Mini charts showing the trend per event over the selected period
- **Attribute breakdown** - Expandable view of all attributes and their values per event
- **Filtering** - Filter by specific event names or attribute values

### Usage

```js
// Track a custom event with attributes
tracker.track('signup', { plan: 'pro', source: 'homepage' });
tracker.track('purchase', { amount: 49.99, currency: 'EUR' });
tracker.track('feature_used', { feature: 'export', format: 'csv' });
```

## Conversion Funnels

The funnels tab has a visual funnel builder that lets you create multi-step conversion funnels to see where users drop off in critical processes.

<ScreenshotPair dark="/screenshots/funnels.png" light="/screenshots/funnels-light.png" caption="Funnel visualization with step-by-step conversion rates, drop-off analysis, and saved funnels" />

### Funnel Builder

- **Visual funnel builder** - Define funnel steps by selecting pages or events
- **Drop-off analysis** - See exactly where and how many users drop off per step
- **Conversion rates** - Automatic calculation of conversion between each step and total funnel conversion
- **Flexible steps** - Use pageviews, clicks, form interactions, or custom events as funnel steps
- **Pattern matching** - Set the match type per step (exact or contains)
- **Configurable time window** - Set the maximum time within which a user must complete all steps

### Save & Manage

- **Save funnels** - Store funnel definitions with a name for reuse
- **Load funnels** - Select previously saved funnels to quickly re-analyze
- **Delete funnels** - Remove saved funnel definitions that are no longer needed

## Trend Analysis

The analytics tab shows five trend charts that visualize the most important metrics over time: pageviews, sessions, errors, average load time, and outbound clicks. Each metric includes a summary panel with average, minimum, maximum, and total.

<ScreenshotPair dark="/screenshots/analytics.png" light="/screenshots/analytics-light.png" caption="Analytics dashboard with five trend charts: pageviews, sessions, errors, load time, and outbound clicks" />

### Trend Charts

- **Pageviews** - Number of page views per day over the selected date range
- **Sessions** - Number of unique sessions per day
- **Errors** - Number of JavaScript errors per day
- **Average load time** - Page load time in milliseconds per day
- **Outbound clicks** - Number of clicks on external links per day, with top outbound links table

### Annotations

Each chart supports annotations. You can mark important moments (releases, campaigns, incidents) as vertical lines on the time series charts. Annotations show up as dashed lines with hover tooltips.

- **Period filtering** - Analyze trends over a custom date range
- **Summary panels** - Average, minimum, maximum, and total per metric
- **Add annotations** - Add notes to any chart with label and description
- **Delete annotations** - Remove annotations with a confirmation dialog to prevent accidental deletion

## Cohort Analysis & Retention

The Cohorts tab provides a weekly retention cohort matrix that shows how well you retain visitors over time.

- **Weekly cohorts** - Visitors grouped by the week they first arrived
- **Retention percentages** - Color-coded cells showing what percentage of each cohort returned in subsequent weeks
- **Segmentation** - Slice cohorts by acquisition week, traffic source, or device type
- **Summary cards** - Week 1 through week 4 retention rates displayed as headline metrics

## Error Detail Analysis

Each unique error (grouped by fingerprint) has a dedicated detail page with comprehensive diagnostics:

- **Error fingerprint page** - Accessible at `errors/:fingerprint`, showing the full history and context of a specific error
- **Error trend chart** - Frequency over time with prior-period comparison
- **Affected sessions** - List of sessions impacted by the error, with timeline preview
- **Stack trace viewer** - Raw stack trace with copy-to-clipboard
- **Save Bug Report** - Generate and save structured Markdown bug reports with status tracking, session context, and .md export for issue trackers

## User Journey Visualization

The Journey Map shows how users navigate through your website: which pages they visit, in what order, and where they enter and leave. Available in both 2D and 3D mode.

### 2D Flow Visualization with Sankey Diagram

<ScreenshotPair dark="/screenshots/journey-2d-sankey.png" light="/screenshots/journey-2d-sankey-light.png" caption="2D user flow graph with page nodes and the Sankey diagram showing traffic flows between pages" />

The top section shows a **graph view** with nodes (pages) and connections (navigation paths). The size of each node reflects the traffic volume. Below it, the **Sankey diagram** shows the exact number of transitions between pages.

### 3D Interactive Graph

<ScreenshotPair dark="/screenshots/journey-3d-none.png" light="/screenshots/journey-3d-none-light.png" caption="3D user flow visualization with rotatable, zoomable graph (3d-force-graph) - node size based on traffic volume" />

### Display Modes

| Mode | Description |
| --- | --- |
| **2D Graph** | Flat flow graph with nodes and connections |
| **3D Graph** | Interactive 3D view (rotate, zoom, pan) via 3d-force-graph |
| **Sankey panel** | Flow diagram with exact transition counts per page pair |
| **Table panel** | Table view of all page transitions with counts |
