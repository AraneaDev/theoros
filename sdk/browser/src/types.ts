/** Configuration options for the Usage Tracker SDK. */
export interface TrackerConfig {
  /** Your project's API key (required). */
  apiKey: string;
  endpoint?: string;
  flushInterval?: number;    // ms between flushes (default: 30000)
  batchSize?: number;        // max events before flush (default: 50)
  debug?: boolean;
  piiFilter?: boolean;       // Enable PII filtering (default: true)
  enabled?: boolean;         // Enable tracking (default: true) - set false until consent given
  requireHttps?: boolean;    // Require HTTPS endpoint (default: true in production)
  // Consent/GDPR options
  consentStorageKey?: string; // localStorage key to persist consent state (default: 'tracker_consent')
  persistConsent?: boolean;   // Whether to persist consent to localStorage (default: true)
  // New tracking options
  scrollTracking?: boolean;  // Track scroll depth (default: true)
  errorTracking?: boolean;   // Track JS errors (default: true)
  performanceTracking?: boolean; // Track Core Web Vitals (default: true)
  formTracking?: boolean;    // Track form interactions (default: true)
  outboundTracking?: boolean; // Track outbound link clicks (default: true)
  visitorTracking?: boolean;  // Enable persistent visitor ID in localStorage (default: false)
  respectDnt?: boolean;       // Respect Do Not Track / Global Privacy Control signals (default: true)
}

// Layout Shift entry from Performance API
export interface LayoutShiftEntry extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

/** Internal: queued event waiting to be sent to server */
export interface QueuedEvent {
  type: string;
  payload: Record<string, unknown>;
  selector: string;
  timestamp: string;
}
