<script lang="ts" setup>
/* global File, Event */
import { ref } from 'vue';
import { useAsyncData } from '../../composables/useAsyncData';
import { fetchSourceMaps, uploadSourceMap, deleteSourceMap, type SourceMap, type Project } from '../../api';
import BaseCard from '../ui/BaseCard.vue';
import FormField from '../ui/FormField.vue';
import EmptyState from '../ui/EmptyState.vue';
import ActionButton from '../ui/ActionButton.vue';

const props = defineProps<{
  project: Project;
  canEdit: boolean;
}>();

const sourceMaps = ref<SourceMap[]>([]);

// Upload form
const showUpload = ref(false);
const uploadFilename = ref('');
const uploadVersion = ref('');
const uploadFile = ref<File | null>(null);
const uploading = ref(false);
const uploadError = ref<string | null>(null);

// Delete state
const deletingId = ref<string | null>(null);

const { loading, error, refresh: loadSourceMaps } = useAsyncData(
  async () => {
    sourceMaps.value = await fetchSourceMaps(props.project.id);
  },
  [() => props.project.id],
);

function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files?.length) {
    const file = input.files[0]!;
    uploadFile.value = file;
    if (!uploadFilename.value) {
      uploadFilename.value = file.name.replace(/\.map$/, '');
    }
  }
}

async function handleUpload() {
  if (!uploadFile.value || !uploadFilename.value.trim()) return;
  uploading.value = true;
  uploadError.value = null;
  try {
    const text = await uploadFile.value.text();
    const sourceMap = JSON.parse(text);
    await uploadSourceMap(props.project.id, {
      filename: uploadFilename.value.trim(),
      version: uploadVersion.value.trim() || undefined,
      source_map: sourceMap,
    });
    showUpload.value = false;
    uploadFilename.value = '';
    uploadVersion.value = '';
    uploadFile.value = null;
    await loadSourceMaps();
  } catch (error_) {
    uploadError.value = error_ instanceof Error ? error_.message : 'Upload failed';
  } finally {
    uploading.value = false;
  }
}

async function handleDelete(id: string) {
  deletingId.value = id;
  try {
    await deleteSourceMap(props.project.id, id);
    sourceMaps.value = sourceMaps.value.filter(s => s.id !== id);
  } catch {
    // silent
  } finally {
    deletingId.value = null;
  }
}
</script>

<template>
  <BaseCard title="Source Maps" description="Upload source maps to resolve minified stack traces">
    <template #header-action>
      <ActionButton v-if="canEdit && !showUpload" variant="primary" size="xs" @click="showUpload = true">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg></template>
        Upload
      </ActionButton>
    </template>

    <!-- Upload Form -->
    <div v-if="showUpload" class="mb-4 p-3 bg-surface-raised rounded-lg border border-border-default space-y-3">
      <div>
        <label class="block text-xs text-text-muted mb-1">Source Map File (.map)</label>
        <input type="file" accept=".map,.json" @change="handleFileSelect" class="text-xs text-text-secondary" />
      </div>
      <FormField
        label="JS Filename"
        :model-value="uploadFilename"
        @update:model-value="uploadFilename = $event"
        placeholder="e.g. app.min.js"
      />
      <FormField
        label="Version (optional)"
        :model-value="uploadVersion"
        @update:model-value="uploadVersion = $event"
        placeholder="e.g. 1.0.0"
      />
      <div v-if="uploadError" class="text-xs text-error-text">{{ uploadError }}</div>
      <div class="flex gap-2">
        <ActionButton variant="primary" size="sm" :loading="uploading" :disabled="!uploadFile || !uploadFilename.trim()" @click="handleUpload">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg></template>
          Upload
        </ActionButton>
        <ActionButton variant="secondary" size="sm" @click="showUpload = false"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="text-xs text-text-faint animate-pulse py-4 text-center">Loading source maps...</div>

    <!-- Error -->
    <div v-else-if="error" class="text-xs text-error-text py-4 text-center">{{ error }}</div>

    <!-- Empty -->
    <EmptyState v-else-if="sourceMaps.length === 0" icon="inbox" message="No source maps uploaded yet" />

    <!-- List -->
    <div v-else class="space-y-2">
      <div v-for="sm in sourceMaps" :key="sm.id" class="flex items-center justify-between p-2 rounded-lg bg-surface-raised">
        <div class="min-w-0">
          <div class="text-xs font-medium text-text-primary truncate">{{ sm.filename }}</div>
          <div class="text-2xs text-text-faint">
            {{ sm.version || 'no version' }} &middot; {{ new Date(sm.created_at).toLocaleDateString() }}
          </div>
        </div>
        <button
          v-if="canEdit"
          @click="handleDelete(sm.id)"
          :disabled="deletingId === sm.id"
          class="text-xs text-error-text hover:text-error-text transition-colors p-1"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
        </button>
      </div>
    </div>
  </BaseCard>
</template>
