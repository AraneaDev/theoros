<template>
  <Teleport to="body">
    <div class="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
      <TransitionGroup
        enter-active-class="transition duration-300 ease-out"
        enter-from-class="translate-x-full opacity-0"
        enter-to-class="translate-x-0 opacity-100"
        leave-active-class="transition duration-200 ease-in"
        leave-from-class="translate-x-0 opacity-100"
        leave-to-class="translate-x-full opacity-0"
      >
        <div
          v-for="toast in toasts"
          :key="toast.id"
          :role="toast.type === 'error' ? 'alert' : 'status'"
          aria-live="polite"
          :class="[
            'pointer-events-auto max-w-sm w-full px-4 py-3 rounded-lg shadow-lg border flex items-start gap-3',
            typeClasses[toast.type]
          ]"
        >
          <span class="text-lg" aria-hidden="true">{{ typeIcons[toast.type] }}</span>
          <p class="flex-1 text-sm font-medium">{{ toast.message }}</p>
          <button
            @click="dismiss(toast.id)"
            class="text-current opacity-60 hover:opacity-100 text-lg leading-none"
            aria-label="Dismiss notification"
          >
            &times;
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
import { useToast } from '../composables/useToast';

const { toasts, dismiss } = useToast();

const typeClasses: Record<string, string> = {
  success: 'bg-success-bg border-success-border text-success-text',
  error: 'bg-error-bg border-error-border text-error-text',
  warning: 'bg-warning-bg border-warning-border text-warning-text',
  info: 'bg-info-bg border-info-border text-info-text'
};

const typeIcons: Record<string, string> = {
  success: '✓',
  error: '✕',
  warning: '⚠',
  info: 'ℹ'
};
</script>
