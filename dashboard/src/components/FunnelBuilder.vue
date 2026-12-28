<script lang="ts" setup>
import type { FunnelStep } from '../api';
import ActionButton from './ui/ActionButton.vue';
import FormField from './ui/FormField.vue';
import IconButton from './ui/IconButton.vue';

const props = defineProps<{
  steps: FunnelStep[];
  timeWindow: number;
}>();

const emit = defineEmits<{
  'update:steps': [steps: FunnelStep[]];
  'update:timeWindow': [timeWindow: number];
  analyze: [];
  save: [];
}>();

const stepTypes: Array<{ value: FunnelStep['type']; label: string; placeholder: string }> = [
    { value: 'pageview', label: 'Page visit', placeholder: 'e.g. /pricing' },
    { value: 'click', label: 'Click', placeholder: 'e.g. Sign Up button' },
    { value: 'custom', label: 'Custom event', placeholder: 'e.g. purchase_complete' },
    { value: 'form', label: 'Form submit', placeholder: 'e.g. signup-form' },
];

const timeWindowOptions = [
    { value: 1800, label: '30 min' },
    { value: 3600, label: '1 hour' },
    { value: 86400, label: '24 hours' },
    { value: 604800, label: '7 days' },
];

function updateStep(index: number, field: keyof FunnelStep, value: string) {
    const newSteps = [...props.steps];
    const current = newSteps[index]!;
    newSteps[index] = { ...current, [field]: value } as FunnelStep;
    emit('update:steps', newSteps);
}

function removeStep(index: number) {
    if (props.steps.length <= 2) return;
    const newSteps = props.steps.filter((_, i) => i !== index);
    emit('update:steps', newSteps);
}

function addStep() {
    if (props.steps.length >= 10) return;
    emit('update:steps', [...props.steps, { type: 'pageview', match: '' }]);
}

function placeholderFor(type: FunnelStep['type']): string {
    return stepTypes.find(t => t.value === type)?.placeholder ?? '';
}
</script>

<template>
  <div class="space-y-3">
    <!-- Steps -->
    <div v-for="(step, index) in steps" :key="index" class="flex items-center gap-2">
      <!-- Step number badge -->
      <div class="w-7 h-7 rounded-full bg-primary text-on-primary text-xs font-bold flex items-center justify-center flex-shrink-0">
        {{ index + 1 }}
      </div>

      <!-- Type select -->
      <FormField :id="'funnel-step-type-' + index" type="select" :model-value="step.type" @update:model-value="updateStep(index, 'type', $event)" class="w-36 flex-shrink-0" aria-label="Step type">
        <option v-for="st in stepTypes" :key="st.value" :value="st.value">{{ st.label }}</option>
      </FormField>

      <!-- Value input -->
      <FormField :id="'funnel-step-match-' + index" :model-value="step.match" @update:model-value="updateStep(index, 'match', $event)" :placeholder="placeholderFor(step.type)" class="flex-1" aria-label="Match value" />

      <!-- Remove button -->
      <IconButton v-if="steps.length > 2" label="Remove step" @click="removeStep(index)">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </IconButton>
      <div v-else class="w-7 flex-shrink-0"></div>
    </div>

    <!-- Add Step -->
    <ActionButton
      @click="addStep"
      :disabled="steps.length >= 10"
      variant="secondary"
      size="xs"
    >
      <template #icon>
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
      </template>
      Add Step
    </ActionButton>

    <!-- Controls row -->
    <div class="flex items-center justify-between pt-2 border-t border-border-default">
      <div class="flex items-center gap-2">
        <label for="funnel-time-window" class="text-xs text-text-muted">Time window:</label>
        <FormField id="funnel-time-window" type="select" :model-value="timeWindow" @update:model-value="emit('update:timeWindow', Number($event))">
          <option v-for="opt in timeWindowOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </FormField>
      </div>
      <div class="flex items-center gap-2">
        <ActionButton
          @click="emit('save')"
          variant="secondary"
          size="sm"
        >
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
          Save
        </ActionButton>
        <ActionButton
          @click="emit('analyze')"
          variant="primary"
          size="sm"
        >
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3" /></svg></template>
          Analyze
        </ActionButton>
      </div>
    </div>
  </div>
</template>
