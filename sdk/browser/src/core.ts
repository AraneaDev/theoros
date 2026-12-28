/**
 * Usage Tracker SDK - Core
 *
 * A privacy-focused, self-hosted web analytics tracker.
 *
 * WHAT THIS SCRIPT DOES:
 * - Tracks page views (URL, referrer, screen size)
 * - Tracks clicks (element type, text - NOT the content)
 * - Tracks form field interactions (field name/type - NOT the values)
 * - Tracks scroll depth and time on page
 * - Captures JavaScript errors for debugging
 * - Measures Core Web Vitals (LCP, CLS, load time)
 *
 * WHAT THIS SCRIPT DOES NOT DO:
 * - Does NOT track input values or form content
 * - Does NOT capture screenshots or record sessions
 * - Does NOT track across different websites
 * - Does NOT use third-party cookies
 * - Does NOT sell or share data with anyone
 * - Automatically filters out PII field names (see PII_PATTERNS below)
 *
 * PRIVACY FEATURES:
 * - All data stays on YOUR server (self-hosted)
 * - Session IDs are random, not tied to user identity
 * - PII filtering removes sensitive field names automatically
 * - Consent mode: can be disabled until user opts in
 * - HTTPS required by default to protect data in transit
 */

import type { TrackerConfig, QueuedEvent } from './types.js';
import type { TrackerPlugin } from './plugin.js';
import { secureRandomId } from './utils/crypto.js';
import { detectEndpoint, sanitizeReferrer } from './utils/url.js';
import { tryCompress } from './utils/compression.js';

// Re-export for backward compatibility
export type { TrackerConfig } from './types.js';

/**
 * TrackerCore Class
 *
 * Core analytics engine. Manages event queue, flushing, consent, session,
 * context tracking, SPA navigation, and plugin lifecycle.
 *
 * Does NOT auto-initialize. Call `start()` after registering plugins.
 */
export class TrackerCore {
  protected apiKey: string;
  protected endpoint: string;
  protected sessionId: string;
  protected queue: QueuedEvent[] = [];
  protected flushInterval: number;
  protected batchSize: number;
  protected debug: boolean;
  protected piiFilter: boolean;
  protected enabled: boolean;
  protected requireHttps: boolean;
  protected timer: ReturnType<typeof setTimeout> | null = null;
  protected retryTimer: ReturnType<typeof setTimeout> | null = null;
  protected retryCount: number = 0;
  // 5 retries with exponential backoff (1s, 2s, 4s, 8s, 16s) covers ~31s of transient failures
  protected maxRetries: number = 5;
  protected isHidden: boolean = false;
  protected lastEvents: Map<string, number> = new Map(); // For debouncing
  // 100ms deduplication window — filters double-clicks/rapid re-fires without losing intentional clicks
  protected debounceMs: number = 100;
  protected destroyed: boolean = false;
  protected flushing: boolean = false;
  protected isOffline: boolean = false;
  // 500 events ~= 250KB JSON; caps memory in long-lived tabs to prevent OOM
  protected readonly maxQueueSize: number = 500;

  // Consent persistence
  protected consentStorageKey: string;
  protected persistConsent: boolean;

  // Feature flags
  protected scrollTracking: boolean;
  protected errorTracking: boolean;
  protected performanceTracking: boolean;
  protected formTracking: boolean;
  protected outboundTracking: boolean;
  protected visitorTracking: boolean;
  protected visitorId: string;
  protected respectDnt: boolean;

  // Context tracking - sent once per session
  protected contextSent: boolean = false;

  // Store bound handlers for cleanup
  protected boundHandlers: {
    beforeunload: () => void;
    pagehide: () => void;
    visibilitychange: () => void;
    popstate: () => void;
    hashchange: () => void;
    online: () => void;
    offline: () => void;
  };
  protected originalPushState: typeof history.pushState;
  protected originalReplaceState: typeof history.replaceState;
  protected lastTrackedUrl: string = '';

  // Plugins
  protected plugins: TrackerPlugin[] = [];

