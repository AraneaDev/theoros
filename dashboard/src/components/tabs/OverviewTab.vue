<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { Stats, TrackerEvent, ComparisonMetric } from '../../api';
import type { Project } from '../../api';
import { useDateRange } from '../../composables/useDateRange';
import { exportElementAsPdf } from '../../composables/useExport';
import BarChart from '../BarChart.vue';
import TrendChart from '../TrendChart.vue';
import HourlyChart from '../HourlyChart.vue';
import RecentEvents from '../RecentEvents.vue';
import DeviceChart from '../DeviceChart.vue';
import DayOfWeekChart from '../DayOfWeekChart.vue';
import AnnotationsBar from '../AnnotationsBar.vue';
import ChartExportButton from '../ChartExportButton.vue';
import GoalsPanel from '../GoalsPanel.vue';
import BaseCard from '../ui/BaseCard.vue';
import ChartCard from '../ui/ChartCard.vue';
import ListCard from '../ui/ListCard.vue';
import ProgressBar from '../ui/ProgressBar.vue';
import StatCard from '../ui/StatCard.vue';
import EmptyState from '../ui/EmptyState.vue';
import ExportDropdown, { type ExportOption } from '../ui/ExportDropdown.vue';
import ChartTableToggle from '../ui/ChartTableToggle.vue';
import { formatNumber, formatUrl, formatDuration, formatLoadTime, formatReferrer, bounceRateColorClass, scrollDepthColorClass, loadTimeColorClass } from '../../utils/formatters';


const props = defineProps<{
  project?: Project;
  stats?: Stats;
  statsLoading?: boolean;
  liveEvents?: TrackerEvent[];
  isRealtime?: boolean;
}>();

const router = useRouter();
const { dateRangeLabel } = useDateRange();

const annotationsBarRef = ref<InstanceType<typeof AnnotationsBar> | null>(null);
const annotations = computed(() => annotationsBarRef.value?.annotations ?? []);


// Chart and export refs
const tabContent = ref<HTMLElement | null>(null);
const trendChartRef = ref<InstanceType<typeof TrendChart> | null>(null);
const barChartRef = ref<InstanceType<typeof BarChart> | null>(null);
const hourlyChartRef = ref<InstanceType<typeof HourlyChart> | null>(null);
const dayOfWeekChartRef = ref<InstanceType<typeof DayOfWeekChart> | null>(null);
const deviceChartRef = ref<InstanceType<typeof DeviceChart> | null>(null);

// Merge live events with stats.recent for display, prioritizing live events
const recentEvents = computed(() => {
    if (props.liveEvents && props.liveEvents.length > 0) {
        return props.liveEvents;
    }
    return props.stats?.recent || [];
});

function cardTip(description: string, value: string | number | undefined): string {
    if (value === undefined || value === null) return description;
    const num = typeof value === 'string' ? Number.parseInt(value, 10) : value;
    if (num > 999) return `${description}\nExact: ${num.toLocaleString()}`;
    return description;
}

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'pdf', label: 'Export PDF', activeLabel: 'Exporting...', handler: () => { if (tabContent.value) return exportElementAsPdf(tabContent.value, 'overview.pdf'); } },
]);

const bounceRateColor = computed(() => bounceRateColorClass(Number.parseFloat(props.stats?.bounceRate || '0')));
const scrollDepthColor = computed(() => scrollDepthColorClass(Number.parseFloat(props.stats?.avgScrollDepth || '0')));
const loadTimeColor = computed(() => loadTimeColorClass(Number.parseFloat(props.stats?.avgLoadTime || '0')));

// Country code helpers
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function countryFlag(code: string): string {
  try {
    return String.fromCodePoint(...[...code.toUpperCase()].map(c => 0x1F1E6 - 65 + c.charCodeAt(0)));
  } catch {
    return code;
  }
}

function countryName(code: string): string {
  try {
    return regionNames.of(code.toUpperCase()) || code;
  } catch {
    return code;
  }
}

