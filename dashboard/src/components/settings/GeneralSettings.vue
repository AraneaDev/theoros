<script lang="ts" setup>
import { ref } from 'vue';
import { renameProject, type Project, type ProjectSettings } from '../../api';
import { useToast } from '../../composables/useToast';
import ActionButton from '../ui/ActionButton.vue';
import BaseCard from '../ui/BaseCard.vue';
import FormField from '../ui/FormField.vue';
import IconButton from '../ui/IconButton.vue';
import SectionHeader from '../ui/SectionHeader.vue';

const toast = useToast();

const props = defineProps<{
  project: Project;
  settings: ProjectSettings | null;
  canEdit: boolean;
}>();

const emit = defineEmits<{
  rename: [payload: { id: string; name: string }];
  openSetupWizard: [];
}>();

const editingName = ref(false);
const nameInput = ref('');
const savingName = ref(false);
const saveError = ref('');

function startEditName() {
  nameInput.value = props.project.name;
  editingName.value = true;
}

function cancelEditName() {
  editingName.value = false;
}

async function saveName() {
  const trimmed = nameInput.value.trim();
  if (!trimmed || trimmed === props.project.name) {
    editingName.value = false;
    return;
  }
  savingName.value = true;
  saveError.value = '';
  try {
    const result = await renameProject(props.project.id, trimmed);
    emit('rename', { id: result.id, name: result.name });
    editingName.value = false;
    toast.success('Project renamed');
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to rename project';
    saveError.value = msg;
    toast.error(msg);
  } finally {
    savingName.value = false;
  }
}

const idCopied = ref(false);
async function copyProjectId() {
  try {
    await navigator.clipboard.writeText(props.project.id);
    idCopied.value = true;
    setTimeout(() => { idCopied.value = false; }, 2000);
  } catch {
    toast.error('Failed to copy');
  }
}
</script>

<template>
  <BaseCard title="General" description="Basic project information and identification.">
    <template #header-action>
      <button
        v-if="canEdit"
        @click="emit('openSetupWizard')"
        class="flex items-center gap-1.5 text-2xs text-text-faint hover:text-primary-text transition-colors"
        title="Open Setup Guide"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
        Setup Guide
      </button>
    </template>

    <div class="space-y-4">
      <!-- Project Name -->
      <div>
        <SectionHeader title="Project Name" level="h4" />
        <div v-if="!editingName" class="flex items-center gap-2 mt-2">
          <span class="text-text-primary font-medium truncate">{{ project.name }}</span>
          <IconButton v-if="canEdit" label="Edit project name" tooltip="Edit" @click="startEditName">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
          </IconButton>
        </div>
        <div v-else class="flex items-center gap-2 mt-2">
          <FormField v-model="nameInput" @keydown.enter="saveName" @keydown.escape="cancelEditName" maxlength="100" class="flex-1" autofocus />
          <IconButton label="Save" variant="success" tooltip="Save" :disabled="savingName" @click="saveName">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg>
          </IconButton>
          <IconButton label="Cancel" tooltip="Cancel" @click="cancelEditName">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </IconButton>
        </div>
      </div>

      <!-- Project ID -->
      <div>
        <SectionHeader title="Project ID" level="h4" />
        <div class="flex items-center gap-2 mt-2">
          <code class="text-sm text-text-secondary font-mono bg-surface-alt/50 px-2 py-1 rounded-lg select-all truncate">{{ project.id }}</code>
          <ActionButton
            variant="secondary"
            size="xs"
            :class="idCopied ? 'text-success-text' : ''"
            aria-label="Copy project ID"
            @click="copyProjectId"
          >
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg></template>
            {{ idCopied ? 'Copied!' : 'Copy' }}
          </ActionButton>
        </div>
      </div>

      <!-- Created -->
      <div v-if="settings">
        <SectionHeader title="Created" level="h4" />
        <span class="text-sm text-text-secondary mt-2 block">{{ new Date(settings.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) }}</span>
      </div>
    </div>
  </BaseCard>
</template>
