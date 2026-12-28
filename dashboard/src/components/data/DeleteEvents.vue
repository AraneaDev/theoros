<script lang="ts" setup>
import { ref, computed, watch, nextTick } from 'vue';
import { wipeProjectData, auth, DEMO_USER_EMAIL, DEMO_PROJECT_NAME, type Project, type DataStats } from '../../api';
import { useToast } from '../../composables/useToast';
import ConfirmDialog from '../ConfirmDialog.vue';
import FormModal from '../ui/FormModal.vue';
import BaseCard from '../ui/BaseCard.vue';
import ActionButton from '../ui/ActionButton.vue';
import AlertBanner from '../ui/AlertBanner.vue';
import FormField from '../ui/FormField.vue';

const toast = useToast();

const props = defineProps<{
    project: Project;
    stats: DataStats;
}>();

const emit = defineEmits<{
    (e: 'refresh'): void;
}>();

const wipeOption = ref<string>('all');
const isWiping = ref(false);
const wipeError = ref<string | null>(null);
const wipeSuccess = ref<string | null>(null);

// Check if user is demo user
const isDemoUser = computed(() => auth.user?.email === DEMO_USER_EMAIL);
const isDemoProject = computed(() => props.project.name === DEMO_PROJECT_NAME);
const canWipe = computed(() => !isDemoUser.value && !isDemoProject.value);

// Calculate events to delete based on selection
const eventsToDelete = computed(() => {
    const stats = props.stats;

    if (wipeOption.value === 'all') {
        return stats.totalEvents;
    }

    switch (wipeOption.value) {
        case '7': {
            return stats.eventsByAge.last30Days + stats.eventsByAge.last90Days + stats.eventsByAge.older;
        }
        case '30': {
            return stats.eventsByAge.last90Days + stats.eventsByAge.older;
        }
        case '60': {
            return Math.floor(stats.eventsByAge.last90Days / 2) + stats.eventsByAge.older;
        }
        case '90': {
            return stats.eventsByAge.older;
        }
        default: {
            return 0;
        }
    }
});

// Wipe option labels
const wipeOptions = [
    { value: 'all', label: 'All events' },
    { value: '90', label: 'Older than 90 days' },
    { value: '60', label: 'Older than 60 days' },
    { value: '30', label: 'Older than 30 days' },
    { value: '7', label: 'Older than 7 days' },
];

// Confirm dialog state for wipe
const showWipeConfirm = ref(false);
const showWipeNameConfirm = ref(false);
const wipeNameInput = ref('');
const wipeNameInputRef = ref<InstanceType<typeof FormField> | null>(null);

watch(showWipeNameConfirm, (v) => {
    if (v) nextTick(() => wipeNameInputRef.value?.$el?.querySelector('input')?.focus());
});

function handleWipe() {
    if (!props.project || !canWipe.value) return;

    wipeError.value = null;
    wipeSuccess.value = null;

    const count = eventsToDelete.value;
    if (count === 0) {
        wipeError.value = 'No events to delete';
        return;
    }

    showWipeConfirm.value = true;
}

function onWipeFirstConfirm() {
    showWipeConfirm.value = false;
    wipeNameInput.value = '';
    showWipeNameConfirm.value = true;
}

function cancelWipeNameConfirm() {
    showWipeNameConfirm.value = false;
    wipeNameInput.value = '';
}

async function onWipeNameConfirm() {
    if (!props.project) return;

    if (wipeNameInput.value !== props.project.name) {
        wipeError.value = 'Project name did not match. Deletion cancelled.';
        showWipeNameConfirm.value = false;
        wipeNameInput.value = '';
        return;
    }

    showWipeNameConfirm.value = false;
    wipeNameInput.value = '';
    isWiping.value = true;
    try {
        const olderThanDays = wipeOption.value === 'all' ? undefined : Number(wipeOption.value);
        const result = await wipeProjectData(props.project.id, olderThanDays);
        wipeSuccess.value = `Successfully deleted ${result.deleted.toLocaleString()} events`;

        emit('refresh');
    } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : 'Failed to delete events');
    } finally {
        isWiping.value = false;
    }
}
</script>

<template>
    <BaseCard title="Delete Events">
            <!-- Demo user/project warning -->
            <AlertBanner v-if="!canWipe" variant="warning" class="mb-4">
                <span v-if="isDemoUser">Demo accounts cannot delete data.</span>
                <span v-else-if="isDemoProject">Demo project data cannot be deleted.</span>
            </AlertBanner>

            <div class="flex flex-col sm:flex-row sm:items-center gap-4">
                <div class="flex-1">
                    <label for="datatab-wipe-option" class="block text-text-muted text-sm mb-2">Delete events:</label>
                    <FormField id="datatab-wipe-option" type="select" v-model="wipeOption" :disabled="!canWipe" class="w-full sm:w-auto">
                        <option v-for="opt in wipeOptions" :key="opt.value" :value="opt.value">
                            {{ opt.label }}
                        </option>
                    </FormField>
                </div>
                <div class="flex-1">
                    <p class="text-error-text text-sm">
                        <span v-if="eventsToDelete > 0">
                            {{ eventsToDelete.toLocaleString() }} events will be permanently deleted
                        </span>
                        <span v-else class="text-text-faint">
                            No events to delete
                        </span>
                    </p>
                </div>
            </div>

            <!-- Success/Error messages -->
            <AlertBanner v-if="wipeSuccess" variant="success" class="mt-4">{{ wipeSuccess }}</AlertBanner>
            <AlertBanner v-if="wipeError" variant="error" class="mt-4">{{ wipeError }}</AlertBanner>

            <ActionButton variant="danger" size="sm" class="mt-4" :loading="isWiping" :disabled="!canWipe || eventsToDelete === 0" @click="handleWipe">
                <template #icon><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg></template>
                Delete Events
            </ActionButton>
    </BaseCard>

    <!-- Step 1: Confirm wipe dialog -->
    <ConfirmDialog
        :show="showWipeConfirm"
        title="Delete Events"
        :message="`Are you sure you want to delete ${eventsToDelete.toLocaleString()} events? This cannot be undone.`"
        confirm-label="Continue"
        variant="danger"
        @confirm="onWipeFirstConfirm"
        @cancel="showWipeConfirm = false"
    />

    <!-- Step 2: Name confirmation modal -->
    <FormModal :show="showWipeNameConfirm" title="Confirm Project Name" @close="cancelWipeNameConfirm">
        <p class="text-text-muted text-sm mb-4">Type the project name <span class="font-bold text-text-primary">{{ project.name }}</span> to confirm deletion.</p>
        <FormField id="datatab-wipe-name" ref="wipeNameInputRef" v-model="wipeNameInput" placeholder="Type project name..." class="mb-4" @keydown.enter="onWipeNameConfirm" />
        <template #footer>
            <ActionButton variant="secondary" size="sm" @click="cancelWipeNameConfirm">
                <template #icon><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg></template>
                Cancel
            </ActionButton>
            <ActionButton variant="danger" size="sm" :disabled="wipeNameInput !== project.name" @click="onWipeNameConfirm">
                <template #icon><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg></template>
                Delete Events
            </ActionButton>
        </template>
    </FormModal>
</template>
