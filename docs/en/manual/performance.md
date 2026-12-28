---
title: Performance
description: Track Core Web Vitals and loading metrics to monitor and improve your website's speed and user experience.
---

# Performance

The Performance section tracks Core Web Vitals and other loading metrics so you can keep an eye on your site's speed and user experience.

## Core Web Vitals

The SDK automatically captures the following five performance metrics and displays them on the performance dashboard:

| Metric | Description | Good | Moderate | Poor |
|---|---|---|---|---|
| **Load Time** | Total time from navigation start to the page being fully loaded and interactive. | < 2.5 s | 2.5 - 4 s | > 4 s |
| **FCP** | First Contentful Paint, time until the browser renders the first piece of DOM content. | < 1.8 s | 1.8 - 3 s | > 3 s |
| **LCP** | Largest Contentful Paint, time until the largest content element in the viewport is rendered. | < 2.5 s | 2.5 - 4 s | > 4 s |
| **INP** | Interaction to Next Paint, measures the latency of user interactions by tracking the time from interaction to the next frame paint. | < 200 ms | 200 - 500 ms | > 500 ms |
| **CLS** | Cumulative Layout Shift, measures visual stability by quantifying unexpected layout shifts. | < 0.1 | 0.1 - 0.25 | > 0.25 |

## Color coding

All performance metrics use a traffic-light color system so you can assess them at a glance:

- **Green (Good)** - The metric meets recommended thresholds for a good user experience.
- **Yellow (Needs improvement)** - The metric is acceptable but could be better.
- **Red (Poor)** - The metric is below acceptable thresholds and needs attention.

## Performance trend

A trend chart shows how your performance metrics have changed over the selected date range. Use this to correlate performance shifts with deployments, content updates, or infrastructure changes.

## Cross-tab comparison

The Performance tab includes a cross-tab comparison view that breaks down metrics by device type and URL. This lets you see how the same page performs across desktop, mobile, and tablet, helping you identify device-specific bottlenecks that might not show up in aggregate numbers.

## Regression detection

Regression detection compares a baseline period against the current period for each performance metric. When a metric degrades beyond a configurable threshold, it is flagged as a regression. This makes it straightforward to catch performance regressions introduced by recent deployments or content changes without manually comparing date ranges.

## Slowest pages

A ranked list of the slowest-loading pages on your site, making it easy to figure out where to focus your optimization efforts. Pages are ranked by delta change percentage, so pages that have degraded the most relative to the prior period appear at the top. This prioritizes pages where performance has recently worsened rather than pages that have always been slow.

## Performance by Page

A table showing per-page performance metrics, including Load Time, FCP, LCP, INP, CLS, and the number of samples collected for each page. This gives you a detailed breakdown of how individual pages are performing.

## Performance by device

Performance metrics are also broken down by device type (desktop, mobile, tablet). This is especially useful since mobile users often see slower load times due to network and hardware limitations.

<ScreenshotPair dark="/screenshots/performance.png" light="/screenshots/performance-light.png" caption="The performance dashboard showing Core Web Vitals, trends, and per-page metrics." />
