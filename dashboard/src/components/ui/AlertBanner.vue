<template>
  <div :class="[baseClasses, variantClasses]" role="alert">
    <div class="flex-1">
      <slot />
    </div>
    <button v-if="dismissible" @click="$emit('dismiss')" class="p-0.5 rounded hover:bg-black/10 transition-colors flex-shrink-0" aria-label="Dismiss">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M6 18L18 6M6 6l12 12" /></svg>
    </button>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  variant?: 'error' | 'warning' | 'success' | 'info';
  dismissible?: boolean;
}>(), {
  variant: 'info',
  dismissible: false,
});

defineEmits<{
  dismiss: [];
}>();

const baseClasses = 'rounded-lg px-3 py-2 text-sm flex items-center gap-2';

const variantClasses = computed(() => {
  const map: Record<string, string> = {
    error: 'bg-error-bg-subtle border border-error-border-subtle text-error-text',
    warning: 'bg-warning-bg-subtle border border-warning-border-subtle text-warning-text',
    success: 'bg-success-bg-subtle border border-success-border text-success-text',
    info: 'bg-info-bg-subtle border border-info-border text-info-text',
  };
  return map[props.variant] || map.info;
});
</script>
