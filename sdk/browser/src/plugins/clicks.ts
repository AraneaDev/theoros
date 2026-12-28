import type { TrackerPlugin } from '../plugin.js';
import type { TrackerCore } from '../core.js';
import { containsPII } from '../utils/pii.js';
import { getSelector } from '../utils/dom.js';

/**
 * Tracks clicks on interactive elements (buttons, links, submit inputs).
 * Emits 'click' events with element selector, tag, and text.
 * Privacy: button text is PII-filtered when enabled; input values are never captured.
 */
export class ClickPlugin implements TrackerPlugin {
  public readonly name = 'clicks';
  private tracker: TrackerCore | null = null;
  private boundClick: ((e: Event) => void) | null = null;

  init(tracker: TrackerCore): void {
    this.tracker = tracker;
    this.boundClick = (e: Event) => this.handleClick(e);
    document.addEventListener('click', this.boundClick, true);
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
    const element = target.closest('button, a, input[type="submit"], [role="button"]');
    if (element) {
      const el = element as HTMLElement;
      const selector = getSelector(el);

      // Debounce rapid clicks on same element
      if (this.tracker.isDuplicate('click', selector)) return;

      const buttonText = el.innerText?.substring(0, 50)
        || (el as HTMLInputElement).value
        || el.getAttribute('aria-label')
        || el.getAttribute('title')
        || '';

      // Filter PII from button text if PII filtering is enabled
      const filteredText = (this.tracker.isPiiFiltered() && containsPII(buttonText)) ? '[PII_REDACTED]' : buttonText;

      this.tracker.track('click', {
        tagName: el.tagName,
        id: el.id,
        className: el.className,
        text: filteredText,
        url: window.location.href,
      }, selector);
    }
  }
}
