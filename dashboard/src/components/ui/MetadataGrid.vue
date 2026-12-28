<template>
  <div class="grid gap-x-4 gap-y-2 text-sm" :class="gridClass">
    <div v-for="item in items" :key="item.label">
      <div class="text-label mb-0.5">{{ item.label }}</div>
      <div class="text-text-secondary text-xs" :class="item.mono ? 'font-mono' : ''">
        <template v-if="item.value != null && item.value !== ''">{{ item.value }}</template>
        <span v-else class="text-text-faint">&mdash;</span>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  items: Array<{ label: string; value: string | number | null | undefined; mono?: boolean }>;
  columns?: number;
}>(), {
  columns: 2,
});

const gridClass = computed(() => {
  const map: Record<number, string> = {
    1: 'grid-cols-1',
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    4: 'grid-cols-4',
  };
  return map[props.columns] || 'grid-cols-2';
});
</script>
