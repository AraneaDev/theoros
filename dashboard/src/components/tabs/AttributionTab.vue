<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import {
    fetchAttribution, fetchCampaignPerformance, fetchEngagement, fetchSourceQuality, parseCount,
    type AttributionData, type CampaignPerformanceData, type EngagementData, type SourceQualityData
} from '../../api';
import type { Project, Pagination } from '../../api';
import type { AttributionModel } from '@shared/types';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { useAsyncData } from '../../composables/useAsyncData';
import { usePagination } from '../../composables/usePagination';
import { formatReferrer } from '../../utils/formatters';
import SkeletonLoader from '../SkeletonLoader.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import DataTable from '../ui/DataTable.vue';
import type { DataTableColumn } from '../ui/DataTable.vue';
import ProgressBar from '../ui/ProgressBar.vue';
import PaginationBar from '../ui/PaginationBar.vue';
import ActionButton from '../ui/ActionButton.vue';

const sourceQualityColumns: DataTableColumn[] = [
    { key: 'source', label: 'Source' },
    { key: 'sessions', label: 'Sessions', align: 'right' },
    { key: 'avg_duration', label: 'Avg Duration', align: 'right' },
    { key: 'bounce_rate', label: 'Bounce Rate', align: 'right' },
    { key: 'pages_per_session', label: 'Pages/Session', align: 'right' },
    { key: 'quality', label: 'Quality', align: 'right' },
];

const campaignColumns: DataTableColumn[] = [
    { key: 'campaign', label: 'Campaign' },
    { key: 'source', label: 'Source' },
    { key: 'medium', label: 'Medium' },
    { key: 'sessions', label: 'Sessions', align: 'right' },
    { key: 'conversions', label: 'Conversions', align: 'right' },
    { key: 'conv_rate', label: 'Conv. Rate', align: 'right' },
];

const props = defineProps<{
  project: Project;
}>();

const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const attributionData = ref<AttributionData | null>(null);
const campaignData = ref<CampaignPerformanceData | null>(null);
const sourceQuality = ref<SourceQualityData | null>(null);
const trafficSources = ref<{ source_type: string; count: string }[]>([]);
const sortByQuality = ref(true);
const conversionEvent = ref('purchase');
const attributionModel = ref<AttributionModel>('last');

const { loading, error, refresh } = useAsyncData(
    async () => {
        const [attribution, campaigns, engagement, sq] = await Promise.all([
            fetchAttribution(props.project.id, dateRangeParams.value, filterParams.value, attributionModel.value),
            fetchCampaignPerformance(props.project.id, conversionEvent.value, dateRangeParams.value, filterParams.value).catch(() => null),
            fetchEngagement(props.project.id, dateRangeParams.value, filterParams.value).catch(() => null as EngagementData | null),
            fetchSourceQuality(props.project.id, dateRangeParams.value, filterParams.value).catch(() => null),
        ]);
        attributionData.value = attribution;
        campaignData.value = campaigns;
        sourceQuality.value = sq;
        trafficSources.value = engagement?.traffic?.sources || [];
    },
    [() => props.project.id, dateRangeParams, filterParams, conversionEvent, attributionModel],
);

const channelColors: Record<string, string> = {
    'Campaign': 'bg-admin-text',
    'Direct': 'bg-info-indicator',
    'Organic Search': 'bg-success-indicator',
    'Social': 'bg-badge-pink-border',
    'Referral': 'bg-warning-indicator',
};

const maxChannelCount = computed(() => {
    if (!attributionData.value?.channels?.length) return 1;
    return Math.max(1, ...attributionData.value.channels.map(c => parseCount(c.count)));
});

const totalSessions = computed(() => {
    if (!attributionData.value?.channels?.length) return 0;
    return attributionData.value.channels.reduce((sum, c) => sum + parseCount(c.count), 0);
});

const topChannel = computed(() => {
    if (!attributionData.value?.channels?.length) return '-';
    return attributionData.value.channels[0]!.channel;
});

const topReferrer = computed(() => {
    if (!attributionData.value?.referrerDomains?.length) return '-';
    return formatReferrer(attributionData.value.referrerDomains[0]!.domain);
});

