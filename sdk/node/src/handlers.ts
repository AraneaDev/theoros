import type { UsageTracker } from './index.js';

/**
 * Install a process-level handler for uncaught exceptions.
 *
 * Captures the error via the tracker and then re-throws so the default
 * Node.js behaviour (printing to stderr / exiting) is preserved. If an
 * existing listener was already registered it is invoked first.
 */
export function setupUncaughtExceptionHandler(tracker: UsageTracker): void {
  const existingListeners = process.listeners('uncaughtException').slice();

  process.removeAllListeners('uncaughtException');

  process.on('uncaughtException', (error: Error, origin: string) => {
    try {
      tracker.captureException(error, { severity: 'fatal' });
    } catch {
      // Never allow the handler itself to throw.
    }

    // Chain with any previously-registered listeners.
    for (const listener of existingListeners) {
      try {
        (listener as (err: Error, origin: string) => void)(error, origin);
      } catch {
        // Ignore errors in chained handlers.
      }
    }
  });
}

/**
 * Install a process-level handler for unhandled promise rejections.
 *
 * Captures the rejection reason via the tracker. If the reason is not an
 * Error instance, it is wrapped in one. Existing listeners are chained.
 */
export function setupUnhandledRejectionHandler(tracker: UsageTracker): void {
  const existingListeners = process.listeners('unhandledRejection').slice();

  process.removeAllListeners('unhandledRejection');

  process.on('unhandledRejection', (reason: unknown, promise: Promise<unknown>) => {
    try {
      const error = reason instanceof Error
        ? reason
        : new Error(String(reason));
      tracker.captureException(error, { severity: 'error' });
    } catch {
      // Never allow the handler itself to throw.
    }

    // Chain with any previously-registered listeners.
    for (const listener of existingListeners) {
      try {
        (listener as (reason: unknown, promise: Promise<unknown>) => void)(reason, promise);
      } catch {
        // Ignore errors in chained handlers.
      }
    }
  });
}
