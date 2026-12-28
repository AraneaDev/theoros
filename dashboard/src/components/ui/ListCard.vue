<template>
  <BaseCard :title="title">
    <div tabindex="0" class="space-y-2 overflow-y-auto overflow-x-hidden custom-scrollbar" :style="{ maxHeight }">
      <template v-if="loading">
        <div v-for="i in 4" :key="i" class="flex justify-between items-center animate-pulse">
          <div class="h-3 bg-surface-raised rounded" :style="{ width: (65 - i * 5) + '%' }"></div>
          <div class="h-3 w-8 bg-surface-raised rounded"></div>
        </div>
      </template>
      <template v-else-if="items && items.length > 0 && !$slots.default">
        <div
          v-for="(item, index) in items"
          :key="index"
          class="flex justify-between items-center min-w-0 rounded px-1 -mx-1 transition-colors"
          :class="clickable ? 'cursor-pointer hover:bg-surface-hover' : ''"
          @click="clickable ? $emit('item-click', item) : undefined"
        >
          <span class="truncate mr-2 text-xs min-w-0" :class="[labelColor, monoLabel ? 'font-mono' : '']">
            {{ labelKey ? item[labelKey] : item }}
          </span>
          <span class="font-bold text-xs flex-shrink-0" :class="valueColor">
            {{ valueKey ? item[valueKey] : '' }}
          </span>
        </div>
      </template>
      <template v-else-if="$slots.default">
        <slot />
      </template>
      <div v-else class="text-text-faint text-xs text-center py-2">{{ emptyText }}</div>
    </div>
  </BaseCard>
</template>

<script lang="ts" setup>
import BaseCard from './BaseCard.vue';

withDefaults(defineProps<{
  title: string;
  items?: any[];
  labelKey?: string;
  valueKey?: string;
  maxHeight?: string;
  emptyText?: string;
  valueColor?: string;
  labelColor?: string;
  clickable?: boolean;
  monoLabel?: boolean;
  loading?: boolean;
}>(), {
  items: undefined,
  labelKey: undefined,
  valueKey: undefined,
  maxHeight: '180px',
  emptyText: 'No data',
  valueColor: 'text-info-text',
  labelColor: 'text-primary-text',
  clickable: false,
  monoLabel: true,
});

defineEmits<{
  (e: 'item-click', item: any): void;
}>();
</script>
