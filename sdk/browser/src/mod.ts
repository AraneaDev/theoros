/**
 * @module
 * Theoros Browser SDK
 *
 * Privacy-focused, self-hosted web analytics tracker.
 *
 * @example Basic usage
 * ```typescript
 * import { Tracker } from "@araneadev/theoros";
 *
 * const tracker = new Tracker({
 *   apiKey: "your-api-key",
 *   endpoint: "https://your-server.com/ingest",
 * });
 *
 * // Track custom events
 * tracker.track("signup", { plan: "pro" });
 * ```
 *
 * @example Consent mode
 * ```typescript
 * import { Tracker } from "@araneadev/theoros";
 *
 * const tracker = new Tracker({
 *   apiKey: "your-api-key",
 *   endpoint: "https://your-server.com/ingest",
 *   enabled: false, // Start disabled until consent
 * });
 *
 * // After user consents:
 * tracker.enable();
 * ```
 *
 * @example Custom plugins with TrackerCore
 * ```typescript
 * import { TrackerCore } from "@araneadev/theoros";
 * import type { TrackerPlugin } from "@araneadev/theoros";
 *
 * const core = new TrackerCore({
 *   apiKey: "your-api-key",
 *   endpoint: "https://your-server.com/ingest",
 * });
 * core.registerPlugin(myPlugin);
 * core.start();
 * ```
 */

export { TrackerCore } from './core.js';
export { Tracker } from './tracker.js';
export type { TrackerPlugin } from './plugin.js';
export type { TrackerConfig, QueuedEvent, LayoutShiftEntry } from './types.js';
export * from './plugins/index.js';
