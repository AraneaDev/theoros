<script lang="ts" setup>
import { ref, watch, computed } from 'vue';
import { useRouter } from 'vue-router';
import { fetchPerformance, fetchErrors, type PerformanceData, type ErrorData, type Pagination } from '../../api';
import type { Project } from '../../api';
import PerformanceTrendChart from '../PerformanceTrendChart.vue';
import ChartExportButton from '../ChartExportButton.vue';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import AnnotationsBar from '../AnnotationsBar.vue';
import { useAsyncData } from '../../composables/useAsyncData';
import { usePagination } from '../../composables/usePagination';
import { formatUrl, formatLoadTime } from '../../utils/formatters';
import { exportElementAsPdf } from '../../composables/useExport';
import SkeletonLoader from '../SkeletonLoader.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import ChartCard from '../ui/ChartCard.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import ProgressBar from '../ui/ProgressBar.vue';
import ActionButton from '../ui/ActionButton.vue';
import ExportDropdown, { type ExportOption } from '../ui/ExportDropdown.vue';
import FormField from '../ui/FormField.vue';
import IconButton from '../ui/IconButton.vue';
import ChartTableToggle from '../ui/ChartTableToggle.vue';
import PaginationBar from '../ui/PaginationBar.vue';

const props = defineProps<{
  project: Project;
}>();

const router = useRouter();
const { dateRangeParams, dateRangeLabel } = useDateRange();
const { filterParams } = useFilters();

const annotationsBarRef = ref<InstanceType<typeof AnnotationsBar> | null>(null);
const annotations = computed(() => annotationsBarRef.value?.annotations ?? []);

const performanceData = ref<PerformanceData | null>(null);
const errorData = ref<ErrorData | null>(null);
const showPerfAnnotations = ref(true);

const { loading, error, refresh } = useAsyncData(
    async () => {
        const [perfResult, errResult] = await Promise.all([
            fetchPerformance(props.project.id, dateRangeParams.value, filterParams.value),
            fetchErrors(props.project.id, dateRangeParams.value, filterParams.value).catch(() => null),
        ]);
        performanceData.value = perfResult;
        errorData.value = errResult;
    },
    [() => props.project.id, dateRangeParams, filterParams],
);

// Map of page URL -> error count from error data
const errorsByPage = computed<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    if (!errorData.value?.byPage) return map;
    for (const entry of errorData.value.byPage) {
        map[entry.url] = Number.parseInt(entry.count) || 0;
    }
    return map;
});

function navigateToPage(url: string) {
    router.push({ name: 'pages', query: { url } });
}

const loadTimeTip = computed(() => {
    let tip = 'Average page load time';
    if (performanceData.value?.vitals) {
        const ms = Number.parseInt(performanceData.value.vitals.avg_load_time);
        if (ms < 2000) tip += '\nGood: under 2s';
        else if (ms < 4000) tip += '\nNeeds improvement: 2-4s';
        else tip += '\nPoor: over 4s';
    }
    return tip;
});

// Cross-tabulation computed properties
type CrossTabEntry = { avg_load_time: string; avg_fcp: string; avg_lcp: string; avg_cls: string; avg_inp: string; samples: string };
const crossTabMap = computed<Record<string, Record<string, CrossTabEntry>>>(() => {
  const map: Record<string, Record<string, CrossTabEntry>> = {};
  for (const row of performanceData.value?.crossTab ?? []) {
    const urlMap = map[row.url] ?? {};
    map[row.url] = urlMap;
    urlMap[row.device] = row;
  }
  return map;
});
const crossTabPages = computed(() => Object.keys(crossTabMap.value));
const crossTabDevices = computed(() => {
  const devices = new Set<string>();
  for (const row of performanceData.value?.crossTab ?? []) devices.add(row.device);
  return ['Desktop', 'Tablet', 'Mobile'].filter(d => devices.has(d));
});

