<script lang="ts" setup>
import BaseCard from './ui/BaseCard.vue';
import ActionButton from './ui/ActionButton.vue';
import ChartAnnotationPopover from './ChartAnnotationPopover.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import { useAnnotations } from '../composables/useAnnotations';
import { computed, type Ref } from 'vue';

const props = defineProps<{
  projectId: string;
}>();

const projectIdRef = computed(() => props.projectId) as unknown as Ref<string | undefined>;

const annotationsState = useAnnotations({ projectId: projectIdRef, toastOnDelete: true });
const {
  annotations,
  showAnnotationForm,
  editingAnnotation,
  pendingDeleteAnnotation,
  handleSaveAnnotation,
  handleEditAnnotation,
  handleDeleteAnnotation,
  confirmDeleteAnnotation,
  closeAnnotationForm,
} = annotationsState;
// Template ref for ChartAnnotationPopover — used via ref="annotationPopover" in template
const annotationPopover = annotationsState.annotationPopover;
void annotationPopover;

defineExpose({ annotations, showAnnotationForm });
</script>

<template>
  <BaseCard title="Annotations">
    <template #header-action>
      <ActionButton variant="secondary" size="xs" @click="showAnnotationForm = true" class="bg-note-bg hover:bg-note-bg-hover text-note-text border-note-border">
        <template #icon>
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
        </template>
        Add Note
      </ActionButton>
    </template>
    <div v-if="annotations.length > 0" class="flex flex-wrap gap-2">
      <div v-for="a in annotations" :key="a.id" class="flex items-center gap-1.5 bg-note-bg border border-note-border rounded-lg px-2 py-1">
        <span
          v-if="a.category"
          class="w-2 h-2 rounded-full flex-shrink-0"
          :class="{
            'bg-info-indicator': a.category === 'deploy',
            'bg-success-indicator': a.category === 'campaign',
            'bg-error-indicator': a.category === 'incident',
            'bg-admin-text': a.category === 'feature',
            'bg-text-faint': a.category === 'other',
          }"
        ></span>
        <span class="text-note-text text-xs">{{ new Date(a.timestamp).toLocaleDateString() }}</span>
        <span class="text-text-secondary text-xs truncate max-w-[200px]">{{ a.content }}</span>
        <button
          @click="handleEditAnnotation(a.id)"
          class="-mr-0.5 p-0.5 rounded text-text-faint hover:text-text-secondary hover:bg-surface-hover transition-colors"
          aria-label="Edit annotation"
          v-tooltip="'Edit'"
        >
          <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
        </button>
        <button
          @click="handleDeleteAnnotation(a.id)"
          class="-ml-0.5 p-0.5 rounded text-text-faint hover:text-error-text hover:bg-error-bg transition-colors"
          aria-label="Delete annotation"
          v-tooltip="'Delete'"
        >
          <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      </div>
    </div>
    <div v-else class="text-text-faint text-xs">No annotations yet</div>
  </BaseCard>

  <ConfirmDialog
    :show="!!pendingDeleteAnnotation"
    title="Delete annotation"
    :message="`Delete annotation from ${pendingDeleteAnnotation ? new Date(pendingDeleteAnnotation.timestamp).toLocaleDateString() : ''}: &quot;${pendingDeleteAnnotation?.content ?? ''}&quot;?`"
    confirm-label="Delete"
    variant="danger"
    @confirm="confirmDeleteAnnotation"
    @cancel="pendingDeleteAnnotation = null"
  />

  <ChartAnnotationPopover
    :show="showAnnotationForm"
    ref="annotationPopover"
    :annotation="editingAnnotation || undefined"
    @close="closeAnnotationForm"
    @save="handleSaveAnnotation"
  />
</template>
