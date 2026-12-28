<template>
  <div class="flex justify-between items-center">
    <span :class="labelClass">{{ label }}</span>
    <span :class="valueClass">{{ value }}</span>
  </div>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{
  label: string;
  value: string | number;
  labelClass?: string;
  valueClass?: string;
}>(), {
  labelClass: 'text-text-muted text-xs',
  valueClass: 'text-text-primary font-bold text-sm',
});
</script>
