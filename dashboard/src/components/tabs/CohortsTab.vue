<script lang="ts" setup>
import { ref, computed } from 'vue';
import { fetchCohorts, type CohortData, type Project } from '../../api';
import { useDateRange } from '../../composables/useDateRange';
import { useAsyncData } from '../../composables/useAsyncData';
import DropdownMenu from '../ui/DropdownMenu.vue';
import SkeletonLoader from '../SkeletonLoader.vue';
import EmptyState from '../ui/EmptyState.vue';
import StatCard from '../ui/StatCard.vue';
import BaseCard from '../ui/BaseCard.vue';
import ActionButton from '../ui/ActionButton.vue';
import DataTable from '../ui/DataTable.vue';
import type { DataTableColumn } from '../ui/DataTable.vue';

const cohortColumns: DataTableColumn[] = [
    { key: 'cohort', label: 'Cohort' },
    { key: 'size', label: 'Size', align: 'center' },
    { key: 'week_1', label: 'Week 1', align: 'center' },
    { key: 'week_2', label: 'Week 2', align: 'center' },
    { key: 'week_3', label: 'Week 3', align: 'center' },
    { key: 'week_4', label: 'Week 4', align: 'center' },
];

const props = defineProps<{
  project: Project;
}>();

const { dateRangeParams } = useDateRange();

const segment = ref<'week' | 'source' | 'device'>('week');
const segmentDropdownOpen = ref(false);

const { data: cohortData, loading, error, refresh } = useAsyncData<CohortData | null>(
  () => fetchCohorts(props.project.id, segment.value, dateRangeParams.value),
  [() => props.project.id, dateRangeParams, segment],
  { initialValue: null },
);

function retentionPct(count: number, size: number): string {
  if (size === 0) return '0';
  return Math.round((count / size) * 100).toString();
}

function retentionColor(count: number, size: number): string {
  if (size === 0) return 'bg-transparent';
  const pct = (count / size) * 100;
  if (pct >= 50) return 'bg-success-bg';
  if (pct >= 30) return 'bg-success-bg-subtle';
  if (pct >= 15) return 'bg-warning-bg-subtle';
  if (pct > 0) return 'bg-warning-bg-subtle';
  return 'bg-transparent';
}

function retentionTextColor(count: number, size: number): string {
  if (size === 0) return 'text-text-faint';
  const pct = (count / size) * 100;
  if (pct >= 30) return 'text-success-text';
  if (pct >= 15) return 'text-warning-text';
  if (pct > 0) return 'text-text-secondary';
  return 'text-text-faint';
}

const segmentOptions = [
  { value: 'week', label: 'Acquisition Week' },
  { value: 'source', label: 'Traffic Source' },
  { value: 'device', label: 'Device Type' },
] as const;

const avgRetention = computed(() => {
  const cohorts = cohortData.value?.cohorts ?? [];
  if (cohorts.length === 0) return null;
  const totalSize = cohorts.reduce((s, c) => s + c.size, 0);
  if (totalSize === 0) return null;
  return {
    week_1: Math.round(cohorts.reduce((s, c) => s + c.retention.week_1, 0) / totalSize * 100),
    week_2: Math.round(cohorts.reduce((s, c) => s + c.retention.week_2, 0) / totalSize * 100),
    week_3: Math.round(cohorts.reduce((s, c) => s + c.retention.week_3, 0) / totalSize * 100),
    week_4: Math.round(cohorts.reduce((s, c) => s + c.retention.week_4, 0) / totalSize * 100),
  };
});

</script>

