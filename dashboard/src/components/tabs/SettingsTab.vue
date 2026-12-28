<script lang="ts" setup>
import { ref, computed, inject } from 'vue';
import { fetchProjectSettings, auth, type Project, type ProjectSettings } from '../../api';
import { useToast } from '../../composables/useToast';
import BaseCard from '../ui/BaseCard.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import ActionButton from '../ui/ActionButton.vue';
import SkeletonLoader from '../SkeletonLoader.vue';
import WebhookSettings from '../WebhookSettings.vue';
import { useAsyncData } from '../../composables/useAsyncData';
import GeneralSettings from '../settings/GeneralSettings.vue';
import UptimeSettings from '../settings/UptimeSettings.vue';
import ApiKeySettings from '../settings/ApiKeySettings.vue';
import AnomalySettings from '../settings/AnomalySettings.vue';
import ScheduledReports from '../settings/ScheduledReports.vue';
import SourceMapSettings from '../settings/SourceMapSettings.vue';
import FingerprintRules from '../settings/FingerprintRules.vue';
import DangerZone from '../settings/DangerZone.vue';

const toast = useToast();
const webhookSettingsRef = ref<InstanceType<typeof WebhookSettings> | null>(null);

const props = defineProps<{
  project: Project;
}>();

// Injected callbacks from DashboardLayout (avoids fragile event chain through nested router-views)
const onRenameProject = inject<(payload: { id: string; name: string }) => void>('renameProject');
const onDeleteProject = inject<(id: string) => void>('deleteProject');
const openSetupWizard = inject<() => void>('openSetupWizard');

// Permissions
const canEdit = computed(() => {
  const role = props.project.user_role;
  return auth.user?.role === 'admin' || !role || role === 'owner';
});

// --- Settings data ---
const settings = ref<ProjectSettings | null>(null);
const saveError = ref('');

const { loading, error, refresh } = useAsyncData(
  async () => {
    try {
      settings.value = await fetchProjectSettings(props.project.id);
    } catch (error_) {
      const msg = error_ instanceof Error ? error_.message : 'Failed to load project settings';
      toast.error(msg);
      throw error_;
    }
  },
  [() => props.project.id],
);

function handleRename(payload: { id: string; name: string }) {
  onRenameProject?.(payload);
  if (settings.value) settings.value.name = payload.name;
}

function handleDelete(id: string) {
  onDeleteProject?.(id);
}

function handleOpenSetupWizard() {
  openSetupWizard?.();
}
</script>

<template>
  <div tabindex="0" class="h-full flex flex-col gap-3 sm:gap-4 overflow-auto custom-scrollbar pb-4">

    <!-- Loading Skeleton -->
    <template v-if="loading">
      <div class="grid-2col">
        <SkeletonLoader type="sidebar-list" :count="4" />
      </div>
      <SkeletonLoader type="sidebar-list" :count="2" />
    </template>

    <!-- Load Error State -->
    <div v-if="!loading && error" class="flex flex-col items-center justify-center py-16 text-center bg-surface-card/50 rounded-lg border border-dashed border-error-border">
      <svg class="w-10 h-10 mb-3 text-error-text opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg>
      <div class="text-error-text text-lg mb-2">Failed to load settings</div>
      <div class="text-text-faint text-sm mb-4">{{ error }}</div>
      <ActionButton variant="primary" size="sm" @click="refresh">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg></template>
        Retry
      </ActionButton>
    </div>

    <!-- Save Error Inline -->
    <AlertBanner v-if="saveError" variant="error" dismissible @dismiss="saveError = ''">{{ saveError }}</AlertBanner>

    <template v-if="!loading && !error">

      <div class="grid-2col">
      <!-- Section A: General -->
      <GeneralSettings
        :project="project"
        :settings="settings"
        :can-edit="canEdit"
        @rename="handleRename"
        @open-setup-wizard="handleOpenSetupWizard"
      />

      <!-- Section B: Uptime Monitoring -->
      <UptimeSettings
        :project="project"
        :settings="settings"
        :can-edit="canEdit"
      />
      </div>

      <div v-if="canEdit" class="grid-2col">
      <!-- Section C: API Key -->
      <ApiKeySettings
        :project="project"
        :can-edit="canEdit"
      />

      <!-- Section D: Webhooks -->
      <BaseCard title="Webhooks">
        <template #header-action>
          <ActionButton variant="primary" size="xs" @click="webhookSettingsRef?.openForm()">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14m-7-7h14" /></svg></template>
            Add Webhook
          </ActionButton>
        </template>
        <WebhookSettings ref="webhookSettingsRef" :project="project" />
      </BaseCard>
      </div>

      <!-- Section F: Anomaly Detection -->
      <AnomalySettings
        v-if="canEdit"
        :project="project"
        :can-edit="canEdit"
      />

      <!-- Section G: Scheduled Reports -->
      <ScheduledReports
        v-if="canEdit"
        :project="project"
        :can-edit="canEdit"
      />

      <!-- Section: Error Tracking -->
      <div v-if="canEdit" class="grid-2col">
        <SourceMapSettings :project="project" :can-edit="canEdit" />
        <FingerprintRules :project="project" :can-edit="canEdit" />
      </div>

      <!-- Section E: Danger Zone -->
      <DangerZone
        v-if="canEdit"
        :project="project"
        :can-edit="canEdit"
        @delete-project="handleDelete"
      />

    </template>

  </div>
</template>
