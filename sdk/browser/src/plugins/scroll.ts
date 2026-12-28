import type { TrackerPlugin } from '../plugin.js';
import type { TrackerCore } from '../core.js';

/**
 * Tracks scroll depth at 25/50/75/90/100% thresholds per page URL.
 * Emits 'scroll' events with depth, viewport height, and content height.
 * Privacy: only records scroll percentage, no content or user identity.
 */
export class ScrollPlugin implements TrackerPlugin {
  public readonly name = 'scroll';
  private tracker: TrackerCore | null = null;

  private scrollDepthThresholds = [25, 50, 75, 90, 100];
  private scrollDepthReached: Map<string, Set<number>> = new Map(); // url -> thresholds reached
  private scrollTimer: ReturnType<typeof setTimeout> | null = null;
  private boundScroll: (() => void) | null = null;

  init(tracker: TrackerCore): void {
    this.tracker = tracker;
    this.boundScroll = () => this.handleScroll();
    window.addEventListener('scroll', this.boundScroll, { capture: true, passive: true });
    tracker.log('Scroll tracking initialized');
  }

  destroy(): void {
    if (this.boundScroll) {
      window.removeEventListener('scroll', this.boundScroll, { capture: true } as EventListenerOptions);
      this.boundScroll = null;
    }
    if (this.scrollTimer) {
      clearTimeout(this.scrollTimer);
      this.scrollTimer = null;
    }
    this.scrollDepthReached.clear();
    this.tracker = null;
  }

  /** Called by TrackerCore on page change to reset scroll state. */
  onPageChange(url: string): void {
    this.scrollDepthReached.delete(url);
  }

  private handleScroll() {
    // Debounce scroll events
    if (this.scrollTimer) {
      clearTimeout(this.scrollTimer);
    }
    this.scrollTimer = setTimeout(() => this.checkScrollDepth(), 500);
  }

  private checkScrollDepth() {
    if (!this.tracker) return;

    const url = window.location.href;
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const viewportHeight = window.innerHeight;
    const contentHeight = Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight
    );

    // Calculate scroll percentage
    const scrollableHeight = contentHeight - viewportHeight;
    if (scrollableHeight <= 0) {
      // Content fits in viewport — user sees 100% without scrolling
      if (!this.scrollDepthReached.has(url)) {
        this.scrollDepthReached.set(url, new Set());
      }
      const reached = this.scrollDepthReached.get(url)!;
      if (!reached.has(100)) {
        reached.add(100);
        this.tracker.track('scroll', {
          url,
          depth: 100,
          maxDepth: 100,
          viewportHeight,
          contentHeight
        });
        this.tracker.log('Scroll depth 100% (content fits in viewport)');
      }
      return;
    }

    const scrollPercent = Math.min(100, Math.round((scrollTop / scrollableHeight) * 100));

    // Get or create threshold set for this URL
    if (!this.scrollDepthReached.has(url)) {
      this.scrollDepthReached.set(url, new Set());
    }
    const reached = this.scrollDepthReached.get(url)!;

    // Check each threshold
    for (const threshold of this.scrollDepthThresholds) {
      if (scrollPercent >= threshold && !reached.has(threshold)) {
        reached.add(threshold);

        this.tracker.track('scroll', {
          url,
          depth: threshold,
          maxDepth: Math.max(...Array.from(reached)),
          viewportHeight,
          contentHeight
        });

        this.tracker.log(`Scroll depth ${threshold}% reached`);
      }
    }
  }
}
