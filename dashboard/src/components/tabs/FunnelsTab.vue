<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import { useAsyncData } from '../../composables/useAsyncData';
import {
    fetchFunnels, createFunnel, deleteFunnel, analyzeFunnel, fetchFunnelResults,
    compareFunnel,
    type FunnelDefinition, type FunnelStep, type FunnelResult, type FunnelComparisonResult
} from '../../api';
import type { Project } from '../../api';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { exportFunnelAsCsv } from '../../composables/useExport';
import { formatNumber } from '../../utils/formatters';
import FunnelBuilder from '../FunnelBuilder.vue';
import FunnelVisualization from '../FunnelVisualization.vue';
import FormModal from '../ui/FormModal.vue';
import FormField from '../ui/FormField.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import EmptyState from '../ui/EmptyState.vue';
import ConfirmDialog from '../ConfirmDialog.vue';
import ActionButton from '../ui/ActionButton.vue';
import IconButton from '../ui/IconButton.vue';
import BaseCard from '../ui/BaseCard.vue';

const props = defineProps<{
  project: Project;
}>();

const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const steps = ref<FunnelStep[]>([
    { type: 'pageview', match: '' },
    { type: 'pageview', match: '' },
]);
const timeWindow = ref(1800);

const savedFunnels = ref<FunnelDefinition[]>([]);
const selectedFunnelId = ref<string | null>(null);
const result = ref<FunnelResult | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);

// Save dialog state
const showSaveDialog = ref(false);
const saveName = ref('');
const saving = ref(false);
const saveSuccess = ref(false);

// Delete confirmation state
const showDeleteConfirm = ref(false);
const deletingFunnelId = ref<string | null>(null);

// Comparison state
const compareMode = ref(false);
const comparisonLoading = ref(false);
const comparisonResult = ref<FunnelComparisonResult | null>(null);

const SEGMENT_FILTERS = [
  { key: 'device', label: 'Device', options: ['desktop', 'mobile', 'tablet'] },
  { key: 'source', label: 'Source', options: ['direct', 'referral', 'organic', 'social', 'paid'] },
] as const;

const segmentAType = ref('device');
const segmentAValue = ref('desktop');
const segmentBType = ref('device');
const segmentBValue = ref('mobile');

const segmentALabel = computed(() => `${segmentAValue.value}`);
const segmentBLabel = computed(() => `${segmentBValue.value}`);

function toggleCompareMode() {
    compareMode.value = !compareMode.value;
    if (!compareMode.value) {
        comparisonResult.value = null;
    }
}

async function runComparison() {
    if (!selectedFunnelId.value || !props.project) return;
    comparisonLoading.value = true;
    error.value = null;
    try {
        comparisonResult.value = await compareFunnel(
            props.project.id,
            selectedFunnelId.value,
            { [segmentAType.value]: segmentAValue.value },
            { [segmentBType.value]: segmentBValue.value },
            dateRangeParams.value
        );
    } catch (error_) {
        error.value = error_ instanceof Error ? error_.message : 'Comparison failed';
        comparisonResult.value = null;
    } finally {
        comparisonLoading.value = false;
    }
}

function stepDelta(indexInSteps: number): { delta: number; significant: boolean } | null {
    if (!comparisonResult.value) return null;
    const a = comparisonResult.value.segmentA.steps[indexInSteps];
    const b = comparisonResult.value.segmentB.steps[indexInSteps];
    if (!a || !b) return null;
    const delta = b.rate - a.rate;
    return { delta: Math.round(delta * 10) / 10, significant: Math.abs(delta) >= 5 };
}

const overallDelta = computed(() => {
    if (!comparisonResult.value) return null;
    const d = comparisonResult.value.segmentB.overallConversion - comparisonResult.value.segmentA.overallConversion;
    return { delta: Math.round(d * 10) / 10, significant: Math.abs(d) >= 5 };
});

const { loading: funnelsLoading, refresh: loadFunnels } = useAsyncData(
    async () => {
        try {
            savedFunnels.value = await fetchFunnels(props.project.id);
            // Auto-select first funnel if none selected
            if (savedFunnels.value.length > 0 && !selectedFunnelId.value) {
                loadSavedFunnel(savedFunnels.value[0]!.id);
            }
        } catch {
            savedFunnels.value = [];
        }
    },
    [() => props.project.id],
);

async function handleAnalyze() {
    if (!props.project) return;
    // Validate steps have matches
    const validSteps = steps.value.filter(s => s.match.trim());
    if (validSteps.length < 2) {
        error.value = 'At least 2 steps with values are required';
        return;
    }
    loading.value = true;
    error.value = null;
    try {
        result.value = await analyzeFunnel(props.project.id, {
            steps: validSteps,
            timeWindowSeconds: timeWindow.value,
            ...dateRangeParams.value,
        }, filterParams.value);
    } catch (error_) {
        error.value = error_ instanceof Error ? error_.message : 'Analysis failed';
        result.value = null;
    } finally {
        loading.value = false;
    }
}

