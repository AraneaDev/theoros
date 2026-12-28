import { ref, watch, nextTick, type Ref, type WatchSource } from 'vue';

export interface UseAsyncDataOptions<T> {
  /** Whether to fetch immediately when dependencies are set up (default: true) */
  immediate?: boolean;
  /** Initial value for data before the first fetch completes */
  initialValue?: T;
}

export interface UseAsyncDataReturn<T> {
  data: Ref<T>;
  loading: Ref<boolean>;
  error: Ref<string | null>;
  refresh: () => Promise<void>;
}

/**
 * Composable for async data fetching with loading/error state and automatic
 * re-fetching when reactive dependencies change.
 *
 * @param fetcher - Async function that returns the data
 * @param deps - Array of watch sources that trigger a refetch when changed
 * @param options - Configuration options
 */
export function useAsyncData<T>(
  fetcher: () => Promise<T>,
  deps: WatchSource[],
  options: UseAsyncDataOptions<T> = {},
): UseAsyncDataReturn<T> {
  const { immediate = true, initialValue } = options;

  const data = ref<T>(initialValue as T) as Ref<T>;
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function refresh() {
    loading.value = true;
    error.value = null;
    try {
      data.value = await fetcher();
    } catch (error_) {
      error.value = error_ instanceof Error ? error_.message : 'An error occurred';
    } finally {
      loading.value = false;
    }
  }

  // Coalesced refresh: defers to nextTick so multiple simultaneous
  // dependency changes result in only one request.
  let coalescePending = false;
  function coalescedRefresh() {
    if (coalescePending) return;
    coalescePending = true;
    nextTick(() => {
      coalescePending = false;
      refresh();
    });
  }

  if (deps.length > 0) {
    // Use coalescing only for subsequent watcher triggers, not the initial call.
    // The immediate call fires synchronously during setup; subsequent dep changes
    // are coalesced via nextTick to avoid duplicate requests.
    let initialized = false;
    watch(deps, () => {
      if (!initialized) {
        initialized = true;
        refresh();
      } else {
        coalescedRefresh();
      }
    }, { immediate });
  } else if (immediate) {
    refresh();
  }

  return { data, loading, error, refresh };
}
