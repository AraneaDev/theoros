<script lang="ts" setup>
import { eventTypeColor } from '../../constants/colors';
import { formatNumber } from '../../utils/formatters';
import type { DataMetrics } from '../../api';
import BaseCard from '../ui/BaseCard.vue';
import StatCard from '../ui/StatCard.vue';

defineProps<{
    metrics: DataMetrics;
    loading?: boolean;
}>();

function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Number.parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}
</script>

<template>
    <BaseCard title="Storage Metrics" :loading="loading">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive mb-4">
            <StatCard label="Payload Size" :value="metrics.payloadSize" />
            <StatCard label="Est. Total Size" :value="formatBytes(metrics.estimatedTotalSize)" />
            <StatCard label="Avg Events/Day" :value="formatNumber(metrics.avgEventsPerDay)" />
            <StatCard label="Event Types" :value="metrics.byType.length" />
        </div>
        <!-- Events by Type -->
        <div class="flex flex-wrap gap-2">
            <div v-for="type in metrics.byType" :key="type.event_type" class="flex items-center gap-2 bg-surface-alt/50 px-3 py-1.5 rounded-full">
                <span :class="['w-2 h-2 rounded-full', eventTypeColor(type.event_type)]"></span>
                <span class="text-xs text-text-secondary">{{ type.event_type }}</span>
                <span class="text-xs font-bold text-text-muted">{{ formatNumber(parseInt(type.count)) }}</span>
            </div>
        </div>
    </BaseCard>
</template>
