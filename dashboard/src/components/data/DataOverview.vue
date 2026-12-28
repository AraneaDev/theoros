<script lang="ts" setup>
import { formatNumber } from '../../utils/formatters';
import type { DataStats } from '../../api';
import BaseCard from '../ui/BaseCard.vue';
import StatCard from '../ui/StatCard.vue';

defineProps<{
    stats: DataStats;
    loading?: boolean;
}>();
</script>

<template>
    <BaseCard title="Data Overview">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
            <StatCard label="Total Events" :value="formatNumber(stats.totalEvents)" />
            <StatCard label="Last 7 Days" :value="formatNumber(stats.eventsByAge.last7Days)" />
            <StatCard label="Last 30 Days" :value="formatNumber(stats.eventsByAge.last30Days)" />
            <StatCard label="Older than 90 Days" :value="formatNumber(stats.eventsByAge.older)" />
        </div>
    </BaseCard>
</template>
