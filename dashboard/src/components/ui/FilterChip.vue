<template>
  <span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-accent-bg-strong text-primary-text border border-accent-border">
    <span class="text-primary-text/70">{{ label }}:</span>
    {{ value }}
    <button
      @click="$emit('dismiss')"
      class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors"
      :aria-label="'Remove ' + label + ' filter'"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </span>
</template>

<script lang="ts" setup>
defineProps<{
  label: string;
  value: string;
}>();

defineEmits<{
  (e: 'dismiss'): void;
}>();
</script>
