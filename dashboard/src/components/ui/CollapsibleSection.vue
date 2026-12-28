<template>
  <div>
    <button @click="open = !open" class="w-full flex items-center gap-2 mb-2" :class="headerClass">
      <svg
        class="w-3.5 h-3.5 text-text-faint transition-transform"
        :class="open ? 'rotate-90' : ''"
        fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
      ><path d="M9 5l7 7-7 7" /></svg>
      <span class="text-label">{{ title }}</span>
      <slot name="header-extra" />
    </button>
    <div v-if="open">
      <slot />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';

const props = withDefaults(defineProps<{
  title: string;
  defaultOpen?: boolean;
  headerClass?: string;
}>(), {
  defaultOpen: true,
  headerClass: undefined,
});

const open = ref(props.defaultOpen);
</script>
