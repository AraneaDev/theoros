<script lang="ts" setup>
import { ref, computed } from 'vue';
import {
    fetchEngagement,
    fetchClickPatterns, fetchFormAbandonment, fetchFormFieldAnalysis, parseCount,
    type EngagementData,
    type ClickPatternData, type FormAbandonmentData, type FormFieldAnalysis,
} from '../../api';
import type { Project } from '../../api';
import type { ActiveSession } from '../../composables/useRealtimeStats';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { useAsyncData } from '../../composables/useAsyncData';
import { formatUrl } from '../../utils/formatters';
import SkeletonLoader from '../SkeletonLoader.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import ProgressBar from '../ui/ProgressBar.vue';
import ActionButton from '../ui/ActionButton.vue';

const props = defineProps<{
  project: Project;
  activeSessions?: Map<string, ActiveSession>;
}>();

const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const engagementData = ref<EngagementData | null>(null);
const clickPatterns = ref<ClickPatternData | null>(null);
const formAbandonment = ref<FormAbandonmentData | null>(null);
const formFieldAnalysis = ref<FormFieldAnalysis | null>(null);

const { loading, error, refresh } = useAsyncData(
    async () => {
        const [engagement, clicks, abandonment, fieldAnalysis] = await Promise.all([
            fetchEngagement(props.project.id, dateRangeParams.value, filterParams.value),
            fetchClickPatterns(props.project.id, dateRangeParams.value, filterParams.value),
            fetchFormAbandonment(props.project.id, dateRangeParams.value, filterParams.value),
            fetchFormFieldAnalysis(props.project.id, dateRangeParams.value, filterParams.value),
        ]);
        engagementData.value = engagement;
        clickPatterns.value = clicks;
        formAbandonment.value = abandonment;
        formFieldAnalysis.value = fieldAnalysis;
    },
    [() => props.project.id, dateRangeParams, filterParams],
);

// Scroll depth distribution helpers
const selectedScrollPage = ref<string | null>(null);

const scrollDistributionColors: Record<string, string> = {
    '0-25%': 'bg-error-indicator',
    '26-50%': 'bg-warning-indicator',
    '51-75%': 'bg-warning-indicator',
    '76-100%': 'bg-success-indicator',
};

function selectScrollPage(url: string) {
    selectedScrollPage.value = selectedScrollPage.value === url ? null : url;
}

// Per-page estimated distribution (using avg_depth as approximation)
const pageScrollDistribution = computed(() => {
    if (!selectedScrollPage.value || !engagementData.value?.scroll.byPage?.length) return null;
    const page = engagementData.value.scroll.byPage.find(p => p.url === selectedScrollPage.value);
    if (!page) return null;
    const avg = Number.parseInt(page.avg_depth);
    const samples = Number.parseInt(page.samples);
    // Approximate a distribution based on the average depth
    // Higher avg -> more sessions in deeper buckets
    const buckets = [
        { depth_range: '0-25%', count: Math.round(samples * Math.max(0.05, (100 - avg) / 300)) },
        { depth_range: '26-50%', count: Math.round(samples * (avg < 50 ? 0.4 : 0.2)) },
        { depth_range: '51-75%', count: Math.round(samples * (avg >= 50 && avg < 75 ? 0.4 : 0.2)) },
        { depth_range: '76-100%', count: Math.round(samples * Math.max(0.05, avg / 300)) },
    ];
    // Ensure total matches samples
    const diff = samples - buckets.reduce((s, b) => s + b.count, 0);
    if (diff > 0) buckets[Math.floor(avg / 25)]!.count += diff;
    return buckets;
});

const activeDistribution = computed(() => {
    if (pageScrollDistribution.value) return pageScrollDistribution.value;
    return engagementData.value?.scroll.distribution || [];
});

const activeDistributionTotal = computed(() => {
    return activeDistribution.value.reduce((sum, b) => sum + (typeof b.count === 'string' ? Number.parseInt(b.count) : b.count), 0);
});

const activeDistributionMax = computed(() => {
    return Math.max(1, ...activeDistribution.value.map(b => typeof b.count === 'string' ? Number.parseInt(b.count) : b.count));
});

const scrollDepthCardTip = computed(() => {
    let tip = 'Average percentage of page scrolled by users';
    const depth = engagementData.value?.scroll?.avgDepth;
    if (depth != null) {
        if (depth >= 75) tip += '\nGreat: 75%+ scrolled';
        else if (depth >= 50) tip += '\nAverage: 50-75% scrolled';
        else tip += '\nLow: under 50% scrolled';
    }
    return tip;
});