function handleSave() {
    showSaveDialog.value = true;
    saveName.value = '';
    saveSuccess.value = false;
}

async function confirmSave() {
    if (!props.project || !saveName.value.trim()) return;
    const validSteps = steps.value.filter(s => s.match.trim());
    if (validSteps.length < 2) return;
    saving.value = true;
    try {
        await createFunnel(props.project.id, {
            name: saveName.value.trim(),
            steps: validSteps,
            time_window_seconds: timeWindow.value,
        });
        saveSuccess.value = true;
        setTimeout(() => {
            showSaveDialog.value = false;
            saveSuccess.value = false;
        }, 1000);
        await loadFunnels();
    } catch (error_) {
        error.value = error_ instanceof Error ? error_.message : 'Save failed';
    } finally {
        saving.value = false;
    }
}

function promptDeleteFunnel(funnelId: string) {
    deletingFunnelId.value = funnelId;
    showDeleteConfirm.value = true;
}

async function confirmDeleteFunnel() {
    if (!props.project || !deletingFunnelId.value) return;
    const funnelId = deletingFunnelId.value;
    showDeleteConfirm.value = false;
    try {
        await deleteFunnel(props.project.id, funnelId);
        if (selectedFunnelId.value === funnelId) {
            selectedFunnelId.value = null;
            result.value = null;
        }
        await loadFunnels();
    } catch (error_) {
        error.value = error_ instanceof Error ? error_.message : 'Failed to delete funnel';
    } finally {
        deletingFunnelId.value = null;
    }
}

async function loadSavedFunnel(funnelId: string) {
    const funnel = savedFunnels.value.find(f => f.id === funnelId);
    if (!funnel || !props.project) return;
    selectedFunnelId.value = funnelId;
    steps.value = [...funnel.steps];
    timeWindow.value = funnel.time_window_seconds;
    // Auto-analyze the loaded funnel
    loading.value = true;
    error.value = null;
    try {
        result.value = await fetchFunnelResults(props.project.id, funnelId, dateRangeParams.value, filterParams.value);
    } catch (error_) {
        error.value = error_ instanceof Error ? error_.message : 'Failed to load results';
        result.value = null;
    } finally {
        loading.value = false;
    }
}

function newFunnel() {
    selectedFunnelId.value = null;
    steps.value = [
        { type: 'pageview', match: '' },
        { type: 'pageview', match: '' },
    ];
    timeWindow.value = 1800;
    result.value = null;
    error.value = null;
}

function handleExportCsv() {
  if (!result.value?.steps?.length) return;
  const funnelSteps = result.value.steps.map(s => ({
    name: s.name || 'Step',
    count: s.count,
    rate: s.rate ?? 0,
    dropoff: s.dropoff ?? 0,
  }));
  const funnelName = selectedFunnelId.value
    ? savedFunnels.value.find(f => f.id === selectedFunnelId.value)?.name || 'funnel'
    : 'funnel';
  exportFunnelAsCsv(funnelSteps, `${funnelName}-results`);
}

watch([dateRangeParams, filterParams], () => {
  loadFunnels();
  if (selectedFunnelId.value) {
    loadSavedFunnel(selectedFunnelId.value);
  } else if (result.value) {
    handleAnalyze();
  }
});
</script>

