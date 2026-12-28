<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    class="rounded-md font-mono font-medium transition-colors inline-flex items-center gap-1 justify-center disabled:opacity-50 disabled:cursor-not-allowed"
    :class="[sizeClass, variantClass]"
  >
    <svg v-if="loading" class="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
      <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
    <slot name="icon" />
    <slot />
  </button>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

type Variant = 'primary' | 'secondary' | 'danger' | 'warning' | 'success' | 'ghost';
type Size = 'xs' | 'sm' | 'md';

const props = withDefaults(defineProps<{
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
}>(), {
  variant: 'primary',
  size: 'sm',
  loading: false,
  disabled: false,
  type: 'button',
});


const variantClasses: Record<Variant, string> = {
  primary: 'bg-primary hover:bg-primary-hover text-on-primary',
  secondary: 'bg-surface-raised hover:bg-surface-hover text-text-secondary border border-border-input',
  danger: 'bg-danger-button hover:bg-danger-button-hover text-white',
  warning: 'bg-warning-bg hover:bg-warning-border text-warning-text border border-warning-border',
  success: 'bg-green-accent-bg hover:bg-green-accent-bg-hover text-success-text border border-green-accent-border',
  ghost: 'text-text-faint hover:text-text-primary hover:bg-surface-hover',
};

const sizeClasses: Record<Size, string> = {
  xs: 'text-xs px-2 py-1',
  sm: 'text-xs px-3 py-1.5',
  md: 'text-sm px-4 py-2',
};

const variantClass = computed(() => variantClasses[props.variant]);
const sizeClass = computed(() => sizeClasses[props.size]);
</script>
