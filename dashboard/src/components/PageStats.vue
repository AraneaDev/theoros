<template>
  <div class="space-y-3 sm:space-y-4">
    <!-- Filter Bar -->
    <div class="bg-surface-card border border-border-default rounded-lg p-3 sm:p-4">
      <div class="flex flex-col sm:flex-row gap-3 sm:items-end">
        <div class="flex-1 min-w-0">
          <FormField id="pagestats-url-filter" label="Filter by URL" v-model="urlFilter" placeholder="e.g. /dashboard, /blog, pricing" @input="debouncedFilter" />
        </div>
        <div class="flex items-end gap-2 flex-shrink-0">
          <div>
            <FormField id="pagestats-per-page" label="Per Page" type="select" :model-value="perPage" @update:model-value="perPage = Number($event); changePerPage()">
              <option :value="10">10</option>
              <option :value="15">15</option>
              <option :value="20">20</option>
              <option :value="50">50</option>
              <option :value="100">100</option>
            </FormField>
          </div>
          <ActionButton
            v-if="urlFilter"
            variant="secondary"
            size="xs"
            @click="clearFilter"
          >
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
            Clear
          </ActionButton>
        </div>
      </div>
      <div v-if="loading" class="mt-2 sm:mt-3 text-2xs sm:text-xs text-text-muted">Searching...</div>
      <div v-else-if="pagination" class="mt-2 sm:mt-3 text-2xs sm:text-xs text-text-muted">
        Showing {{ startItem }}-{{ endItem }} of {{ pagination.total }} page{{ pagination.total !== 1 ? 's' : '' }}
      </div>
    </div>

    <!-- Page List (Card Style) -->
    <div class="space-y-2">
      <div v-for="page in pages" :key="page.url" class="bg-surface-card border border-border-default rounded-lg overflow-hidden shadow-sm">
        <div
          @click="toggle(page.url)"
          :class="[
            'py-2 sm:py-2.5 px-3 sm:px-4 cursor-pointer transition-colors',
            expanded === page.url ? 'bg-surface-hover' : 'hover:bg-surface-hover'
          ]"
        >
          <!-- Mobile Layout -->
          <div class="sm:hidden">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                <span class="text-xs font-mono text-primary-text truncate">{{ page.url }}</span>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 mt-1.5 text-2xs">
              <div class="flex flex-wrap gap-2">
                <span class="text-text-muted">Views: <span class="text-text-primary font-bold">{{ page.views }}</span></span>
                <span class="text-text-muted">Visitors: <span class="text-text-primary font-bold">{{ page.visitors }}</span></span>
              </div>
              <Badge
                v-if="page.bounce_rate !== undefined"
                :variant="bounceRateVariant(parseFloat(page.bounce_rate))"
                size="xs"
              >{{ page.bounce_rate }}%</Badge>
            </div>
            <div v-if="(page.entry_count && parseInt(page.entry_count) > 0) || (page.exit_count && parseInt(page.exit_count) > 0)" class="flex gap-1 mt-1.5">
              <Badge v-if="page.entry_count && parseInt(page.entry_count) > 0" variant="info" size="xs" label="Entry" />
              <Badge v-if="page.exit_count && parseInt(page.exit_count) > 0" variant="warning" size="xs" label="Exit" />
            </div>
          </div>

          <!-- Desktop Layout -->
          <div class="hidden sm:flex justify-between items-center">
            <div class="flex items-center gap-3 min-w-0 flex-1">
              <span class="text-sm font-mono text-primary-text truncate max-w-[300px]">{{ page.url }}</span>
              <div class="flex items-center gap-2">
                <Badge v-if="page.entry_count && parseInt(page.entry_count) > 0" variant="info" size="sm" label="Entry" />
                <Badge v-if="page.exit_count && parseInt(page.exit_count) > 0" variant="warning" size="sm" label="Exit" />
              </div>
            </div>
            <div class="flex items-center gap-3 flex-shrink-0">
              <span class="text-xs text-text-muted">Views: <span class="text-text-primary font-medium">{{ page.views }}</span></span>
              <span class="text-xs text-text-muted">Visitors: <span class="text-text-primary font-medium">{{ page.visitors }}</span></span>
              <Badge
                v-if="page.bounce_rate !== undefined"
                :variant="bounceRateVariant(parseFloat(page.bounce_rate))"
                size="sm"
              >{{ page.bounce_rate }}%</Badge>
            </div>
          </div>
        </div>

        <!-- Expanded Details -->
        <Transition
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 max-h-0"
          enter-to-class="opacity-100 max-h-[500px]"
          leave-active-class="transition-all duration-150 ease-in"
          leave-from-class="opacity-100 max-h-[500px]"
          leave-to-class="opacity-0 max-h-0"
        >
          <div v-if="expanded === page.url" class="border-t border-border-default bg-surface-alt p-3 sm:p-4 overflow-hidden">
            <div v-if="detailsLoading" class="py-4 space-y-3">
              <SkeletonLoader type="card" :count="3" />
            </div>
            <div v-else-if="details" class="space-y-4">
              <!-- Row 1: Key Metrics -->
              <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                <StatCard label="Views" :value="formatNumber(page.views)" />
                <StatCard label="Visitors" :value="formatNumber(page.visitors)" />
                <StatCard label="Bounce" :value="page.bounce_rate ? page.bounce_rate + '%' : '--'" :color="page.bounce_rate ? bounceRateColorClass(parseFloat(page.bounce_rate)) : 'text-text-muted'" />
                <StatCard label="Entries" :value="page.entry_count || '0'" />
                <StatCard label="Exits" :value="page.exit_count || '0'" />
                <div
                  :class="parseInt(details.error_count || '0') > 0 ? 'cursor-pointer hover:border-error-text/50 transition-colors' : ''"
                  @click="parseInt(details.error_count || '0') > 0 ? router.push({ name: 'errors', query: { page_url: page.url } }) : undefined"
                >
                  <StatCard label="Errors" :value="details.error_count || '0'" :color="parseInt(details.error_count || '0') > 0 ? 'text-error-text' : 'text-text-secondary'" />
                </div>
              </div>

              <!-- Row 2: Engagement & Performance bars -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <!-- Engagement -->
                <BaseCard title="Engagement">
                  <div v-if="details.scroll || details.avg_session_duration" class="space-y-3">
                    <div v-if="details.scroll">
                      <div class="flex justify-between text-xs mb-1">
                        <span class="text-text-secondary">Scroll Depth</span>
                        <span class="font-bold" :class="scrollDepthColorClass(parseFloat(details.scroll.avg_depth))">
                          {{ details.scroll.avg_depth }}%
                        </span>
                      </div>
                      <ProgressBar :percentage="parseFloat(details.scroll.avg_depth)" :color="scrollDepthColorClass(parseFloat(details.scroll.avg_depth)).replace('text-', 'bg-')" />
                      <div class="text-2xs text-text-faint mt-0.5">{{ details.scroll.samples }} scroll events</div>
                    </div>
                    <MetricRow v-if="details.avg_session_duration" label="Avg Session Time" :value="formatDuration(details.avg_session_duration)" label-class="text-text-secondary text-xs" value-class="font-bold text-xs text-info-text" />
                  </div>
                  <div v-else class="text-xs text-text-faint py-2">No engagement data yet</div>
                </BaseCard>

                <!-- Performance -->
                <BaseCard title="Performance">
                  <div v-if="details.performance" class="space-y-2.5">
                    <MetricRow label="Load Time" :value="formatLoadTime(details.performance.avg_load_time)" label-class="text-text-secondary text-xs" :value-class="'font-bold text-xs ' + loadTimeColorClass(parseFloat(details.performance.avg_load_time))" />
                    <MetricRow label="FCP" :value="formatLoadTime(details.performance.avg_fcp)" label-class="text-text-secondary text-xs" :value-class="'font-bold text-xs ' + loadTimeColorClass(parseFloat(details.performance.avg_fcp))" />
                    <MetricRow label="LCP" :value="formatLoadTime(details.performance.avg_lcp)" label-class="text-text-secondary text-xs" :value-class="'font-bold text-xs ' + loadTimeColorClass(parseFloat(details.performance.avg_lcp))" />
                    <MetricRow label="CLS" :value="details.performance.avg_cls" label-class="text-text-secondary text-xs" :value-class="'font-bold text-xs ' + (parseFloat(details.performance.avg_cls) > 0.1 ? 'text-error-text' : parseFloat(details.performance.avg_cls) > 0.05 ? 'text-warning-text' : 'text-success-text')" />
                    <div class="text-2xs text-text-faint mt-1">{{ details.performance.samples }} performance samples</div>
                  </div>
                  <div v-else class="text-xs text-text-faint py-2">No performance data yet</div>
                </BaseCard>
              </div>

              <!-- Row 3: Top Clicks + Top Inputs + Referrers -->
              <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <BaseCard title="Top Clicks">
                  <ul v-if="details.top_clicks.length > 0" class="space-y-1.5">
                    <li v-for="click in details.top_clicks.slice(0, 5)" :key="click.element_selector" class="flex items-center gap-2 text-xs">
                      <span class="text-success-text font-bold flex-shrink-0 w-6 text-right">{{ click.count }}</span>
                      <span class="text-text-secondary truncate" :title="click.element_selector">{{ click.text || click.element_selector }}</span>
                    </li>
                  </ul>
                  <div v-else class="text-xs text-text-faint">No clicks recorded</div>
                </BaseCard>
                <BaseCard title="Top Inputs">
                  <ul v-if="details.top_inputs.length > 0" class="space-y-1.5">
                    <li v-for="input in details.top_inputs.slice(0, 5)" :key="input.element_selector" class="flex items-center gap-2 text-xs">
                      <span class="text-warning-text font-bold flex-shrink-0 w-6 text-right">{{ input.count }}</span>
                      <span class="text-text-secondary truncate" :title="input.element_selector">{{ input.name || input.element_selector }}</span>
                    </li>
                  </ul>
                  <div v-else class="text-xs text-text-faint">No input interactions</div>
                </BaseCard>
                <BaseCard title="Top Referrers">
                  <div v-if="stats?.topReferrers?.length" class="space-y-1.5">
                    <div v-for="refItem in stats.topReferrers.slice(0, 5)" :key="refItem.referrer" class="flex items-center gap-2 text-xs">
                      <span class="text-info-text font-bold flex-shrink-0 w-6 text-right">{{ refItem.count }}</span>
                      <span class="text-text-secondary truncate">{{ formatReferrer(refItem.referrer) }}</span>
                    </div>
                  </div>
                  <div v-else class="text-xs text-text-faint">No referrer data</div>
                </BaseCard>
              </div>

            </div>
          </div>
        </Transition>
      </div>

      <EmptyState
        v-if="pages.length === 0 && !loading"
        :icon="urlFilter ? 'filter' : 'chart'"
        :title="urlFilter ? 'No pages match your filter' : 'No page data available'"
        :message="urlFilter ? 'Try adjusting your search terms.' : 'Page data will appear once your site starts sending events.'"
      />
    </div>

    <!-- Pagination Controls -->
    <PaginationBar :pagination="pagination ?? null" :loading="loading" @change="goToPage" />
  </div>
