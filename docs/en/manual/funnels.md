---
title: Funnel analysis
description: Define multi-step conversion paths and measure how users progress through each step to understand where drop-offs occur.
---

# Funnel analysis

Funnel analysis lets you define multi-step conversion paths and see how users move through each step. This is essential for understanding where people drop off in key workflows like signup flows, checkout processes, or onboarding sequences.

## Creating a funnel

To create a funnel, use the funnel builder:

1. **Name your funnel** - Give it a descriptive name (e.g., "Checkout Flow", "Signup Funnel").
2. **Define steps** - Add two or more steps. Each step is defined by one of the following types:
   - **Pageview** - A page visit to a specific URL.
   - **Click** - A click on a specific element.
   - **Custom** - A custom event tracked via the SDK.
   - **Form** - A form submission event.
3. **Time window** - Set the maximum time window within which all steps must be completed. The default is 30 minutes, with options for 30 minutes, 1 hour, 24 hours, and 7 days.
4. **Save** - The funnel is saved and results are calculated from historical data.

## Funnel visualization

Once created, the funnel displays a step-by-step visualization showing:

- **Step completion count** - How many users reached each step.
- **Conversion rate** - The percentage of users who moved from one step to the next.
- **Overall conversion** - The percentage of users who completed the entire funnel from first step to last.
- **Drop-off analysis** - For each step, how many users (and what percentage) did not continue to the next step.

## Managing funnels

From the funnel analysis view you can:

- **Load a saved funnel** - Select a saved funnel to view its results. Loading a funnel populates the builder with its steps and settings, so you can modify it and save again.
- **Delete** - Remove a funnel you no longer need.
- **Filter by date** - View funnel results for a specific date range to track changes over time.
- **Export CSV** - Export funnel results as a CSV file for further analysis in spreadsheets or other tools.

<ScreenshotPair dark="/screenshots/funnels.png" light="/screenshots/funnels-light.png" caption="The funnel analysis view showing a multi-step conversion funnel with drop-off rates." />
