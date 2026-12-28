---
title: Cohort Analysis
description: Analyze user retention with weekly cohort matrices segmented by acquisition week, traffic source, or device type.
---

# Cohort Analysis

The Cohorts tab provides a weekly retention cohort matrix that shows how well you retain users over time. It helps you answer the question: of the users who first visited in a given week, how many came back in subsequent weeks?

## Cohort matrix

The main view is a retention matrix where each row represents a cohort of users grouped by the week they were first seen. Columns represent subsequent weeks (week 1, week 2, week 3, etc.), and each cell shows the percentage of users from that cohort who returned during that week.

Cells are color-coded by retention percentage, making it easy to spot patterns at a glance. Higher retention percentages appear in darker or warmer colors, while lower percentages fade toward the background color.

## Segmentation

You can segment the cohort matrix by three dimensions using the segment selector:

- **Acquisition week** - The default view. Groups users by the week they first appeared.
- **Traffic source** - Groups users by how they arrived (e.g., organic search, direct, referral, social).
- **Device type** - Groups users by device category (desktop, mobile, tablet).

Switching segments recalculates the entire matrix to show retention patterns for each segment value.

## Summary cards

Above the matrix, four summary cards show retention rates for key milestones:

- **Week 1 retention** - Percentage of users who returned within the first week.
- **Week 2 retention** - Percentage of users who returned in the second week.
- **Week 3 retention** - Percentage of users who returned in the third week.
- **Week 4 retention** - Percentage of users who returned in the fourth week.

These give you an at-a-glance view of your retention curve without needing to scan the full matrix.

## API endpoint

Cohort data is served by `GET /stats/:projectId/cohorts/:segment`, where `:segment` is one of `week`, `source`, or `device`.

<ScreenshotPair dark="/screenshots/cohorts.png" light="/screenshots/cohorts-light.png" caption="Cohort analysis matrix" />
