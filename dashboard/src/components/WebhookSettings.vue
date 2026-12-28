<script lang="ts" setup>
import { ref, watch, nextTick } from 'vue';
import { useAsyncData } from '../composables/useAsyncData';
import { fetchWebhooks, createWebhook, deleteWebhook, testWebhook, reEnableWebhook, type Webhook, type WebhookType } from '../api';
import type { Project } from '../api';
import FormModal from './ui/FormModal.vue';
import FormField from './ui/FormField.vue';
import EmptyState from './ui/EmptyState.vue';
import DataTable from './ui/DataTable.vue';
import type { DataTableColumn } from './ui/DataTable.vue';
import IconButton from './ui/IconButton.vue';
import ActionButton from './ui/ActionButton.vue';
import AlertBanner from './ui/AlertBanner.vue';
import SkeletonLoader from './SkeletonLoader.vue';

const props = defineProps<{
  project: Project;
}>();

const webhooks = ref<Webhook[]>([]);

// Form state
const showForm = ref(false);
const webhookUrlRef = ref<HTMLInputElement | null>(null);
const formUrl = ref('');
const formSecret = ref('');
const formEvents = ref<string[]>([]);
const formType = ref<WebhookType>('generic');
const formSaving = ref(false);
const formError = ref<string | null>(null);

const PLATFORM_OPTIONS: { value: WebhookType; label: string; icon: string }[] = [
  { value: 'slack', label: 'Slack', icon: '#' },
  { value: 'discord', label: 'Discord', icon: 'D' },
  { value: 'teams', label: 'Teams', icon: 'T' },
  { value: 'google_chat', label: 'Google Chat', icon: 'G' },
  { value: 'generic', label: 'Generic', icon: '{ }' },
];

function detectTypeFromUrl(url: string): WebhookType {
  try {
    const hostname = new URL(url).hostname;
    if (hostname === 'hooks.slack.com') return 'slack';
    if (hostname === 'discord.com' || hostname === 'discordapp.com') return 'discord';
    if (hostname.endsWith('.logic.azure.com') || hostname.endsWith('.webhook.office.com')) return 'teams';
    if (hostname === 'chat.googleapis.com') return 'google_chat';
  } catch { /* invalid URL */ }
  return 'generic';
}

function platformLabel(type: WebhookType | string): string {
  const opt = PLATFORM_OPTIONS.find(p => p.value === type);
  return opt?.label ?? 'Generic';
}

function platformBadgeClass(type: WebhookType | string): string {
  switch (type) {
    case 'slack': { return 'bg-[#4A154B]/20 text-[#E01E5A]';
    }
    case 'discord': { return 'bg-[#5865F2]/20 text-[#5865F2]';
    }
    case 'teams': { return 'bg-[#6264A7]/20 text-[#6264A7]';
    }
    case 'google_chat': { return 'bg-[#1a73e8]/20 text-[#1a73e8]';
    }
    default: { return 'bg-surface-raised text-text-muted';
    }
  }
}

// Delete confirmation
const showDeleteConfirm = ref(false);
const deletingWebhookId = ref<string | null>(null);

// Focus trap handled by FormModal component

// Test state
const testingWebhookId = ref<string | null>(null);
const testResult = ref<{ webhookId: string; success: boolean; message: string } | null>(null);

// Re-enable state
const reEnablingWebhookId = ref<string | null>(null);

const BACKOFF_HOURS = [1, 4, 24];

function getNextProbeText(webhook: Webhook): string {
  if (!webhook.disabled_at) return '';
  const attempts = webhook.recovery_attempts ?? 0;
  const hours = attempts < BACKOFF_HOURS.length ? BACKOFF_HOURS[attempts]! : 24;
  const disabledAt = new Date(webhook.disabled_at).getTime();
  const nextProbe = disabledAt + hours * 60 * 60 * 1000;
  const diffMs = nextProbe - Date.now();
  if (diffMs <= 0) return 'Probe due now';
  const diffH = Math.floor(diffMs / (60 * 60 * 1000));
  const diffM = Math.ceil((diffMs % (60 * 60 * 1000)) / (60 * 1000));
  if (diffH > 0) return `Next probe in ~${diffH}h ${diffM}m`;
  return `Next probe in ~${diffM}m`;
}

async function handleReEnable(webhookId: string) {
  if (!props.project) return;
  reEnablingWebhookId.value = webhookId;
  try {
    await reEnableWebhook(props.project.id, webhookId);
    await loadWebhooks();
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : 'Failed to re-enable webhook';
  } finally {
    reEnablingWebhookId.value = null;
  }
}

const availableEvents = [
  { value: 'uptime:silent', label: 'Uptime Silent', description: 'No events received within silence threshold' },
  { value: 'error:spike', label: 'Error Spike', description: 'Sudden increase in error events' },
  { value: 'goal:completed', label: 'Goal Completed', description: 'A conversion goal is reached' },
  { value: 'anomaly:traffic', label: 'Anomaly: Traffic', description: 'Traffic deviates significantly from 7-day baseline' },
  { value: 'anomaly:performance', label: 'Anomaly: Performance', description: 'Page load times deviate from 7-day baseline' },
  { value: 'anomaly:conversion', label: 'Anomaly: Conversion', description: 'Conversion rate deviates from 7-day baseline' },
];