const totalRageClicks = computed(() => {
    if (!clickPatterns.value?.rageClicks?.length) return 0;
    return clickPatterns.value.rageClicks.reduce((sum, rc) => sum + parseCount(rc.rage_click_count), 0);
});

const totalDeadClicks = computed(() => {
    if (!clickPatterns.value?.deadClicks?.length) return 0;
    return clickPatterns.value.deadClicks.reduce((sum, dc) => sum + parseCount(dc.click_count), 0);
});

const totalQuickClicks = computed(() => {
    if (!clickPatterns.value?.quickClicks?.length) return 0;
    return clickPatterns.value.quickClicks.reduce((sum, qc) => sum + parseCount(qc.total_quick_clicks), 0);
});

const topRageElement = computed(() => {
    if (!clickPatterns.value?.rageClicks?.length) return null;
    const top = clickPatterns.value.rageClicks[0];
    return top ? top.element_selector : null;
});

const topDeadElement = computed(() => {
    if (!clickPatterns.value?.deadClicks?.length) return null;
    const top = clickPatterns.value.deadClicks[0];
    return top ? top.element_selector : null;
});

const topQuickPage = computed(() => {
    if (!clickPatterns.value?.quickClicks?.length) return null;
    const top = clickPatterns.value.quickClicks[0];
    return top ? formatUrl(top.url) : null;
});

const topAbandonedField = computed(() => {
    if (!formAbandonment.value?.fields?.length) return '-';
    return formAbandonment.value.fields[0]!.field_name;
});

const maxAbandonmentCount = computed(() => {
    if (!formAbandonment.value?.fields?.length) return 1;
    return Math.max(1, ...formAbandonment.value.fields.map(f => parseCount(f.abandonment_count)));
});

</script>

