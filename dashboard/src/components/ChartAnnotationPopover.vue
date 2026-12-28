<template>
  <FormModal :show="show" :title="isEditing ? 'Edit Annotation' : 'Add Annotation'" max-width="sm" @close="$emit('close')">
    <div class="space-y-3">
          <FormField id="annotation-timestamp" label="Date & Time" type="datetime-local" v-model="timestamp" />
          <div>
            <FormField id="annotation-content" ref="contentRef" label="Note" type="textarea" v-model="content" maxlength="500" :rows="3" placeholder="e.g. Deployed v2.1, Marketing campaign started..." class="resize-none" />
            <div class="text-xs text-text-faint text-right mt-1">{{ content.length }}/500</div>
          </div>
          <div>
            <span class="text-label block mb-1">Category</span>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="cat in CATEGORIES"
                :key="cat.value"
                @click="category = category === cat.value ? null : cat.value"
                class="text-xs px-2.5 py-1 rounded-full border transition-colors flex items-center gap-1"
                :class="category === cat.value
                  ? 'border-transparent text-white ' + cat.bgActive
                  : 'border-border-default bg-surface-raised text-text-muted hover:text-text-secondary'"
              >
                <span class="w-2 h-2 rounded-full" :class="cat.dot"></span>
                {{ cat.label }}
              </button>
            </div>
          </div>
        </div>

    <AlertBanner v-if="error" variant="error" class="mt-2">{{ error }}</AlertBanner>

    <template #footer>
      <ActionButton variant="secondary" size="sm" class="flex-1" @click="$emit('close')">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
        Cancel
      </ActionButton>
      <ActionButton variant="primary" size="sm" class="flex-1" :loading="saving" :disabled="!content.trim() || !timestamp" @click="handleSave">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
        {{ isEditing ? 'Update' : 'Save' }}
      </ActionButton>
    </template>
  </FormModal>
</template>

<script lang="ts" setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import type { Annotation } from '../api'
import ActionButton from './ui/ActionButton.vue'
import AlertBanner from './ui/AlertBanner.vue'
import FormField from './ui/FormField.vue'
import FormModal from './ui/FormModal.vue'

const CATEGORIES = [
  { value: 'deploy', label: 'Deploy', dot: 'bg-info-indicator', bgActive: 'bg-info-border' },
  { value: 'campaign', label: 'Campaign', dot: 'bg-success-indicator', bgActive: 'bg-success-border' },
  { value: 'incident', label: 'Incident', dot: 'bg-error-indicator', bgActive: 'bg-error-border' },
  { value: 'feature', label: 'Feature', dot: 'bg-admin-text', bgActive: 'bg-admin-border' },
  { value: 'other', label: 'Other', dot: 'bg-text-faint', bgActive: 'bg-gray-600' },
] as const;

const props = defineProps<{
  annotation?: Annotation;
  show: boolean;
}>();

const isEditing = computed(() => !!props.annotation);

const emit = defineEmits<{
  close: []
  save: [data: { timestamp: string; content: string; category?: string | null }]
}>()

const pad = (n: number) => String(n).padStart(2, '0')

function toLocalDatetime(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nowLocalDatetime(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

const timestamp = ref(props.annotation ? toLocalDatetime(props.annotation.timestamp) : nowLocalDatetime())
const content = ref(props.annotation?.content || '')
const category = ref<string | null>(props.annotation?.category || null)

// Reset form fields when annotation prop changes (edit vs add)
watch(() => props.annotation, (ann) => {
  if (ann) {
    timestamp.value = toLocalDatetime(ann.timestamp)
    content.value = ann.content
    category.value = ann.category || null
  } else {
    timestamp.value = nowLocalDatetime()
    content.value = ''
    category.value = null
  }
  error.value = ''
  saving.value = false
})
const saving = ref(false)
const error = ref('')
const contentRef = ref<HTMLElement | null>(null)

onMounted(() => nextTick(() => contentRef.value?.focus()));

function handleSave() {
  if (!content.value.trim() || !timestamp.value) return

  error.value = ''
  saving.value = true

  const isoTimestamp = new Date(timestamp.value).toISOString()
  emit('save', { timestamp: isoTimestamp, content: content.value.trim(), category: category.value })
}

defineExpose({
  setSaving: (v: boolean) => { saving.value = v },
  setError: (e: string) => { error.value = e; saving.value = false },
  CATEGORIES,
})
</script>
