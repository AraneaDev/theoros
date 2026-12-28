import { Tracker } from './tracker';
import type { TrackerConfig } from './types';

export { Tracker };
export type { TrackerConfig };

// Export init as a named export so the IIFE build (var UsageTracker = ...)
// produces UsageTracker.init() on window automatically.
export function init(config: TrackerConfig): Tracker {
  return new Tracker(config);
}

// Auto-initialize if data-key attribute is present
(function autoInit() {
  const script = document.currentScript as HTMLScriptElement;
  const apiKey = script?.getAttribute('data-key');
  if (apiKey) {
    new Tracker({ apiKey });
  }
})();