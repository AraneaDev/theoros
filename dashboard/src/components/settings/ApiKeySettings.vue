<script lang="ts" setup>
import { ref, watch } from 'vue';
import { rotateApiKey, revokePreviousKey, fetchKeyStatus, type Project } from '../../api';
import { useToast } from '../../composables/useToast';
import BaseCard from '../ui/BaseCard.vue';
import SectionHeader from '../ui/SectionHeader.vue';
import FormField from '../ui/FormField.vue';
import ActionButton from '../ui/ActionButton.vue';

const toast = useToast();

const props = defineProps<{
  project: Project;
  canEdit: boolean;
}>();

const keyCopied = ref(false);
const keyStatus = ref<{ key_rotated_at: string | null; previous_key_expires_at: string | null; has_previous_key: boolean } | null>(null);
const keyRotating = ref(false);
const keyRevoking = ref(false);
const selectedGracePeriod = ref(24);

async function loadKeyStatus() {
  try {
    keyStatus.value = await fetchKeyStatus(props.project.id);
  } catch {
    keyStatus.value = null;
  }
}

watch(() => props.project.id, () => {
  if (props.canEdit) loadKeyStatus();
}, { immediate: true });

async function copyApiKey() {
  try {
    await navigator.clipboard.writeText(props.project.api_key);
    keyCopied.value = true;
    setTimeout(() => { keyCopied.value = false; }, 2000);
  } catch {
    toast.error('Failed to copy');
  }
}

async function handleRotateKey() {
  keyRotating.value = true;
  try {
    const result = await rotateApiKey(props.project.id, selectedGracePeriod.value);
    toast.success(`API key rotated${result.gracePeriodHours > 0 ? ` (old key valid for ${result.gracePeriodHours}h)` : ''}`);
    await loadKeyStatus();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to rotate key');
  } finally {
    keyRotating.value = false;
  }
}

async function handleRevokeKey() {
  keyRevoking.value = true;
  try {
    await revokePreviousKey(props.project.id);
    toast.success('Previous key revoked');
    await loadKeyStatus();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to revoke key');
  } finally {
    keyRevoking.value = false;
  }
}

function formatGraceRemaining(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return 'Expired';
  const hours = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  if (hours > 0) return `${hours}h ${mins}m remaining`;
  return `${mins}m remaining`;
}
</script>

<template>
  <BaseCard title="API Key" description="Manage your project's API key for the tracking SDK.">
    <div class="space-y-4">
      <!-- Current key -->
      <div class="bg-surface-alt/50 rounded-lg p-3">
        <SectionHeader title="Current Key" level="h4" />
        <div class="flex items-center gap-2 mt-2">
          <code class="text-sm text-text-primary font-mono truncate flex-1 select-all">{{ project.api_key || 'Loading...' }}</code>
          <ActionButton variant="secondary" size="xs" class="flex-shrink-0" @click="copyApiKey">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg></template>
            {{ keyCopied ? 'Copied!' : 'Copy' }}
          </ActionButton>
        </div>
        <div v-if="keyStatus?.key_rotated_at" class="text-xs text-text-faint mt-1">
          Rotated {{ new Date(keyStatus.key_rotated_at).toLocaleDateString() }}
        </div>
      </div>

      <!-- Previous key warning -->
      <div v-if="keyStatus?.has_previous_key" class="bg-warning-bg-subtle rounded-lg p-3 border border-warning-border-subtle">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-label text-warning-text">Previous Key Active</div>
            <div class="text-xs text-warning-text mt-1">{{ formatGraceRemaining(keyStatus.previous_key_expires_at!) }}</div>
          </div>
          <ActionButton variant="danger" size="sm" :loading="keyRevoking" @click="handleRevokeKey">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg></template>
            Revoke Now
          </ActionButton>
        </div>
      </div>

      <!-- Rotate -->
      <div class="border-t border-border-default pt-3">
        <SectionHeader title="Rotate Key" level="h4" />
        <p class="text-xs text-text-faint mb-3 mt-1">Generate a new API key. The old key remains valid during the grace period.</p>
        <div class="flex items-center gap-2 mb-3">
          <FormField
            label="Grace period:"
            id="settings-grace-period"
            type="select"
            :model-value="String(selectedGracePeriod)"
            @update:model-value="selectedGracePeriod = Number($event)"
          >
            <option value="0">Immediate</option>
            <option value="1">1 hour</option>
            <option value="24">24 hours</option>
            <option value="168">7 days</option>
          </FormField>
        </div>
        <ActionButton variant="primary" size="sm" :loading="keyRotating" @click="handleRotateKey">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg></template>
          Rotate API Key
        </ActionButton>
      </div>
    </div>
  </BaseCard>
</template>
