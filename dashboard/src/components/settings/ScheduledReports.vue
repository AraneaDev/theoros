<script lang="ts" setup>
import { ref, watch } from 'vue';
import {
  fetchWebhooks, fetchReportSchedules, createReportSchedule, deleteReportSchedule,
  type Project, type Webhook,
} from '../../api';
import type { ReportSchedule, ReportFrequency } from '../../api';
import { useToast } from '../../composables/useToast';
import BaseCard from '../ui/BaseCard.vue';
import ActionButton from '../ui/ActionButton.vue';
import FormField from '../ui/FormField.vue';

const toast = useToast();

const props = defineProps<{
  project: Project;
  canEdit: boolean;
}>();

const webhooks = ref<Webhook[]>([]);
const reportSchedules = ref<ReportSchedule[]>([]);
const reportsLoading = ref(false);
const showAddSchedule = ref(false);
const newSchedule = ref({
  webhook_id: '',
  frequency: 'weekly' as ReportFrequency,
  hour_utc: 9,
  day_of_week: 1 as number | null,
  day_of_month: 1 as number | null,
});
const addingSchedule = ref(false);

async function loadWebhooks() {
  try {
    webhooks.value = await fetchWebhooks(props.project.id);
  } catch {
    webhooks.value = [];
  }
}

async function loadReportSchedules() {
  reportsLoading.value = true;
  try {
    reportSchedules.value = await fetchReportSchedules(props.project.id);
  } catch {
    reportSchedules.value = [];
  } finally {
    reportsLoading.value = false;
  }
}

function openAddSchedule() {
  newSchedule.value = {
    webhook_id: webhooks.value[0]?.id ?? '',
    frequency: 'weekly',
    hour_utc: 9,
    day_of_week: 1,
    day_of_month: 1,
  };
  showAddSchedule.value = true;
}

async function handleCreateSchedule() {
  if (!newSchedule.value.webhook_id) {
    toast.error('Please select a webhook');
    return;
  }
  addingSchedule.value = true;
  try {
    const payload: {
      webhook_id: string;
      frequency: ReportFrequency;
      hour_utc: number;
      day_of_week?: number;
      day_of_month?: number;
    } = {
      webhook_id: newSchedule.value.webhook_id,
      frequency: newSchedule.value.frequency,
      hour_utc: newSchedule.value.hour_utc,
    };
    if (newSchedule.value.frequency === 'weekly') {
      payload.day_of_week = newSchedule.value.day_of_week ?? 1;
    }
    if (newSchedule.value.frequency === 'monthly') {
      payload.day_of_month = newSchedule.value.day_of_month ?? 1;
    }
    const created = await createReportSchedule(props.project.id, payload);
    reportSchedules.value.push(created);
    showAddSchedule.value = false;
    toast.success('Report schedule created');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to create schedule');
  } finally {
    addingSchedule.value = false;
  }
}

async function handleDeleteSchedule(id: string) {
  try {
    await deleteReportSchedule(id);
    reportSchedules.value = reportSchedules.value.filter(s => s.id !== id);
    toast.success('Schedule deleted');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to delete schedule');
  }
}

const dayOfWeekLabels = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function formatScheduleFrequency(schedule: ReportSchedule): string {
  const hour = `${schedule.hour_utc.toString().padStart(2, '0')}:00 UTC`;
  if (schedule.frequency === 'daily') return `Daily at ${hour}`;
  if (schedule.frequency === 'weekly') {
    const day = dayOfWeekLabels[schedule.day_of_week ?? 1] || 'Monday';
    return `Weekly on ${day} at ${hour}`;
  }
  if (schedule.frequency === 'monthly') {
    const dom = schedule.day_of_month ?? 1;
    return `Monthly on day ${dom} at ${hour}`;
  }
  return schedule.frequency;
}

watch(() => props.project.id, () => {
  if (props.canEdit) {
    loadWebhooks();
    loadReportSchedules();
  }
}, { immediate: true });
</script>

