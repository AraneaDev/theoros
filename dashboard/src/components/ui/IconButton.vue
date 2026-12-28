<template>
  <button
    :aria-label="label"
    v-tooltip="tooltip"
    class="rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    :class="[sizeClass, variantClass]"
    :disabled="disabled"
    @click="!disabled && $emit('click', $event)"
  >
    <slot />
  </button>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  label: string;
  tooltip?: string;
  variant?: 'danger' | 'default' | 'warning' | 'success' | 'info';
  size?: 'sm' | 'md';
  disabled?: boolean;
}>(), {
  tooltip: undefined,
  variant: 'default',
  size: 'sm',
  disabled: false,
});

defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();

const sizeClass = computed(() => {
  return props.size === 'sm' ? 'p-1' : 'p-1.5';
});

const variantClass = computed(() => {
  const variants: Record<string, string> = {
    danger: 'text-text-faint hover:text-error-text hover:bg-error-bg',
    warning: 'text-text-faint hover:text-warning-text hover:bg-warning-bg',
    success: 'text-text-faint hover:text-success-text hover:bg-success-bg',
    info: 'text-text-faint hover:text-info-text hover:bg-info-bg',
    default: 'text-text-faint hover:text-text-secondary hover:bg-surface-hover',
  };
  return variants[props.variant] ?? variants.default;
});
</script>