</template>

<script lang="ts" setup>
import { ref, computed, watch, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { fetchPageDetails, type PageStat, type PageDetails, type Pagination, type PageFilters, type Stats } from '../api';
import { useDateRange } from '../composables/useDateRange';
import { bounceRateColorClass, scrollDepthColorClass, loadTimeColorClass, formatNumber, formatReferrer, formatDuration, formatLoadTime } from '../utils/formatters';
import ActionButton from './ui/ActionButton.vue';
import FormField from './ui/FormField.vue';
import PaginationBar from './ui/PaginationBar.vue';
import EmptyState from './ui/EmptyState.vue';
import SkeletonLoader from './SkeletonLoader.vue';
import BaseCard from './ui/BaseCard.vue';
import StatCard from './ui/StatCard.vue';
import Badge from './ui/Badge.vue';
import ProgressBar from './ui/ProgressBar.vue';
import MetricRow from './ui/MetricRow.vue';

const router = useRouter();
const { dateRangeParams } = useDateRange();

function bounceRateVariant(rate: number): 'success' | 'warning' | 'error' {
  if (rate > 70) return 'error';
  if (rate > 50) return 'warning';
  return 'success';
}

const props = defineProps<{
  pages: PageStat[],
  projectId: string,
  loading?: boolean,
  pagination?: Pagination | null,
  stats?: Stats,
  initialUrl?: string,
}>()

const emit = defineEmits<{
  filter: [filters: PageFilters]
}>()

const expanded = ref<string | null>(null);
const details = ref<PageDetails | null>(null);
const detailsLoading = ref(false);
const urlFilter = ref(props.initialUrl || '');
const perPage = ref(15); // Default for pages
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

// Auto-expand when navigating with a URL filter
watch(() => props.pages.length, (len) => {
  if (len > 0 && urlFilter.value && expanded.value === null) {
    // Prefer exact match, fall back to first result if only one
    const exact = props.pages.find(p => p.url === urlFilter.value);
    if (exact) {
      toggle(exact.url);
    } else if (len === 1) {
      toggle(props.pages[0]!.url);
    }
  }
}, { immediate: true });

// Cleanup debounce timer on unmount to prevent memory leaks
onUnmounted(() => {
  if (debounceTimer !== undefined) {
    clearTimeout(debounceTimer);
  }
});

const startItem = computed(() => {
    if (!props.pagination) return 0;
    return (props.pagination.page - 1) * props.pagination.limit + 1;
});

const endItem = computed(() => {
    if (!props.pagination) return 0;
    return Math.min(props.pagination.page * props.pagination.limit, props.pagination.total);
});

async function toggle(url: string) {
    if (expanded.value === url) {
        expanded.value = null;
        return;
    }

    expanded.value = url;
    detailsLoading.value = true;
    details.value = null;

    try {
        details.value = await fetchPageDetails(props.projectId, url, dateRangeParams.value);
    } catch {
        // Details fetch failed - modal will show no data
    } finally {
        detailsLoading.value = false;
    }
}

function debouncedFilter() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        emit('filter', { url: urlFilter.value || undefined, limit: perPage.value, page: 1 });
    }, 300);
}

function clearFilter() {
    urlFilter.value = '';
    emit('filter', { limit: perPage.value, page: 1 });
}

function changePerPage() {
    emit('filter', { url: urlFilter.value || undefined, limit: perPage.value, page: 1 });
}

function goToPage(page: number) {
    emit('filter', { url: urlFilter.value || undefined, limit: perPage.value, page });
}
</script>
