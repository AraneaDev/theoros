<template>
  <svg :width="width" :height="height" class="inline-block">
    <path
      v-if="path"
      :d="path"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      :class="colorClass"
    />
  </svg>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  data: Array<{ date: string; count: number }>;
  width?: number;
  height?: number;
}>(), {
  width: 80,
  height: 24,
});

const path = computed(() => {
  if (!props.data || props.data.length < 2) return '';
  const maxCount = Math.max(...props.data.map(t => t.count), 1);
  const stepX = props.width / (props.data.length - 1);
  return props.data.map((point, i) => {
    const x = i * stepX;
    const y = props.height - (point.count / maxCount) * props.height;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
});

const colorClass = computed(() => {
  if (!props.data || props.data.length < 2) return 'text-text-faint';
  const recent = props.data.slice(-3);
  const earlier = props.data.slice(0, 3);
  const recentAvg = recent.reduce((s, p) => s + p.count, 0) / recent.length;
  const earlierAvg = earlier.reduce((s, p) => s + p.count, 0) / earlier.length;
  if (earlierAvg === 0) return recentAvg > 0 ? 'text-success-text' : 'text-text-faint';
  const change = (recentAvg - earlierAvg) / earlierAvg;
  if (change > 0.1) return 'text-success-text';
  if (change < -0.1) return 'text-error-text';
  return 'text-warning-text';
});
</script>
