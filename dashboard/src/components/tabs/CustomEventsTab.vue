<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import { useAsyncData } from '../../composables/useAsyncData';
import { usePagination } from '../../composables/usePagination';
import {
  fetchCustomEvents, fetchCustomEventTrend, fetchEventDefinitions,
  exportCustomEventsCsv,
  type CustomEventsData, type CustomEventAttribute, type EventDefinition,
  type Pagination
} from '../../api';
import type { Project } from '../../api';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { formatNumber } from '../../utils/formatters';
import TrendChart from '../TrendChart.vue';
import AnnotationsBar from '../AnnotationsBar.vue';
import ChartExportButton from '../ChartExportButton.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import ChartCard from '../ui/ChartCard.vue';
import SkeletonLoader from '../SkeletonLoader.vue';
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

const { dateRangeParams, dateRangeLabel } = useDateRange();
const { filterParams } = useFilters();

const data = ref<CustomEventsData | null>(null);
const definitions = ref<EventDefinition[]>([]);

const selectedEvent = ref<string | null>(null);
const searchQuery = ref('');

// Chart export and annotations
const trendChartRef = ref<InstanceType<typeof TrendChart> | null>(null);
const annotationsBarRef = ref<InstanceType<typeof AnnotationsBar> | null>(null);
const annotations = computed(() => annotationsBarRef.value?.annotations ?? []);
const showEventAnnotations = ref(true);

// Trend data for selected event
const trendData = ref<Array<{ date: string; count: string }>>([]);

const { loading, error, refresh } = useAsyncData(
    async () => {
        const [eventsResult, defsResult] = await Promise.all([
            fetchCustomEvents(props.project.id, dateRangeParams.value, filterParams.value),
            fetchEventDefinitions(props.project.id).catch(() => [] as EventDefinition[]),
        ]);
        data.value = eventsResult;
        definitions.value = defsResult;
        // Auto-select first event if none selected
        if (!selectedEvent.value && eventsResult.events.length > 0) {
            selectedEvent.value = eventsResult.events[0]!.event_name;
        }
    },
    [() => props.project.id, dateRangeParams, filterParams],
);

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { loading: trendLoading, refresh: _loadTrend } = useAsyncData(
    async () => {
        if (!selectedEvent.value) return;
        try {
            const result = await fetchCustomEventTrend(
                props.project.id, selectedEvent.value, 'day', dateRangeParams.value
            );
            trendData.value = result.map(r => ({ date: r.bucket, count: r.count }));
        } catch {
            trendData.value = [];
        }
    },
    [selectedEvent, () => props.project.id, dateRangeParams, filterParams],
);


// Summary computations
const totalEvents = computed(() => {
    if (!data.value) return 0;
    return data.value.events.reduce((sum, e) => sum + Number.parseInt(e.count, 10), 0);
});

const uniqueTypes = computed(() => data.value?.events.length ?? 0);

const mostFrequent = computed(() => {
    if (!data.value || data.value.events.length === 0) return null;
    const top = data.value.events[0]!;
    return { name: top.event_name, count: top.count };
});

// Filtered events based on search
const filteredEvents = computed(() => {
    if (!data.value) return [];
    if (!searchQuery.value) return data.value.events;
    const q = searchQuery.value.toLowerCase();
    return data.value.events.filter(e => e.event_name.toLowerCase().includes(q));
});

// Pagination for event types list
const eventTypesPager = usePagination(10);

const paginatedEvents = computed(() => {
  const start = eventTypesPager.offset.value;
  return filteredEvents.value.slice(start, start + eventTypesPager.limit.value);
});

const eventTypesPagination = computed((): Pagination | null => {
  const total = filteredEvents.value.length;
  eventTypesPager.setTotal(total);
  if (eventTypesPager.totalPages.value <= 1) return null;
  return {
    page: eventTypesPager.page.value,
    limit: eventTypesPager.limit.value,
    total,
    totalPages: eventTypesPager.totalPages.value,
    hasNext: eventTypesPager.page.value < eventTypesPager.totalPages.value,
    hasPrev: eventTypesPager.page.value > 1,
  };
});

// Max count for sparkline bars
const maxCount = computed(() => {
    if (!data.value || data.value.events.length === 0) return 1;
    return Math.max(1, Number.parseInt(data.value.events[0]!.count, 10));
});

