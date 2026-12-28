<template>
  <div
    class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default"
    :class="clickable ? 'cursor-pointer hover:border-primary/50 transition-colors' : ''"
    v-tooltip="tooltip"
    @click="clickable ? $emit('click', $event) : undefined"
  >
    <div class="text-label mb-1">{{ label }}</div>
    <div v-if="loading" class="h-7 bg-surface-hover rounded animate-pulse mt-1"></div>
    <div v-else class="mt-1 break-words" :class="[color || 'text-text-primary', autoSize && String(value).length > 10 ? 'text-sm sm:text-base lg:text-lg font-extrabold' : 'text-metric']">
      {{ value }}
    </div>
    <div v-if="$slots.footer && !loading" class="mt-1">
      <slot name="footer" />
    </div>
    <div v-else-if="subtitle && !loading" class="text-2xs sm:text-xs text-text-muted mt-1">{{ subtitle }}</div>
  </div>
</template>

<script lang="ts" setup>
defineProps<{
  label: string;
  value: string | number;
  color?: string;
  subtitle?: string;
  loading?: boolean;
  tooltip?: string;
  clickable?: boolean;
  size?: 'sm' | 'lg';
  autoSize?: boolean;
}>();

defineEmits<{
  (e: 'click', event: MouseEvent): void;
}>();
</script>