const hasVisitorData = computed(() => {
    if (!props.stats?.uniqueVisitors) return false;
    const visitors = typeof props.stats.uniqueVisitors === 'string' ? Number.parseInt(props.stats.uniqueVisitors, 10) : (props.stats.uniqueVisitors ?? 0);
    return visitors > 0;
});

const hasNoData = computed(() => {
    if (!props.stats) return !props.statsLoading;
    const total = typeof props.stats.total === 'string' ? Number.parseInt(props.stats.total, 10) : (props.stats.total ?? 0);
    return total === 0;
});

const DISMISSED_KEY_PREFIX = 'usage-tracker-empty-dismissed:';
const emptyDismissed = ref(false);

// Check localStorage on mount / project change
const checkDismissed = () => {
    const pid = props.project?.id;
    if (pid) emptyDismissed.value = localStorage.getItem(DISMISSED_KEY_PREFIX + pid) === '1';
};
checkDismissed();

watch(() => props.project?.id, checkDismissed);

function dismissEmptyCard() {
    const pid = props.project?.id;
    if (pid) localStorage.setItem(DISMISSED_KEY_PREFIX + pid, '1');
    emptyDismissed.value = true;
}

// Comparison period helpers
const comparison = computed(() => props.stats?.comparison ?? null);

function formatChangePercent(metric: ComparisonMetric | undefined | null): string {
    if (!metric || metric.change_percent === null || metric.change_percent === undefined) return '\u2014';
    const pct = metric.change_percent;
    if (pct === 0) return '0%';
    return pct > 0 ? `+${pct}%` : `${pct}%`;
}

function changeColor(metric: ComparisonMetric | undefined | null, invertColor = false): string {
    if (!metric || metric.change_percent === null || metric.change_percent === undefined) return 'text-text-faint';
    const pct = metric.change_percent;
    if (pct === 0) return 'text-text-muted';
    const isPositive = pct > 0;
    if (invertColor) {
        return isPositive ? 'text-error-text' : 'text-success-text';
    }
    return isPositive ? 'text-success-text' : 'text-error-text';
}

function changeArrow(metric: ComparisonMetric | undefined | null): string {
    if (!metric || metric.change_percent === null || metric.change_percent === undefined) return '';
    if (metric.change_percent === 0) return '\u2012';
    return metric.change_percent > 0 ? '\u2191' : '\u2193';
}

function comparisonTooltip(metric: ComparisonMetric | undefined | null, label: string): string {
    if (!metric) return 'No prior period data';
    const days = comparison.value?.periodDays ?? 30;
    const pct = metric.change_percent;
    if (pct === null || pct === undefined) return `${label}: No prior period data`;
    const pctStr = pct === 0 ? '0%' : (pct > 0 ? `+${pct}%` : `${pct}%`);
    return `${label}: ${pctStr} vs previous ${days} days (prior: ${metric.prior})`;
}
</script>

