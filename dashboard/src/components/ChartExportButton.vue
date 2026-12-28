<script lang="ts" setup>
import { exportChartAsPng } from '../composables/useExport';

const props = defineProps<{
  chartRef: unknown;
  filename: string;
}>();

function handleClick() {
  const ref = props.chartRef as Record<string, unknown> | null;
  const instance = (ref?.chart ?? ref) as { toBase64Image?: (type: string) => string } | null;
  if (instance) {
    exportChartAsPng(instance, props.filename);
  }
}
</script>

<template>
  <button
    @click="handleClick"
    class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors"
    aria-label="Download chart as PNG"
    title="Download PNG"
  >
    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  </button>
</template>
