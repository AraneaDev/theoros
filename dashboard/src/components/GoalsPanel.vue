<script lang="ts" setup>
import { ref, computed, nextTick } from 'vue';
import { fetchGoals, createGoal, deleteGoal, type Goal } from '../api';
import type { Project } from '../api';
import { useDateRange } from '../composables/useDateRange';
import { useFilters } from '../composables/useFilters';
import { useAsyncData } from '../composables/useAsyncData';
import FormModal from './ui/FormModal.vue';
import FormField from './ui/FormField.vue';
import EmptyState from './ui/EmptyState.vue';
import Badge from './ui/Badge.vue';
import DataTable from './ui/DataTable.vue';
import type { DataTableColumn } from './ui/DataTable.vue';
import Sparkline from './ui/Sparkline.vue';
import IconButton from './ui/IconButton.vue';
import ActionButton from './ui/ActionButton.vue';
import AlertBanner from './ui/AlertBanner.vue';
import SkeletonLoader from './SkeletonLoader.vue';

const props = withDefaults(defineProps<{
  project: Project;
  compact?: boolean;
}>(), {
  compact: false,
});

const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const goals = ref<Goal[]>([]);

// Form state
const showForm = ref(false);
const goalNameRef = ref<HTMLInputElement | null>(null);
const formName = ref('');
const formGoalType = ref<string>('pageview');
const formMatchPattern = ref('');
const formMatchMode = ref<string>('contains');
const formTarget = ref<string>('');
const formSaving = ref(false);
const formError = ref<string | null>(null);

// Delete confirmation
const showDeleteConfirm = ref(false);
const deletingGoalId = ref<string | null>(null);

// Focus trap handled by FormModal component

const goalTypeOptions = [
    { value: 'pageview', label: 'Page visit', placeholder: 'e.g. /pricing, /thank-you' },
    { value: 'click', label: 'Click', placeholder: 'e.g. .signup-btn, #buy-now' },
    { value: 'custom_event', label: 'Custom event', placeholder: 'e.g. purchase_complete' },
];

const matchModeOptions = [
    { value: 'exact', label: 'Exact match' },
    { value: 'contains', label: 'Contains' },
    { value: 'regex', label: 'Regex' },
];

function goalTypeLabel(type: string): string {
    return goalTypeOptions.find(o => o.value === type)?.label || type;
}

function matchModeBadge(mode: string): string {
    return matchModeOptions.find(o => o.value === mode)?.label || mode;
}

function placeholderFor(type: string): string {
    return goalTypeOptions.find(o => o.value === type)?.placeholder || '';
}

function goalTypeBadgeVariant(goal: Goal): 'blue' | 'purple' | 'amber' {
    if (goal.goal_type === 'pageview') return 'blue';
    if (goal.goal_type === 'click') return 'purple';
    return 'amber';
}

const { loading, error, refresh: loadGoals } = useAsyncData(
    async () => {
        try {
            const params = dateRangeParams.value;
            const res = await fetchGoals(props.project.id, params.startDate, params.endDate, filterParams.value);
            goals.value = res;
        } catch (error_) {
            goals.value = [];
            throw error_;
        }
    },
    [() => props.project.id, () => dateRangeParams.value, () => filterParams.value],
);

function openForm() {
    showForm.value = true;
    formName.value = '';
    formGoalType.value = 'pageview';
    formMatchPattern.value = '';
    formMatchMode.value = 'contains';
    formTarget.value = '';
    formError.value = null;
    nextTick(() => goalNameRef.value?.focus());
}

async function handleCreateGoal() {
    if (!props.project) return;
    if (!formName.value.trim()) {
        formError.value = 'Name is required';
        return;
    }
    if (!formMatchPattern.value.trim()) {
        formError.value = 'Pattern is required';
        return;
    }

    formSaving.value = true;
    formError.value = null;
    try {
        const targetNum = formTarget.value.trim() ? Number.parseInt(formTarget.value.trim(), 10) : undefined;
        await createGoal(props.project.id, {
            name: formName.value.trim(),
            goal_type: formGoalType.value,
            match_pattern: formMatchPattern.value.trim(),
            match_mode: formMatchMode.value,
            target: targetNum && targetNum > 0 ? targetNum : undefined,
        });
        showForm.value = false;
        await loadGoals();
    } catch (error_) {
        formError.value = error_ instanceof Error ? error_.message : 'Failed to create goal';
    } finally {
        formSaving.value = false;
    }
}

function promptDelete(goalId: string) {
    deletingGoalId.value = goalId;
    showDeleteConfirm.value = true;
}

async function confirmDelete() {
    if (!props.project || !deletingGoalId.value) return;
    const goalId = deletingGoalId.value;
    showDeleteConfirm.value = false;
    try {
        await deleteGoal(props.project.id, goalId);
        goals.value = goals.value.filter(g => g.id !== goalId);
    } catch (error_) {
        error.value = error_ instanceof Error ? error_.message : 'Failed to delete goal';
    } finally {
        deletingGoalId.value = null;
    }
}

