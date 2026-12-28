<script lang="ts" setup>
import { eventTypeColor } from '../../constants/colors';
import { ref, onUnmounted } from 'vue';
import { fetchEvents, DASHBOARD_EVENT_TYPES, type BrowsedEvent, type Project, type Pagination } from '../../api';
import { formatUrl } from '../../utils/formatters';
import BaseCard from '../ui/BaseCard.vue';
import EmptyState from '../ui/EmptyState.vue';
import SkeletonLoader from '../SkeletonLoader.vue';

const props = defineProps<{
    project: Project;
}>();

// Event browser state
const events = ref<BrowsedEvent[]>([]);
const eventsPagination = ref<Pagination | null>(null);
const eventsLoading = ref(false);
const expandedEventId = ref<string | null>(null);

// Filters
const selectedEventTypes = ref<string[]>([]);
const startDate = ref<string>('');
const endDate = ref<string>('');
const perPage = ref(25);

// Available event types (from shared definition)
const eventTypes = DASHBOARD_EVENT_TYPES;

// Debounce timer
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

onUnmounted(() => {
    if (debounceTimer !== undefined) {
        clearTimeout(debounceTimer);
    }
});

async function loadEvents(page = 1) {
    if (!props.project) return;
    eventsLoading.value = true;
    try {
        const result = await fetchEvents(props.project.id, {
            eventTypes: selectedEventTypes.value.length > 0 ? selectedEventTypes.value : undefined,
            startDate: startDate.value || undefined,
            endDate: endDate.value || undefined,
            page,
            limit: perPage.value
        });
        events.value = result.data;
        eventsPagination.value = result.pagination;
    } catch {
        // Handle error
    } finally {
        eventsLoading.value = false;
    }
}

function debouncedLoadEvents() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        loadEvents(1);
    }, 300);
}

function toggleEventType(type: string) {
    const index = selectedEventTypes.value.indexOf(type);
    if (index === -1) {
        selectedEventTypes.value.push(type);
    } else {
        selectedEventTypes.value.splice(index, 1);
    }
    debouncedLoadEvents();
}

function clearFilters() {
    selectedEventTypes.value = [];
    startDate.value = '';
    endDate.value = '';
    loadEvents(1);
}

function goToPage(page: number) {
    loadEvents(page);
}

// Load events immediately
loadEvents(1);

defineExpose({ loadEvents });
</script>

