---
title: Sessions
description: Explore individual user sessions to understand how visitors navigate and interact with your site.
---

# Sessions

The Sessions view lets you explore individual user sessions and understand how visitors navigate and interact with your site.

## Session list

Sessions are displayed as expandable card rows. Each row shows:

- **Session ID** - A truncated session identifier.
- **Start time** - When the session began.
- **Event count** - The total number of events recorded in the session.
- **Duration badge** - Total time from the first event to the last event in the session.
- **Device / Browser** - Optional device type and browser information, shown when available.
- **Quality score** - A session quality score reflecting overall session health based on errors, engagement, and performance.
- **Error metrics** - Error count, rage click count, dead click count, form abandon count, and slow load count when applicable.

## Sidebar stat cards

A sidebar alongside the session list displays summary statistics:

- **Total Sessions** - The total number of sessions in the selected date range.
- **Avg Duration** - Mean session length across all sessions.
- **Avg Events** - Mean number of events per session.
- **Bounce Rate** - Percentage of single-pageview sessions.

## Device Breakdown

The sidebar also includes a Device Breakdown chart showing the distribution of sessions across device types (desktop, mobile, tablet).

## Sort options

The session list can be sorted by:

- **Duration** - Longest or shortest sessions first.
- **Error count** - Sessions with the most errors first.
- **Page count** - Sessions that visited the most pages first.

## Filtering

You can filter the session list by:

- **URL** - Show only sessions that visited a specific page.
- **Element selector** - Show only sessions where users interacted with a specific element (identified by CSS selector).
- **Session ID** - Filter to a specific session by ID. This is used for cross-module deep links, for example when clicking a session ID in the Errors tab to jump directly to that session.

<ScreenshotPair dark="/screenshots/sessions.png" light="/screenshots/sessions-light.png" caption="The session list showing all tracked sessions with key metrics." />

## Session detail

Click any session row to expand it and see a complete timeline of every event. Events are displayed chronologically, showing the event type, timestamp, page URL, and any associated metadata. This gives you a step-by-step view of exactly what the user did during their visit.

<ScreenshotPair dark="/screenshots/sessions-expanded.png" light="/screenshots/sessions-expanded-light.png" caption="An expanded session showing the full timeline of events." />

## Real-time active sessions

The top of the sessions page displays the number of currently active sessions. This count updates in real time via WebSocket, giving you a live indicator of how many visitors are on your site right now.

## Session duration distribution

A histogram shows how session durations are spread out across the following buckets:

- **< 10s**
- **10-30s**
- **30s-1m**
- **1-5m**
- **5-10m**
- **> 10m**