  constructor(config: TrackerConfig) {
    this.apiKey = config.apiKey;
    this.debug = config.debug || false;
    this.requireHttps = config.requireHttps !== false; // Default to true
    this.endpoint = config.endpoint || detectEndpoint(this.requireHttps, this.debug);
    this.flushInterval = config.flushInterval || 30000; // 30 seconds
    this.batchSize = config.batchSize || 50;
    this.piiFilter = config.piiFilter !== false; // Default to true
    this.sessionId = this.getSessionId();
    this.originalPushState = history.pushState.bind(history);
    this.originalReplaceState = history.replaceState.bind(history);

    // Consent persistence
    this.consentStorageKey = config.consentStorageKey || 'tracker_consent';
    this.persistConsent = config.persistConsent !== false; // Default to true

    // Feature flags - all default to true
    this.scrollTracking = config.scrollTracking !== false;
    this.errorTracking = config.errorTracking !== false;
    this.performanceTracking = config.performanceTracking !== false;
    this.formTracking = config.formTracking !== false;
    this.outboundTracking = config.outboundTracking !== false;
    this.visitorTracking = config.visitorTracking === true;
    this.visitorId = this.getVisitorId();
    this.respectDnt = config.respectDnt !== false; // Default to true

    // Check initial online status
    this.isOffline = !navigator.onLine;

    // DNT/GPC takes priority — browser-level opt-out overrides stored consent
    const dntEnabled = navigator.doNotTrack === '1' || (navigator as any).globalPrivacyControl === true;
    if (this.respectDnt && dntEnabled) {
      this.enabled = false;
      this.log('Tracking disabled by DNT/GPC browser signal');
    } else if (config.enabled === undefined && this.persistConsent) {
      // Check for persisted consent (only if enabled was not explicitly set)
      const storedConsent = this.getStoredConsent();
      this.enabled = storedConsent !== null ? storedConsent : true;
      this.log('Loaded consent from storage:', this.enabled);
    } else {
      this.enabled = config.enabled !== false; // Default to true
    }

    // Create bound handlers
    this.boundHandlers = this.createBoundHandlers();

    // NOTE: Does NOT auto-initialize. Subclass or caller must invoke start().
  }

  // Get stored consent from localStorage
  protected getStoredConsent(): boolean | null {
    try {
      const stored = localStorage.getItem(this.consentStorageKey);
      if (stored === null) return null;
      const data = JSON.parse(stored);
      // Validate stored data
      if (typeof data.consent === 'boolean' && typeof data.timestamp === 'number') {
        return data.consent;
      }
      return null;
    } catch {
      return null;
    }
  }

  // Store consent in localStorage
  protected storeConsent(consent: boolean): void {
    if (!this.persistConsent) return;
    try {
      localStorage.setItem(this.consentStorageKey, JSON.stringify({
        consent,
        timestamp: Date.now()
      }));
    } catch {
      // localStorage might be unavailable (private mode, etc.)
      this.log('Could not persist consent to localStorage');
    }
  }

  protected createBoundHandlers(): typeof this.boundHandlers {
    return {
      beforeunload: () => this.flush(true),
      pagehide: () => this.flush(true),
      visibilitychange: () => this.handleVisibilityChange(),
      popstate: () => this.handlePopState(),
      hashchange: () => this.handleHashChange(),
      online: () => this.handleOnline(),
      offline: () => this.handleOffline(),
    };
  }

  protected init() {
    if (!this.enabled || this.destroyed) return;

    this.initAutoTracking();
    this.initVisibilityTracking();
    this.initNetworkTracking();

    // Initialize plugins
    for (const plugin of this.plugins) {
      plugin.init(this);
    }

    this.scheduleFlush();

    // Flush on unload — pagehide is passive-safe
    window.addEventListener('beforeunload', this.boundHandlers.beforeunload);
    window.addEventListener('pagehide', this.boundHandlers.pagehide, { passive: true });
  }

  /** Register a plugin. Must be called before start(). */
  public registerPlugin(plugin: TrackerPlugin): void {
    this.plugins.push(plugin);
  }

  /**
   * Initialize tracking. Call after registering plugins.
   * If tracking is disabled (no consent), this is a no-op.
   */
  public start(): void {
    if (!this.enabled) {
      this.log('Tracking disabled - waiting for consent');
      return;
    }
    this.init();
  }

