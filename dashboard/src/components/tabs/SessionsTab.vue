<script lang="ts" setup>
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchSessions, fetchSessionsCancellable, fetchSessionDurationDistribution, exportSessionsCsv, type Session, type Pagination, type PaginatedResponse, type SessionFilters, type SessionDurationDistribution } from '../../api';
import type { Project, Stats } from '../../api';
import type { ActiveSession } from '../../composables/useRealtimeStats';
import SessionList from '../SessionList.vue';
import DeviceChart from '../DeviceChart.vue';
import ChartExportButton from '../ChartExportButton.vue';
import SkeletonLoader from '../SkeletonLoader.vue';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { useAsyncData } from '../../composables/useAsyncData';
import { useCancellableRequest } from '../../composables/useCancellableRequest';
import { formatNumber, formatDuration, bounceRateColorClass } from '../../utils/formatters';
import EmptyState from '../ui/EmptyState.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import ProgressBar from '../ui/ProgressBar.vue';
import ActionButton from '../ui/ActionButton.vue';
import ExportDropdown, { type ExportOption } from '../ui/ExportDropdown.vue';
import ChartTableToggle from '../ui/ChartTableToggle.vue';

const props = defineProps<{
  project: Project;
  stats?: Stats;
  activeSessions?: Map<string, ActiveSession>;
}>();

const route = useRoute();
const router = useRouter();
const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const deviceChartRef = ref<InstanceType<typeof DeviceChart> | null>(null);

const sessions = ref<Session[]>([]);
const sessionsPagination = ref<Pagination | null>(null);
const durationDist = ref<SessionDurationDistribution | null>(null);
const highlightSessionId = ref<string | null>(null);
// Session ID filter — set from route query when navigating from error detail
const sessionIdFilter = ref<string | null>(route.query.session_id as string | null);

const DEFAULT_SESSIONS_LIMIT = 15;

const { execute: executeCancellable } = useCancellableRequest<PaginatedResponse<Session>>();
let currentSessionsFilter: SessionFilters = { limit: DEFAULT_SESSIONS_LIMIT };

const bounceRateColor = computed(() => bounceRateColorClass(Number.parseFloat(props.stats?.bounceRate || '0')));

const sessionDurationBuckets = computed(() => {
    if (!durationDist.value?.buckets?.length) return [];
    const maxCount = Math.max(...durationDist.value.buckets.map(b => Number.parseInt(b.count)), 1);
    return durationDist.value.buckets.map(b => ({
        label: b.range,
        count: Number.parseInt(b.count),
        bounceRate: b.bounce_rate,
        percentage: Math.round((Number.parseInt(b.count) / maxCount) * 100)
    }));
});

// Clear session_id from URL on mount (we captured it above)
if (route.query.session_id) {
    const { session_id: _removed, ...rest } = route.query; // eslint-disable-line @typescript-eslint/no-unused-vars, sonarjs/no-unused-vars
    router.replace({ query: rest });
}

function clearSessionIdFilter() {
    sessionIdFilter.value = null;
    highlightSessionId.value = null;
    refresh();
}

const { loading, error, refresh } = useAsyncData(
    async () => {
        const filterObj: SessionFilters = {
            limit: DEFAULT_SESSIONS_LIMIT,
            page: 1,
            ...dateRangeParams.value,
            ...filterParams.value,
        };
        if (sessionIdFilter.value) {
            // When filtering by specific session, skip date range so it's always found
            delete filterObj.startDate;
            delete filterObj.endDate;
            filterObj.session_id = sessionIdFilter.value;
            highlightSessionId.value = sessionIdFilter.value;
        }
        currentSessionsFilter = filterObj;
        const [res, dist] = await Promise.all([
            fetchSessions(props.project.id, currentSessionsFilter),
            fetchSessionDurationDistribution(props.project.id, dateRangeParams.value, filterParams.value),
        ]);
        sessions.value = res.data;
        sessionsPagination.value = res.pagination;
        durationDist.value = dist;
    },
    [() => props.project.id, dateRangeParams, filterParams],
);

async function filterSessions(filters: SessionFilters) {
    const filterChanged = filters.url !== currentSessionsFilter.url || filters.element !== currentSessionsFilter.element;
    currentSessionsFilter = {
        ...currentSessionsFilter,
        ...filters,
        page: filterChanged ? 1 : (filters.page || currentSessionsFilter.page)
    };

    loading.value = true;
    try {
        const res = await executeCancellable(
            fetchSessionsCancellable(props.project.id, { ...currentSessionsFilter, ...dateRangeParams.value, ...filterParams.value })
        );
        sessions.value = res.data;
        sessionsPagination.value = res.pagination;
    } catch (error: unknown) {
        if (error instanceof Error && error.name !== 'AbortError') throw error;
    } finally {
        loading.value = false;
    }
}

const isEmpty = computed(() => !loading.value && !error.value && sessions.value.length === 0);

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'csv', label: 'Export CSV', activeLabel: 'Exporting...', handler: () => exportSessionsCsv(props.project.id, dateRangeParams.value, filterParams.value) },
]);

</script>

