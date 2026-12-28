<script lang="ts" setup>
import { ref, computed, type ComponentPublicInstance } from 'vue';
import { useAsyncData } from '../../composables/useAsyncData';
import { fetchTrends, fetchVisitorStats, type TrendPoint, type TrendSummary } from '../../api';
import type { Project, Stats, VisitorStats } from '../../api';
import TrendChart from '../TrendChart.vue';
import ChartExportButton from '../ChartExportButton.vue';
import AnnotationsBar from '../AnnotationsBar.vue';
import { Line, Bar } from 'vue-chartjs';
import { getChartColors, withAlpha } from '../../constants/colors';
import { useChartConfig } from '../../composables/useChartConfig';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { formatNumber, formatDuration, formatChartDate } from '../../utils/formatters';
import { exportElementAsPdf } from '../../composables/useExport';
import { useAnnotationLines } from '../../composables/useAnnotationLines';
import SkeletonLoader from '../SkeletonLoader.vue';
import BaseCard from '../ui/BaseCard.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import ActionButton from '../ui/ActionButton.vue';
import ExportDropdown, { type ExportOption } from '../ui/ExportDropdown.vue';
import ChartTableToggle from '../ui/ChartTableToggle.vue';
import DataTableView from '../ui/DataTableView.vue';

const props = defineProps<{
  project: Project;
  stats?: Stats;
}>();

const { dateRangeParams, dateRangeLabel } = useDateRange();
const { filterParams } = useFilters();
const { resolvedTheme, lineOptions, barOptions } = useChartConfig();

interface MetricData {
  trend: TrendPoint[];
  summary: TrendSummary | null;
}

const metrics = ref<Record<string, MetricData>>({
  pageviews: { trend: [], summary: null },
  sessions: { trend: [], summary: null },
});

const metricConfigs = [
  { key: 'pageviews', label: 'Pageviews', color: 'text-primary-text', icon: 'M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941' },
  { key: 'sessions', label: 'Sessions', color: 'text-info-text', icon: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z' },
] as const;

const annotationsBarRef = ref<InstanceType<typeof AnnotationsBar> | null>(null);
const annotations = computed(() => annotationsBarRef.value?.annotations ?? []);

const showAnnotations = ref<Record<string, boolean>>({ pageviews: true, sessions: true, visitors: true });

function changeClass(pct: number | null): string {
  if (pct === null) return 'text-text-faint';
  return pct >= 0 ? 'text-success-text' : 'text-error-text';
}

function changeArrow(pct: number | null): string {
  if (pct === null) return '';
  return pct >= 0 ? '\u2191' : '\u2193';
}

const { loading, error, refresh } = useAsyncData(
  async () => {
    const params = dateRangeParams.value;
    const keys = ['pageviews', 'sessions'] as const;
    const results = await Promise.all(
      keys.map(m => fetchTrends(props.project.id, m, 'day', params.startDate, params.endDate, filterParams.value))
    );
    keys.forEach((key, i) => {
      metrics.value[key] = { trend: results[i]!.trend, summary: results[i]!.summary };
    });
  },
  [() => props.project.id, dateRangeParams, filterParams],
);

const tabContent = ref<HTMLElement | null>(null);
const trendChartRefs = ref<Record<string, any>>({});
const visitorTrendChartRef = ref<InstanceType<typeof Line> | null>(null);
const frequencyChartRef = ref<InstanceType<typeof Bar> | null>(null);
const visitorTrendShowTable = ref(false);
const frequencyShowTable = ref(false);

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'pdf', label: 'Export PDF', activeLabel: 'Exporting...', handler: () => { if (tabContent.value) return exportElementAsPdf(tabContent.value, 'analytics.pdf'); } },
]);

// --- Visitor Insights ---
const { data: visitorStats, loading: visitorLoading } = useAsyncData<VisitorStats | null>(
  () => fetchVisitorStats(props.project.id, dateRangeParams.value, filterParams.value).catch(() => null),
  [() => props.project.id, dateRangeParams, filterParams],
  { initialValue: null },
);

