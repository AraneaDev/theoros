<script lang="ts" setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { fetchErrors, fetchErrorSessions, exportErrorsCsv, fetchPerformance, type ErrorData, type ErrorListItem, type ErrorSession } from '../../api';
import { useAsyncData } from '../../composables/useAsyncData';
import type { Project } from '../../api';
import ErrorTrendChart from '../ErrorTrendChart.vue';
import ErrorListTable from '../ErrorListTable.vue';
import ChartExportButton from '../ChartExportButton.vue';
import AnnotationsBar from '../AnnotationsBar.vue';
import SessionTimeline from '../SessionTimeline.vue';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { formatNumber, formatUrl, severityColor } from '../../utils/formatters';
import { exportElementAsPdf } from '../../composables/useExport';
import SkeletonLoader from '../SkeletonLoader.vue';
import BugReportsList from '../BugReportsList.vue';
import Badge from '../ui/Badge.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import ListCard from '../ui/ListCard.vue';
import FormModal from '../ui/FormModal.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import CollapsibleSection from '../ui/CollapsibleSection.vue';
import FilterChip from '../ui/FilterChip.vue';
import MetadataGrid from '../ui/MetadataGrid.vue';
import ActionButton from '../ui/ActionButton.vue';
import DropdownMenu from '../ui/DropdownMenu.vue';
import ExportDropdown, { type ExportOption } from '../ui/ExportDropdown.vue';
import ChartTableToggle from '../ui/ChartTableToggle.vue';

const props = defineProps<{
  project: Project;
}>();

const { dateRangeParams, dateRangeLabel } = useDateRange();
const { filterParams } = useFilters();

const errorData = ref<ErrorData | null>(null);
const sourceFilter = ref<'all' | 'client' | 'server'>('all');
const sourceDropdownOpen = ref(false);
const sourceOptions = [
  { value: 'all' as const, label: 'All sources' },
  { value: 'client' as const, label: 'Client' },
  { value: 'server' as const, label: 'Server' },
];
const detailError = ref<ErrorListItem | null>(null);
const affectedSessions = ref<ErrorSession[]>([]);
const sessionsLoading = ref(false);
const annotationsBarRef = ref<InstanceType<typeof AnnotationsBar> | null>(null);
const annotations = computed(() => annotationsBarRef.value?.annotations ?? []);
const showErrorAnnotations = ref(true);
const modalStackCollapsed = ref(false);
const modalTimelineCollapsed = ref(false);
const modalSessionsCollapsed = ref(true);

// Error list context for prev/next navigation
const errorList = ref<ErrorListItem[]>([]);
const errorIndex = ref(0);

// Cross-module navigation filters
const activePageFilter = ref<string | undefined>(undefined);
const activeSessionFilter = ref<string | undefined>(undefined);

// Page load time data for "Errors by Page" context
const pageLoadTimes = ref<Map<string, string>>(new Map());

const router = useRouter();
const route = useRoute();

// Read route query params for cross-module navigation (during setup so first errors includes filter)
if (route.query.page_url && typeof route.query.page_url === 'string') {
  activePageFilter.value = route.query.page_url;
}
if (route.query.session_id && typeof route.query.session_id === 'string') {
  activeSessionFilter.value = route.query.session_id;
}


// Listen for "Clear all" from FilterBar to also clear external chips
function clearAllExternalFilters() {
  if (activePageFilter.value) clearPageFilter();
  if (activeSessionFilter.value) clearSessionFilter();
}

onMounted(() => {
  document.getElementById('tab-filter-chips')?.addEventListener('clear-all', clearAllExternalFilters);
});

onUnmounted(() => {
  document.getElementById('tab-filter-chips')?.removeEventListener('clear-all', clearAllExternalFilters);
});

const httpStatusLabels: Record<string, string> = {
  '400': 'Bad Request', '401': 'Unauthorized', '403': 'Forbidden',
  '404': 'Not Found', '405': 'Method Not Allowed', '408': 'Request Timeout',
  '409': 'Conflict', '413': 'Payload Too Large', '422': 'Unprocessable Entity',
  '429': 'Too Many Requests', '500': 'Internal Server Error',
  '502': 'Bad Gateway', '503': 'Service Unavailable', '504': 'Gateway Timeout',
};

