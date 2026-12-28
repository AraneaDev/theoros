<script lang="ts" setup>
import type { FunnelResult } from '../api';
import { formatNumber } from '../utils/formatters';
import EmptyState from './ui/EmptyState.vue';

defineProps<{
  result: FunnelResult | null;
  loading: boolean;
}>();
</script>

<template>
  <div>
    <!-- Loading state -->
    <div v-if="loading" class="space-y-3 animate-pulse">
      <div v-for="i in 4" :key="i" class="flex items-center gap-3">
        <div class="w-32 h-4 bg-surface-raised rounded flex-shrink-0"></div>
        <div class="flex-1 h-8 bg-surface-raised/50 rounded" :style="{ width: (100 - i * 20) + '%' }"></div>
        <div class="w-16 h-4 bg-surface-raised rounded flex-shrink-0"></div>
      </div>
    </div>

    <!-- Empty state -->
    <EmptyState v-else-if="!result" icon="chart" title="No results yet" message="Configure your funnel steps above and click &quot;Analyze&quot; to see results." />

    <!-- Results -->
    <div v-else class="space-y-1">
      <div v-for="(step, index) in result.steps" :key="index">
        <!-- Step row -->
        <div class="flex items-center gap-3 py-2">
          <div class="w-32 sm:w-40 flex-shrink-0 text-sm text-text-secondary truncate" :title="step.name">
            {{ step.name }}
          </div>
          <div class="flex-1 h-8 bg-surface-raised/30 rounded-lg overflow-hidden">
            <div
              class="h-full rounded-lg transition-all duration-500"
              :class="index === 0 ? 'bg-primary' : 'bg-primary/80'"
              :style="{ width: step.rate + '%' }"
            ></div>
          </div>
          <div class="w-24 flex-shrink-0 text-right">
            <span class="text-sm font-bold text-text-primary">{{ formatNumber(step.count) }}</span>
            <span class="text-xs text-text-muted ml-1">{{ step.rate.toFixed(1) }}%</span>
          </div>
        </div>

        <!-- Drop-off indicator between steps -->
        <div v-if="index < result.steps.length - 1 && step.dropoff > 0" class="flex items-center gap-3 py-0.5">
          <div class="w-32 sm:w-40 flex-shrink-0"></div>
          <div class="flex items-center gap-1.5 text-xs text-error-text">
            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
            {{ step.dropoff.toFixed(1) }}% dropped off
          </div>
          <div v-if="result.timeBetweenSteps[index + 1] != null" class="text-xs text-text-faint ml-auto">
            avg {{ result.timeBetweenSteps[index + 1] }}s between steps
          </div>
        </div>
      </div>

      <!-- Overall conversion -->
      <div class="pt-4 mt-2 border-t border-border-default flex items-center justify-between">
        <div>
          <div class="text-label">Overall Conversion</div>
          <div class="text-3xl font-extrabold mt-1" :class="result.overallConversion >= 10 ? 'text-success-text' : result.overallConversion >= 5 ? 'text-warning-text' : 'text-error-text'">
            {{ result.overallConversion.toFixed(1) }}%
          </div>
        </div>
        <div class="text-right">
          <div class="text-xs text-text-muted">{{ formatNumber(result.totalSessions) }} sessions analyzed</div>
          <div v-if="result.medianTimeToConvert != null && result.medianTimeToConvert > 0" class="text-xs text-text-faint mt-1">
            Median time to convert: {{ result.medianTimeToConvert }}s
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