const visitorChartDates = computed(() =>
  visitorStats.value?.trend?.map(d => formatChartDate(d.date)) ?? []
);
const visitorAnnotationLines = useAnnotationLines(
  computed(() => showAnnotations.value['visitors'] ? annotations.value : []),
  visitorChartDates,
);

const visitorTrendChartData = computed(() => {
  if (!visitorStats.value?.trend?.length) return null;
  return {
    labels: visitorStats.value.trend.map(d => formatChartDate(d.date)),
    datasets: [
      {
        label: 'New Visitors',
        borderColor: getChartColors().green,
        backgroundColor: withAlpha(getChartColors().green, 0.12),
        data: visitorStats.value.trend.map(d => d.newVisitors),
        tension: 0.4,
        fill: true,
      },
      {
        label: 'Returning Visitors',
        borderColor: getChartColors().violet,
        backgroundColor: withAlpha(getChartColors().violet, 0.12),
        data: visitorStats.value.trend.map(d => d.returningVisitors),
        tension: 0.4,
        fill: true,
      },
    ],
  };
});

const visitorTrendChartOptions = computed(() => {
  const base = lineOptions({
    showLegend: true,
    yLabel: 'Visitors',
    xLabel: 'Date',
    kSuffixY: false,
  });
  return {
    ...base,
    plugins: {
      ...base.plugins,
      legend: { display: true, labels: { color: base.scales.x.ticks.color, usePointStyle: true, pointStyle: 'circle', padding: 12 } },
      ...(Object.keys(visitorAnnotationLines.value).length > 0 && {
        annotation: { annotations: visitorAnnotationLines.value }
      }),
    },
  };
});

const frequencyChartData = computed(() => {
  if (!visitorStats.value?.frequencyDistribution?.length) return null;
  return {
    labels: visitorStats.value.frequencyDistribution.map(d => d.visits),
    datasets: [
      {
        label: 'Visitors',
        backgroundColor: getChartColors().green,
        data: visitorStats.value.frequencyDistribution.map(d => d.count),
      },
    ],
  };
});

const frequencyChartOptions = computed(() => barOptions({
  yLabel: 'Visitors',
  xLabel: 'Visit Count',
  kSuffixY: false,
}));

const visitorTrendTableColumns = [
  { key: 'date', label: 'Date' },
  { key: 'newVisitors', label: 'New', align: 'right' as const },
  { key: 'returning', label: 'Returning', align: 'right' as const },
];

const visitorTrendTableRows = computed(() =>
  visitorStats.value?.trend?.map(d => ({
    date: formatChartDate(d.date),
    newVisitors: d.newVisitors.toLocaleString(),
    returning: d.returningVisitors.toLocaleString(),
  })) ?? []
);

const frequencyTableColumns = [
  { key: 'visits', label: 'Visit Count' },
  { key: 'count', label: 'Visitors', align: 'right' as const },
];

const frequencyTableRows = computed(() =>
  visitorStats.value?.frequencyDistribution?.map(d => ({
    visits: String(d.visits),
    count: d.count.toLocaleString(),
  })) ?? []
);

const hasAnyData = () => metricConfigs.some(m => (metrics.value[m.key]?.trend.length ?? 0) > 0);
</script>

