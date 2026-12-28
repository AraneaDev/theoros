<script lang="ts" setup>
import { ref, watch } from 'vue';
import { updateSilenceThreshold, type Project, type ProjectSettings } from '../../api';
import { useToast } from '../../composables/useToast';
import ActionButton from '../ui/ActionButton.vue';
import BaseCard from '../ui/BaseCard.vue';
import FormField from '../ui/FormField.vue';

const toast = useToast();

const props = defineProps<{
  project: Project;
  settings: ProjectSettings | null;
  canEdit: boolean;
}>();

const silenceThreshold = ref(360);
const savingThreshold = ref(false);
const saveError = ref('');

watch(() => props.settings, (s) => {
  if (s) silenceThreshold.value = s.silence_threshold_minutes;
}, { immediate: true });

async function saveThreshold() {
  savingThreshold.value = true;
  saveError.value = '';
  try {
    await updateSilenceThreshold(props.project.id, silenceThreshold.value);
    toast.success('Silence threshold updated');
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to update threshold';
    saveError.value = msg;
    toast.error(msg);
  } finally {
    savingThreshold.value = false;
  }
}

const thresholdPresets = [
  { label: '15m', value: 15 },
  { label: '1h', value: 60 },
  { label: '6h', value: 360 },
  { label: '12h', value: 720 },
  { label: '24h', value: 1440 },
];
</script>

<template>
  <BaseCard title="Uptime Monitoring" description="Configure silence detection and downtime alerts.">
    <div class="space-y-3">
      <div>
        <label class="text-label block mb-1">Silence Threshold</label>
        <p class="text-xs text-text-faint mb-3">Project is marked "silent" after this many minutes without events.</p>
      </div>

      <!-- Presets -->
      <div class="flex flex-wrap gap-2">
        <button
          v-for="preset in thresholdPresets"
          :key="preset.value"
          @click="silenceThreshold = preset.value"
          :class="[
            'text-xs px-2.5 py-1 rounded border transition-colors',
            silenceThreshold === preset.value
              ? 'bg-accent-bg-strong border-primary text-primary-text'
              : 'bg-surface-alt/50 border-border-input text-text-muted hover:text-text-secondary hover:bg-surface-hover'
          ]"
        >{{ preset.label }}</button>
      </div>

      <!-- Slider + input -->
      <div class="flex items-center gap-3">
        <input
          type="range"
          v-model.number="silenceThreshold"
          min="5"
          max="1440"
          step="5"
          :disabled="!canEdit"
          class="flex-1 accent-primary"
        />
        <div class="flex items-center gap-1">
          <FormField type="number" :model-value="silenceThreshold" @update:model-value="silenceThreshold = Number($event)" min="5" max="1440" :disabled="!canEdit" class="w-20" />
          <span class="text-xs text-text-faint">min</span>
        </div>
      </div>

      <ActionButton v-if="canEdit" variant="primary" size="xs" :loading="savingThreshold" @click="saveThreshold">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
        Save Threshold
      </ActionButton>
    </div>
  </BaseCard>
</template>
