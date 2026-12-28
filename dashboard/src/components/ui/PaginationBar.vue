<template>
  <div v-if="pagination && pagination.totalPages > 1" class="flex flex-col sm:flex-row items-center justify-between gap-2 bg-surface-card border border-border-default rounded-lg p-2 sm:p-3">
    <div class="text-2xs sm:text-xs text-text-muted">
      Page {{ pagination.page }} of {{ pagination.totalPages }}
    </div>
    <div class="flex items-center gap-1 sm:gap-2">
      <ActionButton variant="secondary" size="xs" aria-label="First page" :disabled="!pagination.hasPrev || loading" @click="$emit('change', 1)">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M11 19l-7-7 7-7m8 14l-7-7 7-7" /></svg>
      </ActionButton>
      <ActionButton variant="secondary" size="xs" aria-label="Previous page" :disabled="!pagination.hasPrev || loading" @click="$emit('change', pagination.page - 1)">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M15 19l-7-7 7-7" /></svg>
      </ActionButton>
      <template v-for="p in pagination.totalPages" :key="p">
        <button
          v-if="p === 1 || p === pagination.totalPages || (p >= pagination.page - 1 && p <= pagination.page + 1)"
          @click="$emit('change', p)"
          :class="[
            'text-xs px-2 py-1 rounded-lg border border-border-input transition-colors',
            p === pagination.page ? 'bg-primary text-on-primary' : 'bg-surface-raised hover:bg-surface-hover text-text-secondary'
          ]"
        >
          {{ p }}
        </button>
        <span
          v-else-if="p === 2 || p === pagination.totalPages - 1"
          class="text-xs text-text-faint px-1"
        >...</span>
      </template>
      <ActionButton variant="secondary" size="xs" aria-label="Next page" :disabled="!pagination.hasNext || loading" @click="$emit('change', pagination.page + 1)">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 5l7 7-7 7" /></svg>
      </ActionButton>
      <ActionButton variant="secondary" size="xs" aria-label="Last page" :disabled="!pagination.hasNext || loading" @click="$emit('change', pagination.totalPages)">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M13 5l7 7-7 7M5 5l7 7-7 7" /></svg>
      </ActionButton>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { Pagination } from '../../api';
import ActionButton from './ActionButton.vue';

defineProps<{
  pagination: Pagination | null;
  loading?: boolean;
}>();

defineEmits<{
  change: [page: number];
}>();
</script>
