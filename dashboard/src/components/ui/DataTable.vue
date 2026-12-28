<template>
  <div class="overflow-x-auto" tabindex="0" role="region" aria-label="Data table">
    <table class="w-full text-sm text-left text-text-secondary">
      <thead class="bg-surface-alt/50 sticky top-0 z-10">
        <tr>
          <th
            v-for="col in columns"
            :key="col.key"
            class="p-3 text-label"
            :class="col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'"
          >
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody v-if="loading">
        <tr v-for="i in loadingRows" :key="i" class="border-t border-border-default/50 animate-pulse">
          <td v-for="col in columns" :key="col.key" class="p-3">
            <div class="h-3 bg-surface-raised rounded" :style="{ width: col.align === 'right' ? '3rem' : '75%' }"></div>
          </td>
        </tr>
      </tbody>
      <slot v-else />
    </table>
  </div>
</template>

<script lang="ts" setup>
export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
}

withDefaults(defineProps<{
  columns: DataTableColumn[];
  loading?: boolean;
  loadingRows?: number;
}>(), {
  loadingRows: 5,
});

</script>