<template>
  <div tabindex="0" class="h-full overflow-y-auto pr-2 custom-scrollbar">
    <Teleport to="#tab-actions" defer>
      <ExportDropdown :options="exportOptions" />
    </Teleport>
    <!-- Session ID filter chip (in chips area) -->
    <Teleport to="#tab-filter-chips" defer>
      <span v-if="sessionIdFilter" class="flex items-center gap-1.5 bg-info-bg-subtle border border-info-border rounded px-2 py-1">
        <span class="text-xs text-info-text">Session:</span>
        <span class="text-xs text-info-text">{{ sessionIdFilter.slice(0, 12) }}...</span>
        <button @click="clearSessionIdFilter" class="text-xs text-info-text hover:text-text-primary leading-none" aria-label="Clear session filter">&times;</button>
      </span>
    </Teleport>

    <!-- Loading skeleton -->
    <div v-if="loading && sessions.length === 0" class="flex flex-col xl:flex-row gap-3 sm:gap-4">
      <!-- Left: filter bar + session card rows -->
      <div class="flex-1 min-w-0 space-y-3">
        <SkeletonLoader type="line" :count="1" />
        <SkeletonLoader type="line" :count="5" />
      </div>
      <!-- Right: stat cards + chart + distribution -->
      <div class="w-full xl:w-80 flex-shrink-0 space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <SkeletonLoader type="card" :count="4" />
        </div>
        <SkeletonLoader type="chart" />
        <SkeletonLoader type="sidebar-list" />
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <!-- Empty state -->
    <EmptyState
      v-else-if="isEmpty"
      icon="inbox"
      title="No sessions yet"
      message="Sessions will appear here once your project starts tracking visitors."
    />

    <div v-else class="flex flex-col xl:flex-row gap-3 sm:gap-4">
      <!-- Main Session List -->
      <div class="flex-1 min-w-0">
        <SessionList :sessions="sessions" :project-id="project.id" :loading="loading" :pagination="sessionsPagination" :highlight-session-id="highlightSessionId" @filter="filterSessions" />
      </div>

      <!-- Stats Sidebar -->
      <div class="w-full xl:w-80 flex-shrink-0 space-y-3">
        <!-- Active Sessions Badge -->
        <AlertBanner v-if="activeSessions && activeSessions.size > 0" variant="success">
          <span class="flex items-center gap-2">
            <span class="w-3 h-3 bg-success-indicator rounded-full animate-pulse"></span>
            <span class="text-2xl font-extrabold">{{ activeSessions.size }}</span>
            <span class="font-medium">Active Now</span>
          </span>
        </AlertBanner>

        <!-- Quick Stats Cards -->
        <div class="grid grid-cols-2 gap-responsive">
          <StatCard
            label="Total Sessions"
            :value="formatNumber(sessionsPagination?.total || stats?.uniqueSessions)"
            tooltip="Total unique visitor sessions in this period"
          />
          <StatCard
            label="Avg Duration"
            :value="formatDuration(stats?.avgSessionDuration)"
            tooltip="Average time users spend on your site per session"
          />
          <StatCard
            label="Avg Events"
            :value="stats?.avgEventsPerSession ?? '-'"
            tooltip="Average number of events triggered per session"
          />
          <StatCard
            label="Bounce Rate"
            :value="(stats?.bounceRate ?? '-') + '%'"
            :color="bounceRateColor"
            tooltip="Percentage of sessions with only a single page view"
          />
        </div>

        <!-- Device Breakdown -->
        <BaseCard title="Device Breakdown">
          <template #header-action>
            <div class="flex items-center gap-2">
              <ChartTableToggle v-if="stats?.deviceBreakdown?.length" :show-table="!!deviceChartRef?.showTable" @toggle="deviceChartRef!.showTable = !deviceChartRef!.showTable" />
              <ChartExportButton v-if="stats?.deviceBreakdown?.length" :chart-ref="deviceChartRef?.chartRef" filename="session-devices" />
            </div>
          </template>
          <div class="h-[180px]">
            <DeviceChart ref="deviceChartRef" v-if="stats?.deviceBreakdown?.length" :data="stats.deviceBreakdown" />
            <div v-else class="flex items-center justify-center h-full text-text-faint text-xs">No data</div>
          </div>
        </BaseCard>

        <!-- Session Duration Distribution -->
        <BaseCard title="Duration Distribution">
          <div class="space-y-2">
            <div v-for="bucket in sessionDurationBuckets" :key="bucket.label" class="flex items-center gap-2">
              <span class="text-text-muted text-xs w-16 flex-shrink-0">{{ bucket.label }}</span>
              <div class="flex-1">
                <ProgressBar :percentage="bucket.percentage" color="bg-info-border" />
              </div>
              <span class="text-text-muted text-xs w-8 text-right flex-shrink-0">{{ bucket.count }}</span>
              <span v-if="bucket.bounceRate" class="text-xs w-12 text-right flex-shrink-0" :class="parseFloat(bucket.bounceRate) > 70 ? 'text-error-text' : parseFloat(bucket.bounceRate) > 40 ? 'text-warning-text' : 'text-success-text'" v-tooltip="'Bounce rate for this duration bucket'">{{ bucket.bounceRate }}%</span>
            </div>
            <div v-if="sessionDurationBuckets.length === 0" class="text-text-faint text-xs text-center py-2">No data</div>
          </div>
        </BaseCard>
      </div>
    </div>
  </div>
</template>
