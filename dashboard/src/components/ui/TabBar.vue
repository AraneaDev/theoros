<template>
  <div :class="containerClasses">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      :class="[buttonClasses, tab.id === modelValue ? activeClasses : inactiveClasses]"
      @click="$emit('update:modelValue', tab.id)"
    >
      <svg v-if="tab.icon" class="w-4 h-4 mr-1.5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path :d="tab.icon" />
      </svg>
      {{ tab.label }}
      <span
        v-if="tab.count != null"
        class="ml-1 text-xs opacity-70"
      >{{ tab.count }}</span>
    </button>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

interface Tab {
  id: string;
  label: string;
  icon?: string;
  count?: number;
}

const props = withDefaults(defineProps<{
  tabs: Tab[];
  modelValue: string;
  variant?: 'underline' | 'pill';
}>(), {
  variant: 'underline',
});

defineEmits<{
  'update:modelValue': [value: string];
}>();

const containerClasses = computed(() => {
  return props.variant === 'pill'
    ? 'flex gap-1 bg-surface-raised rounded-lg p-1 w-fit'
    : 'flex gap-1 border-b border-border-default';
});

const buttonClasses = computed(() => {
  return props.variant === 'pill'
    ? 'px-4 py-1.5 rounded-md text-xs font-mono font-medium transition-colors flex items-center'
    : 'px-4 py-2 text-xs font-mono font-medium rounded-t-md transition-colors flex items-center';
});

const activeClasses = computed(() => {
  return props.variant === 'pill'
    ? 'bg-surface-card shadow text-text-primary'
    : 'text-primary-text border-b-2 border-primary';
});

const inactiveClasses = computed(() => {
  return props.variant === 'pill'
    ? 'text-text-muted hover:text-text-primary'
    : 'text-text-muted hover:text-text-primary hover:bg-surface-card/50';
});
</script>