function cwvColor(metric: string, value?: string): string {
  if (!value) return 'text-text-faint';
  const num = Number.parseFloat(value);
  if (Number.isNaN(num)) return 'text-text-faint';
  if (metric === 'lcp') return num < 2500 ? 'text-success-text' : (num < 4000 ? 'text-warning-text' : 'text-error-text');
  if (metric === 'fcp') return num < 1800 ? 'text-success-text' : (num < 3000 ? 'text-warning-text' : 'text-error-text');
  if (metric === 'cls') return num < 0.1 ? 'text-success-text' : (num < 0.25 ? 'text-warning-text' : 'text-error-text');
  if (metric === 'inp') return num < 200 ? 'text-success-text' : (num < 500 ? 'text-warning-text' : 'text-error-text');
  return 'text-text-secondary';
}

// Performance regression alerts: flag metrics that regressed >20% vs 7-day baseline
const REGRESSION_THRESHOLD = 20;
const regressionAlerts = computed(() => {
  const r = performanceData.value?.regressions;
  if (!r || !r.samples || Number.parseInt(r.samples) < 5) return [];
  const alerts: Array<{ metric: string; label: string; current: string; baseline: string; change: string }> = [];
  const metrics = [
    { key: 'load_time', label: 'Load Time', unit: 'ms' },
    { key: 'lcp', label: 'LCP', unit: 'ms' },
    { key: 'fcp', label: 'FCP', unit: 'ms' },
    { key: 'cls', label: 'CLS', unit: '' },
  ] as const;
  for (const m of metrics) {
    const change = Number.parseFloat((r as Record<string, string | null>)[`${m.key}_change`] ?? '');
    if (Number.isNaN(change) || change <= REGRESSION_THRESHOLD) continue;
    const current = (r as Record<string, string | null>)[`current_${m.key}`] ?? '0';
    const baseline = (r as Record<string, string | null>)[`baseline_${m.key}`] ?? '0';
    alerts.push({
      metric: m.key,
      label: m.label,
      current: m.unit ? `${Math.round(Number.parseFloat(current))}${m.unit}` : Number.parseFloat(current).toFixed(3),
      baseline: m.unit ? `${Math.round(Number.parseFloat(baseline))}${m.unit}` : Number.parseFloat(baseline).toFixed(3),
      change: change.toFixed(1),
    });
  }
  return alerts;
});

// ── Cross-tab (Page & Device) search, sort, pagination ──
const crossTabSearch = ref('');
const crossTabSortKey = ref<'url' | 'lcp'>('url');
const crossTabSortAsc = ref(true);
const PAGE_SIZE = 10;
const crossTabPager = usePagination(PAGE_SIZE);

const filteredCrossTabPages = computed(() => {
  let pages = Object.keys(crossTabMap.value);
  if (crossTabSearch.value) {
    const q = crossTabSearch.value.toLowerCase();
    pages = pages.filter(u => u.toLowerCase().includes(q));
  }
  pages.sort((a, b) => {
    if (crossTabSortKey.value === 'lcp') {
      const aLcp = Math.max(...crossTabDevices.value.map(d => Number.parseFloat(crossTabMap.value[a]?.[d]?.avg_lcp ?? '0')));
      const bLcp = Math.max(...crossTabDevices.value.map(d => Number.parseFloat(crossTabMap.value[b]?.[d]?.avg_lcp ?? '0')));
      return crossTabSortAsc.value ? aLcp - bLcp : bLcp - aLcp;
    }
    return crossTabSortAsc.value ? a.localeCompare(b) : b.localeCompare(a);
  });
  return pages;
});

const paginatedCrossTabPages = computed(() => {
  const start = crossTabPager.offset.value;
  return filteredCrossTabPages.value.slice(start, start + PAGE_SIZE);
});

