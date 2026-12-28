import type { TrackerPlugin } from '../plugin.js';
import type { TrackerCore } from '../core.js';
import { containsPII } from '../utils/pii.js';

export class OutboundPlugin implements TrackerPlugin {
  public readonly name = 'outbound';
  private tracker: TrackerCore | null = null;
  private boundClick: ((e: Event) => void) | null = null;

  init(tracker: TrackerCore): void {
    this.tracker = tracker;
    this.boundClick = (e: Event) => this.handleClick(e);
    document.addEventListener('click', this.boundClick, true);
    tracker.log('Outbound link tracking initialized');
  }

  destroy(): void {
    if (this.boundClick) {
      document.removeEventListener('click', this.boundClick, true);
      this.boundClick = null;
    }
    this.tracker = null;
  }

  private handleClick(e: Event) {
    if (!this.tracker) return;
    const target = e.target as HTMLElement;
    const link = target.closest('a[href]') as HTMLAnchorElement | null;
    if (!link) return;

    try {
      const url = new URL(link.href, window.location.origin);

      // Only track http/https links to different hostnames
      if ((url.protocol !== 'http:' && url.protocol !== 'https:')
        || url.hostname === window.location.hostname) return;

      const text = (link.innerText || link.textContent || '').substring(0, 100)
        || link.getAttribute('aria-label') || '';
      const filteredText = (this.tracker.isPiiFiltered() && containsPII(text))
        ? '[PII_REDACTED]' : text;

      this.tracker.track('outbound', {
        url: link.href,
        text: filteredText,
        page: window.location.href,
      });
    } catch {
      // Invalid URL — skip silently
    }
  }
}