  /** Remove all event listeners without destroying the tracker. */
  protected removeEventListeners(): void {
    window.removeEventListener('beforeunload', this.boundHandlers.beforeunload);
    window.removeEventListener('pagehide', this.boundHandlers.pagehide);
    window.removeEventListener('popstate', this.boundHandlers.popstate);
    window.removeEventListener('hashchange', this.boundHandlers.hashchange);

    document.removeEventListener('visibilitychange', this.boundHandlers.visibilitychange);

    window.removeEventListener('online', this.boundHandlers.online);
    window.removeEventListener('offline', this.boundHandlers.offline);
  }

  /**
   * Destroy the tracker instance and clean up all resources
   */
  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    // Flush remaining events
    this.flush(true);

    // Clear timers
    this.stopFlushTimer();
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    this.removeEventListeners();

    // Destroy plugins
    for (const plugin of this.plugins) {
      plugin.destroy();
    }

    // Restore original pushState and replaceState
    history.pushState = this.originalPushState;
    history.replaceState = this.originalReplaceState;

    // Clear state
    this.queue = [];
    this.lastEvents.clear();
    this.flushing = false;

    this.log('Tracker destroyed');
  }

  public log(...args: unknown[]) {
    if (this.debug) console.log('[Tracker]', ...args);
  }

  protected getSessionId(): string {
    try {
      let id = sessionStorage.getItem('tracker_session_id');
      if (!id) {
        // Use cryptographically secure random ID instead of Math.random()
        id = 'sess_' + secureRandomId();
        sessionStorage.setItem('tracker_session_id', id);
      }
      return id;
    } catch {
      // sessionStorage unavailable (e.g., private browsing mode)
      // Return a transient session ID
      return 'sess_' + secureRandomId();
    }
  }

  protected getVisitorId(): string {
    if (!this.visitorTracking) {
      // Persist in sessionStorage so visitor ID is consistent across page
      // views within the same browsing session, without cross-session tracking
      try {
        let id = sessionStorage.getItem('tracker_visitor_id');
        if (!id) {
          id = 'vis_' + secureRandomId();
          sessionStorage.setItem('tracker_visitor_id', id);
        }
        return id;
      } catch {
        return 'vis_' + secureRandomId();
      }
    }
    try {
      let id = localStorage.getItem('tracker_visitor_id');
      if (!id) {
        id = 'vis_' + secureRandomId();
        localStorage.setItem('tracker_visitor_id', id);
      }
      return id;
    } catch {
      // localStorage unavailable — fall back to transient ID
      return 'vis_' + secureRandomId();
    }
  }

  protected handleVisibilityChange() {
    if (document.hidden) {
      this.isHidden = true;
      // Only flush if we have events worth sending (avoid empty requests)
      if (this.queue.length > 0) {
        this.flush();
      }
      this.stopFlushTimer();
    } else {
      this.isHidden = false;
      this.scheduleFlush();
    }
  }

  protected initVisibilityTracking() {
    document.addEventListener('visibilitychange', this.boundHandlers.visibilitychange, { passive: true });
  }

  protected initNetworkTracking() {
    window.addEventListener('online', this.boundHandlers.online, { passive: true });
    window.addEventListener('offline', this.boundHandlers.offline, { passive: true });
  }

  protected handleOnline() {
    this.isOffline = false;
    this.log('Network online - resuming tracking');
    // Try to flush any queued events
    if (this.queue.length > 0) {
      this.flush();
    }
    // Resume scheduled flushing if not hidden
    if (!this.isHidden && !this.destroyed) {
      this.scheduleFlush();
    }
  }

  protected handleOffline() {
    this.isOffline = true;
    this.log('Network offline - pausing flushes');
    // Stop trying to flush while offline
    this.stopFlushTimer();
  }

  protected initAutoTracking() {
    // Send context event first (once per session)
    this.sendContextEvent();

    // Pageview
    this.track('pageview', { url: window.location.href });
    this.lastTrackedUrl = window.location.href;

    // Notify plugins of initial page
    this.notifyPageChange(window.location.href);

    // History changes (SPA)
    history.pushState = (...args) => {
      this.originalPushState.apply(history, args);
      this.handlePageChange();
    };
    history.replaceState = (...args) => {
      this.originalReplaceState.apply(history, args);
      this.handlePageChange();
    };
    window.addEventListener('popstate', this.boundHandlers.popstate);

    // Hash-based SPA routing (e.g. #/page)
    window.addEventListener('hashchange', this.boundHandlers.hashchange);
  }

  protected handlePopState() {
    this.handlePageChange();
  }

  protected handleHashChange() {
    this.handlePageChange();
  }

  /** Called on page change (SPA navigation). Notifies plugins and tracks pageview. */
  protected handlePageChange() {
    const url = window.location.href;

    // Skip if URL hasn't changed (replaceState often updates state without changing URL)
    if (url === this.lastTrackedUrl) return;
    this.lastTrackedUrl = url;

    // Track pageview
    this.track('pageview', { url });

    // Notify plugins of page change (scroll reset, etc.)
    this.notifyPageChange(url);
  }

  /** Notify all plugins that a page change occurred. */
  protected notifyPageChange(url: string) {
    for (const plugin of this.plugins) {
      if ('onPageChange' in plugin && typeof (plugin as any).onPageChange === 'function') {
        (plugin as any).onPageChange(url);
      }
    }
  }

  // ============================================
  // Context Tracking (referrer, UTM, screen, etc.)
  // ============================================

  protected sendContextEvent() {
    if (this.contextSent) return;

    // Check if we already sent context this session
    const contextKey = 'tracker_context_sent';
    if (sessionStorage.getItem(contextKey)) {
      this.contextSent = true;
      return;
    }

    const urlParams = new URLSearchParams(window.location.search);

    // Collect UTM params from URL or sessionStorage (cross-pageview consistency)
    const utmStorageKey = 'tracker_utm';
    let utmData: Record<string, string | null> = {};

    // Check if UTM params exist in URL (landing page)
    const hasUrlUtm = urlParams.has('utm_source') || urlParams.has('utm_medium') || urlParams.has('utm_campaign');
    if (hasUrlUtm) {
      utmData = {
        utmSource: urlParams.get('utm_source'),
        utmMedium: urlParams.get('utm_medium'),
        utmCampaign: urlParams.get('utm_campaign'),
        utmTerm: urlParams.get('utm_term'),
        utmContent: urlParams.get('utm_content'),
        utmId: urlParams.get('utm_id'),
      };
      // Persist to sessionStorage for subsequent pageviews
      try {
        sessionStorage.setItem(utmStorageKey, JSON.stringify(utmData));
      } catch {
        // sessionStorage might be unavailable
      }
    } else {
      // Read from sessionStorage (subsequent pageviews)
      try {
        const stored = sessionStorage.getItem(utmStorageKey);
        if (stored) utmData = JSON.parse(stored);
      } catch {
        // Ignore parse errors
      }
    }

    this.track('context', {
      referrer: sanitizeReferrer(document.referrer),
      language: navigator.language || 'unknown',
      screenWidth: screen.width,
      screenHeight: screen.height,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...utmData,
    });

    sessionStorage.setItem(contextKey, '1');
    this.contextSent = true;
    this.log('Context event sent');
  }

  // ============================================
  // Deduplication
  // ============================================

  public isDuplicate(eventType: string, selector: string): boolean {
    const key = `${eventType}:${selector}`;
    const now = Date.now();
    const lastTime = this.lastEvents.get(key);

    if (lastTime && now - lastTime < this.debounceMs) {
      return true;
    }

    this.lastEvents.set(key, now);

    // Clean old entries periodically
    if (this.lastEvents.size > 100) {
      const cutoff = now - 1000;
      for (const [k, v] of this.lastEvents) {
        if (v < cutoff) this.lastEvents.delete(k);
      }
    }

    return false;
  }

  // ============================================
  // Event Queue & Flush
  // ============================================

  /**
   * Track a custom event.
   *
   * @param event - The event name (e.g. `'signup'`, `'purchase'`).
   * @param payload - Arbitrary key-value data attached to the event.
   * @param selector - Optional CSS selector identifying the source element.
   *
   * @example
   * ```js
   * tracker.track('add_to_cart', { productId: '123', price: 29.99 });
   * ```
   */
  public track(event: string, payload: Record<string, unknown> = {}, selector: string = '') {
    if (!this.enabled) return; // Don't track if disabled (no consent)
    if (this.isHidden && event !== 'pageview') return; // Don't track while hidden (except pageviews)

    // Memory protection: flush then drop oldest events if queue is full
    if (this.queue.length >= this.maxQueueSize) {
      this.log('Queue full, attempting flush before dropping events');
      this.flush(); // Best-effort flush to prevent data loss
      if (this.queue.length >= this.maxQueueSize) {
        this.queue = this.queue.slice(-Math.floor(this.maxQueueSize / 2));
      }
    }

    this.queue.push({
      type: event,
      payload,
      selector,
      timestamp: new Date().toISOString()
    });

    this.log(`Queued: ${event}`, payload);

    // Flush if batch size reached
    if (this.queue.length >= this.batchSize) {
      this.flush();
    }
  }

  /**
   * Enable tracking after user consent.
   */
  public enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.storeConsent(true);
    this.log('Tracking enabled - consent received');
    // Remove any existing listeners to prevent duplicates from enable/disable cycles
    this.removeEventListeners();
    this.init();
  }

  /**
   * Disable tracking (user revoked consent).
   */
  public disable() {
    this.enabled = false;
    this.queue = [];
    this.storeConsent(false);

    // Clean up resources (mirrors destroy() minus flush and destroyed flag)
    this.stopFlushTimer();
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.removeEventListeners();
    for (const plugin of this.plugins) {
      plugin.destroy();
    }
    history.pushState = this.originalPushState;
    history.replaceState = this.originalReplaceState;
    this.lastEvents.clear();

    this.log('Tracking disabled - consent revoked');
  }

  /**
   * Check if tracking is currently enabled.
   */
  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Get the timestamp when consent was last given/revoked.
   */
  public getConsentTimestamp(): number | null {
    try {
      const stored = localStorage.getItem(this.consentStorageKey);
      if (stored === null) return null;
      const data = JSON.parse(stored);
      return typeof data.timestamp === 'number' ? data.timestamp : null;
    } catch {
      return null;
    }
  }

  /**
   * Get debug stats about the tracker state.
   */
  public getStats(): { queueSize: number; enabled: boolean; sessionId: string; isOffline: boolean } {
    return {
      queueSize: this.queue.length,
      enabled: this.enabled,
      // Redact session ID in debug output — show only first 8 chars
      sessionId: this.debug ? this.sessionId.substring(0, 8) + '...' : this.sessionId,
      isOffline: this.isOffline,
    };
  }

  /**
   * Clear stored consent data.
   */
  public clearConsent(): void {
    try {
      localStorage.removeItem(this.consentStorageKey);
      localStorage.removeItem('tracker_visitor_id');
      sessionStorage.removeItem('tracker_session_id');
      sessionStorage.removeItem('tracker_context_sent');
      sessionStorage.removeItem('tracker_utm');
      this.log('Consent data cleared');
    } catch {
      // localStorage might be unavailable
    }
  }

  /**
   * Get a read-only copy of the config values.
   */
  public getConfig(): Readonly<{
    scrollTracking: boolean;
    errorTracking: boolean;
    performanceTracking: boolean;
    formTracking: boolean;
    piiFilter: boolean;
    debug: boolean;
  }> {
    return {
      scrollTracking: this.scrollTracking,
      errorTracking: this.errorTracking,
      performanceTracking: this.performanceTracking,
      formTracking: this.formTracking,
      piiFilter: this.piiFilter,
      debug: this.debug,
    };
  }

  /**
   * Check if PII filtering is enabled.
   */
  public isPiiFiltered(): boolean {
    return this.piiFilter;
  }

  /**
   * Check if the tracker has been destroyed.
   */
  public isDestroyed(): boolean {
    return this.destroyed;
  }

  // ============================================
  // Scheduling & Flush
  // ============================================

  protected getAdaptiveInterval(): number {
    const fillRatio = this.queue.length / this.maxQueueSize;
    if (fillRatio > 0.5) return Math.max(5000, Math.floor(this.flushInterval / 4));
    if (fillRatio > 0.25) return Math.floor(this.flushInterval / 2);
    return this.flushInterval;
  }

  protected scheduleFlush() {
    if (this.timer) return;

    // Use setTimeout for predictable timing
    // requestIdleCallback fires too eagerly on idle browser (right after page load)
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
      if (!this.isHidden && !this.destroyed) this.scheduleFlush();
    }, this.getAdaptiveInterval());
  }

  protected stopFlushTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  protected async flush(sync = false) {
    if (this.flushing) { this.log('Flush already in progress'); return; }
    if (this.queue.length === 0) return;

    // Skip non-sync flushes when offline (queue will be preserved)
    if (this.isOffline && !sync) {
      this.log('Skipping flush - offline');
      return;
    }

    this.flushing = true;

    const eventsToSend = [...this.queue];
    this.queue = [];

    const jsonPayload = JSON.stringify({
      events: eventsToSend,
      sessionId: this.sessionId,
      visitorId: this.visitorId
    });

    this.log(`Flushing ${eventsToSend.length} events (${jsonPayload.length} bytes)`);

    // Prepare headers and body
    const headers: Record<string, string> = {
      'x-api-key': this.apiKey
    };

    let body: string | Blob = jsonPayload;

    // Try compression for larger payloads (not on sync/unload - keep it fast)
    if (!sync && jsonPayload.length > 1024) {
      const compressed = await tryCompress(jsonPayload);
      if (compressed instanceof Blob) {
        body = compressed;
        headers['Content-Encoding'] = 'gzip';
        headers['Content-Type'] = 'application/json';
        this.log(`Compressed: ${jsonPayload.length} -> ${compressed.size} bytes`);
      } else {
        headers['Content-Type'] = 'application/json';
      }
    } else {
      headers['Content-Type'] = 'application/json';
    }

    // Sync flush (page unload) — prefer sendBeacon for reliability
    if (sync) {
      const beaconPayload = jsonPayload; // Always use uncompressed JSON for sendBeacon
      const useSendBeacon = typeof navigator.sendBeacon === 'function' && beaconPayload.length < 64 * 1024;

      if (useSendBeacon) {
        try {
          // sendBeacon can't set custom headers — include API key in JSON body
          const beaconData = JSON.parse(beaconPayload);
          beaconData.apiKey = this.apiKey;
          const blob = new Blob([JSON.stringify(beaconData)], { type: 'application/json' });
          navigator.sendBeacon(this.endpoint, blob);
          this.log('Flushed via sendBeacon');
        } catch {
          // Fallback to fetch+keepalive
          try {
            fetch(this.endpoint, { method: 'POST', headers, body, keepalive: true });
          } catch { /* Can't do much on unload */ }
        }
      } else {
        try {
          fetch(this.endpoint, { method: 'POST', headers, body, keepalive: true });
        } catch { /* Can't do much on unload */ }
      }
      this.flushing = false;
      return;
    }

    // Async flush with retry
    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers,
        body
      });

      if (response.ok) {
        this.retryCount = 0;
        this.log('Flush successful');
      } else {
        // Attach status to error so catch block can distinguish 4xx from 5xx
        const error = new Error(`HTTP ${response.status}`);
        (error as Error & { status: number }).status = response.status;
        throw error;
      }
    } catch (err) {
      this.log('Flush failed', err);

      // Check if this is a 4xx client error - don't retry, drop events immediately
      const status = (err as Error & { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        this.log(`Client error ${status} - dropping events (bad request or invalid API key)`);
        this.retryCount = 0;
        this.queue = [];
        return;
      }

      // 5xx or network errors - retry with exponential backoff
      this.retryCount++;

      // Re-queue events with exponential backoff (cap at maxQueueSize to prevent OOM)
      if (this.retryCount <= this.maxRetries && !this.destroyed) {
        this.queue = [...eventsToSend, ...this.queue].slice(0, this.maxQueueSize);
        const backoffMs = Math.min(1000 * Math.pow(2, this.retryCount - 1), 30000);
        this.log(`Retry ${this.retryCount}/${this.maxRetries} in ${backoffMs}ms`);
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => this.flush(), backoffMs);
      } else {
        this.log('Max retries reached, dropping events');
        this.retryCount = 0;
      }
    } finally {
      this.flushing = false;
    }
  }
}
