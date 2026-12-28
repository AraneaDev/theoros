---
title: Date range & annotations
description: Flexible date range filtering and chart annotations for contextual notes on all dashboard views.
---

# Date range & annotations

Every dashboard view supports flexible date range filtering and chart annotations so you can add context to your data.

## Date range picker

The date range picker sits in the filter bar of every dashboard view, right after the Filters label. You can choose from preset ranges or set a custom period:

- **24h** - Last 24 hours
- **7d** - Last 7 days
- **14d** - Last 14 days
- **30d** - Last 30 days
- **90d** - Last 90 days
- **180d** - Last 180 days
- **Custom** - Pick a specific start and end date using the calendar picker.

When you change the date range, all charts, tables, and stat cards on the page update immediately to reflect the new period.

<ScreenshotPair dark="/screenshots/date-range-picker.png" light="/screenshots/date-range-picker-light.png" caption="The date range picker showing preset options and custom date selection." />

## Annotations

Annotations let you pin notes directly onto trend charts. Some common uses:

- Marking deployment dates so you can see how they correlate with performance or error changes.
- Noting marketing campaign launches to track their effect on traffic.
- Recording infrastructure changes, CDN updates, or third-party integrations.
- Flagging known incidents or outages for future reference.

To add an annotation, click the "+ Add Note" button. This opens a form with a date picker, a text field where you enter your note, and a category selector. Annotations are visible to everyone who has access to the project and persist across sessions.

### Annotation categories

Each annotation can be assigned a category to help organize and visually distinguish different types of events on your charts. The following categories are available:

| Category | Use case |
|---|---|
| **deployment** | Code releases, version deployments, infrastructure updates. |
| **incident** | Outages, downtime, or service degradation events. |
| **experiment** | A/B tests, feature flags, or experiment start/end dates. |
| **campaign** | Marketing campaign launches, promotions, or email blasts. |
| **other** | Anything that does not fit the above categories. |

When creating an annotation via the API (`POST /annotations`), include the `category` field in the request body. If omitted, the annotation is created without a category. Categories are displayed as color-coded labels on chart annotation markers.

## Deleting annotations

Annotations are listed in a section below the charts. Each annotation shows the date and description alongside an "x" delete button. Clicking the delete button removes the annotation after a confirmation dialog, which prevents accidental deletions. Annotation cards across the dashboard use a consistent card style for a unified look.
