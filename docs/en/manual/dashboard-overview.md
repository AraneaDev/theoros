---
title: Overview
description: Real-time analytics dashboard with stat cards, activity trends, page analytics, and saved views.
---

# Overview

The Overview dashboard gives you a comprehensive, at-a-glance summary of your website's analytics. All data updates in real time via WebSocket, so you always see the latest numbers without refreshing the page.

<HighlightBox type="security" title="Dark and light theme">
The dashboard supports both a dark and a light theme. A toggle in the header lets you switch between them at any time. On first visit, the theme automatically matches your operating system's preference.
</HighlightBox>

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="Both themes - automatically detected from system preferences with manual toggle in the header." />

## Stat cards

The top of the dashboard displays key metrics in a row of stat cards:

- **Total events** - The total number of tracked events in the selected date range.
- **Today's events** - Events received so far today.
- **Visitors / Sessions** - The third card dynamically shows "Visitors" with a breakdown of new and returning visitors when visitor data is available, or "Sessions" showing the number of distinct user sessions otherwise.
- **Bounce rate** - Percentage of sessions with only a single pageview.
- **Avg events/session** - Average number of events per session.
- **Avg session duration** - Average time users spend on your site per session.

A second row of cards shows additional metrics:

- **Scroll depth** - Average scroll depth across all pages.
- **Load time** - Average page load time.
- **Errors** - Total JavaScript errors captured.
- **Unique pages** - Number of distinct pages viewed.

### Prior-period comparison

Each stat card includes a prior-period comparison. The dashboard automatically calculates the equivalent metric for the previous period of the same length and displays the percentage change alongside the current value. An upward or downward indicator shows whether the metric improved or declined, giving you immediate context on trends without switching date ranges.

## Activity trend

Below the stat cards, an activity trend chart shows the daily volume of events over the selected date range. Annotations (like deployment markers or campaign launches) appear as markers on the chart. Hover over any data point for a detailed tooltip.

## Recent activity

A live feed of the most recent events, powered by WebSocket. As visitors interact with your site, new events appear in real time without a page refresh.

## Page analytics

The overview includes three ranked lists of pages:

- **Entry pages** - The pages where users most commonly start their sessions.
- **Top pages** - The most-viewed pages overall.
- **Exit pages** - The pages where users most commonly leave your site.

## Traffic and interaction

- **Top referrers** - Which external sources are driving traffic to your site.
- **Most clicked elements** - The elements users interact with most often.

## Geographic and visitor insights

- **Country breakdown** - Geographic distribution of visitors, displayed with flag emojis. IP addresses are processed only in memory to determine the visitor's country and are immediately discarded. Only the 2-letter ISO country code is stored.
- **New vs. returning visitors** - Breakdown of first-time versus returning visitors. Based on a random UUID stored in localStorage, not derived from any PII. No cookies, no fingerprinting.

## Patterns and distribution

- **Event types** - Breakdown of events by type (pageview, click, scroll, error, etc.).
- **Peak hours** - A heatmap showing which hours of the day have the most activity.
- **Day of week** - Activity distribution across days of the week.
- **Device breakdown** - Split of traffic by device type (desktop, mobile, tablet).

## Goals and conversions

A compact goals panel on the overview lets you define and track conversion goals. Goals are evaluated against incoming events and show real-time progress toward your targets. You can add new goals and delete existing ones directly inline without leaving the overview, using the add and delete controls within the panel.

## Custom events panel

If you've set up custom events via the SDK (see Section 09), they appear in a dedicated panel at the bottom of the overview. Each custom event type is listed with its total count and most recent occurrence.

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="The main dashboard showing an overview of all statistics." />

<ScreenshotPair dark="/screenshots/overview-bottom.png" light="/screenshots/overview-bottom-light.png" caption="The bottom section of the overview showing goals, event types, peak hours, day of week, and device distribution." />

## Saved Views

Saved Views let you save and restore complete dashboard configurations so you can quickly switch between different analytical perspectives without reconfiguring filters every time.

### What is saved

Each saved view captures the following dashboard state:

- **Active tab** - Which dashboard tab is currently selected (Overview, Pages, Sessions, etc.).
- **Date range** - The selected date range preset or custom start/end dates.
- **Filters** - Any active filters applied to the current view (URL filters, event type filters, etc.).

### Creating and managing views

To save a view, configure the dashboard the way you want it, then click the **bookmark icon** at the start of the filter bar. Enter a name for the view and click save. You can create up to **20 saved views per project per user**.

To restore a saved view, click the bookmark icon and select the view from the dropdown list. The dashboard immediately updates to reflect the saved configuration.

### Default view

You can mark one saved view as your **default** by clicking the star icon next to it. When you open the project dashboard, your default view is automatically applied. To remove the default, click the star icon again to unstar it.

<HighlightBox type="security" title="Per-user views">
Saved views are personal to each user. Other team members on the same project won't see your saved views, and your default view doesn't affect their experience.
</HighlightBox>