// Selected event details
const selectedEventDef = computed(() => {
    if (!selectedEvent.value) return null;
    return definitions.value.find(d => d.name === selectedEvent.value) ?? null;
});

const selectedEventCount = computed(() => {
    if (!selectedEvent.value || !data.value) return '0';
    const ev = data.value.events.find(e => e.event_name === selectedEvent.value);
    return ev?.count ?? '0';
});

const selectedEventAttributes = computed((): CustomEventAttribute[] => {
    if (!selectedEvent.value || !data.value?.attributes) return [];
    return data.value.attributes[selectedEvent.value] ?? [];
});

function selectEvent(name: string) {
    selectedEvent.value = name;
}

function sparkWidth(count: string): string {
    const n = Number.parseInt(count, 10);
    return Math.max(5, (n / maxCount.value) * 100) + '%';
}

function attrBarWidth(values: Array<{ count: string }>, count: string): string {
    const max = Math.max(1, Number.parseInt(values[0]?.count ?? '1', 10));
    return Math.max(5, (Number.parseInt(count, 10) / max) * 100) + '%';
}

watch([searchQuery, () => data.value], () => { eventTypesPager.reset(); });

const exportOptions = computed<ExportOption[]>(() => [
  { key: 'csv', label: 'Export CSV', activeLabel: 'Exporting...', handler: () => exportCustomEventsCsv(props.project.id, dateRangeParams.value, filterParams.value) },
]);
</script>