function navigateToSession(sessionId: string) {
  router.push({ name: 'sessions', query: { session_id: sessionId } });
  detailError.value = null;
}

function navigateToPage(url: string) {
  router.push({ name: 'pages', query: { url } });
}


function navigateToErrorsForPage(url: string) {
  activePageFilter.value = url;
}

function clearPageFilter() {
  activePageFilter.value = undefined;
  const q = { ...route.query };
  delete q.page_url;
  router.replace({ query: q });
}

function clearSessionFilter() {
  activeSessionFilter.value = undefined;
  const q = { ...route.query };
  delete q.session_id;
  router.replace({ query: q });
}


// Period-over-period delta
const errorDelta = computed(() => {
  if (!errorData.value?.priorTotal) return null;
  const current = Number.parseInt(errorData.value.total);
  const prior = Number.parseInt(errorData.value.priorTotal);
  if (prior === 0 && current === 0) return null;
  if (prior === 0) return { percent: 100, direction: 'up' as const };
  const pct = Math.round(((current - prior) / prior) * 100);
  return { percent: Math.abs(pct), direction: pct >= 0 ? 'up' as const : 'down' as const };
});

// Error session rate
const errorRate = computed(() => {
  if (!errorData.value?.errorSessionRate) return null;
  const errorSessions = Number.parseInt(errorData.value.errorSessionRate.error_sessions);
  const totalSessions = Number.parseInt(errorData.value.errorSessionRate.total_sessions);
  if (totalSessions === 0) return null;
  return (errorSessions / totalSessions * 100).toFixed(1);
});

function errorFingerprint(err: ErrorListItem): string {
  const parts = [err.error_class || '', err.filename || '', err.line || '', err.source || ''].join(':');
  let hash = 0;
  for (let i = 0; i < parts.length; i++) {
    hash = ((hash << 5) - hash + parts.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function openDetailPage(err: ErrorListItem) {
  detailError.value = null;
  router.push({
    name: 'error-detail',
    params: { fingerprint: errorFingerprint(err) },
    query: {
      message: err.message,
      filename: err.filename || undefined,
      source: err.source || undefined,
      error_class: err.error_class || undefined,
    }
  });
}

// Prev/next error navigation
function goToPrevError() {
  if (errorIndex.value > 0) {
    errorIndex.value--;
    handleSelectError(errorList.value[errorIndex.value]!);
  }
}

function goToNextError() {
  if (errorIndex.value < errorList.value.length - 1) {
    errorIndex.value++;
    handleSelectError(errorList.value[errorIndex.value]!);
  }
}

function handleErrorContext(errors: ErrorListItem[], index: number) {
  errorList.value = errors;
  errorIndex.value = index;
}

const { loading, error, refresh } = useAsyncData(
    async () => {
        const extraFilters: Record<string, string> = { ...filterParams.value };
        if (sourceFilter.value !== 'all') {
            extraFilters.source = sourceFilter.value;
        }
        if (activePageFilter.value) {
            extraFilters.url = activePageFilter.value;
        }
        if (activeSessionFilter.value) {
            extraFilters.session_id = activeSessionFilter.value;
        }
        // Fetch error data and performance data in parallel for load time context
        const [errResult, perfResult] = await Promise.all([
            fetchErrors(props.project.id, dateRangeParams.value, extraFilters),
            fetchPerformance(props.project.id, dateRangeParams.value, filterParams.value).catch(() => null),
        ]);
        errorData.value = errResult;
        // Build page load time map from performance data
        const ltMap = new Map<string, string>();
        if (perfResult?.byPage) {
            for (const pg of perfResult.byPage) {
                if (pg.url && pg.avg_load_time) {
                    ltMap.set(pg.url, pg.avg_load_time);
                }
            }
        }
        pageLoadTimes.value = ltMap;
    },
    [() => props.project.id, dateRangeParams, filterParams, sourceFilter, activePageFilter, activeSessionFilter],
);

// Only show skeleton on initial load; during refetches keep existing content visible
const initialLoading = computed(() => loading.value && !errorData.value);

const tabContent = ref<HTMLElement | null>(null);
const errorChartRef = ref<InstanceType<typeof ErrorTrendChart> | null>(null);

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'pdf', label: 'Export PDF', activeLabel: 'Exporting...', handler: () => { if (tabContent.value) return exportElementAsPdf(tabContent.value, 'errors.pdf'); } },
  { key: 'csv', label: 'Export CSV', activeLabel: 'Exporting...', handler: () => exportErrorsCsv(props.project.id, dateRangeParams.value, filterParams.value) },
]);

