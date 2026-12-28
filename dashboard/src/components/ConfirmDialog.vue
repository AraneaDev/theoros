<template>
  <FormModal :show="show" :title="title" max-width="sm" @close="$emit('cancel')">
    <p class="text-text-muted text-sm mb-2">{{ message }}</p>
    <template #footer>
      <ActionButton
        variant="secondary"
        size="sm"
        @click="$emit('cancel')"
      >
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
        {{ cancelLabel }}
      </ActionButton>
      <ActionButton
        :variant="props.variant === 'danger' ? 'danger' : props.variant === 'warning' ? 'warning' : 'primary'"
        size="sm"
        @click="$emit('confirm')"
      >
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><template v-if="props.variant === 'danger'"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></template><path v-else d="M5 13l4 4L19 7" /></svg></template>
        {{ confirmLabel }}
      </ActionButton>
    </template>
  </FormModal>
</template>

<script lang="ts" setup>
import ActionButton from './ui/ActionButton.vue';
import FormModal from './ui/FormModal.vue';

const props = withDefaults(defineProps<{
  show: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'default';
}>(), {
  confirmLabel: 'Confirm',
  cancelLabel: 'Cancel',
  variant: 'default'
});

defineEmits<{
  (e: 'confirm'): void;
  (e: 'cancel'): void;
}>();
</script>
