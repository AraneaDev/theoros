<script lang="ts" setup>
import { ref } from 'vue';
import { useAsyncData } from '../../composables/useAsyncData';
import { fetchFingerprintRules, createFingerprintRule, deleteFingerprintRule, type FingerprintRule, type Project } from '../../api';
import ActionButton from '../ui/ActionButton.vue';
import BaseCard from '../ui/BaseCard.vue';
import FormField from '../ui/FormField.vue';
import EmptyState from '../ui/EmptyState.vue';

const props = defineProps<{
  project: Project;
  canEdit: boolean;
}>();

const rules = ref<FingerprintRule[]>([]);

// Create form
const showForm = ref(false);
const formPattern = ref('');
const formGroupName = ref('');
const formPriority = ref(0);
const creating = ref(false);
const formError = ref<string | null>(null);

// Delete state
const deletingId = ref<string | null>(null);

const { loading, error, refresh: loadRules } = useAsyncData(
  async () => {
    rules.value = await fetchFingerprintRules(props.project.id);
  },
  [() => props.project.id],
);

function validateRegex(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

async function handleCreate() {
  if (!formPattern.value.trim() || !formGroupName.value.trim()) return;
  if (!validateRegex(formPattern.value)) {
    formError.value = 'Invalid regex pattern';
    return;
  }
  creating.value = true;
  formError.value = null;
  try {
    await createFingerprintRule(props.project.id, {
      pattern: formPattern.value.trim(),
      group_name: formGroupName.value.trim(),
      priority: formPriority.value,
    });
    showForm.value = false;
    formPattern.value = '';
    formGroupName.value = '';
    formPriority.value = 0;
    await loadRules();
  } catch (error_) {
    formError.value = error_ instanceof Error ? error_.message : 'Failed to create rule';
  } finally {
    creating.value = false;
  }
}

async function handleDelete(id: string) {
  deletingId.value = id;
  try {
    await deleteFingerprintRule(props.project.id, id);
    rules.value = rules.value.filter(r => r.id !== id);
  } catch {
    // silent
  } finally {
    deletingId.value = null;
  }
}
</script>

<template>
  <BaseCard title="Fingerprint Rules" description="Group errors by custom regex patterns">
    <template #header-action>
      <ActionButton v-if="canEdit && !showForm" size="xs" @click="showForm = true">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M12 5v14m-7-7h14" /></svg></template>
        Add Rule
      </ActionButton>
    </template>

    <!-- Create Form -->
    <div v-if="showForm" class="mb-4 p-3 bg-surface-raised rounded-lg border border-border-default space-y-3">
      <FormField
        label="Regex Pattern"
        :model-value="formPattern"
        @update:model-value="formPattern = $event"
        placeholder="e.g. .*TypeError.*"
      />
      <FormField
        label="Group Name"
        :model-value="formGroupName"
        @update:model-value="formGroupName = $event"
        placeholder="e.g. Type Errors"
      />
      <FormField
        label="Priority (higher = matched first)"
        type="number"
        :model-value="String(formPriority)"
        @update:model-value="formPriority = Number($event)"
      />
      <div v-if="formError" class="text-xs text-error-text">{{ formError }}</div>
      <div class="flex gap-2">
        <ActionButton :loading="creating" :disabled="!formPattern.trim() || !formGroupName.trim()" @click="handleCreate">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M12 5v14m-7-7h14" /></svg></template>
          Create
        </ActionButton>
        <ActionButton variant="secondary" @click="showForm = false"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="text-xs text-text-faint animate-pulse py-4 text-center">Loading rules...</div>

    <!-- Error -->
    <div v-else-if="error" class="text-xs text-error-text py-4 text-center">{{ error }}</div>

    <!-- Empty -->
    <EmptyState v-else-if="rules.length === 0" icon="filter" message="No fingerprint rules configured" />

    <!-- List -->
    <div v-else class="space-y-2">
      <div v-for="rule in rules" :key="rule.id" class="flex items-center justify-between p-2 rounded-lg bg-surface-raised">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <code class="text-xs font-mono text-text-primary truncate">{{ rule.pattern }}</code>
            <span class="text-2xs px-1.5 py-0.5 rounded-lg bg-primary/10 text-primary flex-shrink-0">{{ rule.group_name }}</span>
          </div>
          <div class="text-2xs text-text-faint mt-0.5">Priority: {{ rule.priority }}</div>
        </div>
        <button
          v-if="canEdit"
          @click="handleDelete(rule.id)"
          :disabled="deletingId === rule.id"
          class="text-xs text-error-text hover:text-error-text transition-colors p-1 flex-shrink-0"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
        </button>
      </div>
    </div>
  </BaseCard>
</template>
