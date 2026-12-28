# Performance

How fast pages are for the people who visit them, measured in their browser.

![Performance tab with the Web Vitals, their trend and the slowest pages](../images/dashboard/performance.png)

| Measure | What it is | Good | Poor |
|---|---|---|---|
| Load time | Until the page is loaded | under 2.5 s | over 4 s |
| FCP | Until the first content shows | under 1.8 s | over 3 s |
| LCP | Until the largest element shows | under 2.5 s | over 4 s |
| INP | Until the page reacts to a click or key | under 200 ms | over 500 ms |
| CLS | How much the layout jumps | under 0.1 | over 0.25 |

Between good and poor, a value is yellow.

- **Slowest pages** puts the pages that got slower the most at the top, compared with the period before.
- **Regressions** lists the measures that became worse than the baseline.
- **By page** and **by device** show whether the problem is one page, or phones in general.

Not every browser reports every measure, so the number of samples can differ between columns.