<template>
  <div class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <!-- Segment selector teleported to filter bar area -->
    <Teleport to="#tab-filters">
      <div class="relative filter-dropdown-container">
        <button
          @click.stop="segmentDropdownOpen = !segmentDropdownOpen"
          aria-haspopup="listbox"
          :aria-expanded="segmentDropdownOpen"
          class="text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors"
        >
          {{ segmentOptions.find(o => o.value === segment)?.label }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="segmentDropdownOpen" width="min-w-[160px]">
          <div role="listbox">
            <button
              v-for="opt in segmentOptions"
              :key="opt.value"
              role="option"
              :aria-selected="segment === opt.value"
              @click.stop="segment = opt.value; segmentDropdownOpen = false"
              :class="['block w-full text-left px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors', segment === opt.value ? 'bg-surface-hover' : '']"
            >{{ opt.label }}</button>
          </div>
        </DropdownMenu>
      </div>
    </Teleport>

    <!-- Loading -->
    <template v-if="loading">
      <SkeletonLoader type="chart" />
      <SkeletonLoader type="card" :count="3" />
    </template>

    <!-- Error -->
    <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="text-error-text text-lg mb-2">Something went wrong</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton size="md" @click="refresh">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>
        Try Again
      </ActionButton>
    </div>

    <!-- Data -->
    <template v-else-if="cohortData && cohortData.cohorts.length > 0">
      <!-- Summary cards -->
      <div v-if="avgRetention" class="grid grid-cols-2 sm:grid-cols-4 gap-responsive">
        <StatCard label="Week 1 Retention" :value="avgRetention.week_1 + '%'" :color="avgRetention.week_1 >= 30 ? 'text-success-text' : avgRetention.week_1 >= 15 ? 'text-warning-text' : 'text-error-text'" />
        <StatCard label="Week 2 Retention" :value="avgRetention.week_2 + '%'" :color="avgRetention.week_2 >= 20 ? 'text-success-text' : avgRetention.week_2 >= 10 ? 'text-warning-text' : 'text-error-text'" />
        <StatCard label="Week 3 Retention" :value="avgRetention.week_3 + '%'" :color="avgRetention.week_3 >= 15 ? 'text-success-text' : avgRetention.week_3 >= 8 ? 'text-warning-text' : 'text-error-text'" />
        <StatCard label="Week 4 Retention" :value="avgRetention.week_4 + '%'" :color="avgRetention.week_4 >= 10 ? 'text-success-text' : avgRetention.week_4 >= 5 ? 'text-warning-text' : 'text-error-text'" />
      </div>

      <!-- Retention matrix -->
      <BaseCard title="Retention Matrix" no-padding>
        <div tabindex="0">
          <DataTable :columns="cohortColumns">
            <tbody>
              <tr v-for="cohort in cohortData.cohorts" :key="cohort.label" class="border-t border-border-default hover:bg-surface-hover">
                <td class="p-3 text-text-primary font-medium text-xs truncate max-w-[200px]" :title="cohort.label">{{ cohort.label }}</td>
                <td class="p-3 text-center text-text-muted">{{ cohort.size }}</td>
                <td class="p-1">
                  <div class="rounded px-2 py-2 text-center text-xs font-bold" :class="[retentionColor(cohort.retention.week_1, cohort.size), retentionTextColor(cohort.retention.week_1, cohort.size)]">
                    {{ retentionPct(cohort.retention.week_1, cohort.size) }}%
                  </div>
                </td>
                <td class="p-1">
                  <div class="rounded px-2 py-2 text-center text-xs font-bold" :class="[retentionColor(cohort.retention.week_2, cohort.size), retentionTextColor(cohort.retention.week_2, cohort.size)]">
                    {{ retentionPct(cohort.retention.week_2, cohort.size) }}%
                  </div>
                </td>
                <td class="p-1">
                  <div class="rounded px-2 py-2 text-center text-xs font-bold" :class="[retentionColor(cohort.retention.week_3, cohort.size), retentionTextColor(cohort.retention.week_3, cohort.size)]">
                    {{ retentionPct(cohort.retention.week_3, cohort.size) }}%
                  </div>
                </td>
                <td class="p-1">
                  <div class="rounded px-2 py-2 text-center text-xs font-bold" :class="[retentionColor(cohort.retention.week_4, cohort.size), retentionTextColor(cohort.retention.week_4, cohort.size)]">
                    {{ retentionPct(cohort.retention.week_4, cohort.size) }}%
                  </div>
                </td>
              </tr>
            </tbody>
          </DataTable>
        </div>
        <div class="px-3 py-2 border-t border-border-default text-text-faint text-2xs">
          Retention percentages show % of cohort visitors who returned in each subsequent week. Cohorts with fewer than 3 visitors are hidden.
        </div>
      </BaseCard>
    </template>

    <!-- Empty state -->
    <EmptyState v-else-if="cohortData" title="No cohort data yet" message="Cohort retention data will appear here once enough visitors have been tracked." icon="chart" />
  </div>
</template>
