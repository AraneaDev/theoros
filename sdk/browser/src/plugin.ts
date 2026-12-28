import type { TrackerCore } from './core.js';

/**
 * Plugin lifecycle: `init(tracker)` is called on `TrackerCore.start()`,
 * `onPageChange?(url)` is called on SPA navigations, and `destroy()` is
 * called on `TrackerCore.destroy()` or when the user revokes consent.
 */
export interface TrackerPlugin {
  name: string;
  /** Called once when tracking starts. Use to attach DOM listeners. */
  init(tracker: TrackerCore): void;
  /** Called on SPA page changes. Optional — implement to reset per-page state. */
  onPageChange?(url: string): void;
  /** Called on shutdown/consent revoke. Must remove all listeners and clear state. */
  destroy(): void;
}