<template>
  <BaseCard title="Scheduled Reports" description="Send periodic analytics summaries to a webhook channel.">
    <div class="space-y-4">
      <div v-if="reportsLoading" class="flex items-center gap-2 text-sm text-text-faint py-4">
        <div class="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        Loading report schedules...
      </div>

      <template v-else>
        <!-- Existing schedules -->
        <div v-if="reportSchedules.length > 0" class="space-y-2">
          <div
            v-for="schedule in reportSchedules"
            :key="schedule.id"
            class="flex items-center justify-between gap-3 bg-surface-alt/50 rounded-lg p-3 border border-border-input"
          >
            <div class="flex-1 min-w-0">
              <div class="text-sm text-text-primary font-medium">{{ formatScheduleFrequency(schedule) }}</div>
              <div class="text-xs text-text-faint truncate mt-0.5">
                <span v-if="schedule.webhook_url">{{ schedule.webhook_url }}</span>
                <span v-else>Webhook ID: {{ schedule.webhook_id }}</span>
              </div>
              <div v-if="schedule.last_sent_at" class="text-xs text-text-faint mt-0.5">
                Last sent: {{ new Date(schedule.last_sent_at).toLocaleString() }}
              </div>
            </div>
            <button
              @click="handleDeleteSchedule(schedule.id)"
              class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors flex-shrink-0"
              aria-label="Delete schedule"
            >
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
              </svg>
            </button>
          </div>
        </div>

        <div v-if="reportSchedules.length === 0 && !showAddSchedule" class="text-center py-6 text-text-faint">
          <p class="text-sm">No scheduled reports configured.</p>
        </div>

        <!-- Add Schedule Form -->
        <div v-if="showAddSchedule" class="bg-surface-alt/30 rounded-lg p-4 border border-border-input space-y-3">
          <div class="text-label text-sm">New Schedule</div>

          <!-- Webhook -->
          <div>
            <FormField label="Webhook" type="select" v-model="newSchedule.webhook_id" :hint="webhooks.length === 0 ? 'No webhooks available. Add a webhook first.' : undefined">
              <option value="" disabled>Select a webhook...</option>
              <option v-for="wh in webhooks" :key="wh.id" :value="wh.id">{{ wh.url }}</option>
            </FormField>
          </div>

          <!-- Frequency -->
          <div>
            <FormField label="Frequency" type="select" v-model="newSchedule.frequency">
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </FormField>
          </div>

          <!-- Hour (UTC) -->
          <div>
            <FormField label="Hour (UTC)" type="number" :model-value="newSchedule.hour_utc" @update:model-value="newSchedule.hour_utc = Number($event)" min="0" max="23" class="w-24" />
          </div>

          <!-- Day of Week (weekly only) -->
          <div v-if="newSchedule.frequency === 'weekly'">
            <FormField label="Day of Week" type="select" :model-value="newSchedule.day_of_week ?? undefined" @update:model-value="newSchedule.day_of_week = Number($event)">
              <option v-for="(day, idx) in dayOfWeekLabels" :key="idx" :value="idx">{{ day }}</option>
            </FormField>
          </div>

          <!-- Day of Month (monthly only) -->
          <div v-if="newSchedule.frequency === 'monthly'">
            <FormField label="Day of Month" type="number" :model-value="newSchedule.day_of_month ?? undefined" @update:model-value="newSchedule.day_of_month = Number($event)" min="1" max="28" class="w-24" />
          </div>

          <!-- Buttons -->
          <div class="flex items-center gap-2 pt-1">
            <ActionButton variant="primary" size="sm" :loading="addingSchedule" :disabled="!newSchedule.webhook_id" @click="handleCreateSchedule">
              <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
              Save Schedule
            </ActionButton>
            <ActionButton variant="secondary" size="xs" @click="showAddSchedule = false">
              <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
              Cancel
            </ActionButton>
          </div>
        </div>

        <!-- Add button -->
        <ActionButton v-if="!showAddSchedule" variant="primary" size="sm" @click="openAddSchedule">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14m-7-7h14" /></svg></template>
          Add Schedule
        </ActionButton>
      </template>
    </div>
  </BaseCard>
</template>