function truncateUrl(url: string, maxLen = 50): string {
  if (url.length <= maxLen) return url;
  return url.slice(0, Math.max(0, maxLen)) + '...';
}

function webhookStatus(webhook: Webhook): 'healthy' | 'failing' | 'disabled' {
  if (!webhook.enabled) return 'disabled';
  if (webhook.consecutive_failures > 0) return 'failing';
  return 'healthy';
}

function statusColor(status: string): string {
  switch (status) {
    case 'healthy': { return 'bg-success-indicator';
    }
    case 'failing': { return 'bg-warning-indicator';
    }
    case 'disabled': { return 'bg-error-indicator';
    }
    default: { return 'bg-text-faint';
    }
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'healthy': { return 'Healthy';
    }
    case 'failing': { return 'Failing';
    }
    case 'disabled': { return 'Disabled';
    }
    default: { return 'Unknown';
    }
  }
}

const { loading, error, refresh: loadWebhooks } = useAsyncData(
  async () => {
    try {
      webhooks.value = await fetchWebhooks(props.project.id);
    } catch (error_) {
      webhooks.value = [];
      throw error_;
    }
  },
  [() => props.project.id],
);

function openForm() {
  showForm.value = true;
  formUrl.value = '';
  formSecret.value = '';
  formEvents.value = [];
  formType.value = 'generic';
  formError.value = null;
  nextTick(() => webhookUrlRef.value?.focus());
}

// Auto-detect platform type when URL changes
watch(formUrl, (url) => {
  if (url) formType.value = detectTypeFromUrl(url);
});

async function handleCreate() {
  if (!props.project) return;
  if (!formUrl.value.trim()) {
    formError.value = 'URL is required';
    return;
  }
  if (formEvents.value.length === 0) {
    formError.value = 'Select at least one event';
    return;
  }

  formSaving.value = true;
  formError.value = null;
  try {
    await createWebhook(props.project.id, {
      url: formUrl.value.trim(),
      secret: formType.value === 'generic' ? (formSecret.value.trim() || undefined) : undefined,
      events: formEvents.value,
      type: formType.value,
    });
    showForm.value = false;
    await loadWebhooks();
  } catch (error_) {
    formError.value = error_ instanceof Error ? error_.message : 'Failed to create webhook';
  } finally {
    formSaving.value = false;
  }
}

function promptDelete(webhookId: string) {
  deletingWebhookId.value = webhookId;
  showDeleteConfirm.value = true;
}

async function confirmDelete() {
  if (!props.project || !deletingWebhookId.value) return;
  const id = deletingWebhookId.value;
  showDeleteConfirm.value = false;
  try {
    await deleteWebhook(props.project.id, id);
    webhooks.value = webhooks.value.filter(w => w.id !== id);
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : 'Failed to delete webhook';
  } finally {
    deletingWebhookId.value = null;
  }
}

async function handleTest(webhookId: string) {
  if (!props.project) return;
  testingWebhookId.value = webhookId;
  testResult.value = null;
  try {
    const res = await testWebhook(props.project.id, webhookId);
    testResult.value = { webhookId, success: res.success, message: res.message || 'Test sent' };
  } catch (error_) {
    testResult.value = { webhookId, success: false, message: error_ instanceof Error ? error_.message : 'Test failed' };
  } finally {
    testingWebhookId.value = null;
  }
}

function toggleEvent(event: string) {
  const idx = formEvents.value.indexOf(event);
  if (idx === -1) {
    formEvents.value.push(event);
  } else {
    formEvents.value.splice(idx, 1);
  }
}

const webhookColumns: DataTableColumn[] = [
  { key: 'url', label: 'URL' },
  { key: 'events', label: 'Events' },
  { key: 'status', label: 'Status', align: 'center' },
  { key: 'actions', label: 'Actions', align: 'right' },
];

defineExpose({ openForm });
</script>

