---
title: Data & Export
description: Access raw event data with browsing, export capabilities in JSON and CSV formats, storage metrics, and data management.
---

# Data & Export

The Data section gives you direct access to your raw event data, along with browsing and export tools.

## Data overview

At the top of the page, summary cards show:

- **Total events**, the complete count of all stored events.
- **Last 7 days**, events received in the past week.
- **Last 30 days**, events received in the past month.
- **Older than 90 days**, events that have passed the default retention period and are eligible for cleanup.

## Storage Metrics

A Storage Metrics section provides insight into the size and shape of your data:

- **Payload Size** - The total storage size of event payloads.
- **Est. Total Size** - The estimated total storage footprint including indexes and overhead.
- **Avg Events/Day** - The average number of events received per day.
- **Event Types** - The count of distinct event types in your data.

## Event browser

The event browser lets you explore individual events using filters:

- **Event type** filters by type (pageview, click, scroll, error, custom, etc.).
- **Date range** narrows results to a specific time period.

You can expand each event row to see the full payload, including all metadata, timestamps, and associated session information.

## Export

You can export event data in two formats:

- **JSON** is a full-fidelity export that preserves all nested data structures. It's ideal for programmatic analysis or importing into other tools.
- **CSV** is a flat tabular export suited for spreadsheets and simple data analysis.

Exports download all data for the project, giving you a complete copy of your event history.

### Dashboard stats CSV export

Beyond raw event data, you can also export the stats displayed on any dashboard tab as a CSV file. This includes the aggregated metrics, tables, and breakdowns you see on screen, exported in a format ready for spreadsheets or further analysis.

### Funnel results CSV export

Funnel analysis results can be exported to CSV as well. The export includes each funnel step with its visitor count, conversion rate, and drop-off percentage, making it easy to share funnel performance with stakeholders.

### Chart export as PNG

Any chart on the dashboard can be exported as a PNG image. Click the export icon on a chart to download a snapshot. This is useful for including charts in reports, presentations, or documentation without taking manual screenshots.

## Deleting events

From the Data page, you can delete events. Clicking the delete button opens a first confirmation dialog. After confirming, a second step requires you to type the project name to proceed. This two-step confirmation prevents accidental data loss.

You can choose to wipe events by age:

- **All events** - Delete everything.
- **Older than 90 days**
- **Older than 60 days**
- **Older than 30 days**
- **Older than 7 days**

Deletion is permanent and cannot be undone.

<ScreenshotPair dark="/screenshots/data.png" light="/screenshots/data-light.png" caption="The data management page with event browser, storage metrics, and export options." />
