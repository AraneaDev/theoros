<script lang="ts" setup>
import { ref } from 'vue';
import { deleteProject, type Project } from '../../api';
import { useToast } from '../../composables/useToast';
import ConfirmDialog from '../ConfirmDialog.vue';
import ActionButton from '../ui/ActionButton.vue';

const toast = useToast();

const props = defineProps<{
  project: Project;
  canEdit: boolean;
}>();

const emit = defineEmits<{
  deleteProject: [id: string];
}>();

const showDeleteConfirm = ref(false);
const deleting = ref(false);

async function confirmDeleteProject() {
  showDeleteConfirm.value = false;
  deleting.value = true;
  try {
    await deleteProject(props.project.id);
    emit('deleteProject', props.project.id);
    toast.success('Project deleted');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Failed to delete project');
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <div class="bg-surface-card rounded-lg border-2 border-danger-border">
    <div class="p-3 sm:p-4 border-b border-danger-border bg-danger-bg">
      <h3 class="text-label sm:text-sm text-error-text">Danger Zone</h3>
    </div>
    <div class="p-3 sm:p-4 space-y-4">
      <!-- Delete project -->
      <div class="flex items-center justify-between gap-3">
        <div>
          <div class="text-sm text-text-secondary font-medium">Delete project</div>
          <p class="text-xs text-text-faint">Permanently delete this project and all associated data.</p>
        </div>
        <ActionButton variant="danger" size="sm" :loading="deleting" @click="showDeleteConfirm = true">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg></template>
          Delete Project
        </ActionButton>
      </div>
    </div>
  </div>

  <!-- Delete confirm dialog -->
  <ConfirmDialog
    :show="showDeleteConfirm"
    title="Delete Project"
    message="Are you sure you want to delete this project? All associated data will be permanently removed. This action cannot be undone."
    confirm-label="Delete"
    variant="danger"
    @confirm="confirmDeleteProject"
    @cancel="showDeleteConfirm = false"
  />
</template>