<template>
  <div tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <template v-if="loading">
      <!-- Metric cards skeleton: 7-column grid matching the summary cards -->
      <div class="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-responsive">
        <SkeletonLoader type="card" :count="7" />
      </div>
      <!-- Two-column list cards skeleton -->
      <div class="grid-2col">
        <SkeletonLoader type="sidebar-list" />
        <SkeletonLoader type="sidebar-list" />
      </div>
      <!-- Chart skeleton -->
      <SkeletonLoader type="chart" />
    </template>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <template v-else-if="engagementData">
      <!-- Active Users Badge -->
      <div v-if="activeSessions && activeSessions.size > 0" class="bg-success-bg border border-success-border rounded-lg p-3 flex items-center gap-3">
        <span class="flex items-center gap-2">
          <span class="w-3 h-3 bg-success-indicator rounded-full animate-pulse"></span>
          <span class="text-2xl font-extrabold text-success-text">{{ activeSessions.size }}</span>
        </span>
        <span class="text-success-text font-medium">Active Now</span>
      </div>

      <!-- Engagement Summary Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-responsive">
        <StatCard label="Avg Scroll Depth" :value="(engagementData.scroll.avgDepth ?? '-') + '%'" :color="engagementData.scroll.avgDepth && engagementData.scroll.avgDepth >= 75 ? 'text-success-text' : engagementData.scroll.avgDepth && engagementData.scroll.avgDepth >= 50 ? 'text-warning-text' : 'text-error-text'" :tooltip="scrollDepthCardTip" />
        <StatCard label="Form Starts" :value="engagementData.forms.completion?.reduce((a: number, f: { starts?: string }) => a + parseInt(f.starts || '0'), 0) || 0" color="text-info-text" tooltip="Number of times users began filling out a form" />
        <StatCard label="Form Submits" :value="engagementData.forms.completion?.reduce((a: number, f: { submits?: string }) => a + parseInt(f.submits || '0'), 0) || 0" color="text-success-text" tooltip="Number of times users successfully submitted a form" />
        <StatCard label="Rage Clicks" :value="totalRageClicks" :color="totalRageClicks > 0 ? 'text-error-text' : 'text-success-text'" tooltip="Total rage clicks detected - users clicking rapidly on the same element" :subtitle="topRageElement ? 'Top: ' + topRageElement : undefined" />
        <StatCard label="Dead Clicks" :value="totalDeadClicks" :color="totalDeadClicks > 0 ? 'text-warning-text' : 'text-success-text'" tooltip="Clicks on non-interactive elements that users expected to be clickable" :subtitle="topDeadElement ? 'Top: ' + topDeadElement : undefined" />
        <StatCard label="Quick Clicks" :value="totalQuickClicks" :color="totalQuickClicks > 0 ? 'text-caution-text' : 'text-success-text'" tooltip="Rapid clicks on different elements within 1.5s — indicates impatient navigation" :subtitle="topQuickPage ? 'Top: ' + topQuickPage : undefined" />
        <StatCard label="Top Abandoned Field" :value="topAbandonedField" tooltip="The form field where users most frequently abandon the form" auto-size />
      </div>

      <!-- Form Timing Analytics Card -->
      <BaseCard v-if="engagementData.forms.timing?.length" title="Form Timing Analytics">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div v-for="form in engagementData.forms.timing" :key="form.form_name" class="bg-surface-alt/50 rounded-lg p-3">
              <div class="text-sm font-medium text-text-secondary capitalize mb-2">{{ form.form_name }}</div>
              <div class="flex items-baseline gap-2">
                <span class="text-xl font-extrabold" :class="parseFloat(form.avg_seconds) < 30 ? 'text-success-text' : parseFloat(form.avg_seconds) < 60 ? 'text-warning-text' : 'text-caution-text'">
                  {{ form.avg_seconds }}s
                </span>
                <span class="text-xs text-text-muted">avg completion time</span>
              </div>
            </div>
          </div>
      </BaseCard>

      <!-- Form Abandonment -->
      <template v-if="formAbandonment && formAbandonment.fields?.length">
        <BaseCard title="Form Abandonment">
            <div class="space-y-2">
              <div v-for="field in formAbandonment.fields" :key="field.field_name" class="flex items-center gap-3">
                <div class="w-32 sm:w-40 flex-shrink-0">
                  <div class="text-sm text-text-secondary truncate">{{ field.field_name }}</div>
                  <div class="text-xs text-text-faint">{{ field.field_type }}</div>
                </div>
                <div class="flex-1">
                  <ProgressBar :percentage="Math.max(5, (parseCount(field.abandonment_count) / maxAbandonmentCount) * 100)" color="bg-error-border" />
                </div>
                <div class="w-12 text-right text-sm font-bold text-error-text flex-shrink-0">{{ field.abandonment_count }}</div>
              </div>
            </div>
        </BaseCard>
      </template>

      <!-- Form Field Abandonment Funnel -->
      <template v-if="formFieldAnalysis && formFieldAnalysis.fields?.length">
        <BaseCard title="Field-Level Abandonment Funnel">
            <div class="space-y-2">
              <div v-for="field in formFieldAnalysis.fields" :key="field.field_name" class="flex items-center gap-3">
                <div class="w-32 sm:w-40 flex-shrink-0">
                  <div class="text-sm text-text-secondary truncate">{{ field.field_name }}</div>
                </div>
                <div class="flex-1">
                  <ProgressBar :percentage="Math.max(5, parseFloat(field.abandonment_rate))" :color="parseFloat(field.abandonment_rate) > 60 ? 'bg-error-border' : parseFloat(field.abandonment_rate) > 30 ? 'bg-warning-border' : 'bg-success-border'" />
                </div>
                <div class="w-16 text-right text-xs text-text-muted flex-shrink-0">{{ field.interactions }} int.</div>
                <div class="w-14 text-right text-sm font-bold flex-shrink-0" :class="parseFloat(field.abandonment_rate) > 60 ? 'text-error-text' : parseFloat(field.abandonment_rate) > 30 ? 'text-warning-text' : 'text-success-text'">{{ field.abandonment_rate }}%</div>
              </div>
            </div>
        </BaseCard>
      </template>

      <div class="grid-2col">
        <!-- Scroll Depth by Page with Progress Bars -->
        <BaseCard title="Scroll Depth by Page">
          <div tabindex="0" class="space-y-3 max-h-[250px] overflow-y-auto custom-scrollbar">
            <div v-for="page in engagementData.scroll.byPage" :key="page.url">
              <div class="flex justify-between items-center mb-1">
                <span class="text-primary-text truncate mr-2 text-sm" v-tooltip="formatUrl(page.url)">{{ formatUrl(page.url) }}</span>
                <span class="font-bold text-sm flex-shrink-0" :class="parseInt(page.avg_depth) >= 75 ? 'text-success-text' : parseInt(page.avg_depth) >= 50 ? 'text-warning-text' : 'text-error-text'">{{ page.avg_depth }}%</span>
              </div>
              <ProgressBar :percentage="parseInt(page.avg_depth)" :color="parseInt(page.avg_depth) >= 75 ? 'bg-success-border' : parseInt(page.avg_depth) >= 50 ? 'bg-warning-border' : 'bg-error-border'" />
            </div>
            <div v-if="!engagementData.scroll.byPage?.length" class="text-text-faint text-xs text-center py-2">No scroll data</div>
          </div>
        </BaseCard>

        <!-- Form Completion Funnel -->
        <BaseCard title="Form Completion Funnel">
          <div tabindex="0" class="space-y-3 max-h-[250px] overflow-y-auto custom-scrollbar">
            <div v-for="form in engagementData.forms.completion" :key="form.form_name" class="bg-surface-alt/50 rounded p-3">
              <div class="flex justify-between items-center mb-2">
                <span class="text-text-secondary text-sm font-medium capitalize">{{ form.form_name }}</span>
                <span class="font-bold text-sm" :class="parseInt(form.completion_rate) >= 50 ? 'text-success-text' : parseInt(form.completion_rate) >= 25 ? 'text-warning-text' : 'text-error-text'">{{ form.completion_rate }}%</span>
              </div>
              <!-- Funnel visualization -->
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <div class="h-2 bg-info-bg-subtle rounded" style="width: 100%">
                    <div class="h-full bg-info-border rounded" style="width: 100%"></div>
                  </div>
                  <span class="text-xs text-text-muted w-20 text-right">{{ form.starts }} starts</span>
                </div>
                <div class="flex items-center gap-2">
                  <div class="h-2 bg-success-bg-subtle rounded" style="width: 100%">
                    <div class="h-full bg-success-border rounded" :style="{ width: form.completion_rate + '%' }"></div>
                  </div>
                  <span class="text-xs text-text-muted w-20 text-right">{{ form.submits }} submits</span>
                </div>
              </div>
            </div>
            <div v-if="!engagementData.forms.completion?.length" class="text-text-faint text-xs text-center py-2">No form data</div>
          </div>
        </BaseCard>
      </div>

      <!-- Click Patterns -->
      <template v-if="clickPatterns && (clickPatterns.rageClicks?.length || clickPatterns.deadClicks?.length || clickPatterns.quickClicks?.length)">
        <BaseCard title="Click Patterns">
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <!-- Rage Clicks -->
            <div>
              <h4 class="text-label text-error-text mb-2">Rage Clicks</h4>
              <div v-if="clickPatterns.rageClicks?.length" tabindex="0" class="max-h-[200px] overflow-y-auto custom-scrollbar">
                <table class="w-full text-sm">
                  <thead>
                    <tr class="bg-surface-alt/50">
                      <th class="text-label text-left py-1">Element</th>
                      <th class="text-label text-left py-1">Page</th>
                      <th class="text-label text-right py-1">Count</th>
                      <th class="text-label text-right py-1">Sessions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="rc in clickPatterns.rageClicks" :key="rc.element_selector + rc.url" class="border-t border-border-default hover:bg-surface-hover">
                      <td class="py-1.5 text-text-secondary truncate max-w-[150px] font-mono text-xs" :title="rc.element_selector">{{ rc.element_selector }}</td>
                      <td class="py-1.5 text-primary-text truncate max-w-[120px] text-xs" :title="rc.url">{{ formatUrl(rc.url) }}</td>
                      <td class="py-1.5 text-right text-error-text font-bold text-xs">{{ rc.rage_click_count }}</td>
                      <td class="py-1.5 text-right text-text-muted text-xs">{{ rc.affected_sessions }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="text-text-faint text-xs py-2">No rage clicks detected</div>
            </div>

            <!-- Dead Clicks -->
            <div>
              <h4 class="text-label text-warning-text mb-2">Dead Clicks</h4>
              <div v-if="clickPatterns.deadClicks?.length" tabindex="0" class="max-h-[200px] overflow-y-auto custom-scrollbar">
                <table class="w-full text-sm">
                  <thead>
                    <tr class="bg-surface-alt/50">
                      <th class="text-label text-left py-1">Element</th>
                      <th class="text-label text-left py-1">Page</th>
                      <th class="text-label text-right py-1">Clicks</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="dc in clickPatterns.deadClicks" :key="dc.element_selector + dc.url" class="border-t border-border-default hover:bg-surface-hover">
                      <td class="py-1.5 text-text-secondary truncate max-w-[150px] font-mono text-xs" :title="dc.element_selector">{{ dc.element_selector }}</td>
                      <td class="py-1.5 text-primary-text truncate max-w-[120px] text-xs" :title="dc.url">{{ formatUrl(dc.url) }}</td>
                      <td class="py-1.5 text-right text-warning-text font-bold text-xs">{{ dc.click_count }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="text-text-faint text-xs py-2">No dead clicks detected</div>
            </div>

            <!-- Quick Clicks -->
            <div>
              <h4 class="text-label text-caution-text mb-2">Quick Clicks</h4>
              <div v-if="clickPatterns.quickClicks?.length" tabindex="0" class="max-h-[200px] overflow-y-auto custom-scrollbar">
                <table class="w-full text-sm">
                  <thead>
                    <tr class="bg-surface-alt/50">
                      <th class="text-label text-left py-1">Page</th>
                      <th class="text-label text-right py-1">Quick Clicks</th>
                      <th class="text-label text-right py-1">Sessions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="qc in clickPatterns.quickClicks" :key="qc.url" class="border-t border-border-default hover:bg-surface-hover">
                      <td class="py-1.5 text-primary-text truncate max-w-[150px] text-xs" :title="qc.url">{{ formatUrl(qc.url) }}</td>
                      <td class="py-1.5 text-right text-caution-text font-bold text-xs">{{ qc.total_quick_clicks }}</td>
                      <td class="py-1.5 text-right text-text-muted text-xs">{{ qc.affected_sessions }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="text-text-faint text-xs py-2">No quick clicks detected</div>
            </div>
          </div>
        </BaseCard>
      </template>

      <!-- Scroll Depth Distribution -->
      <BaseCard :title="'Scroll Depth Distribution' + (selectedScrollPage ? ' - ' + formatUrl(selectedScrollPage) : '')">
        <template v-if="selectedScrollPage" #header-action>
          <ActionButton variant="ghost" size="xs" @click="selectedScrollPage = null"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg></template>Show all</ActionButton>
        </template>
          <div v-if="activeDistribution.length > 0" class="flex items-end gap-3 sm:gap-6" style="height: 160px;">
            <div v-for="bucket in activeDistribution" :key="bucket.depth_range" class="flex-1 flex flex-col items-center h-full">
              <!-- Percentage label -->
              <div class="text-xs font-bold text-text-secondary mb-1">
                {{ activeDistributionTotal > 0 ? Math.round(((typeof bucket.count === 'string' ? parseInt(bucket.count) : bucket.count) / activeDistributionTotal) * 100) : 0 }}%
              </div>
              <!-- Bar -->
              <div class="flex-1 w-full flex items-end">
                <div
                  class="w-full rounded-t transition-all duration-300"
                  :class="scrollDistributionColors[bucket.depth_range] || 'bg-primary'"
                  :style="{ height: Math.max(4, ((typeof bucket.count === 'string' ? parseInt(bucket.count) : bucket.count) / activeDistributionMax) * 100) + '%', opacity: 0.85 }"
                ></div>
              </div>
              <!-- Label -->
              <div class="text-xs text-text-muted mt-2 whitespace-nowrap font-medium">{{ bucket.depth_range }}</div>
              <div class="text-xs text-primary-text font-bold">{{ typeof bucket.count === 'string' ? bucket.count : bucket.count }} sessions</div>
            </div>
          </div>
          <div v-else class="text-text-faint text-xs text-center py-4">No scroll distribution data</div>
          <!-- Per-page drill-down hint -->
          <div v-if="engagementData.scroll.byPage?.length && !selectedScrollPage" class="mt-3 pt-3 border-t border-border-default">
            <div class="text-xs text-text-faint mb-2">Click a page to see its distribution:</div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="page in engagementData.scroll.byPage.slice(0, 8)"
                :key="page.url"
                @click="selectScrollPage(page.url)"
                class="text-xs px-2 py-1 rounded border border-border-input bg-surface-raised text-primary-text hover:bg-surface-hover transition-colors truncate max-w-[180px]"
              >{{ formatUrl(page.url) }}</button>
            </div>
          </div>
      </BaseCard>
    </template>

    <!-- Empty state -->
    <EmptyState v-else title="No engagement data yet" message="Engagement metrics will appear here once your project starts tracking user interactions." icon="chart" />
  </div>
</template>