<template>
  <div ref="tabContent" tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <!-- Tab actions teleported to filter bar -->
    <Teleport to="#tab-actions" defer>
      <ExportDropdown :options="exportOptions" />
    </Teleport>

    <!-- Loading -->
    <div v-if="loading" class="space-y-3">
      <div class="grid grid-cols-2 gap-2 sm:gap-3">
        <SkeletonLoader type="card" :count="2" />
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <SkeletonLoader type="chart" />
        <SkeletonLoader type="chart" />
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <template v-else-if="hasAnyData()">
      <!-- Summary Cards Row -->
      <div class="grid grid-cols-2 gap-2 sm:gap-3 ">
        <div v-for="m in metricConfigs" :key="m.key" class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default">
          <div class="flex items-center gap-1.5 mb-1">
            <svg class="w-3.5 h-3.5 flex-shrink-0" :class="m.color" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <path :d="m.icon" />
            </svg>
            <div class="text-label truncate">{{ m.label }}</div>
          </div>
          <div class="text-xl sm:text-2xl font-extrabold text-text-primary">
            {{ formatNumber(metrics[m.key]?.summary?.total) }}
          </div>
          <div class="flex items-center gap-1.5 mt-0.5">
            <span class="text-2xs sm:text-xs" :class="changeClass(metrics[m.key]?.summary?.change_percent ?? null)">
              <template v-if="metrics[m.key]?.summary?.change_percent !== null && metrics[m.key]?.summary?.change_percent !== undefined">
                {{ changeArrow(metrics[m.key]!.summary!.change_percent) }} {{ Math.abs(metrics[m.key]!.summary!.change_percent!) }}%
              </template>
              <template v-else>-</template>
            </span>
            <span class="text-2xs text-text-faint">vs prior</span>
          </div>
        </div>
      </div>

      <!-- Trend Charts -->
      <div class="grid-2col">
        <div v-for="m in metricConfigs" :key="m.key"
             class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default">
          <div class="flex items-center justify-between mb-2">
            <div class="flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 flex-shrink-0" :class="m.color" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path :d="m.icon" />
              </svg>
              <span class="text-label">{{ m.label }} ({{ dateRangeLabel }})</span>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <ChartTableToggle v-if="metrics[m.key]?.trend.length" :show-table="!!trendChartRefs[m.key]?.showTable" @toggle="trendChartRefs[m.key].showTable = !trendChartRefs[m.key].showTable" />
              <ChartExportButton v-if="trendChartRefs[m.key]?.chartRef" :chart-ref="trendChartRefs[m.key]?.chartRef" :filename="m.key + '-trend'" />
              <button
                v-if="annotations.length > 0"
                @click="showAnnotations[m.key] = !showAnnotations[m.key]"
                class="p-1 rounded transition-colors"
                :class="showAnnotations[m.key] ? 'text-note-text' : 'text-text-faint hover:text-text-muted'"
                :title="showAnnotations[m.key] ? 'Hide annotations' : 'Show annotations'"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                  <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
              <span class="text-text-faint">Avg:</span>
              <span class="font-semibold text-text-secondary">{{ formatNumber(metrics[m.key]?.summary?.average) }}</span>
            </div>
          </div>
          <div class="h-[160px] sm:h-[200px]">
            <TrendChart
              v-if="metrics[m.key]?.trend.length"
              :ref="(el: ComponentPublicInstance | Element | null) => { if (el) trendChartRefs[m.key] = el }"
              :data="metrics[m.key]!.trend"
              :annotations="showAnnotations[m.key] ? annotations : []"
              :label="m.label"
            />
            <div v-else class="flex items-center justify-center h-full text-text-faint text-xs">
              No data for this period
            </div>
          </div>
        </div>
      </div>

      <!-- Visitor Insights: Loading -->
      <BaseCard v-if="visitorLoading && !visitorStats">
        <SkeletonLoader type="card" :count="4" />
      </BaseCard>

      <!-- Visitor Insights: No Data -->
      <BaseCard v-else-if="!visitorStats">
        <EmptyState icon="chart" title="No visitor data" message="No visitor data available for this period." />
      </BaseCard>

      <template v-else>
        <!-- Visitor Stat Cards -->
        <BaseCard title="Visitor Overview" description="Estimated">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <StatCard label="Total Visitors" :value="formatNumber(visitorStats.summary.totalVisitors)" />
            <StatCard label="New Visitors" :value="formatNumber(visitorStats.summary.newVisitors)" />
            <StatCard label="Returning Visitors" :value="formatNumber(visitorStats.summary.returningVisitors)" />
            <StatCard label="Return Rate (%)" :value="visitorStats.summary.returnRate.toFixed(1) + '%'" />
          </div>
        </BaseCard>

        <!-- Visitor Trend Chart -->
        <BaseCard v-if="visitorTrendChartData" title="New vs Returning Over Time">
          <template #header-action>
            <div class="flex items-center gap-2">
              <ChartTableToggle :show-table="visitorTrendShowTable" @toggle="visitorTrendShowTable = !visitorTrendShowTable" />
              <ChartExportButton v-if="visitorTrendChartRef" :chart-ref="visitorTrendChartRef" filename="new-vs-returning-trend" />
              <button
                v-if="annotations.length > 0"
                @click="showAnnotations['visitors'] = !showAnnotations['visitors']"
                class="p-1 rounded transition-colors"
                :class="showAnnotations['visitors'] ? 'text-note-text' : 'text-text-faint hover:text-text-muted'"
                :title="showAnnotations['visitors'] ? 'Hide annotations' : 'Show annotations'"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                  <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
            </div>
          </template>
          <div class="h-[240px] sm:h-[280px]">
            <div class="h-full overflow-hidden">
              <Line v-if="!visitorTrendShowTable" ref="visitorTrendChartRef" :key="resolvedTheme" :data="visitorTrendChartData" :options="visitorTrendChartOptions" aria-label="New vs returning visitors trend chart" />
              <DataTableView v-else :columns="visitorTrendTableColumns" :rows="visitorTrendTableRows" />
            </div>
          </div>
        </BaseCard>

        <!-- Visit Frequency Distribution -->
        <BaseCard v-if="frequencyChartData" title="Visit Frequency Distribution">
          <template #header-action>
            <div class="flex items-center gap-2">
              <ChartTableToggle :show-table="frequencyShowTable" @toggle="frequencyShowTable = !frequencyShowTable" />
              <ChartExportButton v-if="frequencyChartRef" :chart-ref="frequencyChartRef" filename="visit-frequency" />
            </div>
          </template>
          <div class="h-[240px] sm:h-[280px]">
            <div class="h-full overflow-hidden">
              <Bar v-if="!frequencyShowTable" ref="frequencyChartRef" :key="resolvedTheme" :data="frequencyChartData" :options="frequencyChartOptions" aria-label="Visit frequency distribution chart" />
              <DataTableView v-else :columns="frequencyTableColumns" :rows="frequencyTableRows" />
            </div>
          </div>
        </BaseCard>

        <!-- Behavior Comparison -->
        <BaseCard v-if="visitorStats.behaviorComparison" title="Behavior Comparison">
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <thead class="bg-surface-alt/50">
                  <tr class="border-b border-border-default">
                    <th class="text-label text-left py-2 px-3">Metric</th>
                    <th class="text-label text-right py-2 px-3">New</th>
                    <th class="text-label text-right py-2 px-3">Returning</th>
                  </tr>
                </thead>
                <tbody>
                  <tr class="border-t border-border-default">
                    <td class="py-2 px-3 text-text-secondary">Avg Session Duration</td>
                    <td class="py-2 px-3 text-right text-text-primary font-medium">{{ formatDuration(String(visitorStats.behaviorComparison.new.avgSessionDuration)) }}</td>
                    <td class="py-2 px-3 text-right text-text-primary font-medium">{{ formatDuration(String(visitorStats.behaviorComparison.returning.avgSessionDuration)) }}</td>
                  </tr>
                  <tr class="border-t border-border-default">
                    <td class="py-2 px-3 text-text-secondary">Pages / Session</td>
                    <td class="py-2 px-3 text-right text-text-primary font-medium">{{ visitorStats.behaviorComparison.new.avgPagesPerSession.toFixed(1) }}</td>
                    <td class="py-2 px-3 text-right text-text-primary font-medium">{{ visitorStats.behaviorComparison.returning.avgPagesPerSession.toFixed(1) }}</td>
                  </tr>
                  <tr>
                    <td class="py-2 px-3 text-text-secondary">Bounce Rate</td>
                    <td class="py-2 px-3 text-right text-text-primary font-medium">{{ visitorStats.behaviorComparison.new.bounceRate.toFixed(1) }}%</td>
                    <td class="py-2 px-3 text-right text-text-primary font-medium">{{ visitorStats.behaviorComparison.returning.bounceRate.toFixed(1) }}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
        </BaseCard>
      </template>

      <AnnotationsBar ref="annotationsBarRef" :project-id="project.id" />
    </template>

    <!-- Empty state -->
    <EmptyState
      v-else
      icon="chart"
      title="No trend data available"
      message="Try a different date range to see analytics trends."
    />
  </div>
</template>
