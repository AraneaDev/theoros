---
title: Analytics & Visualization
description: Page analytics, session timelines, and engagement analysis
---

# Analytics & Visualization

## Page Analytics & Traffic

The page overview shows detailed statistics per URL, including views, unique visitors, bounce rate, and entry/exit status.

<ScreenshotPair dark="/screenshots/pages.png" light="/screenshots/pages-light.png" caption="Page list with views, visitors, bounce rate, and entry/exit labels per URL" />

### Expandable Page Details

Click on any page to expand a collapsible detail panel showing scroll depth distribution, performance metrics (load time, FCP, LCP, CLS), error count with linked navigation to the Errors tab, top clicks, and form interactions.

<ScreenshotPair dark="/screenshots/pages-expanded.png" light="/screenshots/pages-expanded-light.png" caption="Expanded page details with top clicks (Settings: 41, View Projects: 29, Notifications: 26) and top inputs" />

### Side Panel with Summaries

- **Total pages** and **total views**
- **Average scroll depth** across all pages
- **Bounce rate** site-wide
- **Top entry pages** - where visitors arrive
- **Top exit pages** - where visitors leave
- **Top referrers** - traffic sources
- **Top outbound links** - most clicked external links with destination URL and click count

## Session Timelines

The session view lists all individual visit sessions with details per session, including duration, event count, device type, and referrer.

<ScreenshotPair dark="/screenshots/sessions.png" light="/screenshots/sessions-light.png" caption="Session list with session ID, start time, event count, duration, and device distribution" />

### Session Details

Click on a session to see the full event timeline: every user interaction in chronological order, including the complete event payload.

<ScreenshotPair dark="/screenshots/sessions-expanded.png" light="/screenshots/sessions-expanded-light.png" caption="Expanded session with full event timeline: context, pageview, performance events with payload details" />

### Features

- **Filtering** - Filter sessions by URL or element/interaction
- **Device Distribution** - Pie chart with Desktop/Mobile/Tablet distribution
- **Duration Distribution** - Bar chart with session durations (<10s, 10-30s, 30s-1m, 1-5m, 5-10m, >10m)
- **Pagination** - Configurable number of items per page
- **KPIs** - Total sessions, average duration, average events per session, bounce rate
- **Active Sessions** - Real-time counter of currently active sessions via WebSocket

## Scroll Depth, Forms & Traffic Sources

The engagement tab gives you a focused look at how users interact with your content, covering scroll behavior, click patterns, form abandonment, and bounce rate.

<ScreenshotPair dark="/screenshots/engagement.png" light="/screenshots/engagement-light.png" caption="Engagement dashboard with scroll depth, click pattern detection, form abandonment, and scroll distribution" />

### Scroll Depth Analysis

- **Per-page scroll depth** - Average scroll percentage per URL
- **Scroll distribution** - Distribution across 4 buckets (0-25%, 26-50%, 51-75%, 76-100%)
- **Site-wide average** - Overall average scroll depth

### Click Pattern Detection

Automatic detection of problematic click patterns that point to UX issues or user frustration.

- **Rage clicks** - Detection of rapid, repeated clicks on the same element (indicates frustration)
- **Dead clicks** - Clicks on non-interactive elements that users expected to be clickable
- **Quick clicks** - Rapid clicks on different elements within 1.5 seconds (indicates impatient navigation)

### Form Analysis & Abandonment

- **Form timing** - Average completion time per form (e.g., Login: 12.6s, Signup: 12.4s)
- **Completion funnel** - Visual representation of form starts vs. submits with conversion rate
- **Per-form statistics** - Name, action, number of interactions, and completion rate
- **Form abandonment** - Analysis of which fields most frequently lead to form abandonment

### Time on Page & Bounce Rate

- **Average time on page** - Per URL and site-wide
- **Bounce rate** - Percentage of sessions with only one pageview
- **Session duration distribution** - Overview of how long users remain active

## Cohort Analysis & Retention

The Cohorts tab provides a weekly retention cohort matrix that lets you understand how well you retain visitors over time.

### Cohort Matrix

- **Weekly cohorts** - Visitors grouped by the week they first arrived
- **Retention percentages** - Color-coded cells showing what percentage of each cohort returned in subsequent weeks
- **Segmentation** - Slice cohorts by acquisition week, traffic source, or device type
- **Summary cards** - Week 1 through week 4 retention rates displayed as headline metrics

## Error Analysis

The Errors tab provides first-class error analytics with detailed drill-down capabilities.

### Error Detail Pages

Each unique error (grouped by fingerprint) has a dedicated detail page accessible at `errors/:fingerprint`:

- **Error trend chart** - Error frequency over time with prior-period comparison
- **Affected sessions** - List of sessions impacted by the error, with timeline preview
- **Related errors** - Matching errors grouped by fingerprint
- **Stack trace viewer** - Raw stack trace with copy-to-clipboard
- **Save Bug Report** - Generate and save structured Markdown bug reports with status tracking, session context, and .md export for issue trackers

### Error Metrics

- **Error session rate** - Ratio of sessions with errors to total sessions
- **Errors by page** - Table showing error count, affected sessions/visitors, first/last seen, and error rate per page
- **Source filtering** - Filter errors by All, Client, or Server source
- **Cross-module navigation** - Click a session ID in errors to jump to the Sessions tab, or click page errors to navigate to the Errors tab
