/**
 * Usage Tracker SDK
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

import { TrackerCore } from './core.js';
import type { TrackerConfig } from './types.js';
import { ClickPlugin } from './plugins/clicks.js';
import { FormsPlugin } from './plugins/forms.js';
import { ScrollPlugin } from './plugins/scroll.js';
import { ErrorsPlugin } from './plugins/errors.js';
import { PerformancePlugin } from './plugins/performance.js';
import { OutboundPlugin } from './plugins/outbound.js';

// Re-export types for backward compatibility (main.ts imports TrackerConfig from here)
export type { TrackerConfig } from './types.js';

/**
 * @internal Typed accessors for plugin-private state.
 * Used by Tracker proxy getters so tests can inspect plugin internals
 * without `as any` casts. These interfaces mirror private fields that
 * are not part of the public TrackerPlugin contract.
 */
interface ScrollPluginInternals {
  scrollDepthThresholds: number[];
  scrollDepthReached: Map<string, Set<number>>;
}
interface ErrorsPluginInternals {
  previousOnError: OnErrorEventHandler | null;
  handleError(message: string | Event, source?: string, lineno?: number, colno?: number, error?: Error): boolean;
}
interface PerformancePluginInternals {
  perfMetrics: { lcp: number | null; cls: number };
  perfObservers: PerformanceObserver[];
}
interface FormsPluginInternals {
  formStartTimes: Map<HTMLFormElement, number>;
  trackedForms: WeakSet<HTMLFormElement>;
}

/**
 * Main Tracker Class
 *
 * Collects anonymous usage data and sends it to your self-hosted server.
 * All data collection is transparent and privacy-respecting.
 *
 * Creates TrackerCore + registers plugins based on config flags.
 *
 * @example
 * // Basic usage - auto-initializes from script data-key attribute
 * <script src="https://your-server.com/t.js" data-key="your-api-key"></script>
 *
 * @example
 * // Manual initialization with consent mode
 * const tracker = new UsageTracker.Tracker({
 *   apiKey: 'your-api-key',
 *   enabled: false  // Start disabled, enable after consent
 * });
 * // Later, after user consents:
 * tracker.enable();
 */
export class Tracker extends TrackerCore {
  // Named plugin references for proxy access
  private clickPlugin: ClickPlugin | null = null;
  private formsPlugin: FormsPlugin | null = null;
  private scrollPlugin: ScrollPlugin | null = null;
  private errorsPlugin: ErrorsPlugin | null = null;
  private performancePlugin: PerformancePlugin | null = null;
  private outboundPlugin: OutboundPlugin | null = null;

  constructor(config: TrackerConfig) {
    super(config);

    // Register plugins based on config flags
    // Clicks are always registered (core feature)
    this.clickPlugin = new ClickPlugin();
    this.registerPlugin(this.clickPlugin);

    if (this.formTracking) {
      this.formsPlugin = new FormsPlugin();
      this.registerPlugin(this.formsPlugin);
    }

    if (this.scrollTracking) {
      this.scrollPlugin = new ScrollPlugin();
      this.registerPlugin(this.scrollPlugin);
    }

    if (this.errorTracking) {
      this.errorsPlugin = new ErrorsPlugin();
      this.registerPlugin(this.errorsPlugin);
    }

    if (this.performanceTracking) {
      this.performancePlugin = new PerformancePlugin();
      this.registerPlugin(this.performancePlugin);
    }

    if (this.outboundTracking) {
      this.outboundPlugin = new OutboundPlugin();
      this.registerPlugin(this.outboundPlugin);
    }

    // Start tracking (no-op if disabled)
    this.start();
  }

  // ============================================================
  // Proxy accessors for backward compatibility with existing tests
  // These expose plugin-internal state on the Tracker instance
  // so that (tracker as any).propertyName still works.
  // ============================================================

  /** @internal Proxy for ScrollPlugin.scrollDepthThresholds */
  get scrollDepthThresholds(): number[] {
    return (this.scrollPlugin as unknown as ScrollPluginInternals | undefined)?.scrollDepthThresholds ?? [25, 50, 75, 90, 100];
  }

  /** @internal Proxy for ScrollPlugin.scrollDepthReached */
  get scrollDepthReached(): Map<string, Set<number>> {
    return (this.scrollPlugin as unknown as ScrollPluginInternals | undefined)?.scrollDepthReached ?? new Map();
  }

  /** @internal Proxy for ErrorsPlugin.previousOnError */
  get previousOnError(): OnErrorEventHandler | null {
    return (this.errorsPlugin as unknown as ErrorsPluginInternals | undefined)?.previousOnError ?? null;
  }

  /** @internal Proxy for ErrorsPlugin.handleError */
  handleError(
    message: string | Event,
    source?: string,
    lineno?: number,
    colno?: number,
    error?: Error
  ): boolean {
    if (this.errorsPlugin) {
      return (this.errorsPlugin as unknown as ErrorsPluginInternals).handleError(message, source, lineno, colno, error);
    }
    return false;
  }

  /** @internal Proxy for PerformancePlugin.perfMetrics */
  get perfMetrics(): { lcp: number | null; cls: number } {
    return (this.performancePlugin as unknown as PerformancePluginInternals | undefined)?.perfMetrics ?? { lcp: null, cls: 0 };
  }

  /** @internal Proxy for PerformancePlugin.perfObservers */
  get perfObservers(): PerformanceObserver[] {
    return (this.performancePlugin as unknown as PerformancePluginInternals | undefined)?.perfObservers ?? [];
  }
  set perfObservers(value: PerformanceObserver[]) {
    if (this.performancePlugin) {
      (this.performancePlugin as unknown as PerformancePluginInternals).perfObservers = value;
    }
  }

  /** @internal Proxy for FormsPlugin.formStartTimes */
  get formStartTimes(): Map<HTMLFormElement, number> {
    return (this.formsPlugin as unknown as FormsPluginInternals | undefined)?.formStartTimes ?? new Map();
  }

  /** @internal Proxy for FormsPlugin.trackedForms */
  get trackedForms(): WeakSet<HTMLFormElement> {
    return (this.formsPlugin as unknown as FormsPluginInternals | undefined)?.trackedForms ?? new WeakSet();
  }
}