<template>
    <BaseCard title="Event Browser">
            <!-- Filters -->
            <div class="flex flex-col sm:flex-row gap-4 mb-4">
                <!-- Event Type Filters -->
                <div class="flex-1">
                    <label class="block text-label mb-2">Event Types</label>
                    <div class="flex flex-wrap gap-2">
                        <button
                            v-for="type in eventTypes"
                            :key="type"
                            @click="toggleEventType(type)"
                            :class="[
                                'px-3 py-1 text-xs rounded-full transition-colors border border-border-input flex items-center gap-1',
                                selectedEventTypes.includes(type)
                                    ? 'bg-primary text-on-primary'
                                    : 'bg-surface-raised text-text-secondary hover:bg-surface-hover'
                            ]"
                        >
                            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path v-if="selectedEventTypes.includes(type)" d="M9 12l2 2 4-4" /></svg>
                            {{ type }}
                        </button>
                    </div>
                </div>
                <!-- Date Range -->
                <div class="flex gap-2 items-end">
                    <div>
                        <label for="datatab-start-date" class="block text-label mb-2">From</label>
                        <input
                            id="datatab-start-date"
                            name="datatab-start-date"
                            v-model="startDate"
                            type="date"
                            @change="debouncedLoadEvents"
                            class="px-3 py-1.5 bg-surface-alt border border-border-input rounded-lg text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </div>
                    <div>
                        <label for="datatab-end-date" class="block text-label mb-2">To</label>
                        <input
                            id="datatab-end-date"
                            name="datatab-end-date"
                            v-model="endDate"
                            type="date"
                            @change="debouncedLoadEvents"
                            class="px-3 py-1.5 bg-surface-alt border border-border-input rounded-lg text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </div>
                    <button
                        v-if="selectedEventTypes.length > 0 || startDate || endDate"
                        @click="clearFilters"
                        class="text-xs px-2 py-1 bg-surface-raised hover:bg-surface-hover text-text-secondary rounded border border-border-input transition-colors flex items-center gap-1"
                    >
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                        Clear
                    </button>
                </div>
            </div>

            <!-- Events List -->
            <div v-if="eventsLoading" class="space-y-2">
              <SkeletonLoader type="list-row" :count="5" />
            </div>
            <EmptyState v-else-if="events.length === 0" icon="search" title="No events found" message="Try adjusting your filters or date range." />
            <div v-else tabindex="0" class="space-y-2 max-h-[400px] overflow-y-auto custom-scrollbar">
                <div v-for="event in events" :key="event.id" class="border border-border-default rounded-lg overflow-hidden">
                    <div
                        @click="expandedEventId = expandedEventId === event.id ? null : event.id"
                        class="flex items-center gap-3 p-3 cursor-pointer hover:bg-surface-hover transition-colors"
                    >
                        <svg class="w-3 h-3 text-text-faint transition-transform" :class="expandedEventId === event.id ? 'rotate-90' : ''" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                        <span :class="['w-2 h-2 rounded-full flex-shrink-0', eventTypeColor(event.event_type)]"></span>
                        <span class="text-xs font-medium text-text-secondary w-20">{{ event.event_type }}</span>
                        <span class="text-xs text-text-muted flex-1 truncate">{{ formatUrl(event.payload?.url as string || '') }}</span>
                        <span class="text-xs text-text-faint">{{ new Date(event.created_at).toLocaleString() }}</span>
                    </div>
                    <Transition
                        enter-active-class="transition-all duration-200 ease-out"
                        enter-from-class="opacity-0 max-h-0"
                        enter-to-class="opacity-100 max-h-[300px]"
                        leave-active-class="transition-all duration-150 ease-in"
                        leave-from-class="opacity-100 max-h-[300px]"
                        leave-to-class="opacity-0 max-h-0"
                    >
                        <div v-if="expandedEventId === event.id" class="border-t border-border-default bg-surface-alt p-3 overflow-hidden">
                            <div class="grid grid-cols-2 gap-4 text-xs mb-3">
                                <div>
                                    <span class="text-text-faint">Session ID:</span>
                                    <span class="text-text-secondary ml-2 font-mono">{{ event.session_id }}</span>
                                </div>
                                <div v-if="event.element_selector">
                                    <span class="text-text-faint">Selector:</span>
                                    <span class="text-text-secondary ml-2 font-mono">{{ event.element_selector }}</span>
                                </div>
                            </div>
                            <div>
                                <span class="text-xs text-text-faint">Payload:</span>
                                <pre class="mt-1 text-xs text-text-muted bg-surface-raised p-2 rounded overflow-x-auto font-mono">{{ JSON.stringify(event.payload, null, 2) }}</pre>
                            </div>
                        </div>
                    </Transition>
                </div>
            </div>

            <!-- Pagination -->
            <div v-if="eventsPagination && eventsPagination.totalPages > 1" class="flex items-center justify-between mt-4 pt-4 border-t border-border-default">
                <div class="text-xs text-text-faint">
                    Page {{ eventsPagination.page }} of {{ eventsPagination.totalPages }} ({{ eventsPagination.total }} events)
                </div>
                <div class="flex items-center gap-2">
                    <button
                        @click="goToPage(1)"
                        :disabled="!eventsPagination.hasPrev || eventsLoading"
                        :class="['px-2 py-1 text-xs rounded border border-border-input transition-colors flex items-center gap-1', eventsPagination.hasPrev && !eventsLoading ? 'bg-surface-raised text-text-secondary hover:bg-surface-hover' : 'bg-surface-card text-text-faint cursor-not-allowed']"
                    >
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7" /><polyline points="18 17 13 12 18 7" /></svg>
                        First
                    </button>
                    <button
                        @click="goToPage(eventsPagination.page - 1)"
                        :disabled="!eventsPagination.hasPrev || eventsLoading"
                        :class="['px-2 py-1 text-xs rounded border border-border-input transition-colors flex items-center gap-1', eventsPagination.hasPrev && !eventsLoading ? 'bg-surface-raised text-text-secondary hover:bg-surface-hover' : 'bg-surface-card text-text-faint cursor-not-allowed']"
                    >
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                        Prev
                    </button>
                    <button
                        @click="goToPage(eventsPagination.page + 1)"
                        :disabled="!eventsPagination.hasNext || eventsLoading"
                        :class="['px-2 py-1 text-xs rounded border border-border-input transition-colors flex items-center gap-1', eventsPagination.hasNext && !eventsLoading ? 'bg-surface-raised text-text-secondary hover:bg-surface-hover' : 'bg-surface-card text-text-faint cursor-not-allowed']"
                    >
                        Next
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                    </button>
                    <button
                        @click="goToPage(eventsPagination.totalPages)"
                        :disabled="!eventsPagination.hasNext || eventsLoading"
                        :class="['px-2 py-1 text-xs rounded border border-border-input transition-colors flex items-center gap-1', eventsPagination.hasNext && !eventsLoading ? 'bg-surface-raised text-text-secondary hover:bg-surface-hover' : 'bg-surface-card text-text-faint cursor-not-allowed']"
                    >
                        Last
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 17 11 12 6 7" /><polyline points="13 17 18 12 13 7" /></svg>
                    </button>
                </div>
            </div>
    </BaseCard>
</template>