const campaignSessions = computed(() => {
    if (!campaignData.value?.campaigns?.length) return 0;
    return campaignData.value.campaigns.reduce((sum, c) => sum + parseCount(c.sessions), 0);
});

const maxTrafficSourceCount = computed(() => {
    if (trafficSources.value.length === 0) return 1;
    return Math.max(1, ...trafficSources.value.map(s => Number.parseInt(s.count)));
});

const sortedSourceQuality = computed(() => {
    if (!sourceQuality.value?.sources?.length) return [];
    const sources = [...sourceQuality.value.sources];
    if (sortByQuality.value) {
        sources.sort((a, b) => Number.parseFloat(b.quality_score) - Number.parseFloat(a.quality_score));
    } else {
        sources.sort((a, b) => Number.parseInt(b.sessions) - Number.parseInt(a.sessions));
    }
    return sources;
});

// Pagination state for Source Quality table
const sqPager = usePagination(10);

const paginatedSourceQuality = computed(() => {
    const start = sqPager.offset.value;
    return sortedSourceQuality.value.slice(start, start + sqPager.limit.value);
});

const sqPagination = computed<Pagination | null>(() => {
    const total = sortedSourceQuality.value.length;
    sqPager.setTotal(total);
    if (sqPager.totalPages.value <= 1) return null;
    return {
        page: sqPager.page.value,
        limit: sqPager.limit.value,
        total,
        totalPages: sqPager.totalPages.value,
        hasNext: sqPager.page.value < sqPager.totalPages.value,
        hasPrev: sqPager.page.value > 1,
    };
});

// Pagination state for Campaign Performance table
const cpPager = usePagination(10);

const paginatedCampaigns = computed(() => {
    if (!campaignData.value?.campaigns?.length) return [];
    const start = cpPager.offset.value;
    return campaignData.value.campaigns.slice(start, start + cpPager.limit.value);
});

const cpPagination = computed<Pagination | null>(() => {
    const total = campaignData.value?.campaigns?.length ?? 0;
    cpPager.setTotal(total);
    if (cpPager.totalPages.value <= 1) return null;
    return {
        page: cpPager.page.value,
        limit: cpPager.limit.value,
        total,
        totalPages: cpPager.totalPages.value,
        hasNext: cpPager.page.value < cpPager.totalPages.value,
        hasPrev: cpPager.page.value > 1,
    };
});

function formatDurationSec(seconds: string): string {
    const s = Number.parseInt(seconds);
    if (Number.isNaN(s) || s <= 0) return '0s';
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
}

// Reset pagination when data changes
watch(sortedSourceQuality, () => { sqPager.reset(); });
watch(() => campaignData.value?.campaigns, () => { cpPager.reset(); });
</script>

