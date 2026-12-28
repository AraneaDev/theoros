<template>
  <div class="h-1.5 rounded-full bg-surface-alt overflow-hidden">
    <div
      class="h-full rounded-full transition-all duration-300"
      :class="color || 'bg-primary-text/60'"
      :style="{ width: Math.min(percentage, 100) + '%' }"
    ></div>
  </div>
</template>

<script lang="ts" setup>
defineProps<{
  percentage: number;
  color?: string;
}>();
</script>
