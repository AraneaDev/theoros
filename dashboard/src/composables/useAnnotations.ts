import { ref, watch, type Ref } from 'vue';
import type { Annotation } from '../api';
import {
  fetchAnnotations,
  createAnnotation,
  updateAnnotation,
  deleteAnnotation,
} from '../api';
import { useDateRange } from './useDateRange';
import { useToast } from './useToast';
import type ChartAnnotationPopover from '../components/ChartAnnotationPopover.vue';

export interface UseAnnotationsOptions {
  /** Reactive project ID source. */
  projectId: Ref<string | undefined>;
  /** Whether to show toast notifications on delete. Defaults to false. */
  toastOnDelete?: boolean;
  /** Additional reactive triggers that should reload annotations (e.g. filterParams). */
  extraWatchSources?: Ref[];
}

/** Composable providing annotation CRUD logic for chart tabs. */
export function useAnnotations(options: UseAnnotationsOptions) {
  const { projectId, toastOnDelete = false, extraWatchSources = [] } = options;
  const { dateRangeParams } = useDateRange();
  const toast = useToast();

  const annotations = ref<Annotation[]>([]);
  const showAnnotationForm = ref(false);
  const editingAnnotation = ref<Annotation | null>(null);
  const pendingDeleteAnnotation = ref<Annotation | null>(null);
  const annotationPopover = ref<InstanceType<typeof ChartAnnotationPopover> | null>(null);

  async function loadAnnotations() {
    const pid = projectId.value;
    if (!pid) return;
    try {
      const params = dateRangeParams.value;
      annotations.value = await fetchAnnotations(pid, params.startDate, params.endDate);
    } catch {
      // Silently fail - annotations are supplementary
    }
  }

  async function handleSaveAnnotation(data: { timestamp: string; content: string; category?: string | null }) {
    const pid = projectId.value;
    if (!pid) return;
    try {
      if (editingAnnotation.value) {
        const updated = await updateAnnotation(pid, editingAnnotation.value.id, data);
        const idx = annotations.value.findIndex(a => a.id === updated.id);
        if (idx !== -1) annotations.value[idx] = updated;
        editingAnnotation.value = null;
      } else {
        const annotation = await createAnnotation(pid, data);
        annotations.value.push(annotation);
      }
      showAnnotationForm.value = false;
    } catch (error) {
      annotationPopover.value?.setError(error instanceof Error ? error.message : 'Failed to save');
      return;
    }
    annotationPopover.value?.setSaving(false);
  }

  function handleEditAnnotation(id: string) {
    const ann = annotations.value.find(a => a.id === id);
    if (ann) {
      editingAnnotation.value = ann;
      showAnnotationForm.value = true;
    }
  }

  function handleDeleteAnnotation(id: string) {
    pendingDeleteAnnotation.value = annotations.value.find(a => a.id === id) ?? null;
  }

  async function confirmDeleteAnnotation() {
    const a = pendingDeleteAnnotation.value;
    const pid = projectId.value;
    if (!a || !pid) return;
    pendingDeleteAnnotation.value = null;
    try {
      await deleteAnnotation(pid, a.id);
      annotations.value = annotations.value.filter(x => x.id !== a.id);
      if (toastOnDelete) {
        toast.show('Annotation deleted', 'success');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete annotation');
    }
  }

  function closeAnnotationForm() {
    showAnnotationForm.value = false;
    editingAnnotation.value = null;
  }

  // Auto-load annotations on project/date changes
  watch(() => projectId.value, loadAnnotations, { immediate: true });
  watch(dateRangeParams, loadAnnotations);
  for (const source of extraWatchSources) {
    watch(source, loadAnnotations);
  }

  return {
    annotations,
    showAnnotationForm,
    editingAnnotation,
    pendingDeleteAnnotation,
    annotationPopover,
    loadAnnotations,
    handleSaveAnnotation,
    handleEditAnnotation,
    handleDeleteAnnotation,
    confirmDeleteAnnotation,
    closeAnnotationForm,
  };
}