<template>
  <div ref="tabContent" tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
      <!-- Tab actions teleported to filter bar -->
      <Teleport to="#tab-actions" defer>
        <ExportDropdown :options="exportOptions" />
      </Teleport>
      <!-- Dismissable empty state card for new projects -->
      <BaseCard v-if="hasNoData && !emptyDismissed" class="relative">
        <button @click="dismissEmptyCard" class="absolute top-3 right-3 p-1 rounded hover:bg-surface-alt transition-colors text-text-faint hover:text-text-secondary" aria-label="Dismiss">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
        <div class="flex flex-col items-center text-center py-6">
          <svg class="w-10 h-10 mb-3 opacity-20 text-text-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5"><path d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" /></svg>
          <div class="text-text-muted text-lg mb-1">No data yet</div>
          <div class="text-text-faint text-sm max-w-md">Events will appear here once your site starts sending them. Add the tracking snippet to your site, or use the setup wizard when creating a project to verify your integration.</div>
        </div>
      </BaseCard>

      <!-- Stats Cards Row -->
      <div class="grid-stats">
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default" v-tooltip="cardTip(`Total number of tracked events (${dateRangeLabel})`, stats?.total)">
          <div class="text-label">Total Events</div>
          <div class="text-metric text-text-primary mt-1">{{ formatNumber(stats?.total) }}</div>
          <div class="flex items-center gap-1 mt-1">
            <span class="text-text-muted text-2xs sm:text-xs">{{ dateRangeLabel }}</span>
            <span
              v-if="comparison"
              :class="changeColor(comparison.pageviews)"
              class="text-2xs sm:text-xs font-semibold ml-auto whitespace-nowrap"
              v-tooltip="comparisonTooltip(comparison.pageviews, 'Pageviews')"
            >{{ changeArrow(comparison.pageviews) }} {{ formatChangePercent(comparison.pageviews) }}</span>
          </div>
        </div>
        <StatCard label="Today" :value="formatNumber(stats?.todayEvents)" subtitle="Events" :tooltip="cardTip('Number of events tracked today', stats?.todayEvents)" />
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default cursor-pointer hover:border-primary/50 transition-colors" v-tooltip="hasVisitorData ? cardTip('Unique visitors (persistent, privacy-safe)', stats?.uniqueVisitors) : cardTip('Total number of unique visitor sessions', stats?.uniqueSessions)" @click="router.push({ name: 'sessions' })">
          <div class="text-label">{{ hasVisitorData ? 'Visitors' : 'Sessions' }}</div>
          <div class="text-metric text-text-primary mt-1">{{ hasVisitorData ? formatNumber(stats?.uniqueVisitors) : formatNumber(stats?.uniqueSessions) }}</div>
          <div class="flex items-center gap-1 mt-1">
            <span v-if="hasVisitorData && (parseInt(String(stats?.newVisitors || '0')) > 0 || parseInt(String(stats?.returningVisitors || '0')) > 0)" class="text-text-muted text-2xs sm:text-xs">
              <span class="text-success-text">{{ formatNumber(stats?.newVisitors) }}</span> new /
              <span class="text-info-text">{{ formatNumber(stats?.returningVisitors) }}</span> returning
            </span>
            <span v-else class="text-text-muted text-2xs sm:text-xs">Unique</span>
            <span
              v-if="comparison && hasVisitorData"
              :class="changeColor(comparison.visitors)"
              class="text-2xs sm:text-xs font-semibold ml-auto whitespace-nowrap"
              v-tooltip="comparisonTooltip(comparison.visitors, 'Visitors')"
            >{{ changeArrow(comparison.visitors) }} {{ formatChangePercent(comparison.visitors) }}</span>
            <span
              v-else-if="comparison && !hasVisitorData"
              :class="changeColor(comparison.sessions)"
              class="text-2xs sm:text-xs font-semibold ml-auto whitespace-nowrap"
              v-tooltip="comparisonTooltip(comparison.sessions, 'Sessions')"
            >{{ changeArrow(comparison.sessions) }} {{ formatChangePercent(comparison.sessions) }}</span>
          </div>
        </div>
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default cursor-pointer hover:border-primary/50 transition-colors" v-tooltip="'Percentage of sessions where the user viewed only one page'" @click="router.push({ name: 'sessions' })">
          <div class="text-label">Bounce Rate</div>
          <div class="text-metric mt-1" :class="bounceRateColor">
            {{ stats?.bounceRate ?? '-' }}%
          </div>
          <div class="flex items-center gap-1 mt-1">
            <span class="text-text-muted text-2xs sm:text-xs">Single page</span>
            <span
              v-if="comparison"
              :class="changeColor(comparison.bounceRate, true)"
              class="text-2xs sm:text-xs font-semibold ml-auto whitespace-nowrap"
              v-tooltip="comparisonTooltip(comparison.bounceRate, 'Bounce rate')"
            >{{ changeArrow(comparison.bounceRate) }} {{ formatChangePercent(comparison.bounceRate) }}</span>
          </div>
        </div>
        <StatCard label="Avg Events" :value="stats?.avgEventsPerSession ?? '-'" subtitle="Per session" tooltip="Average number of events triggered per session" />
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default" v-tooltip="'Average time users spend on your site per session'">
          <div class="text-label">Avg Duration</div>
          <div class="text-metric text-text-primary mt-1">{{ formatDuration(stats?.avgSessionDuration) }}</div>
          <div class="flex items-center gap-1 mt-1">
            <span class="text-text-muted text-2xs sm:text-xs">Per session</span>
            <span
              v-if="comparison"
              :class="changeColor(comparison.avgDuration)"
              class="text-2xs sm:text-xs font-semibold ml-auto whitespace-nowrap"
              v-tooltip="comparisonTooltip(comparison.avgDuration, 'Avg duration')"
            >{{ changeArrow(comparison.avgDuration) }} {{ formatChangePercent(comparison.avgDuration) }}</span>
          </div>
        </div>
      </div>

      <!-- Stats Cards Row 2: New Tracking Metrics -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default cursor-pointer hover:border-primary/50 transition-colors" v-tooltip="'Average percentage of page scrolled by users'" @click="router.push({ name: 'pages' })">
          <div class="text-label">Scroll Depth</div>
          <div class="text-metric mt-1" :class="scrollDepthColor">
            {{ stats?.avgScrollDepth ?? '-' }}%
          </div>
          <div class="text-text-muted text-2xs sm:text-xs mt-1">Average</div>
        </div>
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default cursor-pointer hover:border-primary/50 transition-colors" v-tooltip="'Average page load time'" @click="router.push({ name: 'performance' })">
          <div class="text-label">Load Time</div>
          <div class="text-metric mt-1" :class="loadTimeColor">
            {{ formatLoadTime(stats?.avgLoadTime) }}
          </div>
          <div class="text-text-muted text-2xs sm:text-xs mt-1">Average</div>
        </div>
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default cursor-pointer hover:border-error-text/50 transition-colors" v-tooltip="cardTip('Total client and server errors captured', stats?.errorCount)" @click="router.push({ name: 'errors' })">
          <div class="text-label">Errors</div>
          <div class="text-metric mt-1" :class="parseInt(stats?.errorCount || '0') > 0 ? 'text-error-text' : 'text-success-text'">
            {{ formatNumber(stats?.errorCount) }}
          </div>
          <div class="flex items-center gap-1 mt-1">
            <span class="text-text-muted text-2xs sm:text-xs">Total errors</span>
            <span
              v-if="comparison"
              :class="changeColor(comparison.errors, true)"
              class="text-2xs sm:text-xs font-semibold ml-auto whitespace-nowrap"
              v-tooltip="comparisonTooltip(comparison.errors, 'Errors')"
            >{{ changeArrow(comparison.errors) }} {{ formatChangePercent(comparison.errors) }}</span>
          </div>
        </div>
        <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default cursor-pointer hover:border-primary/50 transition-colors" v-tooltip="cardTip('Number of unique pages visited', stats?.uniquePages)" @click="router.push({ name: 'pages' })">
          <div class="text-label">Pages</div>
          <div class="text-metric text-text-primary mt-1">{{ formatNumber(stats?.uniquePages) }}</div>
          <div class="text-text-muted text-2xs sm:text-xs mt-1">Unique</div>
        </div>
      </div>

      <!-- Row 2: Activity Trend + Recent Activity (LIVE) -->
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-responsive">
          <ChartCard :title="'Activity Trend (' + dateRangeLabel + ')'" class="h-[280px] sm:h-[300px]">
              <template #actions>
               <ChartTableToggle v-if="stats?.chartData" :show-table="!!trendChartRef?.showTable" @toggle="trendChartRef!.showTable = !trendChartRef!.showTable" />
               <ChartExportButton v-if="stats?.chartData" :chart-ref="trendChartRef?.chartRef" filename="activity-trend" />
              </template>
              <TrendChart ref="trendChartRef" v-if="stats?.chartData" :data="stats.chartData" :annotations="annotations" />
          </ChartCard>
          <BaseCard title="Recent Activity" no-padding class="h-[280px] sm:h-[300px]">
              <template #header-action>
                  <span v-if="isRealtime" class="flex items-center gap-1.5 px-2 py-0.5 bg-success-bg text-success-text text-2xs font-medium rounded-full border border-success-border">
                      <span class="w-1.5 h-1.5 bg-success-indicator rounded-full animate-pulse"></span>
                      Live
                  </span>
              </template>
              <div tabindex="0" class="overflow-y-auto overflow-x-hidden h-full custom-scrollbar">
                  <RecentEvents :events="recentEvents" :is-realtime="isRealtime" />
              </div>
          </BaseCard>
      </div>

      <!-- Goals & Conversions -->
      <BaseCard v-if="project">
        <div class="max-h-[300px] overflow-y-auto custom-scrollbar">
          <GoalsPanel :project="project" compact />
        </div>
      </BaseCard>

      <!-- Row 3: Entry Pages + Top Pages + Exit Pages + Top Referrers -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-responsive">
          <ListCard title="Entry Pages" max-height="120px">
              <div v-for="page in stats?.entryPages" :key="page.url" class="flex justify-between items-center text-sm">
                  <span class="text-text-secondary truncate mr-2 font-mono text-2xs sm:text-xs" v-tooltip="formatUrl(page.url)">{{ formatUrl(page.url) }}</span>
                  <span class="text-success-text font-bold text-2xs sm:text-xs flex-shrink-0">{{ page.entries }}</span>
              </div>
              <EmptyState v-if="!stats?.entryPages?.length" title="No data" />
          </ListCard>
          <ListCard title="Top Pages" max-height="120px">
              <div v-for="page in stats?.topPages" :key="page.url" class="flex justify-between items-center text-sm">
                  <span class="text-text-secondary truncate mr-2 font-mono text-2xs sm:text-xs" v-tooltip="formatUrl(page.url)">{{ formatUrl(page.url) }}</span>
                  <span class="text-primary-text font-bold text-2xs sm:text-xs flex-shrink-0">{{ page.views }}</span>
              </div>
              <EmptyState v-if="!stats?.topPages?.length" title="No data" />
          </ListCard>
          <ListCard title="Exit Pages" max-height="120px">
              <div v-for="page in stats?.exitPages" :key="page.url" class="flex justify-between items-center text-sm">
                  <span class="text-text-secondary truncate mr-2 font-mono text-2xs sm:text-xs" v-tooltip="formatUrl(page.url)">{{ formatUrl(page.url) }}</span>
                  <span class="text-error-text font-bold text-2xs sm:text-xs flex-shrink-0">{{ page.exits }}</span>
              </div>
              <EmptyState v-if="!stats?.exitPages?.length" title="No data" />
          </ListCard>
          <ListCard title="Top Referrers" max-height="120px" empty-text="No referrer data">
              <div v-for="referrer in stats?.topReferrers" :key="referrer.referrer" class="flex justify-between items-center text-sm">
                  <span class="text-text-secondary truncate mr-2 text-2xs sm:text-xs" v-tooltip="referrer.referrer || 'Direct'">{{ formatReferrer(referrer.referrer) }}</span>
                  <span class="text-info-text font-bold text-2xs sm:text-xs flex-shrink-0">{{ referrer.count }}</span>
              </div>
              <EmptyState v-if="!stats?.topReferrers?.length" title="No referrer data" />
          </ListCard>
      </div>

      <!-- Row 4: Top Clicked (full width) -->
      <BaseCard title="Top Clicked Elements">
          <div tabindex="0" class="overflow-y-auto max-h-[120px] custom-scrollbar">
              <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                  <div v-for="el in stats?.topClickedElements" :key="el.text" class="flex justify-between items-center bg-surface-alt/50 rounded-lg px-2 py-1.5">
                      <span class="text-primary-text truncate mr-2 text-2xs sm:text-xs">{{ el.text }}</span>
                      <span class="text-text-muted font-bold text-2xs sm:text-xs flex-shrink-0">{{ el.clicks }}</span>
                  </div>
              </div>
              <EmptyState v-if="!stats?.topClickedElements?.length" title="No click data" />
          </div>
      </BaseCard>

      <!-- Top Countries -->
      <BaseCard v-if="stats?.topCountries?.length" title="Top Countries">
          <div class="space-y-2">
              <div v-for="country in stats?.topCountries?.slice(0, 10)" :key="country.country_code" class="flex items-center gap-2 text-sm">
                  <span class="text-base leading-none flex-shrink-0">{{ countryFlag(country.country_code) }}</span>
                  <span class="text-text-secondary truncate text-2xs sm:text-xs">{{ countryName(country.country_code) }}</span>
                  <div class="flex-1 mx-2">
                    <ProgressBar :percentage="Number(country.percentage)" />
                  </div>
                  <span class="text-text-muted font-bold text-2xs sm:text-xs flex-shrink-0 tabular-nums">{{ country.sessions }}</span>
              </div>
              <EmptyState v-if="!stats?.topCountries?.length" title="No country data" />
          </div>
      </BaseCard>

      <!-- Row 4: Charts - Event Types + Peak Hours + Day of Week + Devices -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-responsive">
          <ChartCard title="Event Types" class="h-[280px] sm:h-[300px]">
              <template #actions>
                  <ChartTableToggle v-if="stats && stats.byType.length > 0" :show-table="!!barChartRef?.showTable" @toggle="barChartRef!.showTable = !barChartRef!.showTable" />
                  <ChartExportButton v-if="stats && stats.byType.length > 0" :chart-ref="barChartRef?.chartRef" filename="event-types" />
              </template>
              <BarChart ref="barChartRef" v-if="stats && stats.byType.length > 0" :data="stats.byType" />
          </ChartCard>
          <ChartCard title="Peak Hours" class="h-[280px] sm:h-[300px]">
              <template #actions>
                <ChartTableToggle v-if="stats?.hourlyActivity" :show-table="!!hourlyChartRef?.showTable" @toggle="hourlyChartRef!.showTable = !hourlyChartRef!.showTable" />
                <ChartExportButton v-if="stats?.hourlyActivity" :chart-ref="hourlyChartRef?.chartRef" filename="peak-hours" />
              </template>
              <HourlyChart ref="hourlyChartRef" v-if="stats?.hourlyActivity" :data="stats.hourlyActivity" />
          </ChartCard>
          <ChartCard title="Day of Week" class="h-[280px] sm:h-[300px]">
              <template #actions>
                <ChartTableToggle v-if="stats?.dayOfWeekActivity?.length" :show-table="!!dayOfWeekChartRef?.showTable" @toggle="dayOfWeekChartRef!.showTable = !dayOfWeekChartRef!.showTable" />
                <ChartExportButton v-if="stats?.dayOfWeekActivity?.length" :chart-ref="dayOfWeekChartRef?.chartRef" filename="day-of-week" />
              </template>
              <DayOfWeekChart ref="dayOfWeekChartRef" v-if="stats?.dayOfWeekActivity?.length" :data="stats.dayOfWeekActivity" />
              <div v-else class="flex items-center justify-center h-full text-text-faint text-xs">No data</div>
          </ChartCard>
          <ChartCard title="Devices" class="h-[280px] sm:h-[300px]">
              <template #actions>
                <ChartTableToggle v-if="stats?.deviceBreakdown?.length" :show-table="!!deviceChartRef?.showTable" @toggle="deviceChartRef!.showTable = !deviceChartRef!.showTable" />
                <ChartExportButton v-if="stats?.deviceBreakdown?.length" :chart-ref="deviceChartRef?.chartRef" filename="devices" />
              </template>
              <DeviceChart ref="deviceChartRef" v-if="stats?.deviceBreakdown?.length" :data="stats.deviceBreakdown" />
              <div v-else class="flex items-center justify-center h-full text-text-faint text-xs">No data</div>
          </ChartCard>
      </div>

      <AnnotationsBar v-if="project" ref="annotationsBarRef" :project-id="project.id" />
  </div>
</template>
