<script lang="ts" setup>
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchPages, fetchPagesCancellable, exportPagesCsv, type PageStat, type Pagination, type PaginatedResponse, type PageFilters } from '../../api';
import type { Project, Stats } from '../../api';
import PageStats from '../PageStats.vue';
import SkeletonLoader from '../SkeletonLoader.vue';
import StatCard from '../ui/StatCard.vue';
import ListCard from '../ui/ListCard.vue';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { useAsyncData } from '../../composables/useAsyncData';
import { useCancellableRequest } from '../../composables/useCancellableRequest';
import { formatNumber, formatUrl, formatReferrer, formatOutboundUrl, bounceRateColorClass, scrollDepthColorClass } from '../../utils/formatters';
import ActionButton from '../ui/ActionButton.vue';
import ExportDropdown, { type ExportOption } from '../ui/ExportDropdown.vue';
import EmptyState from '../ui/EmptyState.vue';

const props = defineProps<{
  project: Project;
  stats?: Stats;
}>();


const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const pages = ref<PageStat[]>([]);
const pagesPagination = ref<Pagination | null>(null);

const route = useRoute();
const router = useRouter();

// Read url query param from cross-module navigation (before first load)
const initialUrlFilter = ref<string | undefined>(
  route.query.url && typeof route.query.url === 'string' ? route.query.url : undefined
);

const DEFAULT_PAGES_LIMIT = 15;

const { execute: executeCancellable } = useCancellableRequest<PaginatedResponse<PageStat>>();
let currentPagesFilter: PageFilters = { limit: DEFAULT_PAGES_LIMIT };

const scrollDepthColor = (() => scrollDepthColorClass(Number.parseFloat(props.stats?.avgScrollDepth || '0')))
const bounceRateColor = (() => bounceRateColorClass(Number.parseFloat(props.stats?.bounceRate || '0')))

const { loading, error, refresh } = useAsyncData(
    async () => {
        currentPagesFilter = {
            limit: DEFAULT_PAGES_LIMIT,
            page: 1,
            ...dateRangeParams.value,
            ...filterParams.value,
            ...(initialUrlFilter.value ? { url: initialUrlFilter.value } : {}),
        };
        const res = await fetchPages(props.project.id, currentPagesFilter);
        pages.value = res.data;
        pagesPagination.value = res.pagination;
    },
    [() => props.project.id, dateRangeParams, filterParams],
);

async function filterPages(filters: PageFilters) {
    // Sync initialUrlFilter so refresh() stays consistent
    initialUrlFilter.value = filters.url || undefined;

    // Clear url from browser address bar when filter is removed
    if (!filters.url && route.query.url) {
      const query = { ...route.query };
      delete query.url;
      router.replace({ query });
    }

    const filterChanged = filters.url !== currentPagesFilter.url;
    currentPagesFilter = {
        ...currentPagesFilter,
        ...filters,
        page: filterChanged ? 1 : (filters.page || currentPagesFilter.page)
    };

    loading.value = true;
    try {
        const res = await executeCancellable(
            fetchPagesCancellable(props.project.id, { ...currentPagesFilter, ...dateRangeParams.value, ...filterParams.value })
        );
        pages.value = res.data;
        pagesPagination.value = res.pagination;
    } catch (error_: unknown) {
        if (error_ instanceof Error && error_.name !== 'AbortError') throw error_;
    } finally {
        loading.value = false;
    }
}

const isEmpty = computed(() => !loading.value && !error.value && pages.value.length === 0);

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'csv', label: 'Export CSV', activeLabel: 'Exporting...', handler: () => exportPagesCsv(props.project.id, dateRangeParams.value, filterParams.value) },
]);

</script>

