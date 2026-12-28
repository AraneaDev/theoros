/**
 * Composable for managing analytics segment filters.
 *
 * Reads filter state from the route query params and provides
 * a computed `filterParams` record suitable for passing to API functions.
 */
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import type { StatsFilter } from '@shared/types';

/** Composable providing analytics segment filters derived from route query params. */
export function useFilters() {
  const route = useRoute();

  /** Current active filters parsed from route query. */
  const filters = computed<StatsFilter>(() => {
    const q = route.query;
    const f: StatsFilter = {};
    if (q.device && ['desktop', 'tablet', 'mobile'].includes(String(q.device))) {
      f.device = String(q.device) as StatsFilter['device'];
    }
    if (q.source && ['direct', 'search', 'social', 'referral', 'campaign'].includes(String(q.source))) {
      f.source = String(q.source) as StatsFilter['source'];
    }
    if (q.referrer) f.referrer = String(q.referrer);
    if (q.entryPage) f.entryPage = String(q.entryPage);
    if (q.eventType) f.eventType = String(q.eventType);
    return f;
  });

  /** Filter params as a flat Record<string, string> for passing to API URLSearchParams. */
  const filterParams = computed<Record<string, string>>(() => {
    const params: Record<string, string> = {};
    const f = filters.value;
    if (f.device) params.device = f.device;
    if (f.source) params.source = f.source;
    if (f.referrer) params.referrer = f.referrer;
    if (f.entryPage) params.entryPage = f.entryPage;
    if (f.eventType) params.eventType = f.eventType;
    return params;
  });

  /** Whether any filters are active. */
  const hasFilters = computed(() => Object.keys(filterParams.value).length > 0);

  return {
    filters,
    filterParams,
    hasFilters,
  };
}
