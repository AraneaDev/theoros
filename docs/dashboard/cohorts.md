# Cohorts

Of the visitors who came for the first time in a given week, how many came back?

![Cohort table with the share of visitors who returned each week](../images/dashboard/cohorts.png)

A row is a group of visitors, a column a week later, and a cell the share that returned. The darker the cell, the higher the share. The cards above it show weeks 1 to 4 for all groups together.

Group by first week, by traffic source or by device. If visitors from one source return more often, that source is worth more than its number of visitors suggests.

> [!NOTE]
> This needs visitors to be recognised on another day. Turn on [`visitorTracking`](../sdk/browser.md#recognise-returning-visitors) first, otherwise the table stays almost empty.
