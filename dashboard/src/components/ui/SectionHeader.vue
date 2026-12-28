<template>
  <div class="flex items-center justify-between">
    <div>
      <component :is="tag" class="text-label">{{ title }}</component>
      <p v-if="description" class="text-2xs text-text-faint mt-0.5">{{ description }}</p>
    </div>
    <slot name="action" />
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  title: string;
  description?: string;
  level?: 'h2' | 'h3' | 'h4';
}>(), {
  description: undefined,
  level: 'h3',
});

const tag = computed(() => props.level);
</script>
