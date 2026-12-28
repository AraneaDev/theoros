---
title: Error Tracking
description: Capture and organize client-side and server-side errors to identify and fix issues affecting user experience.
---

# Error Tracking

The Errors section collects and organizes both client-side JavaScript errors and backend errors from your server SDKs. It gives you a single place to spot what's breaking and where. Because errors are captured alongside all other analytics data, you don't just see the error itself — you see exactly where the user was and what they were doing leading up to the issue. This context eliminates the back-and-forth of asking users to reproduce problems and dramatically speeds up debugging.

## Quick start

Error tracking works out of the box once the SDK is installed — uncaught exceptions and unhandled promise rejections are captured automatically. To manually report a caught error, use `tracker.track()`:

```js
try {
  await riskyOperation();
} catch (err) {
  tracker.track('error', {
    message: err.message,
    stack: err.stack,
    source: 'client',
    error_class: err.name,
    severity: 'error'
  });
}
```

[Server SDKs](/en/manual/server-sdks) (PHP, Node.js, Python, .NET) provide dedicated `captureException()` methods — see the [Server SDKs overview](/en/manual/server-sdks) for details.

## How error grouping works

Errors are grouped using a deterministic fingerprint generated from the error class, source filename, line number, and error source (client or server). The fingerprint is a `djb2` hash of these fields:

```
fingerprint = djb2(errorClass + '|' + filename + '|' + line + '|' + source)
```

Identical errors produce the same fingerprint, so you see one group per distinct error location rather than thousands of duplicate entries.

To avoid flooding the dashboard, the browser SDK deduplicates identical error messages within a 5-second window — only the first occurrence is sent.

## Source filter

A segmented toggle at the top lets you filter by error source:

- **All** shows both client and server errors (this is the default).
- **Client** shows only browser JavaScript errors captured by the SDK.
- **Server** shows only backend errors sent by [server SDKs](/en/manual/server-sdks) (PHP, Node.js, Python, .NET).

## Error summary

Four key metrics are displayed at the top of the page:

- **Total errors** is the number of error events recorded in the selected time period. A subtitle shows the client/server split (e.g. "Client: 42 | Server: 8").
- **Unique errors** is the count of distinct error messages, so you can tell how many separate issues you're dealing with.
- **Affected pages** tells you how many unique pages have had at least one error.
- **Affected sessions** tells you how many user sessions ran into at least one error.

## Error sessions rate

The error sessions rate shows the ratio of sessions that encountered at least one error to total sessions (`error_sessions / total_sessions`). This gives you a user-impact perspective beyond raw error counts.

## Error trend

A trend chart plots daily error volume. Each data point breaks down into client and server counts. A prior-period comparison line is overlaid so you can see whether error rates are trending up or down relative to the previous period. Spikes here often line up with recent deploys or third-party script problems.

## Errors by page

This card breaks down error counts by page URL, making it easy to see which pages are the most problematic and might need immediate attention. Each row includes:

- **Count** - Total number of errors on that page.
- **Affected sessions** - How many sessions encountered errors on this page.
- **Affected visitors** - How many unique visitors were impacted.
- **First seen / Last seen** - When the error first appeared and when it most recently occurred.
- **Error rate** - Errors relative to total pageviews for that page.

Clicking a page row navigates to the Errors tab filtered to that page URL.

## Errors by endpoint

When server errors are present, an additional card groups error counts by API endpoint (e.g. `POST /api/users`). This is useful for pinpointing which backend routes are failing the most.

## Error list

A paginated table lists all individual error events.

### Filter bar

Above the table, a filter bar gives you:

- **Search box** for free-text search across error messages.
- **Page URL** to filter errors by the page where they occurred.
- **Session ID** to filter errors to a specific user session. Clicking a session ID navigates to the Sessions tab filtered to that session.
- **Severity dropdown** to filter by severity level (fatal, error, warning). This only appears when severity data is available.
- **Source dropdown** to filter by error source (client or server).
- **Runtime dropdown** to filter by server runtime (e.g. `php-8.2`, `node-20.11.0`). Only appears for server errors.
- **Error class dropdown** to filter by exception class (e.g. `TypeError`, `RuntimeException`). Only appears for server errors.
- **HTTP status dropdown** to filter by HTTP status code (e.g. 500, 404). Only appears for server errors.
- **Clear button** resets all active filters.

### Table columns

Each error row shows:

- **Source**, a colored badge indicating client (blue) or server (purple).
- **Message**, the error message, truncated to fit.
- **File**, the source file and line number where the error occurred.
- **Severity**, the error severity level.
- **HTTP**, the HTTP status code (server errors only).
- **Time**, a relative timestamp (e.g. "2 hours ago").

The **Message** and **Time** columns are sortable. Click the column header to toggle sort direction.

### Pagination

Below the table you'll find pagination controls showing the current range (e.g. "Showing 1-25 of 142"), a per-page selector (25, 50, or 100), and First/Prev/Next/Last page buttons.

## Cross-module navigation

Error tracking is connected to other parts of the dashboard:

- **Session ID links**: Clicking a session ID anywhere in the errors view navigates to the Sessions tab, filtered to that specific session.
- **Page error links**: Clicking the error count on a page in the Pages tab navigates to the Errors tab, filtered to that page URL.

## Error Detail Page

Clicking an error fingerprint in the error list navigates to the Error Detail Page at route `errors/:fingerprint`. This dedicated page provides an in-depth view of a specific error group.

### Error trend chart

A time-series chart shows how often this error has occurred over the selected period, with a prior-period comparison overlay.

### Affected sessions

A list of sessions that encountered this error, each with a timeline preview. Click any session to navigate to the Sessions tab with that session pre-selected.

### Related errors

Errors with similar fingerprints are grouped together, helping you identify variations of the same underlying issue.

### Stack trace viewer

The full stack trace is displayed in a monospace code block with syntax highlighting. A **Copy** button copies the raw trace to your clipboard.

### Save Bug Report

The **Save Bug Report** button in the top-right corner of the error detail page generates a structured Markdown bug report and saves it to the project. The report includes:

- Error message and class
- Stack trace
- Source (client or server) and severity
- Affected page URL and file location
- Browser and device information (for client errors)
- Endpoint, runtime, and request ID (for server errors)
- Occurrence count and first/last seen timestamps

After clicking, the button briefly shows **Saved!** to confirm. Saved reports are accessible from the Errors tab.

<ScreenshotPair dark="/screenshots/errors-detail.png" light="/screenshots/errors-detail-light.png" caption="Error detail page with Save Bug Report button" />

## Saved Bug Reports

At the bottom of the Errors tab, a **Saved Bug Reports** card lists all bug reports saved from error detail pages. Each report row shows the title, status badge, and creation date. Click a row to expand it.

### Expanded view

The expanded bug report uses a three-column layout:

1. **Rendered Markdown** — The full bug report rendered from Markdown, including metadata tables, stack traces, and environment details.
2. **Affected Sessions** — Sessions that encountered this error, each showing session ID, error count, entry page, and duration. Click a session to expand its event timeline inline.
3. **Metadata & Info** — Impact summary (sessions, total errors, errors per session), extracted error metadata (source, severity, error class, location, endpoint, request ID), fingerprint, and report timestamps.

### Status management

Each report has a status that you can change from the toolbar inside the expanded view:

- **Open** — New, unaddressed report (default)
- **In Progress** — Currently being investigated or fixed
- **Resolved** — The underlying issue has been fixed
- **Won't Fix** — Acknowledged but will not be addressed

### Actions

- **Download as .md** — Export the bug report as a Markdown file for use in external issue trackers (GitHub Issues, Jira, Linear, etc.)
- **Delete** — Permanently remove a saved bug report (with confirmation dialog)

<ScreenshotPair dark="/screenshots/bug-report-expanded.png" light="/screenshots/bug-report-expanded-light.png" caption="Saved bug report expanded with rendered Markdown, affected sessions, and metadata" />

## Error detail dialog

Clicking any row in the error list opens a modal with full details about that error.

### Header

The dialog header shows:

- **Source badge**, either Client (blue) or Server (purple).
- **Severity badge**, a color-coded severity level (fatal, error, warning) when available.
- **HTTP status badge**, the HTTP status code when available.
- **Error message**, the full, untruncated error message.
- **Timestamp**, the exact date and time of the error.

### Metadata grid

A two-column grid shows the available metadata:

- **Endpoint** is the HTTP method and path (e.g. `POST /api/users`).
- **Runtime** is the server runtime (e.g. `php-8.2`, `node-20.11.0`, `python-3.12.1`).
- **File** is the source file, line number, and column (e.g. `app/Http/Controller.php:42:15`).
- **URL** is the page URL where the error occurred.
- **Error Class** is the exception class name (e.g. `TypeError`, `RuntimeException`).
- **Request ID** is a correlation ID for tracing the request across systems.
- **Session ID** is the user session that experienced the error.

Only fields with available data are shown.

### Stack trace

If a stack trace is available, it appears in a monospace code block. A **Copy** button lets you copy the full trace to your clipboard.

### Closing the dialog

You can close the dialog by clicking the X button, clicking outside it, or pressing Escape.

## Server-side errors

Server-side error tracking uses the same `event_type = 'error'` events as client errors, but with `payload.source = 'server'` and additional metadata fields. Errors without a `source` field are treated as client errors by default.

To send server errors, use one of the official [server SDKs](/en/manual/server-sdks) (PHP, Node.js, Python, .NET), or send errors directly via the [Server-Side Event API](/en/manual/server-side-api).

<ScreenshotPair dark="/screenshots/errors.png" light="/screenshots/errors-light.png" caption="Error tracking dashboard showing combined client and server errors." />

<ScreenshotPair dark="/screenshots/errors-server.png" light="/screenshots/errors-server-light.png" caption="Filtered to show only server-side errors with endpoint and runtime metadata." />

<ScreenshotPair dark="/screenshots/errors-detail.png" light="/screenshots/errors-detail-light.png" caption="Error detail dialog showing full metadata, badges, and stack trace." />