<template>
  <div tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <Teleport to="#tab-filters" defer>
      <div class="relative filter-dropdown-container">
        <button
          @click="attributionModel = attributionModel === 'first' ? 'last' : 'first'"
          class="flex items-center gap-1.5 bg-primary-subtle border border-accent-border rounded px-2 py-1 text-xs text-primary-text transition-colors"
          v-tooltip="attributionModel === 'first'
            ? 'Credits the channel from the visitor\'s very first session'
            : 'Credits the channel from the session where the event occurred'"
        >
          Model: {{ attributionModel === 'first' ? 'First Touch' : 'Last Touch' }}
          <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>
    </Teleport>

    <!-- Loading skeleton -->
    <template v-if="loading">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
        <SkeletonLoader type="card" :count="4" />
      </div>
      <!-- Referrer grid placeholder -->
      <div class="bg-surface-card rounded-lg border border-border-default animate-pulse">
        <div class="p-3 border-b border-border-default">
          <div class="h-3 w-28 bg-surface-raised rounded"></div>
        </div>
        <div class="p-3">
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            <div v-for="i in 10" :key="i" class="h-7 bg-surface-raised rounded"></div>
          </div>
        </div>
      </div>
      <SkeletonLoader type="line" :count="4" />
      <div class="bg-surface-card rounded-lg border border-border-default">
        <div class="p-3 border-b border-border-default">
          <div class="h-3 w-32 bg-surface-raised rounded animate-pulse"></div>
        </div>
        <table class="w-full">
          <tbody>
            <SkeletonLoader type="table-row" :count="3" />
          </tbody>
        </table>
      </div>
    </template>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="md" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <template v-else-if="attributionData">
      <!-- Summary Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
        <StatCard label="Total Sessions" :value="totalSessions" tooltip="Total sessions across all channels" />
        <StatCard label="Top Channel" :value="topChannel" tooltip="The channel driving the most traffic" auto-size />
        <StatCard label="Top Referrer" :value="topReferrer" tooltip="The referrer domain driving the most traffic" auto-size />
        <StatCard label="Campaign Sessions" :value="campaignSessions" tooltip="Total sessions from UTM campaigns" />
      </div>

      <!-- Top Referrers -->
      <BaseCard title="Top Referrers">
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
          <div v-for="referrer in attributionData.referrerDomains" :key="referrer.domain" class="flex justify-between items-center bg-surface-alt/50 rounded px-2 py-1.5">
            <span class="text-primary-text truncate mr-2 text-xs" v-tooltip="referrer.domain || 'Direct'">{{ formatReferrer(referrer.domain) }}</span>
            <span class="text-text-muted font-bold text-xs flex-shrink-0">{{ referrer.count }}</span>
          </div>
        </div>
        <div v-if="!attributionData.referrerDomains?.length" class="text-text-faint text-xs text-center py-2">No referrer data</div>
      </BaseCard>

      <!-- Traffic Sources -->
      <BaseCard v-if="trafficSources.length > 0" title="Traffic Sources">
        <div tabindex="0" class="space-y-3 max-h-[250px] overflow-y-auto custom-scrollbar">
          <div v-for="source in trafficSources" :key="source.source_type">
            <div class="flex justify-between items-center mb-1">
              <span class="text-text-secondary text-sm">{{ source.source_type }}</span>
              <span class="text-primary-text font-bold text-sm">{{ source.count }}</span>
            </div>
            <ProgressBar :percentage="(parseInt(source.count) / maxTrafficSourceCount) * 100" color="bg-primary" />
          </div>
        </div>
      </BaseCard>

      <!-- Channel Grouping -->
      <template v-if="attributionData.channels?.length">
        <BaseCard title="Channel Grouping">
          <div class="space-y-3">
            <div v-for="ch in attributionData.channels" :key="ch.channel">
              <div class="flex justify-between items-center mb-1">
                <span class="text-text-secondary text-sm">{{ ch.channel }}</span>
                <span class="text-sm font-bold text-text-secondary">{{ ch.count }} <span class="text-text-faint font-normal">({{ ch.percentage }}%)</span></span>
              </div>
              <ProgressBar :percentage="(parseCount(ch.count) / maxChannelCount) * 100" :color="channelColors[ch.channel] || 'bg-primary'" />
            </div>
          </div>
        </BaseCard>

        <div class="grid-2col">
          <!-- UTM Sources -->
          <BaseCard title="UTM Sources">
            <div tabindex="0" class="max-h-[200px] overflow-y-auto custom-scrollbar">
              <table v-if="attributionData.utmSources?.length" class="w-full text-sm">
                <tbody>
                  <tr v-for="s in attributionData.utmSources" :key="s.utm_source" class="border-t border-border-default last:border-0">
                    <td class="py-1.5 text-primary-text truncate pr-3">{{ s.utm_source }}</td>
                    <td class="py-1.5 text-right text-text-secondary font-bold">{{ s.count }}</td>
                  </tr>
                </tbody>
              </table>
              <div v-else class="text-text-faint text-xs text-center py-2">No UTM source data</div>
            </div>
          </BaseCard>

          <!-- UTM Campaigns -->
          <BaseCard title="UTM Campaigns">
            <div tabindex="0" class="max-h-[200px] overflow-y-auto custom-scrollbar">
              <table v-if="attributionData.utmCampaigns?.length" class="w-full text-sm">
                <tbody>
                  <tr v-for="c in attributionData.utmCampaigns" :key="c.utm_campaign" class="border-t border-border-default last:border-0">
                    <td class="py-1.5 text-primary-text truncate pr-3">{{ c.utm_campaign }}</td>
                    <td class="py-1.5 text-right text-text-secondary font-bold">{{ c.count }}</td>
                  </tr>
                </tbody>
              </table>
              <div v-else class="text-text-faint text-xs text-center py-2">No UTM campaign data</div>
            </div>
          </BaseCard>
        </div>
      </template>

      <!-- Source Quality Ranking -->
      <BaseCard v-if="sortedSourceQuality.length > 0" title="Source Quality Ranking" no-padding>
        <template #header-action>
          <ActionButton variant="secondary" size="xs" @click="sortByQuality = !sortByQuality">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M3 12h12M3 18h6" /></svg></template>
            Sort by: {{ sortByQuality ? 'Quality' : 'Volume' }}
          </ActionButton>
        </template>
        <div tabindex="0">
          <DataTable :columns="sourceQualityColumns">
            <tbody>
              <tr v-for="src in paginatedSourceQuality" :key="src.source" class="border-t border-border-default hover:bg-surface-hover">
                <td class="p-3 text-primary-text truncate max-w-[180px]">{{ src.source }}</td>
                <td class="p-3 text-right text-text-secondary">{{ src.sessions }}</td>
                <td class="p-3 text-right text-text-secondary">{{ formatDurationSec(src.avg_duration) }}</td>
                <td class="p-3 text-right" :class="parseFloat(src.bounce_rate) > 70 ? 'text-error-text' : parseFloat(src.bounce_rate) > 40 ? 'text-warning-text' : 'text-success-text'">{{ src.bounce_rate }}%</td>
                <td class="p-3 text-right text-text-secondary">{{ src.pages_per_session }}</td>
                <td class="p-3 text-right">
                  <span class="inline-flex items-center gap-1 font-bold" :class="parseInt(src.quality_score) >= 60 ? 'text-success-text' : parseInt(src.quality_score) >= 30 ? 'text-warning-text' : 'text-error-text'">
                    {{ src.quality_score }}
                  </span>
                </td>
              </tr>
            </tbody>
          </DataTable>
        </div>
        <PaginationBar :pagination="sqPagination" @change="sqPager.goToPage($event)" />
      </BaseCard>

      <!-- Campaign Performance -->
      <BaseCard title="Campaign Performance" no-padding>
        <template #header-action>
          <div class="flex items-center gap-2">
            <label for="attribution-conversion-event" class="text-xs text-text-muted">Conversion event:</label>
            <input
              id="attribution-conversion-event"
              name="attribution-conversion-event"
              v-model="conversionEvent"
              type="text"
              class="bg-surface-alt border border-border-default rounded-lg px-2 py-1 text-sm text-text-primary placeholder-text-faint focus:outline-none focus:ring-1 focus:ring-primary w-40"
              placeholder="e.g. purchase"
            />
          </div>
        </template>
        <div>
          <template v-if="campaignData && campaignData.campaigns?.length">
            <div tabindex="0">
              <DataTable :columns="campaignColumns">
                <tbody>
                  <tr v-for="c in paginatedCampaigns" :key="c.utm_campaign + c.utm_source" class="border-t border-border-default hover:bg-surface-hover">
                    <td class="p-3 text-text-secondary truncate max-w-[150px]">{{ c.utm_campaign || '-' }}</td>
                    <td class="p-3 text-primary-text truncate max-w-[100px]">{{ c.utm_source || '-' }}</td>
                    <td class="p-3 text-text-muted text-xs">{{ c.utm_medium || '-' }}</td>
                    <td class="p-3 text-right text-text-secondary font-bold">{{ c.sessions }}</td>
                    <td class="p-3 text-right text-success-text font-bold">{{ c.conversions }}</td>
                    <td class="p-3 text-right font-bold" :class="parseFloat(c.conversion_rate) >= 5 ? 'text-success-text' : parseFloat(c.conversion_rate) >= 2 ? 'text-warning-text' : 'text-text-muted'">{{ c.conversion_rate }}%</td>
                  </tr>
                </tbody>
              </DataTable>
            </div>
            <PaginationBar :pagination="cpPagination" @change="cpPager.goToPage($event)" />
          </template>
          <div v-else class="text-text-faint text-xs text-center py-4">No campaign performance data</div>
        </div>
      </BaseCard>
    </template>

    <!-- Empty state -->
    <EmptyState v-else title="No attribution data yet" message="Attribution data will appear here once your project starts tracking traffic sources and UTM parameters." icon="search" />
  </div>
</template>