const goalColumns: DataTableColumn[] = [
    { key: 'name', label: 'Name' },
    { key: 'type', label: 'Type' },
    { key: 'conversions', label: 'Conversions', align: 'right' },
    { key: 'rate', label: 'Rate', align: 'right' },
    { key: 'trend', label: 'Trend', align: 'center' },
    { key: 'actions', label: '', align: 'right' },
];

const displayedGoals = computed(() => {
  const sorted = [...goals.value].sort((a, b) => b.conversions - a.conversions);
  return props.compact ? sorted.slice(0, 3) : sorted;
});


</script>

<template>
  <div class="space-y-3">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <h3 class="text-label">{{ compact ? 'Top Goals' : 'Goals & Conversions' }}</h3>
      <ActionButton variant="secondary" size="xs" @click="openForm">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M12 5v14m-7-7h14" /></svg></template>
        Add Goal
      </ActionButton>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading && goals.length === 0" class="space-y-2">
      <SkeletonLoader type="list-row" :count="3" />
    </div>

    <!-- Error -->
    <AlertBanner v-if="error" variant="error">{{ error }}</AlertBanner>

    <!-- Empty state -->
    <EmptyState v-if="!loading && goals.length === 0 && !error" title="No goals yet" message="Track conversions by defining a goal." icon="filter" />

    <!-- Goals Table -->
    <div v-if="goals.length > 0">
      <DataTable :columns="goalColumns">
        <tbody>
          <tr v-for="goal in displayedGoals" :key="goal.id" class="border-t border-border-default hover:bg-surface-hover transition-colors">
            <td class="py-2.5 pr-3">
              <div class="text-text-secondary font-medium">{{ goal.name }}</div>
              <div class="text-text-faint text-xs font-mono truncate max-w-[200px]" :title="goal.match_pattern">
                <span class="text-text-faint mr-1">{{ matchModeBadge(goal.match_mode) }}:</span>{{ goal.match_pattern }}
              </div>
            </td>
            <td class="py-2.5 pr-3">
              <Badge :variant="goalTypeBadgeVariant(goal)" size="sm">{{ goalTypeLabel(goal.goal_type) }}</Badge>
            </td>
            <td class="py-2.5 pr-3 text-right">
              <span class="text-text-primary font-bold">{{ goal.conversions.toLocaleString() }}</span>
              <span v-if="goal.target" class="text-text-faint text-xs"> / {{ goal.target.toLocaleString() }}</span>
              <div v-if="goal.completed_at" class="text-xs text-success-text">Completed</div>
            </td>
            <td class="py-2.5 pr-3 text-right">
              <span class="font-medium" :class="goal.conversion_rate > 5 ? 'text-success-text' : goal.conversion_rate > 0 ? 'text-warning-text' : 'text-text-faint'">
                {{ goal.conversion_rate }}%
              </span>
            </td>
            <td class="py-2.5 pr-3 text-center">
              <Sparkline v-if="goal.trend && goal.trend.length >= 2" :data="goal.trend" />
              <span v-else class="text-text-faint text-xs">--</span>
            </td>
            <td class="py-2.5 text-right">
              <IconButton label="Delete goal" variant="danger" @click="promptDelete(goal.id)">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </IconButton>
            </td>
          </tr>
        </tbody>
      </DataTable>
    </div>

    <!-- Add Goal Form -->
    <FormModal :show="showForm" title="Add Goal" @close="showForm = false">
      <div class="space-y-3">
        <FormField label="Goal name" id="goals-name" v-model="formName" placeholder="e.g. Signup completions" required />

        <FormField label="Goal type" id="goals-type" type="select" v-model="formGoalType">
          <option v-for="opt in goalTypeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </FormField>

        <FormField label="Match pattern" id="goals-match-pattern" v-model="formMatchPattern" :placeholder="placeholderFor(formGoalType)" />

        <FormField label="Match mode" id="goals-match-mode" type="select" v-model="formMatchMode">
          <option v-for="opt in matchModeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </FormField>

        <FormField label="Target (optional)" id="goals-target" type="number" v-model="formTarget" placeholder="e.g. 1000 — triggers alert when reached" hint="Fires a webhook alert when this many conversions are reached" />

        <AlertBanner v-if="formError" variant="error">{{ formError }}</AlertBanner>
      </div>

      <template #footer>
        <ActionButton variant="secondary" size="sm" @click="showForm = false"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
        <ActionButton variant="primary" size="sm" :loading="formSaving" @click="handleCreateGoal"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>Create Goal</ActionButton>
      </template>
    </FormModal>

    <!-- Delete Confirmation -->
    <FormModal :show="showDeleteConfirm" title="Delete Goal" max-width="sm" @close="showDeleteConfirm = false; deletingGoalId = null">
      <p class="text-text-muted text-sm">Are you sure you want to delete this goal? This action cannot be undone.</p>

      <template #footer>
        <ActionButton variant="secondary" size="sm" @click="showDeleteConfirm = false; deletingGoalId = null"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
        <ActionButton variant="danger" size="sm" @click="confirmDelete"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg></template>Delete</ActionButton>
      </template>
    </FormModal>
  </div>
</template>
