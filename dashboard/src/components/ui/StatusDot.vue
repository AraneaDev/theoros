<template>
  <span
    class="inline-block rounded-full flex-shrink-0"
    :class="[sizeClass, colorClass, pulse ? 'animate-pulse' : '']"
  ></span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  status: 'success' | 'warning' | 'error' | 'info' | 'neutral';
  size?: 'sm' | 'md';
  pulse?: boolean;
}>(), {
  size: 'sm',
  pulse: false,
});

const sizeClass = computed(() => {
  return props.size === 'sm' ? 'w-2 h-2' : 'w-3 h-3';
});

const colorClass = computed(() => {
  const map: Record<string, string> = {
    success: 'bg-success-indicator',
    warning: 'bg-warning-indicator',
    error: 'bg-error-indicator',
    info: 'bg-info-border',
    neutral: 'bg-text-faint',
  };
  return map[props.status] || map.neutral;
});
</script>