<template>
  <div class="space-y-3">
    <!-- Loading skeleton -->
    <div v-if="loading && webhooks.length === 0" class="space-y-2">
      <SkeletonLoader type="list-row" :count="2" />
    </div>

    <!-- Error -->
    <AlertBanner v-if="error" variant="error">{{ error }}</AlertBanner>

    <!-- Empty state -->
    <EmptyState v-if="!loading && webhooks.length === 0 && !error" title="No webhooks configured" message="Get notified when events occur." icon="inbox" />

    <!-- Webhooks Table -->
    <DataTable v-if="webhooks.length > 0" :columns="webhookColumns">
        <tbody>
          <tr v-for="webhook in webhooks" :key="webhook.id" class="border-t border-border-default hover:bg-surface-hover transition-colors">
            <td class="py-2.5 pr-3">
              <div class="flex items-center gap-1.5">
                <span v-if="webhook.type && webhook.type !== 'generic'" class="inline-flex items-center px-1.5 py-0.5 rounded text-2xs font-semibold shrink-0" :class="platformBadgeClass(webhook.type)">{{ platformLabel(webhook.type) }}</span>
                <span class="text-text-secondary font-mono text-xs truncate" :title="webhook.url">{{ truncateUrl(webhook.url) }}</span>
              </div>
            </td>
            <td class="py-2.5 pr-3">
              <div class="flex flex-wrap gap-1">
                <span
                  v-for="evt in webhook.events"
                  :key="evt"
                  class="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-surface-raised text-text-secondary"
                >
                  {{ evt }}
                </span>
              </div>
            </td>
            <td class="py-2.5 pr-3 text-center">
              <span class="inline-flex items-center gap-1.5 text-xs">
                <span class="w-2 h-2 rounded-full" :class="statusColor(webhookStatus(webhook))"></span>
                <span class="text-text-muted">{{ statusLabel(webhookStatus(webhook)) }}</span>
                <span v-if="webhook.consecutive_failures > 0 && webhook.enabled" class="text-text-faint">({{ webhook.consecutive_failures }})</span>
              </span>
              <!-- Recovery info for disabled webhooks -->
              <div v-if="!webhook.enabled && webhook.disabled_at" class="text-xs mt-0.5 text-text-faint">
                Recovery attempt {{ webhook.recovery_attempts ?? 0 }} — {{ getNextProbeText(webhook) }}
              </div>
              <!-- Test result feedback -->
              <div v-if="testResult && testResult.webhookId === webhook.id" class="text-xs mt-0.5" :class="testResult.success ? 'text-success-text' : 'text-error-text'">
                {{ testResult.message }}
              </div>
            </td>
            <td class="py-2.5 text-right">
              <div class="flex items-center justify-end gap-1">
                <!-- Re-enable button (disabled webhooks only) -->
                <ActionButton
                  v-if="!webhook.enabled"
                  variant="secondary"
                  size="xs"
                  :loading="reEnablingWebhookId === webhook.id"
                  @click="handleReEnable(webhook.id)"
                >
                  <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg></template>
                  Re-enable
                </ActionButton>
                <!-- Test button -->
                <IconButton label="Test webhook" tooltip="Send test" :disabled="testingWebhookId === webhook.id" @click="handleTest(webhook.id)">
                  <svg v-if="testingWebhookId !== webhook.id" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div v-else class="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                </IconButton>
                <!-- Delete button -->
                <IconButton label="Delete webhook" @click="promptDelete(webhook.id)">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </IconButton>
              </div>
            </td>
          </tr>
        </tbody>
    </DataTable>

    <!-- Add Webhook Form -->
    <FormModal :show="showForm" title="Add Webhook" @close="showForm = false">
      <div class="space-y-3">
        <FormField label="Webhook URL" id="webhook-url" type="url" v-model="formUrl" placeholder="https://hooks.slack.com/services/..." hint="Must be HTTPS (or http://localhost for dev)" />

        <!-- Platform type -->
        <div>
          <label class="block text-xs text-text-muted mb-1">Platform</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="opt in PLATFORM_OPTIONS"
              :key="opt.value"
              type="button"
              @click="formType = opt.value"
              :class="[
                'px-2.5 py-1 text-xs rounded-lg border transition-colors',
                formType === opt.value
                  ? 'border-primary bg-primary-subtle text-primary-text font-medium'
                  : 'border-border-input text-text-faint hover:text-text-secondary hover:bg-surface-hover'
              ]"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <!-- Events -->
        <div>
          <label id="webhook-events-label" class="block text-xs text-text-muted mb-1">Events to subscribe</label>
          <div class="space-y-2" role="group" aria-labelledby="webhook-events-label">
            <FormField
              v-for="evt in availableEvents"
              :key="evt.value"
              type="checkbox"
              :id="'webhook-event-' + evt.value"
              :label="evt.label"
              :hint="evt.description"
              :checked="formEvents.includes(evt.value)"
              @update:checked="toggleEvent(evt.value)"
            />
          </div>
        </div>

        <FormField v-if="formType === 'generic'" label="Secret (optional)" id="webhook-secret" v-model="formSecret" placeholder="Used to sign payloads with HMAC-SHA256" />

        <AlertBanner v-if="formError" variant="error">{{ formError }}</AlertBanner>
      </div>

      <template #footer>
        <ActionButton variant="secondary" size="sm" @click="showForm = false">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
          Cancel
        </ActionButton>
        <ActionButton variant="primary" size="sm" :loading="formSaving" @click="handleCreate">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
          Create Webhook
        </ActionButton>
      </template>
    </FormModal>

    <!-- Delete Confirmation -->
    <FormModal :show="showDeleteConfirm" title="Delete Webhook" max-width="sm" @close="showDeleteConfirm = false; deletingWebhookId = null">
      <p class="text-text-muted text-sm">Are you sure you want to delete this webhook? This action cannot be undone.</p>

      <template #footer>
        <ActionButton variant="secondary" size="sm" @click="showDeleteConfirm = false; deletingWebhookId = null">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
          Cancel
        </ActionButton>
        <ActionButton variant="danger" size="sm" @click="confirmDelete">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg></template>
          Delete
        </ActionButton>
      </template>
    </FormModal>
  </div>
</template>
