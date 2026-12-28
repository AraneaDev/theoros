import type { TrackerPlugin } from '../plugin.js';
import type { TrackerCore } from '../core.js';
import { scrubPii, djb2Hash } from '../utils/error-sanitize.js';

/**
 * Captures unhandled JS errors and unhandled promise rejections.
 * Emits 'error' events with message, filename, line/col, and truncated stack trace.
 * Privacy: error messages are capped at 500 chars, stacks at 2048 chars.
 */
/** Deduplication window in milliseconds — skip identical error messages within this period. */
const DEDUP_WINDOW_MS = 5_000;

export class ErrorsPlugin implements TrackerPlugin {
  public readonly name = 'errors';
  private tracker: TrackerCore | null = null;

  // Store previous window.onerror for chaining
  private previousOnError: OnErrorEventHandler | null = null;

  private boundError: OnErrorEventHandler | null = null;
  private boundUnhandledRejection: ((e: PromiseRejectionEvent) => void) | null = null;

  // Deduplication: skip repeated identical errors within DEDUP_WINDOW_MS
  private lastErrorMessage: string | null = null;
  private lastErrorTime = 0;

  init(tracker: TrackerCore): void {
    this.tracker = tracker;

    this.boundError = (msg: string | Event, source?: string, lineno?: number, colno?: number, error?: Error) =>
      this.handleError(msg, source, lineno, colno, error);
    this.boundUnhandledRejection = (e: PromiseRejectionEvent) => this.handleUnhandledRejection(e);

    // Capture JavaScript errors - chain with any existing handler
    this.previousOnError = window.onerror;
    window.onerror = (...args: Parameters<OnErrorEventHandlerNonNull>) => {
      if (this.boundError) {
        this.boundError(...args);
      }
      if (this.previousOnError) {
        return this.previousOnError.apply(window, args);
      }
      return false;
    };

    // Capture unhandled promise rejections
    window.addEventListener('unhandledrejection', this.boundUnhandledRejection);

    tracker.log('Error tracking initialized');
  }

  destroy(): void {
    // Remove error listeners - restore previous handler instead of clobbering
    window.onerror = this.previousOnError || null;
    this.previousOnError = null;

    if (this.boundUnhandledRejection) {
      window.removeEventListener('unhandledrejection', this.boundUnhandledRejection);
      this.boundUnhandledRejection = null;
    }

    this.boundError = null;
    this.tracker = null;
  }

  private handleError(
    message: string | Event,
    source?: string,
    lineno?: number,
    colno?: number,
    error?: Error
  ): boolean {
    if (!this.tracker) return false;

    const errorMessage = typeof message === 'string' ? message : 'Unknown error';

    if (this.isDuplicateError(errorMessage)) return false;

    const piiEnabled = this.tracker.isPiiFiltered();
    const filename = source?.substring(0, 200) || 'unknown';
    const line = lineno || 0;
    const errorClass = error?.constructor?.name || error?.name || undefined;
    const fingerprint = djb2Hash((errorClass || '') + '|' + filename + '|' + line + '|' + 'client');

    let msg = errorMessage.substring(0, 500);
    let stack = error?.stack?.substring(0, 2048) || null;
    if (piiEnabled) {
      msg = scrubPii(msg);
      if (stack) stack = scrubPii(stack);
    }

    this.tracker.track('error', {
      source: 'client',
      message: msg,
      filename,
      lineno: line,
      colno: colno || 0,
      stack,
      error_class: errorClass,
      fingerprint,
      url: window.location.href
    });

    this.tracker.log('Error captured:', errorMessage);

    // Return false to allow default error handling
    return false;
  }

  private handleUnhandledRejection(e: PromiseRejectionEvent) {
    if (!this.tracker) return;

    const reason = e.reason;
    const message = reason instanceof Error ? reason.message : String(reason);

    if (this.isDuplicateError(message)) return;

    const piiEnabled = this.tracker.isPiiFiltered();
    const errorClass = reason instanceof Error
      ? (reason.constructor?.name || reason.name || undefined)
      : undefined;
    const fingerprint = djb2Hash((errorClass || '') + '|' + 'promise' + '|' + '0' + '|' + 'client');

    let msg = `Unhandled Promise Rejection: ${message.substring(0, 500)}`;
    let stack = reason instanceof Error ? reason.stack?.substring(0, 2048) ?? null : null;
    if (piiEnabled) {
      msg = scrubPii(msg);
      if (stack) stack = scrubPii(stack);
    }

    this.tracker.track('error', {
      source: 'client',
      message: msg,
      filename: 'promise',
      lineno: 0,
      colno: 0,
      stack,
      error_class: errorClass,
      fingerprint,
      url: window.location.href
    });

    this.tracker.log('Unhandled rejection captured:', message);
  }

  /** Return true if the same error message was seen within DEDUP_WINDOW_MS. */
  private isDuplicateError(message: string): boolean {
    const now = Date.now();
    if (message === this.lastErrorMessage && now - this.lastErrorTime < DEDUP_WINDOW_MS) {
      return true;
    }
    this.lastErrorMessage = message;
    this.lastErrorTime = now;
    return false;
  }
}