async function handleSelectError(err: ErrorListItem) {
  detailError.value = err;
  modalStackCollapsed.value = !detailError.value?.stack;
  modalTimelineCollapsed.value = !!detailError.value?.stack;
  modalSessionsCollapsed.value = true;
  affectedSessions.value = [];
  sessionsLoading.value = true;
  try {
    affectedSessions.value = await fetchErrorSessions(
      props.project.id,
      err.message
    );
  } catch {
    affectedSessions.value = [];
  } finally {
    sessionsLoading.value = false;
  }
}


</script>

<template>
  <div ref="tabContent" tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4" @keydown.left="detailError ? goToPrevError() : undefined" @keydown.right="detailError ? goToNextError() : undefined">
    <!-- Source filter dropdown teleported to filter controls area -->
    <Teleport to="#tab-filters" defer>
      <div class="relative filter-dropdown-container">
        <button
          @click.stop="sourceFilter !== 'all' ? (sourceFilter = 'all') : (sourceDropdownOpen = !sourceDropdownOpen)"
          aria-haspopup="listbox"
          :aria-expanded="sourceDropdownOpen"
          :class="sourceFilter !== 'all'
            ? 'text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors'
            : 'text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors'"
        >
          {{ sourceFilter !== 'all' ? `Source: ${sourceOptions.find(o => o.value === sourceFilter)?.label}` : 'Source' }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="sourceDropdownOpen" width="min-w-[160px]">
          <div role="listbox">
            <button
              v-for="opt in sourceOptions"
              :key="opt.value"
              role="option"
              :aria-selected="sourceFilter === opt.value"
              @click.stop="sourceFilter = opt.value; sourceDropdownOpen = false"
              :class="['block w-full text-left px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors', sourceFilter === opt.value ? 'bg-surface-hover' : '']"
            >{{ opt.label }}</button>
          </div>
        </DropdownMenu>
      </div>
    </Teleport>
    <!-- Page/Session filter chips teleported to chips area -->
    <Teleport to="#tab-filter-chips" defer>
      <FilterChip v-if="activePageFilter" label="Page" :value="formatUrl(activePageFilter)" @dismiss="clearPageFilter" />
      <FilterChip v-if="activeSessionFilter" label="Session" :value="activeSessionFilter" @dismiss="clearSessionFilter" />
    </Teleport>
    <!-- Export dropdown teleported to actions area -->
    <Teleport to="#tab-actions" defer>
      <ExportDropdown :options="exportOptions" />
    </Teleport>
    <!-- Loading skeleton (initial load only) -->
    <template v-if="initialLoading">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
        <SkeletonLoader type="card" :count="4" />
      </div>
      <SkeletonLoader type="chart" />
      <div class="grid-2col">
        <SkeletonLoader type="sidebar-list" />
        <SkeletonLoader type="sidebar-list" />
      </div>
    </template>

    <!-- Error state -->
    <div v-else-if="error && !errorData" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-text-muted text-lg mb-1">Something went wrong</div>
      <div class="text-text-faint text-sm">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh" class="mt-4"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <template v-else-if="errorData">
      <!-- High error warning banner (red at >50%, yellow at >20%) -->
      <AlertBanner v-if="errorDelta && errorDelta.direction === 'up' && errorDelta.percent > 50" variant="error">
        Errors increased {{ errorDelta.percent }}% compared to the previous period
      </AlertBanner>
      <AlertBanner v-else-if="errorDelta && errorDelta.direction === 'up' && errorDelta.percent > 20" variant="warning">
        Errors increased {{ errorDelta.percent }}% compared to the previous period
      </AlertBanner>

      <!-- Error Summary Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
        <StatCard label="Total Errors" :value="formatNumber(errorData.total)" :color="parseInt(errorData.total) > 0 ? 'text-error-text' : 'text-success-text'" size="lg" :tooltip="parseInt(errorData.total) > 0 ? parseInt(errorData.total).toLocaleString() + ' total errors' : 'No errors - great!'">
          <template #footer>
            <div v-if="errorDelta" class="text-xs">
              <span
                class="font-bold px-1.5 py-0.5 rounded"
                :class="errorDelta.direction === 'up' ? 'bg-error-bg-subtle text-error-text' : 'bg-success-bg-subtle text-success-text'"
              >{{ errorDelta.direction === 'up' ? '+' : '-' }}{{ errorDelta.percent }}%</span>
            </div>
            <div v-if="parseInt(errorData.totalClient || '0') > 0 || parseInt(errorData.totalServer || '0') > 0" class="text-xs text-text-muted mt-1">
              <span class="text-badge-blue-text">Client: {{ formatNumber(errorData.totalClient || '0') }}</span>
              <span class="mx-1">|</span>
              <span class="text-badge-purple-text">Server: {{ formatNumber(errorData.totalServer || '0') }}</span>
            </div>
          </template>
        </StatCard>
        <StatCard
          label="Unique Errors"
          :value="errorData.byMessage?.length || 0"
          :subtitle="errorData.byMessage?.length === 50 ? 'showing top 50' : undefined"
        />
        <StatCard
          label="Affected Pages"
          :value="errorData.byPage?.length || 0"
          :subtitle="errorData.byPage?.length === 10 ? 'showing top 10' : undefined"
        />
        <StatCard
          label="Affected Sessions"
          :value="formatNumber(errorData.distinctAffectedSessions || '0')"
          :subtitle="errorRate ? errorRate + '% error rate' : undefined"
        />
      </div>

      <!-- Error Trend Chart -->
      <BaseCard :title="'Error Trend (' + dateRangeLabel + ')'">
        <template #header-action>
          <div class="flex items-center gap-2">
            <ChartTableToggle v-if="errorData.trend?.length" :show-table="!!errorChartRef?.showTable" @toggle="errorChartRef!.showTable = !errorChartRef!.showTable" />
            <ChartExportButton v-if="errorData.trend?.length" :chart-ref="errorChartRef?.chartRef" filename="error-trend" />
            <button
              v-if="annotations.length > 0"
              @click="showErrorAnnotations = !showErrorAnnotations"
              class="p-1 rounded transition-colors"
              :class="showErrorAnnotations ? 'text-note-text hover:text-note-text' : 'text-text-faint hover:text-text-faint'"
              :title="showErrorAnnotations ? 'Hide annotations' : 'Show annotations'"
            >
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </button>
          </div>
        </template>
        <div v-if="errorData.trend?.length" class="h-[240px] sm:h-[280px]">
          <ErrorTrendChart ref="errorChartRef" :data="errorData.trend" :annotations="showErrorAnnotations ? annotations : []" />
        </div>
        <div v-else class="h-[240px] sm:h-[280px] flex items-center justify-center text-text-faint text-sm">
          No trend data for this period
        </div>
      </BaseCard>

      <AnnotationsBar ref="annotationsBarRef" :project-id="project.id" />

      <!-- Error Detail Dialog -->
      <FormModal :show="!!detailError" title="" max-width="xl" no-padding @close="detailError = null">
        <template v-if="detailError">
          <div class="max-h-[85vh] flex flex-col">
                <!-- Header -->
                <div class="p-4 border-b border-border-default flex items-start gap-3">
                  <!-- Prev/Next navigation -->
                  <div class="flex items-center gap-1 flex-shrink-0 mt-1">
                    <button
                      @click="goToPrevError"
                      :disabled="errorIndex <= 0"
                      class="p-1 rounded transition-colors disabled:opacity-30 hover:bg-surface-hover"
                      title="Previous error (←)"
                    >
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M15 19l-7-7 7-7" /></svg>
                    </button>
                    <button
                      @click="goToNextError"
                      :disabled="errorIndex >= errorList.length - 1"
                      class="p-1 rounded transition-colors disabled:opacity-30 hover:bg-surface-hover"
                      title="Next error (→)"
                    >
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 5l7 7-7 7" /></svg>
                    </button>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 mb-1">
                      <Badge :variant="detailError.source === 'server' ? 'purple' : 'blue'" size="xs">{{ detailError.source === 'server' ? 'Server' : 'Client' }}</Badge>
                      <span v-if="detailError.severity" class="text-2xs px-1.5 py-0.5 rounded font-bold" :class="severityColor(detailError.severity).text + ' ' + (detailError.severity === 'fatal' ? 'bg-error-bg-subtle' : detailError.severity === 'warning' ? 'bg-warning-bg-subtle' : 'bg-warning-bg-subtle')">{{ detailError.severity }}</span>
                      <span v-if="detailError.http_status" class="text-2xs px-1.5 py-0.5 rounded font-bold bg-error-bg-subtle text-error-text">HTTP {{ detailError.http_status }} {{ httpStatusLabels[detailError.http_status] || '' }}</span>
                    </div>
                    <h3 id="error-detail-title" class="text-sm font-bold text-error-text break-words">{{ detailError.message }}</h3>
                    <div class="text-text-faint text-xs mt-1">{{ new Date(detailError.created_at).toLocaleString() }}</div>
                  </div>
                  <button @click="detailError = null" class="text-text-faint hover:text-text-primary p-1 rounded transition-colors flex-shrink-0">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                  </button>
                </div>
                <!-- Body -->
                <div class="p-4 overflow-y-auto custom-scrollbar space-y-4 flex-1">
                  <!-- Metadata grid -->
                  <MetadataGrid :items="[
                    { label: 'Endpoint', value: detailError.endpoint || null, mono: true },
                    { label: 'Runtime', value: detailError.runtime || null },
                    { label: 'File', value: detailError.filename ? detailError.filename + ':' + (detailError.line || '?') + (detailError.column ? ':' + detailError.column : '') : null, mono: true },
                    { label: 'URL', value: detailError.url || null },
                    { label: 'Error Class', value: detailError.error_class || null, mono: true },
                    { label: 'Request ID', value: detailError.request_id || null, mono: true },
                    ...(detailError.session_id ? [{ label: 'Session', value: detailError.session_id.slice(0, 16) + '...', mono: true }] : []),
                  ]" :columns="2" />
                  <!-- Session Timeline (inline) -->
                  <div v-if="detailError.session_id" class="bg-surface-alt rounded-lg p-3">
                    <CollapsibleSection title="Session Events" :default-open="!modalTimelineCollapsed">
                      <div ref="timelineContainer" class="max-h-[300px] overflow-y-auto overflow-x-hidden custom-scrollbar">
                        <SessionTimeline :project-id="project.id" :session-id="detailError.session_id" :scroll-to-timestamp="detailError.created_at" compact />
                      </div>
                    </CollapsibleSection>
                  </div>
                  <!-- Stack trace -->
                  <div v-if="detailError.stack">
                    <CollapsibleSection title="Stack Trace" :default-open="!modalStackCollapsed">
                      <div class="bg-surface-alt rounded-lg p-3 overflow-x-auto">
                        <pre class="text-xs text-text-muted whitespace-pre-wrap break-all font-mono leading-relaxed">{{ detailError.stack }}</pre>
                      </div>
                    </CollapsibleSection>
                  </div>

                  <!-- Affected Sessions -->
                  <div class="pt-2 border-t border-border-default">
                    <CollapsibleSection title="Affected Sessions" :default-open="!modalSessionsCollapsed">
                      <template #header-extra>
                        <span v-if="!sessionsLoading" class="text-xs text-text-muted">({{ affectedSessions.length }})</span>
                        <svg v-if="sessionsLoading" class="w-3.5 h-3.5 animate-spin text-text-faint" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" /><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                      </template>
                    <div>
                      <div v-if="sessionsLoading" class="text-xs text-text-faint py-2">Loading sessions...</div>
                      <div v-else-if="affectedSessions.length === 0" class="text-xs text-text-faint py-2">No affected sessions found.</div>
                      <div v-else class="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                        <button
                          v-for="sess in affectedSessions"
                          :key="sess.session_id"
                          @click="navigateToSession(sess.session_id)"
                          class="w-full text-left px-3 py-2 bg-surface-alt hover:bg-surface-hover rounded-lg transition-colors group"
                        >
                          <div class="flex items-center justify-between gap-2">
                            <span class="text-xs font-mono text-primary-text group-hover:underline truncate">{{ sess.session_id.slice(0, 12) }}...</span>
                            <span class="text-2xs text-text-faint whitespace-nowrap">{{ sess.error_count }} error{{ sess.error_count !== 1 ? 's' : '' }}</span>
                          </div>
                          <div class="flex items-center gap-3 mt-1 text-2xs text-text-muted">
                            <span v-if="sess.entry_page" class="truncate max-w-[200px]" :title="sess.entry_page">{{ sess.entry_page }}</span>
                            <span v-if="sess.duration_seconds != null">{{ sess.duration_seconds }}s</span>
                          </div>
                        </button>
                      </div>
                    </div>
                    </CollapsibleSection>
                  </div>
                </div>
                <!-- Footer -->
                <div class="p-3 border-t border-border-default flex justify-end">
                  <ActionButton variant="primary" size="sm" @click="openDetailPage(detailError)">
                    <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg></template>
                    View Full Details
                  </ActionButton>
                </div>
          </div>
        </template>
      </FormModal>

      <!-- Errors by Page / Errors by Endpoint (2-col grid) -->
      <div class="grid-2col">
        <!-- Errors by Page -->
        <BaseCard title="Errors by Page">
          <div tabindex="0" class="space-y-2 max-h-[250px] overflow-y-auto custom-scrollbar">
            <div
              v-for="pg in errorData.byPage"
              :key="pg.url"
              class="flex items-center gap-1.5 rounded px-1 transition-colors"
              :class="activePageFilter === pg.url ? 'bg-primary/10 ring-1 ring-primary/30' : ''"
            >
              <button
                @click="navigateToErrorsForPage(pg.url)"
                class="p-1 rounded text-text-faint hover:text-error-text hover:bg-surface-hover transition-colors flex-shrink-0"
                :title="'Filter errors by ' + formatUrl(pg.url)"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
              </button>
              <span
                @click="navigateToPage(pg.url)"
                class="text-text-secondary truncate text-sm min-w-0 flex-1 cursor-pointer hover:text-primary-text transition-colors"
                :title="pg.url"
              >{{ formatUrl(pg.url) }}</span>
              <div class="flex items-center gap-1.5 flex-shrink-0">
                <span v-if="pageLoadTimes.get(pg.url)" class="text-2xs text-text-faint" :title="'Avg load time: ' + Math.round(parseFloat(pageLoadTimes.get(pg.url)!)) + 'ms'">{{ Math.round(parseFloat(pageLoadTimes.get(pg.url)!)) }}ms</span>
                <span class="text-error-text font-bold text-sm">{{ pg.count }}</span>
                <span v-if="pg.error_rate && parseFloat(pg.error_rate) > 0" class="text-2xs text-text-muted">({{ pg.error_rate }}%)</span>
              </div>
            </div>
            <div v-if="!errorData.byPage?.length" class="text-text-faint text-xs text-center py-2">No errors by page</div>
          </div>
        </BaseCard>

        <!-- Errors by Endpoint (server errors only) -->
        <ListCard
          title="Errors by Endpoint"
          :items="errorData.byEndpoint"
          label-key="endpoint"
          value-key="count"
          max-height="250px"
          label-color="text-badge-purple-text"
          value-color="text-error-text"
          empty-text="No server endpoint errors"
        />
      </div>

      <!-- Error List Table (full width, paginated) -->
      <ErrorListTable
        :project-id="project.id"
        :source-filter="sourceFilter"
        :filter-values="errorData.filterValues"
        :url-filter="activePageFilter"
        :session-filter="activeSessionFilter"
        @select-error="handleSelectError"
        @error-context="handleErrorContext"
      />

      <!-- Saved Bug Reports -->
      <BugReportsList :project="project" />
    </template>

    <!-- Empty / zero-error state -->
    <EmptyState
      v-else
      icon="inbox"
      title="All clear!"
      message="No errors recorded. Errors will appear here once your tracker or server SDKs detect them."
    />
  </div>
</template>
