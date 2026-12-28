<template>
  <div>
    <!-- Loading state -->
    <template v-if="loading">
      <slot name="loading">
        <SkeletonLoader :type="skeletonType" :count="skeletonCount" />
      </slot>
    </template>

    <!-- Error state -->
    <template v-else-if="error">
      <slot name="error" :error="error">
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="text-error-text text-lg mb-2">Something went wrong</div>
          <div class="text-text-faint text-sm mb-4">{{ error }}</div>
          <slot name="error-action" />
        </div>
      </slot>
    </template>

    <!-- Empty state -->
    <template v-else-if="empty">
      <EmptyState :icon="emptyIcon" :title="emptyTitle" :message="emptyMessage" />
    </template>

    <!-- Content -->
    <template v-else>
      <slot />
    </template>
  </div>
</template>

<script lang="ts" setup>
import SkeletonLoader from '../SkeletonLoader.vue';
import EmptyState from './EmptyState.vue';

withDefaults(defineProps<{
  loading: boolean;
  error?: string | null;
  empty?: boolean;
  emptyIcon?: 'search' | 'filter' | 'chart' | 'inbox';
  emptyTitle?: string;
  emptyMessage?: string;
  skeletonType?: 'card' | 'chart' | 'line' | 'table-row' | 'sidebar-list' | 'list-row';
  skeletonCount?: number;
}>(), {
  error: null,
  empty: false,
  emptyIcon: 'inbox',
  emptyTitle: 'No data',
  emptyMessage: '',
  skeletonType: 'card',
  skeletonCount: 1,
});
</script>
