<template>
  <div>
    <div class="cursor-pointer" @click="$emit('toggle')">
      <slot name="header" :expanded="expanded">
        <div class="flex items-center gap-2 p-2.5 hover:bg-surface-hover transition-colors">
          <svg
            class="w-3.5 h-3.5 text-text-faint transition-transform duration-150 flex-shrink-0"
            :class="{ 'rotate-90': expanded }"
            fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
          ><path d="M9 5l7 7-7 7" /></svg>
        </div>
      </slot>
    </div>
    <div v-if="expanded">
      <slot />
    </div>
  </div>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{
  expanded?: boolean;
}>(), {
  expanded: false,
});

defineEmits<{
  (e: 'toggle'): void;
}>();
</script>