<template>
  <div tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <Teleport to="#tab-actions" defer>
      <ExportDropdown :options="exportOptions" />
    </Teleport>
    <!-- Loading state -->
    <div v-if="loading" class="flex flex-col gap-3">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SkeletonLoader type="card" :count="3" />
      </div>
      <SkeletonLoader type="chart" />
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <SkeletonLoader type="sidebar-list" />
        <SkeletonLoader type="sidebar-list" />
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-text-muted text-lg mb-1">Something went wrong</div>
      <div class="text-text-faint text-sm">{{ error }}</div>
      <ActionButton variant="primary" size="md" class="mt-4" @click="refresh"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>Try Again</ActionButton>
    </div>

    <!-- Empty state -->
    <div v-else-if="!data || data.events.length === 0" class="flex flex-col items-center justify-center py-16 text-center bg-surface-card/50 rounded-lg border border-dashed border-border-default">
      <EmptyState title="No custom events tracked yet" message="Use the tracker SDK to send custom events from your site." icon="inbox" />
      <div class="bg-surface-alt rounded-lg p-4 text-left max-w-lg w-full mt-4">
        <div class="text-xs text-text-faint mb-2">Example usage:</div>
        <code class="text-sm text-primary-text block">tracker.track('signup_click', {</code>
        <code class="text-sm text-primary-text block pl-4">plan: 'pro',</code>
        <code class="text-sm text-primary-text block pl-4">source: 'pricing_page'</code>
        <code class="text-sm text-primary-text block">});</code>
      </div>
    </div>

    <template v-else>
      <!-- Summary Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-responsive">
        <StatCard label="Total Custom Events" :value="formatNumber(totalEvents)" />
        <StatCard label="Unique Event Types" :value="uniqueTypes" />
        <StatCard label="Most Frequent" :value="mostFrequent ? formatNumber(mostFrequent.count) : '-'" :color="mostFrequent ? 'text-success-text' : 'text-text-faint'" :subtitle="mostFrequent?.name" />
      </div>

      <!-- Trend Chart -->
      <ChartCard :title="'Event Trend (' + dateRangeLabel + ')' + (selectedEvent ? ' - ' + selectedEvent : '')" class="h-[240px] sm:h-[280px]">
        <template #actions>
          <ChartTableToggle v-if="trendData.length > 0" :show-table="!!trendChartRef?.showTable" @toggle="trendChartRef!.showTable = !trendChartRef!.showTable" />
          <ChartExportButton v-if="trendData.length > 0" :chart-ref="trendChartRef?.chartRef" filename="custom-event-trend" />
          <IconButton
            v-if="annotations.length > 0"
            :label="showEventAnnotations ? 'Hide annotations' : 'Show annotations'"
            :tooltip="showEventAnnotations ? 'Hide annotations' : 'Show annotations'"
            :class="showEventAnnotations ? 'text-note-text hover:text-note-text' : ''"
            @click="showEventAnnotations = !showEventAnnotations"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </IconButton>
          <div v-if="trendLoading" class="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        </template>
        <TrendChart ref="trendChartRef" v-if="trendData.length > 0" :data="trendData" :annotations="showEventAnnotations ? annotations : []" />
        <div v-else class="flex items-center justify-center h-full text-text-faint text-xs">
          {{ trendLoading ? 'Loading trend...' : 'Select an event to view its trend' }}
        </div>
      </ChartCard>

      <!-- Event Explorer: Two-column layout -->
      <div class="grid-2col items-stretch">
        <!-- Left: Event Type List -->
        <BaseCard title="Event Types" no-padding class="flex flex-col">
          <div class="p-3 border-b border-border-default flex-shrink-0">
            <FormField id="customevents-search" v-model="searchQuery" placeholder="Search events..." />
          </div>
          <div>
            <button
              v-for="event in paginatedEvents"
              :key="event.event_name"
              @click="selectEvent(event.event_name)"
              :class="[
                'w-full flex items-center justify-between p-3 text-left transition-colors border-b border-border-default last:border-0',
                selectedEvent === event.event_name ? 'bg-accent-bg border-l-2 border-l-primary' : 'hover:bg-surface-hover'
              ]"
            >
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-2 h-2 rounded-full bg-primary flex-shrink-0"></div>
                <span class="text-sm font-medium text-text-primary truncate">{{ event.event_name }}</span>
              </div>
              <div class="flex items-center gap-3 flex-shrink-0">
                <span class="text-sm font-bold text-text-secondary">{{ formatNumber(event.count) }}</span>
                <div class="w-16 h-3 bg-surface-raised rounded-full overflow-hidden hidden sm:block">
                  <div class="h-full bg-primary/60 rounded-full" :style="{ width: sparkWidth(event.count) }"></div>
                </div>
              </div>
            </button>
            <div v-if="filteredEvents.length === 0" class="text-text-faint text-xs text-center py-6">
              {{ searchQuery ? 'No events matching "' + searchQuery + '"' : 'No events' }}
            </div>
          </div>
          <div v-if="eventTypesPagination" class="p-2 border-t border-border-default">
            <PaginationBar :pagination="eventTypesPagination" @change="eventTypesPager.goToPage($event)" />
          </div>
        </BaseCard>

        <!-- Right: Selected Event Detail -->
        <BaseCard no-padding class="flex flex-col">
          <template v-if="selectedEvent">
            <div class="p-3 border-b border-border-default flex-shrink-0">
              <div class="flex items-center justify-between">
                <div>
                  <h3 class="text-sm font-bold text-text-primary">{{ selectedEvent }}</h3>
                  <div v-if="selectedEventDef?.category" class="text-xs text-primary-text mt-0.5">{{ selectedEventDef.category }}</div>
                  <div v-if="selectedEventDef?.description" class="text-xs text-text-faint mt-0.5">{{ selectedEventDef.description }}</div>
                </div>
                <div class="text-2xl font-extrabold text-primary-text">{{ formatNumber(selectedEventCount) }}</div>
              </div>
            </div>
            <div tabindex="0" class="overflow-y-auto flex-1 custom-scrollbar p-3">
              <div v-if="selectedEventAttributes.length > 0" class="space-y-4">
                <div v-for="attr in selectedEventAttributes" :key="attr.key">
                  <div class="text-label mb-2">{{ attr.key }}</div>
                  <div class="space-y-1.5">
                    <div v-for="val in attr.values" :key="val.value" class="flex items-center gap-2">
                      <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between mb-0.5">
                          <span class="text-xs text-text-secondary truncate">{{ val.value }}</span>
                          <span class="text-xs text-text-faint flex-shrink-0 ml-2">{{ val.count }}</span>
                        </div>
                        <ProgressBar :percentage="parseFloat(attrBarWidth(attr.values, val.count))" color="bg-primary/40" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div v-else class="text-xs text-text-faint text-center py-6">No attributes recorded for this event</div>
            </div>
          </template>
          <div v-else class="flex flex-col items-center justify-center h-full py-12 text-center">
            <svg class="w-8 h-8 mb-2 opacity-15 text-text-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg>
            <div class="text-text-faint text-sm">Select an event from the list to view details</div>
          </div>
        </BaseCard>
      </div>

      <AnnotationsBar ref="annotationsBarRef" :project-id="project.id" />
    </template>
  </div>
</template>