<template>
  <div tabindex="0" class="h-full overflow-y-auto pr-2 custom-scrollbar">
    <Teleport to="#tab-actions" defer>
      <ExportDropdown :options="exportOptions" />
    </Teleport>
    <!-- Loading skeleton -->
    <div v-if="loading && pages.length === 0" class="flex flex-col xl:flex-row gap-3 sm:gap-4">
      <!-- Left: filter bar + page rows -->
      <div class="flex-1 min-w-0 space-y-3">
        <div class="animate-pulse flex items-center gap-2">
          <div class="h-8 flex-1 bg-surface-raised rounded-lg"></div>
          <div class="h-8 w-20 bg-surface-raised rounded-lg"></div>
        </div>
        <div v-for="i in 6" :key="i" class="animate-pulse bg-surface-card rounded-lg border border-border-default p-3 space-y-2">
          <div class="flex justify-between">
            <div class="h-3 w-40 bg-surface-raised rounded"></div>
            <div class="h-3 w-16 bg-surface-raised rounded"></div>
          </div>
          <div class="h-2 w-24 bg-surface-raised rounded"></div>
        </div>
      </div>
      <!-- Right: stat cards + sidebar lists -->
      <div class="w-full xl:w-80 flex-shrink-0 space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <SkeletonLoader type="card" :count="4" />
        </div>
        <SkeletonLoader type="sidebar-list" :count="4" />
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <!-- Empty state -->
    <EmptyState v-else-if="isEmpty" icon="inbox" title="No pages yet" message="Page views will appear here once your project starts tracking." />

    <div v-else class="flex flex-col xl:flex-row gap-3 sm:gap-4">
      <!-- Main Page List -->
      <div class="flex-1 min-w-0">
        <PageStats :pages="pages" :project-id="project.id" :loading="loading" :pagination="pagesPagination" :stats="stats" :initial-url="initialUrlFilter" @filter="filterPages" />
      </div>

      <!-- Stats Sidebar -->
      <div class="w-full xl:w-80 flex-shrink-0 space-y-3">
        <!-- Quick Stats Cards -->
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          <StatCard
            label="Total Pages"
            :value="formatNumber(pagesPagination?.total || stats?.uniquePages)"
            tooltip="Number of unique pages visited in this period"
          />
          <StatCard
            label="Total Views"
            :value="formatNumber(stats?.total)"
            tooltip="Total number of page views across all pages"
          />
          <StatCard
            label="Avg Scroll"
            :value="(stats?.avgScrollDepth ?? '-') + '%'"
            :color="scrollDepthColor()"
            tooltip="Average percentage of page content scrolled by visitors"
          />
          <StatCard
            label="Bounce Rate"
            :value="(stats?.bounceRate ?? '-') + '%'"
            :color="bounceRateColor()"
            tooltip="Percentage of sessions with only a single page view"
          />
        </div>

        <!-- Top Entry Pages -->
        <ListCard title="Top Entry Pages" clickable @item-click="(item: any) => filterPages({ url: item.url, limit: 15, page: 1 })">
          <div v-for="page in stats?.entryPages?.slice(0, 5)" :key="page.url" class="flex justify-between items-center min-w-0 cursor-pointer hover:bg-surface-hover rounded px-1 -mx-1 transition-colors" @click="filterPages({ url: page.url, limit: 15, page: 1 })">
            <span class="text-primary-text truncate mr-2 text-xs font-mono min-w-0" v-tooltip="'Click to filter: ' + formatUrl(page.url)">{{ formatUrl(page.url) }}</span>
            <span class="text-success-text font-bold text-xs flex-shrink-0">{{ page.entries }}</span>
          </div>
          <div v-if="!stats?.entryPages?.length" class="text-text-faint text-xs text-center py-2">No data</div>
        </ListCard>

        <!-- Top Exit Pages -->
        <ListCard title="Top Exit Pages" clickable @item-click="(item: any) => filterPages({ url: item.url, limit: 15, page: 1 })">
          <div v-for="page in stats?.exitPages?.slice(0, 5)" :key="page.url" class="flex justify-between items-center min-w-0 cursor-pointer hover:bg-surface-hover rounded px-1 -mx-1 transition-colors" @click="filterPages({ url: page.url, limit: 15, page: 1 })">
            <span class="text-primary-text truncate mr-2 text-xs font-mono min-w-0" v-tooltip="'Click to filter: ' + formatUrl(page.url)">{{ formatUrl(page.url) }}</span>
            <span class="text-error-text font-bold text-xs flex-shrink-0">{{ page.exits }}</span>
          </div>
          <div v-if="!stats?.exitPages?.length" class="text-text-faint text-xs text-center py-2">No data</div>
        </ListCard>

        <!-- Top Referrers -->
        <ListCard title="Top Referrers" empty-text="No referrer data">
          <div v-for="referrer in stats?.topReferrers?.slice(0, 5)" :key="referrer.referrer" class="flex justify-between items-center min-w-0">
            <span class="text-text-secondary truncate mr-2 text-xs">{{ formatReferrer(referrer.referrer) }}</span>
            <span class="text-info-text font-bold text-xs flex-shrink-0">{{ referrer.count }}</span>
          </div>
          <div v-if="!stats?.topReferrers?.length" class="text-text-faint text-xs text-center py-2">No referrer data</div>
        </ListCard>

        <!-- Top Outbound -->
        <ListCard title="Top Outbound" empty-text="No outbound data">
          <div v-for="link in stats?.topOutbound?.slice(0, 5)" :key="link.url" class="flex justify-between items-center min-w-0">
            <span class="text-text-secondary truncate mr-2 text-xs font-mono" :title="link.url">{{ formatOutboundUrl(link.url) }}</span>
            <span class="text-info-text font-bold text-xs flex-shrink-0">{{ link.clicks }}</span>
          </div>
          <div v-if="!stats?.topOutbound?.length" class="text-text-faint text-xs text-center py-2">No outbound data</div>
        </ListCard>
      </div>
    </div>

  </div>
</template>
