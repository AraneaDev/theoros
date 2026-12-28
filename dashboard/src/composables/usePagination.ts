import { ref, computed, type Ref, type ComputedRef } from 'vue';

export interface UsePaginationReturn {
  /** Current page number (1-based). */
  page: Ref<number>;
  /** Items per page. */
  limit: Ref<number>;
  /** Computed offset for the current page. */
  offset: ComputedRef<number>;
  /** Computed total number of pages. */
  totalPages: ComputedRef<number>;
  /** Update the total item count (recalculates totalPages). */
  setTotal: (total: number) => void;
  /** Navigate to a specific page (clamped to valid range). */
  goToPage: (p: number) => void;
  /** Reset pagination to the first page. */
  reset: () => void;
}

/** Composable providing reactive pagination state with boundary checks. */
export function usePagination(defaultLimit = 10): UsePaginationReturn {
  const page = ref(1);
  const limit = ref(defaultLimit);
  const total = ref(0);

  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));

  const offset = computed(() => (page.value - 1) * limit.value);

  function setTotal(value: number) {
    total.value = value;
    // Clamp current page if it exceeds new total
    if (page.value > totalPages.value) {
      page.value = totalPages.value;
    }
  }

  function goToPage(p: number) {
    const clamped = Math.max(1, Math.min(p, totalPages.value));
    page.value = clamped;
  }

  function reset() {
    page.value = 1;
  }

  return {
    page,
    limit,
    offset,
    totalPages,
    setTotal,
    goToPage,
    reset,
  };
}
