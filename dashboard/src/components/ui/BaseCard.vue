<template>
  <div class="bg-surface-card rounded-lg border border-border-default flex flex-col">
    <div v-if="title || $slots['header-action']" class="p-3 sm:p-4 border-b border-border-default" :class="$slots['header-action'] ? 'flex items-start justify-between gap-2' : ''">
      <div>
        <h3 class="text-sm font-semibold text-text-primary">{{ title }}</h3>
        <p v-if="description" class="text-2xs text-text-faint mt-0.5">{{ description }}</p>
      </div>
      <slot name="header-action" />
    </div>
    <div :class="noPadding ? 'flex-1 min-h-0 flex flex-col' : 'flex-1 min-h-0 flex flex-col p-3 sm:p-4'">
      <div v-if="loading" class="space-y-3 animate-pulse">
        <div class="h-3 w-3/4 bg-surface-raised rounded"></div>
        <div class="h-3 w-1/2 bg-surface-raised rounded"></div>
        <div class="h-3 w-2/3 bg-surface-raised rounded"></div>
      </div>
      <slot v-else />
    </div>
  </div>
</template>

<script lang="ts" setup>
defineProps<{
  title?: string;
  description?: string;
  noPadding?: boolean;
  loading?: boolean;
}>();
</script>
