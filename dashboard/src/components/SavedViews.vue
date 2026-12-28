<template>
  <div class="relative" ref="containerRef">
    <button
      @click="open = !open"
      class="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border transition-all"
      :class="open ? 'border-primary bg-primary/10 text-primary-text' : 'bg-surface-card border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input'"
      :title="`Saved views (${views.length}/20)`"
      aria-label="Toggle saved views"
    >
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" /></svg>
      <span class="hidden sm:inline">Views</span>
      <span v-if="views.length > 0" class="text-xs opacity-60">({{ views.length }})</span>
    </button>

    <DropdownMenu :show="open" align="left" width="w-72">
      <div class="p-2 border-b border-border-default">
        <button
          @click.stop="saveCurrentView"
          :disabled="views.length >= 20"
          class="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors text-primary-text hover:bg-surface-hover disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
          Save current view
        </button>
      </div>

      <div v-if="views.length === 0" class="p-4 text-sm text-text-muted text-center">
        No saved views yet
      </div>

      <div v-else class="max-h-64 overflow-y-auto">
        <div
          v-for="view in views"
          :key="view.id"
          class="flex items-center gap-2 px-3 py-2 hover:bg-surface-hover group cursor-pointer"
          @click="applyView(view)"
        >
          <button
            @click.stop="toggleDefault(view)"
            class="flex-shrink-0 text-sm p-1 rounded hover:bg-surface-hover transition-colors"
            :title="view.is_default ? 'Remove as default' : 'Set as default'"
          >
            <svg v-if="view.is_default" class="w-4 h-4 text-note-text" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
            <svg v-else class="w-4 h-4 text-text-muted opacity-0 group-hover:opacity-100" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
          </button>
          <div class="flex-1 min-w-0">
            <div v-if="editingId === view.id" class="flex gap-1">
              <input
                v-model="editName"
                @keyup.enter="finishEdit(view)"
                @keyup.escape="editingId = null"
                @click.stop
                aria-label="View name"
                class="flex-1 px-1.5 py-0.5 text-sm rounded border border-border-default bg-surface-card text-text-primary"
                ref="editInputRef"
              />
            </div>
            <div v-else class="text-sm text-text-primary truncate">{{ view.name }}</div>
            <div class="text-xs text-text-muted">{{ view.config.tab }}{{ view.config.datePreset ? ` · ${view.config.datePreset}` : '' }}</div>
          </div>
          <div class="flex-shrink-0 flex gap-1 opacity-0 group-hover:opacity-100">
            <IconButton label="Rename view" tooltip="Rename" @click.stop="startEdit(view)">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
            </IconButton>
            <IconButton label="Delete view" variant="danger" tooltip="Delete" @click.stop="removeView(view)">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            </IconButton>
          </div>
        </div>
      </div>
    </DropdownMenu>

    <!-- Save dialog -->
    <DropdownMenu :show="showSaveDialog" align="left" width="w-72">
      <div class="p-3">
        <div class="text-sm font-medium text-text-primary mb-2">Save current view</div>
        <FormField
          v-model="newViewName"
          @keyup.enter="confirmSave"
          placeholder="View name"
          aria-label="New view name"
          class="mb-2"
          ref="saveInputRef"
        />
        <div class="flex gap-2 justify-end">
          <ActionButton variant="secondary" size="sm" @click="showSaveDialog = false"><template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>Cancel</ActionButton>
          <ActionButton variant="primary" size="sm" :disabled="!newViewName.trim()" @click="confirmSave">
            <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
            Save
          </ActionButton>
        </div>
      </div>
    </DropdownMenu>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { useRouter } from 'vue-router';
import { fetchSavedViews, createSavedView, updateSavedView, deleteSavedView, type SavedView, type SavedViewConfig } from '../api';
import ActionButton from './ui/ActionButton.vue';
import DropdownMenu from './ui/DropdownMenu.vue';
import FormField from './ui/FormField.vue';
import IconButton from './ui/IconButton.vue';

const props = defineProps<{
  projectId: string;
  currentTab: string;
  datePreset?: string;
  customStart?: string;
  customEnd?: string;
  filters?: Record<string, string>;
}>();

const emit = defineEmits<{
  (e: 'apply', view: SavedView): void;
}>();

const router = useRouter();

const views = ref<SavedView[]>([]);
const open = ref(false);
const showSaveDialog = ref(false);
const newViewName = ref('');
const editingId = ref<string | null>(null);
const editName = ref('');
const containerRef = ref<HTMLElement | null>(null);
const saveInputRef = ref<InstanceType<typeof FormField> | null>(null);
const autoAppliedForProject = ref<string | null>(null);

async function loadViews() {
  try {
    views.value = await fetchSavedViews(props.projectId);
  } catch { /* silent */ }
}

function saveCurrentView() {
  open.value = false;
  showSaveDialog.value = true;
  newViewName.value = '';
  nextTick(() => saveInputRef.value?.$el?.querySelector('input')?.focus());
}

async function confirmSave() {
  if (!newViewName.value.trim()) return;
  const config: SavedViewConfig = {
    tab: props.currentTab,
    datePreset: props.datePreset,
    customStart: props.customStart,
    customEnd: props.customEnd,
    filters: props.filters,
  };
  try {
    await createSavedView(props.projectId, { name: newViewName.value.trim(), config });
    showSaveDialog.value = false;
    await loadViews();
  } catch { /* silent */ }
}

function applyView(view: SavedView) {
  open.value = false;
  const query: Record<string, string> = {};
  if (view.config.filters) {
    for (const [k, v] of Object.entries(view.config.filters)) {
      query[k] = v;
    }
  }
  if (view.config.datePreset) query.datePreset = view.config.datePreset;
  if (view.config.customStart) query.startDate = view.config.customStart;
  if (view.config.customEnd) query.endDate = view.config.customEnd;
  router.push({ name: view.config.tab, query });
  emit('apply', view);
}

function startEdit(view: SavedView) {
  editingId.value = view.id;
  editName.value = view.name;
}

async function finishEdit(view: SavedView) {
  if (!editName.value.trim()) { editingId.value = null; return; }
  try {
    await updateSavedView(view.id, { name: editName.value.trim() });
    editingId.value = null;
    await loadViews();
  } catch { /* silent */ }
}

async function toggleDefault(view: SavedView) {
  try {
    await updateSavedView(view.id, { is_default: !view.is_default });
    await loadViews();
  } catch { /* silent */ }
}

async function removeView(view: SavedView) {
  try {
    await deleteSavedView(view.id);
    await loadViews();
  } catch { /* silent */ }
}

function handleClickOutside(e: MouseEvent) {
  if (containerRef.value && !containerRef.value.contains(e.target as Node)) {
    open.value = false;
    showSaveDialog.value = false;
  }
}

async function tryAutoApplyDefault() {
  const defaultView = views.value.find(v => v.is_default);
  if (!defaultView) return;
  // Only auto-apply on fresh load (no query params) and not already applied for this project
  const route = router.currentRoute.value;
  if (Object.keys(route.query).length > 0) return;
  if (autoAppliedForProject.value === props.projectId) return;
  autoAppliedForProject.value = props.projectId;
  applyView(defaultView);
}

onMounted(async () => {
  document.addEventListener('click', handleClickOutside);
  await loadViews();
  tryAutoApplyDefault();
});
onUnmounted(() => document.removeEventListener('click', handleClickOutside));

watch(() => props.projectId, async () => {
  autoAppliedForProject.value = null;
  await loadViews();
  tryAutoApplyDefault();
});
</script>
