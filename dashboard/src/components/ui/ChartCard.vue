<template>
  <div class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default flex flex-col" :class="$attrs.class">
    <div class="flex items-center justify-between mb-2 sm:mb-3">
      <div class="text-label">{{ title }}</div>
      <div class="flex items-center gap-1">
        <slot name="actions" />
      </div>
    </div>
    <div class="flex-1 min-h-0 overflow-hidden">
      <div v-if="loading" class="animate-pulse p-2">
        <div class="flex items-end gap-3" style="height: 120px;">
          <div v-for="i in 6" :key="i" class="flex-1 bg-surface-raised rounded-t" :style="{ height: [40, 65, 80, 55, 90, 45][i - 1] + '%' }"></div>
        </div>
      </div>
      <slot v-else />
    </div>
  </div>
</template>

<script lang="ts" setup>
defineOptions({ inheritAttrs: false });
defineProps<{
  title: string;
  loading?: boolean;
}>();
</script>