const crossTabPagination = computed((): Pagination | null => {
  const total = filteredCrossTabPages.value.length;
  crossTabPager.setTotal(total);
  if (crossTabPager.totalPages.value <= 1) return null;
  return { page: crossTabPager.page.value, limit: PAGE_SIZE, total, totalPages: crossTabPager.totalPages.value, hasNext: crossTabPager.page.value < crossTabPager.totalPages.value, hasPrev: crossTabPager.page.value > 1 };
});

function toggleCrossTabSort(key: 'url' | 'lcp') {
  if (crossTabSortKey.value === key) { crossTabSortAsc.value = !crossTabSortAsc.value; }
  else { crossTabSortKey.value = key; crossTabSortAsc.value = true; }
  crossTabPager.reset();
}

// ── By-Page search, sort, pagination ──
const byPageSearch = ref('');
type ByPageSortKey = 'url' | 'samples' | 'avg_load_time' | 'avg_fcp' | 'avg_lcp' | 'avg_inp' | 'avg_cls';
const byPageSortKey = ref<ByPageSortKey>('avg_load_time');
const byPageSortAsc = ref(false);
const byPagePager = usePagination(PAGE_SIZE);

const filteredByPage = computed(() => {
  if (!performanceData.value?.byPage) return [];
  let items = [...performanceData.value.byPage];
  if (byPageSearch.value) {
    const q = byPageSearch.value.toLowerCase();
    items = items.filter(p => p.url.toLowerCase().includes(q));
  }
  items.sort((a, b) => {
    const key = byPageSortKey.value;
    if (key === 'url') return byPageSortAsc.value ? a.url.localeCompare(b.url) : b.url.localeCompare(a.url);
    const aVal = Number.parseFloat(a[key] ?? '0');
    const bVal = Number.parseFloat(b[key] ?? '0');
    return byPageSortAsc.value ? aVal - bVal : bVal - aVal;
  });
  return items;
});

const paginatedByPage = computed(() => {
  const start = byPagePager.offset.value;
  return filteredByPage.value.slice(start, start + PAGE_SIZE);
});

const byPagePagination = computed((): Pagination | null => {
  const total = filteredByPage.value.length;
  byPagePager.setTotal(total);
  if (byPagePager.totalPages.value <= 1) return null;
  return { page: byPagePager.page.value, limit: PAGE_SIZE, total, totalPages: byPagePager.totalPages.value, hasNext: byPagePager.page.value < byPagePager.totalPages.value, hasPrev: byPagePager.page.value > 1 };
});

function toggleByPageSort(key: ByPageSortKey) {
  if (byPageSortKey.value === key) { byPageSortAsc.value = !byPageSortAsc.value; }
  else { byPageSortKey.value = key; byPageSortAsc.value = key === 'url'; }
  byPagePager.reset();
}

function sortIndicator(active: boolean, asc: boolean): string {
  if (!active) return '↕';
  return asc ? '↑' : '↓';
}

const tabContent = ref<HTMLElement | null>(null);
const perfChartRef = ref<InstanceType<typeof PerformanceTrendChart> | null>(null);

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'pdf', label: 'Export PDF', activeLabel: 'Exporting...', handler: () => { if (tabContent.value) return exportElementAsPdf(tabContent.value, 'performance.pdf'); } },
]);

watch(crossTabSearch, () => { crossTabPager.reset(); });
watch(byPageSearch, () => { byPagePager.reset(); });
watch(() => performanceData.value, () => { crossTabPager.reset(); byPagePager.reset(); });
</script>

