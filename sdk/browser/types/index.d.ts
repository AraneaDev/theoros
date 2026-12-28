/**
 * Theoros SDK — Type Declarations
 *
 * Privacy-focused, self-hosted web analytics tracker.
 *
 * @example Auto-initialization via script tag
 * ```html
 * <script src="https://your-server.com/t.js" data-key="your-api-key"></script>
 * ```
 *
 * @example Manual initialization
 * ```typescript
 * const tracker = window.Theoros.init({
 *   apiKey: 'your-api-key',
 *   enabled: false, // Start disabled until consent
 * });
 *
 * // After user consents:
 * tracker.enable();
 *
 * // Track custom events:
 * tracker.track('signup', { plan: 'pro' });
 * ```
 */

/** Configuration options for the tracker. */
export interface TrackerConfig {
  /** Your project's API key (required). */
  apiKey: string;

  /**
   * Ingest endpoint URL. Auto-detected from the script `src` attribute
   * if not provided (replaces `t.js` with `ingest`).
   */
  endpoint?: string;

  /**
   * Milliseconds between automatic queue flushes.
   * The interval adapts when the queue fills up.
   * @default 30000
   */
  flushInterval?: number;

  /**
   * Maximum queued events before an immediate flush is triggered.
   * @default 50
   */
  batchSize?: number;

  /**
   * Log internal tracker activity to the browser console.
   * @default false
   */
  debug?: boolean;

  /**
   * Automatically skip form fields whose name or id matches common PII
   * patterns (email, password, credit card, SSN, etc.).
   * @default true
   */
  piiFilter?: boolean;

  /**
   * Whether tracking is initially enabled. Set to `false` to start in
   * "consent required" mode — call {@link Tracker.enable} after consent.
   * @default true
   */
  enabled?: boolean;

  /**
   * Block insecure HTTP endpoints (except localhost). Prevents API keys
   * from being transmitted in plaintext.
   * @default true
   */
  requireHttps?: boolean;

  /**
   * localStorage key used to persist the user's consent decision.
   * @default 'tracker_consent'
   */
  consentStorageKey?: string;

  /**
   * Persist consent state to localStorage so it survives page reloads.
   * @default true
   */
  persistConsent?: boolean;

  /**
   * Track scroll depth thresholds (25%, 50%, 75%, 90%, 100%).
   * @default true
   */
  scrollTracking?: boolean;

  /**
   * Capture JavaScript errors and unhandled promise rejections.
   * @default true
   */
  errorTracking?: boolean;

  /**
   * Measure Core Web Vitals (LCP, CLS, FCP, load time).
   * @default true
   */
  performanceTracking?: boolean;

  /**
   * Track form start and submit interactions (field names only, never values).
   * @default true
   */
  formTracking?: boolean;

}

/** Debug statistics returned by {@link Tracker.getStats}. */
export interface TrackerStats {
  /** Number of events waiting in the send queue. */
  queueSize: number;
  /** Whether tracking is currently enabled (consent granted). */
  enabled: boolean;
  /** The anonymous session identifier. */
  sessionId: string;
  /** Whether the browser is currently offline. */
  isOffline: boolean;
}

/**
 * Main tracker class.
 *
 * Collects anonymous usage data and sends it to your self-hosted server.
 * All data collection is transparent and privacy-respecting.
 */
export declare class Tracker {
  constructor(config: TrackerConfig);

  /**
   * Destroy the tracker instance and clean up all resources.
   * Flushes remaining events, removes all event listeners, and restores
   * any monkey-patched browser APIs (e.g. `history.pushState`).
   */
  destroy(): void;

  /**
   * Enable tracking after the user gives consent.
   * Initialises all event listeners and begins collecting data.
   * Consent is automatically persisted to localStorage.
   */
  enable(): void;

  /**
   * Disable tracking (user revoked consent).
   * Immediately clears the event queue and stops all data collection.
   * Consent revocation is persisted to localStorage.
   */
  disable(): void;

  /** Returns `true` if tracking is currently enabled. */
  isEnabled(): boolean;

  /**
   * Get the timestamp (ms since epoch) when consent was last granted or revoked.
   * @returns The timestamp, or `null` if no consent has been recorded.
   */
  getConsentTimestamp(): number | null;

  /** Get debug statistics about the tracker's internal state. */
  getStats(): TrackerStats;

  /**
   * Clear all stored consent data and session identifiers.
   * Useful for implementing a "forget me" button.
   */
  clearConsent(): void;

  /**
   * Track a custom event.
   *
   * @param event - The event name (e.g. `'signup'`, `'purchase'`).
   * @param payload - Arbitrary key-value data attached to the event.
   * @param selector - Optional CSS selector identifying the source element.
   *
   * @example
   * ```typescript
   * tracker.track('add_to_cart', { productId: '123', price: 29.99 });
   * ```
   */
  track(event: string, payload?: Record<string, unknown>, selector?: string): void;
}

declare global {
  interface Window {
    /**
     * Global entry point for the Theoros SDK.
     *
     * Available after the SDK script loads. Use `init()` to create a
     * tracker instance with custom configuration.
     *
     * @example
     * ```typescript
     * const tracker = window.Theoros.init({ apiKey: 'your-key' });
     * ```
     */
    Theoros: {
      /** Create and initialise a new tracker instance. */
      init(config: TrackerConfig): Tracker;
      /** Send an event of your own. Works with the plain script tag too. */
      track(event: string, payload?: Record<string, unknown>): void;
    };
    /** @deprecated Renamed to `Theoros`. Removed in 2.0. */
    UsageTracker: Window['Theoros'];
  }
}

export {};
