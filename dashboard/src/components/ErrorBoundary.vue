<template>
  <slot v-if="!hasError" />
  <div v-else class="bg-error-bg border border-error-border rounded-lg p-6 text-center">
    <div class="text-error-text text-lg font-bold mb-2">Something went wrong</div>
    <p class="text-error-text/80 text-sm mb-4">{{ errorMessage }}</p>
    <ActionButton @click="retry">
      <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>
      Try Again
    </ActionButton>
  </div>
</template>

<script lang="ts" setup>
import { ref, onErrorCaptured, provide } from 'vue';
import ActionButton from './ui/ActionButton.vue';

const hasError = ref(false);
const errorMessage = ref('An unexpected error occurred');

onErrorCaptured((err: Error) => {
  hasError.value = true;
  errorMessage.value = err.message || 'An unexpected error occurred';
  console.error('ErrorBoundary caught:', err);
  return false; // Prevent error from propagating
});

function reportError(err: Error) {
  hasError.value = true;
  errorMessage.value = err.message || 'An unexpected error occurred';
  console.error('ErrorBoundary reported:', err);
}

provide('reportError', reportError);

function retry() {
  hasError.value = false;
  errorMessage.value = 'An unexpected error occurred';
}
</script>
