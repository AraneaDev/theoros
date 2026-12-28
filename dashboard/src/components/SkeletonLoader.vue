<script lang="ts" setup>
defineProps<{
  type: 'card' | 'chart' | 'line' | 'table-row' | 'sidebar-list' | 'list-row';
  count?: number;
}>();
</script>

<template>
  <!-- Metric card skeleton -->
  <template v-if="type === 'card'">
    <div
      v-for="i in (count ?? 1)"
      :key="i"
      class="bg-surface-card p-3 sm:p-4 rounded-lg border border-border-default animate-pulse"
    >
      <div class="h-3 w-24 bg-surface-raised rounded mb-3"></div>
      <div class="h-7 w-16 bg-surface-raised rounded"></div>
    </div>
  </template>

  <!-- Chart area skeleton -->
  <div
    v-else-if="type === 'chart'"
    class="bg-surface-card rounded-lg border border-border-default animate-pulse"
  >
    <div class="p-3 border-b border-border-default">
      <div class="h-3 w-36 bg-surface-raised rounded"></div>
    </div>
    <div class="p-3">
      <div class="flex items-end gap-3" style="height: 120px;">
        <div v-for="i in 6" :key="i" class="flex-1 bg-surface-raised rounded-t" :style="{ height: [40, 65, 80, 55, 90, 45][i - 1] + '%' }"></div>
      </div>
    </div>
  </div>

  <!-- Single line skeleton -->
  <template v-else-if="type === 'line'">
    <div
      v-for="i in (count ?? 1)"
      :key="i"
      class="animate-pulse"
    >
      <div class="flex justify-between items-center mb-1">
        <div class="h-3 bg-surface-raised rounded" :style="{ width: (70 - i * 5) + '%' }"></div>
        <div class="h-3 w-10 bg-surface-raised rounded"></div>
      </div>
      <div class="h-1.5 bg-surface-raised rounded-full"></div>
    </div>
  </template>

  <!-- Sidebar list card skeleton -->
  <template v-else-if="type === 'sidebar-list'">
    <div
      v-for="i in (count ?? 1)"
      :key="i"
      class="bg-surface-card rounded-lg border border-border-default animate-pulse"
    >
      <div class="p-3 border-b border-border-default">
        <div class="h-3 w-28 bg-surface-raised rounded"></div>
      </div>
      <div class="p-3 space-y-2">
        <div v-for="j in 4" :key="j" class="flex justify-between items-center">
          <div class="h-3 bg-surface-raised rounded" :style="{ width: (65 - j * 5) + '%' }"></div>
          <div class="h-3 w-8 bg-surface-raised rounded"></div>
        </div>
      </div>
    </div>
  </template>

  <!-- Table row skeleton -->
  <template v-else-if="type === 'table-row'">
    <tr
      v-for="i in (count ?? 1)"
      :key="i"
      class="border-t border-border-default/50 animate-pulse"
    >
      <td class="p-3"><div class="h-3 bg-surface-raised rounded w-3/4"></div></td>
      <td class="p-3"><div class="h-3 bg-surface-raised rounded w-12 ml-auto"></div></td>
      <td class="p-3"><div class="h-3 bg-surface-raised rounded w-12 ml-auto"></div></td>
      <td class="p-3"><div class="h-3 bg-surface-raised rounded w-12 ml-auto"></div></td>
    </tr>
  </template>

  <!-- List row skeleton -->
  <template v-else-if="type === 'list-row'">
    <div
      v-for="i in (count ?? 3)"
      :key="i"
      class="animate-pulse flex items-center gap-3 py-2.5 border-b border-border-default/50"
    >
      <div class="flex-1 min-w-0">
        <div class="h-3 bg-surface-raised rounded mb-1.5" :style="{ width: (120 - i * 10) + 'px' }"></div>
        <div class="h-2 w-20 bg-surface-raised rounded"></div>
      </div>
      <div class="h-5 w-14 bg-surface-raised rounded flex-shrink-0"></div>
      <div class="h-4 w-10 bg-surface-raised rounded flex-shrink-0"></div>
    </div>
  </template>
</template>
