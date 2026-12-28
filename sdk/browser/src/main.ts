import { Tracker } from './tracker';
import type { TrackerConfig } from './types';

export { Tracker };
export type { TrackerConfig };

// Export init as a named export so the IIFE build (var Theoros = ...)
// produces Theoros.init() on window automatically.
export function init(config: TrackerConfig): Tracker {
  current = new Tracker(config);
  return current;
}

// The tracker of this page: made by the script tag, or by the last init()
let current: Tracker | undefined;

/** Send an event of your own, also when the script tag started the tracker. */
export function track(event: string, payload?: Record<string, unknown>): void {
  if (current) current.track(event, payload);
  else console.warn('[Theoros] track() was called before the tracker started. Add data-key to the script tag or call Theoros.init() first.');
}

// Theoros was called Usage Tracker before 1.1. Pages that still call
// UsageTracker.init() keep working until 2.0 and get one warning.
if (!('UsageTracker' in window)) {
  let warned = false;
  Object.defineProperty(window, 'UsageTracker', {
    configurable: true,
    get() {
      if (!warned) {
        warned = true;
        console.warn('[Theoros] UsageTracker is now called Theoros. The old name stops working in 2.0.');
      }
      return { init, track, Tracker };
    },
  });
}

// Auto-initialize if data-key attribute is present
(function autoInit() {
  const script = document.currentScript as HTMLScriptElement;
  const apiKey = script?.getAttribute('data-key');
  if (apiKey) {
    init({ apiKey });
  }
})();