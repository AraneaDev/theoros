<script lang="ts" setup>
import { ref, computed } from 'vue';
import { useAsyncData } from '../../composables/useAsyncData';
import { fetchDataStats, fetchDataMetrics, type DataStats, type DataMetrics, type Project } from '../../api';
import DataOverview from '../data/DataOverview.vue';
import StorageMetrics from '../data/StorageMetrics.vue';
import EventBrowser from '../data/EventBrowser.vue';
import DataExport from '../data/DataExport.vue';
import DeleteEvents from '../data/DeleteEvents.vue';
import ActionButton from '../ui/ActionButton.vue';
import SkeletonLoader from '../SkeletonLoader.vue';

const props = defineProps<{
    project: Project;
    stats?: DataStats;
    loading?: boolean;
}>();

const emit = defineEmits<{
    (e: 'refresh'): void;
}>();

const localStats = ref<DataStats | null>(null);

// Data metrics
const metrics = ref<DataMetrics | null>(null);

// Event browser ref
const eventBrowserRef = ref<InstanceType<typeof EventBrowser> | null>(null);

// Use props.stats if it's actually DataStats (has eventsByAge), otherwise use local.
// Dashboard passes general Stats to all route children — ignore the wrong type.
const displayStats = computed(() =>
    props.stats && 'eventsByAge' in props.stats ? props.stats : localStats.value
);

const { loading: localLoading, error: loadError, refresh: loadStats } = useAsyncData(
    async () => {
        if (!props.stats || !('eventsByAge' in props.stats)) {
            localStats.value = await fetchDataStats(props.project.id);
        }
    },
    [() => props.project.id],
);

const { loading: metricsLoading, refresh: loadMetrics } = useAsyncData(
    async () => {
        try {
            metrics.value = await fetchDataMetrics(props.project.id);
        } catch {
            // Silently fail for metrics - not critical
        }
    },
    [() => props.project.id],
);

const isLoading = computed(() => displayStats.value ? false : props.loading || localLoading.value);

async function onDeleteRefresh() {
    await loadStats();
    await loadMetrics();
    eventBrowserRef.value?.loadEvents(1);
    emit('refresh');
}
</script>

<template>
    <div tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
        <!-- Loading Skeleton -->
        <template v-if="isLoading">
            <!-- Data Overview skeleton -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
                <SkeletonLoader type="card" :count="4" />
            </div>
            <!-- Storage Metrics skeleton -->
            <SkeletonLoader type="sidebar-list" />
            <!-- Event Browser skeleton -->
            <SkeletonLoader type="sidebar-list" />
        </template>

        <!-- Error State -->
        <div v-else-if="loadError" class="flex flex-col items-center justify-center py-16 text-center">
            <div class="text-error-text text-lg mb-2">Something went wrong</div>
            <div class="text-text-faint text-sm mb-4">{{ loadError }}</div>
            <ActionButton @click="loadStats">
                <template #icon><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>
                Try Again
            </ActionButton>
        </div>

        <template v-else-if="displayStats">
            <DataOverview :stats="displayStats" :loading="isLoading" />

            <StorageMetrics v-if="metrics" :metrics="metrics" :loading="metricsLoading" />

            <EventBrowser ref="eventBrowserRef" :project="project" />

            <DataExport :project="project" />

            <DeleteEvents :project="project" :stats="displayStats" @refresh="onDeleteRefresh" />
        </template>

        <!-- Empty state -->
        <div v-else class="flex flex-col items-center justify-center py-16 text-center">
            <svg class="w-10 h-10 mb-3 opacity-20 text-text-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" /></svg>
            <div class="text-text-muted text-lg mb-1">No data yet</div>
            <div class="text-text-faint text-sm">Events will appear here once your project starts tracking.</div>
        </div>
    </div>
</template>
