<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import {
  fetchAnomalyConfig, updateAnomalyConfig, fetchWebhooks,
  type Project, type Webhook,
} from '../../api';
import type { AnomalyConfig, AnomalyMetric } from '../../api';
import { useToast } from '../../composables/useToast';
import ActionButton from '../ui/ActionButton.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import BaseCard from '../ui/BaseCard.vue';
import FormField from '../ui/FormField.vue';
import ToggleSwitch from '../ui/ToggleSwitch.vue';

const toast = useToast();

const props = defineProps<{
  project: Project;
  canEdit: boolean;
}>();

const anomalyMetrics: { key: AnomalyMetric; label: string }[] = [
  { key: 'traffic', label: 'Traffic' },
  { key: 'conversion', label: 'Conversion' },
  { key: 'performance', label: 'Performance' },
];

const cooldownOptions = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hour', value: 60 },
  { label: '2 hours', value: 120 },
  { label: '4 hours', value: 240 },
];

const anomalyConfigs = ref<AnomalyConfig[]>([
  { metric: 'traffic', enabled: false, threshold_pct: 30, cooldown_minutes: 60 },
  { metric: 'conversion', enabled: false, threshold_pct: 30, cooldown_minutes: 60 },
  { metric: 'performance', enabled: false, threshold_pct: 30, cooldown_minutes: 60 },
]);
const anomalyLoading = ref(false);
const anomalySaving = ref(false);

const webhooks = ref<Webhook[]>([]);
const anomalyWebhookCount = computed(() =>
  webhooks.value.filter(w => w.events?.some(e => e.startsWith('anomaly:'))).length
);

async function loadAnomalyConfig() {
  anomalyLoading.value = true;
  try {
    const configs = await fetchAnomalyConfig(props.project.id);
    if (configs.length > 0) {
      for (const serverConfig of configs) {
        const idx = anomalyConfigs.value.findIndex(c => c.metric === serverConfig.metric);
        if (idx !== -1) {
          anomalyConfigs.value[idx] = { ...serverConfig };
        }
      }
    }
  } catch {
    // Keep defaults on error
  } finally {
    anomalyLoading.value = false;
  }
}

async function loadWebhooks() {
  try {
    webhooks.value = await fetchWebhooks(props.project.id);
  } catch {
    webhooks.value = [];
  }
}

async function saveAnomalyConfig() {
  anomalySaving.value = true;
  try {
    const result = await updateAnomalyConfig(props.project.id, anomalyConfigs.value);
    anomalyConfigs.value = result;
    toast.success('Anomaly detection settings saved');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to save anomaly config');
  } finally {
    anomalySaving.value = false;
  }
}

watch(() => props.project.id, () => {
  if (props.canEdit) {
    loadAnomalyConfig();
    loadWebhooks();
  }
}, { immediate: true });
</script>

<template>
  <BaseCard title="Anomaly Detection" description="Get alerted when metrics deviate significantly from their 7-day baseline (checked every 15 min).">
    <div class="space-y-4">
      <!-- Webhook dependency note -->
      <AlertBanner :variant="anomalyWebhookCount > 0 ? 'info' : 'warning'">
        <span v-if="anomalyWebhookCount > 0">Anomaly alerts are delivered to <strong>{{ anomalyWebhookCount }}</strong> webhook{{ anomalyWebhookCount > 1 ? 's' : '' }} subscribed to anomaly events. Configure webhooks above.</span>
        <span v-else>No webhooks subscribed to anomaly events. <strong>Add a webhook above</strong> and select one or more anomaly event types to receive alerts.</span>
      </AlertBanner>

      <div v-if="anomalyLoading" class="flex items-center gap-2 text-sm text-text-faint py-4">
        <div class="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        Loading anomaly config...
      </div>
      <template v-else>
        <div
          v-for="metricDef in anomalyMetrics"
          :key="metricDef.key"
          class="flex flex-col sm:flex-row sm:items-center gap-3 py-3 border-b border-border-default/50 last:border-b-0"
        >
          <!-- Toggle -->
          <ToggleSwitch
            :model-value="anomalyConfigs.find(c => c.metric === metricDef.key)?.enabled ?? false"
            @update:model-value="(v: boolean) => { const cfg = anomalyConfigs.find(c => c.metric === metricDef.key); if (cfg) cfg.enabled = v; }"
            class="flex-shrink-0"
          />

          <!-- Metric label -->
          <span class="text-sm text-text-secondary font-medium min-w-[100px]">{{ metricDef.label }}</span>

          <!-- Threshold -->
          <div class="flex items-center gap-2 flex-1">
            <label class="text-xs text-text-faint flex-shrink-0">Threshold:</label>
            <input
              type="range"
              :value="anomalyConfigs.find(c => c.metric === metricDef.key)?.threshold_pct"
              @input="(e: Event) => { const cfg = anomalyConfigs.find(c => c.metric === metricDef.key); if (cfg) cfg.threshold_pct = parseInt((e.target as HTMLInputElement).value); }"
              min="10"
              max="90"
              step="5"
              class="flex-1 accent-primary"
            />
            <span class="text-xs text-text-secondary font-mono w-10 text-right">{{ anomalyConfigs.find(c => c.metric === metricDef.key)?.threshold_pct }}%</span>
          </div>

          <!-- Cooldown -->
          <div class="flex items-center gap-2 flex-shrink-0">
            <label class="text-xs text-text-faint">Cooldown:</label>
            <FormField type="select" :model-value="anomalyConfigs.find(c => c.metric === metricDef.key)?.cooldown_minutes" @update:model-value="(v: string) => { const cfg = anomalyConfigs.find(c => c.metric === metricDef.key); if (cfg) cfg.cooldown_minutes = parseInt(v); }">
              <option v-for="opt in cooldownOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </FormField>
          </div>
        </div>

        <ActionButton variant="primary" size="xs" :loading="anomalySaving" @click="saveAnomalyConfig">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
          Save Anomaly Settings
        </ActionButton>
      </template>
    </div>
  </BaseCard>
</template>
