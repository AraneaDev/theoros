<template>
  <span
    class="inline-flex items-center rounded font-medium"
    :class="[sizeClasses, colorClasses]"
  >
    <slot>{{ label }}</slot>
  </span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  label?: string;
  variant?: 'info' | 'success' | 'warning' | 'error' | 'admin' | 'purple' | 'blue' | 'amber' | 'cyan' | 'pink' | 'teal' | 'neutral';
  size?: 'xs' | 'sm';
}>(), {
  label: undefined,
  variant: 'neutral',
  size: 'sm',
});

const sizeClasses = computed(() => {
  return props.size === 'xs'
    ? 'text-2xs px-1.5 py-0.5'
    : 'text-xs px-2 py-0.5';
});

const colorClasses = computed(() => {
  const map: Record<string, string> = {
    info: 'bg-info-bg text-info-text border border-info-border',
    success: 'bg-success-bg text-success-text border border-success-border',
    warning: 'bg-warning-bg text-warning-text border border-warning-border',
    error: 'bg-error-bg text-error-text border border-error-border',
    admin: 'bg-admin-bg text-admin-text border border-admin-border',
    purple: 'bg-badge-purple-bg text-badge-purple-text border border-badge-purple-border',
    blue: 'bg-badge-blue-bg text-badge-blue-text border border-badge-blue-border',
    amber: 'bg-badge-amber-bg text-badge-amber-text border border-badge-amber-border',
    cyan: 'bg-badge-cyan-bg text-badge-cyan-text border border-badge-cyan-border',
    pink: 'bg-badge-pink-bg text-badge-pink-text border border-badge-pink-border',
    teal: 'bg-badge-teal-bg text-badge-teal-text border border-badge-teal-border',
    neutral: 'bg-surface-raised text-text-secondary border border-border-default',
  };
  return map[props.variant] || map.neutral;
});
</script>
