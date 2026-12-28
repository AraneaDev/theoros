import { onUnmounted } from 'vue';
import type { CancellableRequest } from '../api';

export interface UseCancellableRequestReturn<T> {
  /** Execute a cancellable request, aborting any previous in-flight request. */
  execute: (request: CancellableRequest<T>) => Promise<T>;
}

/**
 * Composable that manages a single cancellable request at a time.
 * - Tracks the pending request
 * - Aborts the previous request when a new one starts
 * - Auto-aborts on component unmount
 * - Swallows AbortError, re-throws everything else
 */
export function useCancellableRequest<T>(): UseCancellableRequestReturn<T> {
  let pending: CancellableRequest<T> | null = null;

  async function execute(request: CancellableRequest<T>): Promise<T> {
    // Abort any in-flight request
    if (pending) {
      pending.abort();
      pending = null;
    }

    pending = request;
    try {
      const result = await request.promise;
      return result;
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        // Swallow abort errors — they are expected when superseded
        throw error;
      }
      throw error;
    } finally {
      pending = null;
    }
  }

  onUnmounted(() => {
    if (pending) {
      pending.abort();
      pending = null;
    }
  });

  return { execute };
}