<template>
  <div tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">
    <!-- Saved Funnels Selector -->
    <BaseCard title="Saved Funnels">
      <template #header-action>
        <ActionButton variant="secondary" size="xs" @click="newFunnel">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg></template>
          New Funnel
        </ActionButton>
      </template>
      <div v-if="funnelsLoading" class="flex flex-wrap gap-2 animate-pulse">
        <div v-for="i in 3" :key="i" class="h-8 bg-surface-raised rounded-lg" :style="{ width: (80 + i * 20) + 'px' }"></div>
      </div>
      <EmptyState v-else-if="savedFunnels.length === 0" icon="inbox" title="No saved funnels yet" message="Build one below and save it." />
      <div v-else class="flex flex-wrap gap-2">
        <div
          v-for="funnel in savedFunnels"
          :key="funnel.id"
          :class="[
            'flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors',
            selectedFunnelId === funnel.id
              ? 'bg-accent-bg border-primary text-text-primary'
              : 'bg-surface-alt/50 border-border-default text-text-secondary hover:border-border-input'
          ]"
          @click="loadSavedFunnel(funnel.id)"
        >
          <span class="text-sm">{{ funnel.name }}</span>
          <span class="text-xs text-text-faint">{{ funnel.steps.length }} steps</span>
          <IconButton label="Delete funnel" variant="danger" @click.stop="promptDeleteFunnel(funnel.id)" class="ml-1">&times;</IconButton>
        </div>
      </div>
    </BaseCard>

    <!-- Funnel Builder -->
    <BaseCard :title="selectedFunnelId ? 'Edit Funnel' : 'Build Funnel'">
      <FunnelBuilder
        :steps="steps"
        :time-window="timeWindow"
        @update:steps="steps = $event"
        @update:time-window="timeWindow = $event"
        @analyze="handleAnalyze"
        @save="handleSave"
      />
      <AlertBanner v-if="error" variant="error" class="mt-3">{{ error }}</AlertBanner>
    </BaseCard>

    <!-- Funnel Visualization -->
    <BaseCard title="Results">
      <template #header-action>
        <div class="flex items-center gap-2">
          <ActionButton v-if="selectedFunnelId" :variant="compareMode ? 'primary' : 'secondary'" size="xs" @click="toggleCompareMode">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V10" /><path d="M12 20V4" /><path d="M6 20v-6" /></svg></template>
            Compare
          </ActionButton>
          <ActionButton v-if="result?.steps?.length" variant="secondary" size="xs" @click="handleExportCsv">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg></template>
            Export CSV
          </ActionButton>
        </div>
      </template>

      <!-- Comparison segment selectors -->
      <div v-if="compareMode" class="mb-4 p-3 bg-surface-alt/50 rounded-lg border border-border-default">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-3">
          <div>
            <label class="text-xs font-medium text-text-muted block mb-1">Segment A</label>
            <div class="flex gap-2">
              <select
                v-model="segmentAType"
                class="flex-1 text-sm bg-surface-alt border border-border-input rounded-lg px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option v-for="f in SEGMENT_FILTERS" :key="f.key" :value="f.key">{{ f.label }}</option>
              </select>
              <select
                v-model="segmentAValue"
                class="flex-1 text-sm bg-surface-alt border border-border-input rounded-lg px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option v-for="opt in SEGMENT_FILTERS.find(f => f.key === segmentAType)?.options" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </div>
          </div>
          <div>
            <label class="text-xs font-medium text-text-muted block mb-1">Segment B</label>
            <div class="flex gap-2">
              <select
                v-model="segmentBType"
                class="flex-1 text-sm bg-surface-alt border border-border-input rounded-lg px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option v-for="f in SEGMENT_FILTERS" :key="f.key" :value="f.key">{{ f.label }}</option>
              </select>
              <select
                v-model="segmentBValue"
                class="flex-1 text-sm bg-surface-alt border border-border-input rounded-lg px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option v-for="opt in SEGMENT_FILTERS.find(f => f.key === segmentBType)?.options" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </div>
          </div>
        </div>
        <ActionButton variant="primary" size="sm" :loading="comparisonLoading" @click="runComparison">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3" /></svg></template>
          {{ comparisonLoading ? 'Comparing...' : 'Run Comparison' }}
        </ActionButton>
      </div>

      <!-- Comparison Results (side-by-side) -->
      <div v-if="compareMode && comparisonResult" class="space-y-1">
        <!-- Header row -->
        <div class="flex items-center gap-2 pb-2 border-b border-border-default mb-2">
          <div class="w-32 sm:w-40 flex-shrink-0"></div>
          <div class="text-label flex-1 text-center text-primary-text">{{ segmentALabel }}</div>
          <div class="text-label flex-1 text-center text-success-text">{{ segmentBLabel }}</div>
          <div class="text-label w-20 text-center">Delta</div>
        </div>

        <!-- Step rows -->
        <div v-for="(stepA, index) in comparisonResult.segmentA.steps" :key="index" class="flex items-center gap-2 py-1.5">
          <div class="w-32 sm:w-40 flex-shrink-0 text-sm text-text-secondary truncate" :title="stepA.name">
            {{ stepA.name }}
          </div>
          <!-- Segment A bar + count -->
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <div class="flex-1 h-6 bg-surface-raised/30 rounded overflow-hidden">
                <div class="h-full bg-primary/80 rounded transition-all duration-500" :style="{ width: stepA.rate + '%' }"></div>
              </div>
              <span class="text-xs text-text-muted w-16 text-right">{{ formatNumber(stepA.count) }} <span class="text-text-faint">{{ stepA.rate.toFixed(1) }}%</span></span>
            </div>
          </div>
          <!-- Segment B bar + count -->
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <div class="flex-1 h-6 bg-surface-raised/30 rounded overflow-hidden">
                <div class="h-full bg-success-border/80 rounded transition-all duration-500" :style="{ width: (comparisonResult.segmentB.steps[index]?.rate ?? 0) + '%' }"></div>
              </div>
              <span class="text-xs text-text-muted w-16 text-right">{{ formatNumber(comparisonResult.segmentB.steps[index]?.count ?? 0) }} <span class="text-text-faint">{{ (comparisonResult.segmentB.steps[index]?.rate ?? 0).toFixed(1) }}%</span></span>
            </div>
          </div>
          <!-- Delta -->
          <div class="w-20 text-center">
            <span
              v-if="stepDelta(index)"
              :class="[
                'text-xs font-bold px-1.5 py-0.5 rounded',
                stepDelta(index)!.significant && stepDelta(index)!.delta > 0 ? 'text-success-text bg-success-bg' :
                stepDelta(index)!.significant && stepDelta(index)!.delta < 0 ? 'text-error-text bg-error-bg' :
                'text-text-muted'
              ]"
            >
              {{ stepDelta(index)!.delta > 0 ? '+' : '' }}{{ stepDelta(index)!.delta }}%
            </span>
          </div>
        </div>

        <!-- Overall comparison -->
        <div class="pt-4 mt-2 border-t border-border-default">
          <div class="flex items-center gap-2">
            <div class="text-label w-32 sm:w-40 flex-shrink-0">Overall</div>
            <div class="flex-1 text-center">
              <span class="text-xl font-extrabold" :class="comparisonResult.segmentA.overallConversion >= 10 ? 'text-success-text' : comparisonResult.segmentA.overallConversion >= 5 ? 'text-warning-text' : 'text-error-text'">
                {{ comparisonResult.segmentA.overallConversion.toFixed(1) }}%
              </span>
              <div class="text-xs text-text-faint">{{ formatNumber(comparisonResult.segmentA.totalSessions) }} sessions</div>
            </div>
            <div class="flex-1 text-center">
              <span class="text-xl font-extrabold" :class="comparisonResult.segmentB.overallConversion >= 10 ? 'text-success-text' : comparisonResult.segmentB.overallConversion >= 5 ? 'text-warning-text' : 'text-error-text'">
                {{ comparisonResult.segmentB.overallConversion.toFixed(1) }}%
              </span>
              <div class="text-xs text-text-faint">{{ formatNumber(comparisonResult.segmentB.totalSessions) }} sessions</div>
            </div>
            <div class="w-20 text-center">
              <span
                v-if="overallDelta"
                :class="[
                  'text-sm font-bold px-2 py-0.5 rounded',
                  overallDelta.significant && overallDelta.delta > 0 ? 'text-success-text bg-success-bg' :
                  overallDelta.significant && overallDelta.delta < 0 ? 'text-error-text bg-error-bg' :
                  'text-text-muted'
                ]"
              >
                {{ overallDelta.delta > 0 ? '+' : '' }}{{ overallDelta.delta }}%
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Comparison loading -->
      <div v-else-if="compareMode && comparisonLoading" class="space-y-3 animate-pulse">
        <div v-for="i in 4" :key="i" class="flex items-center gap-3">
          <div class="w-32 h-4 bg-surface-raised rounded flex-shrink-0"></div>
          <div class="flex-1 h-6 bg-surface-raised/50 rounded"></div>
          <div class="flex-1 h-6 bg-surface-raised/50 rounded"></div>
          <div class="w-20 h-4 bg-surface-raised rounded"></div>
        </div>
      </div>

      <!-- Standard results (non-compare mode) -->
      <FunnelVisualization v-if="!compareMode" :result="result" :loading="loading" />
    </BaseCard>

    <!-- Save Dialog -->
    <FormModal :show="showSaveDialog" title="Save Funnel" @close="showSaveDialog = false">
      <div v-if="saveSuccess" class="text-success-text text-sm font-medium mb-4">Saved!</div>
      <template v-else>
        <FormField id="funnels-save-name" label="Funnel name" v-model="saveName" placeholder="Funnel name..." class="mb-4" @keydown.enter="confirmSave" />
      </template>
      <template v-if="!saveSuccess" #footer>
        <ActionButton variant="secondary" size="sm" @click="showSaveDialog = false"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
        <ActionButton variant="primary" size="sm" :disabled="!saveName.trim()" :loading="saving" @click="confirmSave">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
          {{ saving ? 'Saving...' : 'Save' }}
        </ActionButton>
      </template>
    </FormModal>

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showDeleteConfirm"
      title="Delete Funnel"
      message="Are you sure you want to delete this funnel? This action cannot be undone."
      confirm-label="Delete"
      variant="danger"
      @confirm="confirmDeleteFunnel"
      @cancel="showDeleteConfirm = false; deletingFunnelId = null"
    />
  </div>
</template>
