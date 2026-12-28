<template>
  <div class="min-h-screen flex flex-col bg-surface">
    <header class="thread-rule h-14 flex-shrink-0 flex items-center gap-2 px-4 sm:px-6">
      <BrandMark class="w-7 h-7" />
      <span class="font-semibold tracking-tight text-text-primary">Usage Tracker</span>
    </header>
    <main class="flex-1 flex items-center justify-center p-4">
    <div class="bg-surface-card p-6 sm:p-8 rounded-xl border border-border-default" :class="widthClass">
      <h1 v-if="title" class="text-2xl font-semibold tracking-tight text-text-primary mb-2">{{ title }}</h1>
      <p v-if="subtitle" class="text-text-muted text-sm mb-6">{{ subtitle }}</p>
      <slot />
    </div>
    </main>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import BrandMark from './BrandMark.vue';

const props = withDefaults(defineProps<{
  title?: string;
  subtitle?: string;
  width?: 'sm' | 'md';
}>(), {
  title: undefined,
  subtitle: undefined,
  width: 'sm',
});

const widthClass = computed(() => props.width === 'md' ? 'w-full max-w-md' : 'w-full max-w-96');
</script>
