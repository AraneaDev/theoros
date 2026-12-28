import type { TrackerPlugin } from '../plugin.js';
import type { TrackerCore } from '../core.js';
import type { LayoutShiftEntry } from '../types.js';

/**
 * Measures Core Web Vitals (LCP, CLS) and page load timing (FCP, loadTime).
 * Emits a single 'performance' event per page load using PerformanceObserver.
 * Privacy: only records numeric timing metrics, no user or content data.
 */
export class PerformancePlugin implements TrackerPlugin {
  public readonly name = 'performance';
  private tracker: TrackerCore | null = null;

  // Stored performance metrics from observers
  private perfMetrics = {
    lcp: null as number | null,
    cls: 0,
    inp: null as number | null
  };
  private perfObservers: PerformanceObserver[] = [];

  init(tracker: TrackerCore): void {
    this.tracker = tracker;

    // Start observing LCP and CLS early using PerformanceObserver
    // This is the modern, non-deprecated approach
    if ('PerformanceObserver' in window) {
      // Observe LCP - track the latest value
      try {
        const lcpObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          if (entries.length > 0) {
            this.perfMetrics.lcp = Math.round(entries[entries.length - 1].startTime);
          }
        });
        lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
        this.perfObservers.push(lcpObserver);
      } catch {
        // LCP not supported
      }

      // Observe CLS - accumulate layout shift values
      try {
        const clsObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries() as LayoutShiftEntry[];
          for (const entry of entries) {
            if (!entry.hadRecentInput) {
              this.perfMetrics.cls += entry.value;
            }
          }
        });
        clsObserver.observe({ type: 'layout-shift', buffered: true });
        this.perfObservers.push(clsObserver);
      } catch {
        // CLS not supported
      }

      // Observe INP (Interaction to Next Paint) - track the worst interaction
      try {
        const inpObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          for (const entry of entries) {
            const duration = entry.duration;
            if (this.perfMetrics.inp === null || duration > this.perfMetrics.inp) {
              this.perfMetrics.inp = Math.round(duration);
            }
          }
        });
        inpObserver.observe({ type: 'event', buffered: true });
        this.perfObservers.push(inpObserver);
      } catch {
        // INP/event timing not supported
      }
    }

    // Wait for page to fully load before reporting metrics
    if (document.readyState === 'complete') {
      this.capturePerformanceMetrics();
    } else {
      window.addEventListener('load', () => {
        // Delay to ensure LCP is finalized (stops on user interaction or load)
        setTimeout(() => this.capturePerformanceMetrics(), 100);
      });
    }

    tracker.log('Performance tracking initialized');
  }

  destroy(): void {
    // Disconnect PerformanceObservers to prevent memory leaks
    for (const observer of this.perfObservers) {
      try { observer.disconnect(); } catch { /* already disconnected */ }
    }
    this.perfObservers = [];
    this.tracker = null;
  }

  private capturePerformanceMetrics() {
    if (!this.tracker) return;

    const url = window.location.href;

    // Basic timing from Navigation Timing API (modern API)
    const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const loadTime = navEntries.length > 0
      ? Math.round(navEntries[0].loadEventEnd - navEntries[0].startTime)
      : null;

    // Get First Contentful Paint (paint entries are still supported with getEntriesByType)
    let fcp: number | null = null;
    try {
      const paintEntries = performance.getEntriesByType('paint');
      for (const entry of paintEntries) {
        if (entry.name === 'first-contentful-paint') {
          fcp = Math.round(entry.startTime);
        }
      }
    } catch {
      // FCP not available
    }

    // Get LCP, CLS, and INP from our observers
    const lcp = this.perfMetrics.lcp;
    const cls = this.perfMetrics.cls > 0
      ? Math.round(this.perfMetrics.cls * 1000) / 1000
      : null;
    const inp = this.perfMetrics.inp;

    this.tracker.track('performance', {
      url,
      loadTime,
      fcp,
      lcp,
      cls,
      inp
    });

    this.tracker.log('Performance metrics captured:', { loadTime, fcp, lcp, cls, inp });
  }
}