<template>
  <div ref="tabContent" tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <!-- Tab actions teleported to filter bar -->
    <Teleport to="#tab-actions" defer>
      <ExportDropdown :options="exportOptions" />
    </Teleport>
    <template v-if="loading">
      <!-- 5-column vitals cards skeleton -->
      <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-responsive">
        <SkeletonLoader type="card" :count="5" />
      </div>
      <!-- Trend chart skeleton -->
      <SkeletonLoader type="chart" />
      <!-- Two-column list cards skeleton -->
      <div class="grid-2col">
        <SkeletonLoader type="sidebar-list" />
        <SkeletonLoader type="sidebar-list" />
      </div>
      <!-- Table skeleton -->
      <SkeletonLoader type="chart" />
    </template>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <template v-else-if="performanceData">
      <!-- Core Web Vitals Summary -->
      <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-responsive">
        <StatCard label="Avg Load Time" :value="performanceData.vitals ? formatLoadTime(performanceData.vitals.avg_load_time) : '-'" :color="performanceData.vitals && parseInt(performanceData.vitals.avg_load_time) < 2000 ? 'text-success-text' : performanceData.vitals && parseInt(performanceData.vitals.avg_load_time) < 4000 ? 'text-warning-text' : 'text-error-text'" :tooltip="loadTimeTip" />
        <StatCard label="FCP" :value="performanceData.vitals ? formatLoadTime(performanceData.vitals.avg_fcp) : '-'" tooltip="First Contentful Paint - time until first content is visible" subtitle="First Contentful Paint" />
        <StatCard label="LCP" :value="performanceData.vitals ? formatLoadTime(performanceData.vitals.avg_lcp) : '-'" tooltip="Largest Contentful Paint - time until largest content is visible" subtitle="Largest Contentful Paint" />
        <StatCard label="INP" :value="performanceData.vitals?.avg_inp ? formatLoadTime(performanceData.vitals.avg_inp) : '-'" :color="performanceData.vitals && performanceData.vitals.avg_inp && parseInt(performanceData.vitals.avg_inp) < 200 ? 'text-success-text' : performanceData.vitals && performanceData.vitals.avg_inp && parseInt(performanceData.vitals.avg_inp) < 500 ? 'text-warning-text' : 'text-error-text'" tooltip="Interaction to Next Paint - responsiveness to user input (lower is better)" subtitle="Interaction to Next Paint" />
        <StatCard label="CLS" :value="performanceData.vitals?.avg_cls ?? '-'" :color="performanceData.vitals && parseFloat(performanceData.vitals.avg_cls) < 0.1 ? 'text-success-text' : performanceData.vitals && parseFloat(performanceData.vitals.avg_cls) < 0.25 ? 'text-warning-text' : 'text-error-text'" tooltip="Cumulative Layout Shift - measures visual stability (lower is better)" subtitle="Cumulative Layout Shift" />
      </div>

      <!-- Performance Alerts (regression detection) -->
      <BaseCard v-if="regressionAlerts.length > 0" title="Performance Alerts">
        <div class="space-y-2">
          <AlertBanner v-for="alert in regressionAlerts" :key="alert.metric" variant="error">
            <div class="flex items-center justify-between w-full">
              <div>
                <span class="font-medium">{{ alert.label }}</span>
                <span class="text-xs opacity-80 ml-2">{{ alert.current }} vs {{ alert.baseline }} baseline</span>
              </div>
              <span class="font-bold">+{{ alert.change }}%</span>
            </div>
          </AlertBanner>
          <div class="text-text-faint text-xs mt-1">Comparing today vs 7-day average baseline. Alerts shown when regression exceeds 20%.</div>
        </div>
      </BaseCard>

      <!-- Performance Trend Chart -->
      <ChartCard v-if="performanceData.trend?.length" :title="'Performance Trend (' + dateRangeLabel + ')'" class="h-[240px] sm:h-[280px]">
        <template #actions>
          <ChartTableToggle :show-table="!!perfChartRef?.showTable" @toggle="perfChartRef!.showTable = !perfChartRef!.showTable" />
          <ChartExportButton :chart-ref="perfChartRef?.chartRef" filename="performance-trend" />
          <IconButton
            v-if="annotations.length > 0"
            :label="showPerfAnnotations ? 'Hide annotations' : 'Show annotations'"
            :tooltip="showPerfAnnotations ? 'Hide annotations' : 'Show annotations'"
            :class="showPerfAnnotations ? 'text-note-text' : ''"
            @click="showPerfAnnotations = !showPerfAnnotations"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </IconButton>
        </template>
        <PerformanceTrendChart ref="perfChartRef" :data="performanceData.trend" :annotations="showPerfAnnotations ? annotations : []" />
      </ChartCard>

      <div class="grid-2col">
        <!-- Slowest Pages with Progress Bars -->
        <BaseCard title="Slowest Pages">
          <div tabindex="0" class="space-y-3 max-h-[250px] overflow-y-auto custom-scrollbar">
            <div v-for="page in performanceData.slowest" :key="page.url">
              <div class="flex justify-between items-center mb-1">
                <span class="text-primary-text truncate mr-2 text-sm cursor-pointer hover:underline decoration-text-faint/40" v-tooltip="formatUrl(page.url)" @click="navigateToPage(page.url)">{{ formatUrl(page.url) }}</span>
                <div class="flex items-center gap-1.5 flex-shrink-0">
                  <span v-if="errorsByPage[page.url]" class="inline-flex items-center gap-0.5 text-2xs px-1.5 py-0.5 rounded-full bg-error-bg text-error-text border border-error-border cursor-pointer hover:bg-error-bg/80 transition-colors" v-tooltip="errorsByPage[page.url] + ' error' + (errorsByPage[page.url] !== 1 ? 's' : '') + ' on this page'" @click="router.push({ name: 'errors', query: { page_url: page.url } })">
                    <span class="w-1.5 h-1.5 rounded-full bg-error-indicator"></span>
                    {{ errorsByPage[page.url] }}
                  </span>
                  <span class="font-bold text-sm" :class="parseInt(page.avg_load_time) > 4000 ? 'text-error-text' : parseInt(page.avg_load_time) > 2000 ? 'text-warning-text' : 'text-success-text'">{{ formatLoadTime(page.avg_load_time) }}</span>
                </div>
              </div>
              <ProgressBar :percentage="Math.min(100, parseInt(page.avg_load_time) / 50)" :color="parseInt(page.avg_load_time) > 4000 ? 'bg-error-border' : parseInt(page.avg_load_time) > 2000 ? 'bg-warning-border' : 'bg-success-border'" />
            </div>
            <div v-if="!performanceData.slowest?.length" class="text-text-faint text-xs text-center py-2">No performance data</div>
          </div>
        </BaseCard>

        <!-- Performance by Device with Progress Bars -->
        <BaseCard title="Performance by Device">
          <div tabindex="0" class="space-y-3 max-h-[250px] overflow-y-auto custom-scrollbar">
            <div v-for="device in performanceData.byDevice" :key="device.device">
              <div class="flex justify-between items-center mb-1">
                <span class="text-text-secondary text-sm font-medium">{{ device.device }}</span>
                <div class="flex items-center gap-2">
                  <span class="text-text-muted text-xs">{{ device.samples }}</span>
                  <span class="font-bold text-sm" :class="parseInt(device.avg_load_time) > 4000 ? 'text-error-text' : parseInt(device.avg_load_time) > 2000 ? 'text-warning-text' : 'text-success-text'">{{ formatLoadTime(device.avg_load_time) }}</span>
                </div>
              </div>
              <ProgressBar :percentage="Math.min(100, parseInt(device.avg_load_time) / 50)" :color="parseInt(device.avg_load_time) > 4000 ? 'bg-error-border' : parseInt(device.avg_load_time) > 2000 ? 'bg-warning-border' : 'bg-success-border'" />
            </div>
            <div v-if="!performanceData.byDevice?.length" class="text-text-faint text-xs text-center py-2">No device data</div>
          </div>
        </BaseCard>
      </div>

      <!-- Slowest Pages Watchlist with Day-over-Day Delta -->
      <BaseCard v-if="performanceData.slowestDelta?.length" title="Slowest Pages Watchlist (Today vs Yesterday)">
        <div tabindex="0" class="space-y-3 max-h-[300px] overflow-y-auto custom-scrollbar">
          <div v-for="page in performanceData.slowestDelta" :key="page.url">
            <div class="flex justify-between items-center mb-1">
              <span class="text-primary-text truncate mr-2 text-sm cursor-pointer hover:underline decoration-text-faint/40" v-tooltip="formatUrl(page.url)" @click="navigateToPage(page.url)">{{ formatUrl(page.url) }}</span>
              <div class="flex items-center gap-2">
                <span class="font-bold text-sm" :class="parseInt(page.avg_load_time) > 4000 ? 'text-error-text' : parseInt(page.avg_load_time) > 2000 ? 'text-warning-text' : 'text-success-text'">{{ formatLoadTime(page.avg_load_time) }}</span>
                <span v-if="page.delta_percent !== null" class="text-xs font-medium" :class="parseFloat(page.delta_percent) > 0 ? 'text-error-text' : parseFloat(page.delta_percent) < 0 ? 'text-success-text' : 'text-text-muted'">
                  <span v-if="parseFloat(page.delta_percent) > 0">
                    <svg class="w-3 h-3 inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                    +{{ page.delta_percent }}%
                  </span>
                  <span v-else-if="parseFloat(page.delta_percent) < 0">
                    <svg class="w-3 h-3 inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
                    {{ page.delta_percent }}%
                  </span>
                  <span v-else>--</span>
                </span>
                <span v-else class="text-xs text-text-faint">new</span>
              </div>
            </div>
          </div>
        </div>
      </BaseCard>

      <!-- Cross-Tabulation: Page x Device -->
      <BaseCard v-if="crossTabPages.length > 0" title="Performance by Page &amp; Device" no-padding>
        <div class="p-3 border-b border-border-default">
          <FormField v-model="crossTabSearch" placeholder="Search pages..." />
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-surface-alt/50">
              <tr>
                <th class="text-label text-left p-3 cursor-pointer select-none hover:text-text-primary" @click="toggleCrossTabSort('url')">Page <span class="text-2xs">{{ sortIndicator(crossTabSortKey === 'url', crossTabSortAsc) }}</span></th>
                <th v-for="device in crossTabDevices" :key="device" class="text-label text-center p-3">{{ device }}</th>
              </tr>
              <tr>
                <th class="p-1 text-right"><span class="text-2xs text-text-faint cursor-pointer select-none hover:text-text-primary" @click="toggleCrossTabSort('lcp')">Sort by LCP {{ sortIndicator(crossTabSortKey === 'lcp', crossTabSortAsc) }}</span></th>
                <template v-for="device in crossTabDevices" :key="'h-'+device">
                  <th class="text-label text-center px-2 py-1">LCP</th>
                </template>
              </tr>
            </thead>
            <tbody>
              <tr v-for="url in paginatedCrossTabPages" :key="url" class="border-t border-border-default hover:bg-surface-hover">
                <td class="p-3 text-primary-text truncate max-w-[200px] cursor-pointer hover:underline decoration-text-faint/40" v-tooltip="formatUrl(url)" @click="navigateToPage(url)">{{ formatUrl(url) }}</td>
                <template v-for="device in crossTabDevices" :key="url+device">
                  <td class="p-2 text-center text-sm font-medium" :class="cwvColor('lcp', crossTabMap[url]?.[device]?.avg_lcp)">
                    {{ crossTabMap[url]?.[device] ? formatLoadTime(crossTabMap[url][device].avg_lcp) : '-' }}
                  </td>
                </template>
              </tr>
            </tbody>
          </table>
          <div v-if="filteredCrossTabPages.length === 0" class="text-text-faint text-xs text-center py-4">No pages matching "{{ crossTabSearch }}"</div>
        </div>
        <div v-if="crossTabPagination" class="p-2 border-t border-border-default">
          <PaginationBar :pagination="crossTabPagination" @change="crossTabPager.goToPage($event)" />
        </div>
      </BaseCard>

      <!-- Performance by Page Table -->
      <BaseCard title="Performance by Page" no-padding>
        <div class="p-3 border-b border-border-default">
          <FormField v-model="byPageSearch" placeholder="Search pages..." />
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-surface-alt/50">
              <tr>
                <th class="text-label text-left p-3 cursor-pointer select-none hover:text-text-primary" @click="toggleByPageSort('url')">Page <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'url', byPageSortAsc) }}</span></th>
                <th class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary" @click="toggleByPageSort('samples')">Samples <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'samples', byPageSortAsc) }}</span></th>
                <th class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary" v-tooltip="'Total page load time'" @click="toggleByPageSort('avg_load_time')">Load Time <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'avg_load_time', byPageSortAsc) }}</span></th>
                <th class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary" v-tooltip="'First Contentful Paint'" @click="toggleByPageSort('avg_fcp')">FCP <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'avg_fcp', byPageSortAsc) }}</span></th>
                <th class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary" v-tooltip="'Largest Contentful Paint'" @click="toggleByPageSort('avg_lcp')">LCP <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'avg_lcp', byPageSortAsc) }}</span></th>
                <th class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary" v-tooltip="'Interaction to Next Paint'" @click="toggleByPageSort('avg_inp')">INP <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'avg_inp', byPageSortAsc) }}</span></th>
                <th class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary" v-tooltip="'Cumulative Layout Shift'" @click="toggleByPageSort('avg_cls')">CLS <span class="text-2xs">{{ sortIndicator(byPageSortKey === 'avg_cls', byPageSortAsc) }}</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="page in paginatedByPage" :key="page.url" class="border-t border-border-default hover:bg-surface-hover">
                <td class="p-3 text-primary-text truncate max-w-[200px] cursor-pointer hover:underline decoration-text-faint/40" v-tooltip="formatUrl(page.url)" @click="navigateToPage(page.url)">{{ formatUrl(page.url) }}</td>
                <td class="p-3 text-right text-text-muted">{{ page.samples }}</td>
                <td class="p-3 text-right font-medium" :class="parseInt(page.avg_load_time) < 2000 ? 'text-success-text' : parseInt(page.avg_load_time) < 4000 ? 'text-warning-text' : 'text-error-text'">{{ formatLoadTime(page.avg_load_time) }}</td>
                <td class="p-3 text-right text-info-text">{{ formatLoadTime(page.avg_fcp) }}</td>
                <td class="p-3 text-right text-admin-text">{{ formatLoadTime(page.avg_lcp) }}</td>
                <td class="p-3 text-right" :class="page.avg_inp && parseInt(page.avg_inp) < 200 ? 'text-success-text' : page.avg_inp && parseInt(page.avg_inp) < 500 ? 'text-warning-text' : 'text-error-text'">{{ page.avg_inp ? formatLoadTime(page.avg_inp) : '-' }}</td>
                <td class="p-3 text-right" :class="parseFloat(page.avg_cls) < 0.1 ? 'text-success-text' : parseFloat(page.avg_cls) < 0.25 ? 'text-warning-text' : 'text-error-text'">{{ page.avg_cls }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="filteredByPage.length === 0" class="text-text-faint text-xs text-center py-4">{{ byPageSearch ? 'No pages matching "' + byPageSearch + '"' : 'No performance data' }}</div>
        </div>
        <div v-if="byPagePagination" class="p-2 border-t border-border-default">
          <PaginationBar :pagination="byPagePagination" @change="byPagePager.goToPage($event)" />
        </div>
      </BaseCard>

      <AnnotationsBar ref="annotationsBarRef" :project-id="project.id" />
    </template>

    <!-- Empty state -->
    <EmptyState v-else title="No performance data yet" message="Performance metrics will appear here once your tracker collects page load data." icon="chart" />
  </div>
</template>
