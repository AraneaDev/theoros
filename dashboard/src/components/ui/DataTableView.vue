<template>
  <div class="h-full overflow-hidden rounded-lg border border-border-default bg-surface-raised">
    <div class="overflow-auto h-full custom-scrollbar">
      <table class="w-full text-xs">
        <thead class="sticky top-0 bg-surface-card z-[1]">
          <tr class="border-b border-border-default">
            <th
              v-for="col in columns"
              :key="col.key"
              class="text-label px-3 py-1.5"
              :class="col.align === 'right' ? 'text-right' : 'text-left'"
            >{{ col.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i" class="border-b border-border-default/50 last:border-0 hover:bg-surface-hover/50 transition-colors">
            <td
              v-for="col in columns"
              :key="col.key"
              class="px-3 py-1.5 text-text-primary"
              :class="[col.align === 'right' ? 'text-right tabular-nums font-medium' : '', col.mono ? 'font-mono' : '']"
            >{{ row[col.key] }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script lang="ts" setup>
export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
}

defineProps<{
  columns: DataTableColumn[];
  rows: Record<string, string | number>[];
}>();
</script>
