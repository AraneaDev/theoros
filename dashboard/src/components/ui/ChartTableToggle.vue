<template>
  <IconButton
    :label="showTable ? 'Show chart' : 'Show data table'"
    :tooltip="showTable ? 'Show chart' : 'Show data table'"
    @click="$emit('toggle')"
  >
    <svg v-if="!showTable" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></svg>
    <svg v-else class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>
  </IconButton>
</template>

<script lang="ts" setup>
import IconButton from './IconButton.vue';

defineProps<{
  showTable: boolean;
}>();

defineEmits<{
  (e: 'toggle'): void;
}>();
</script>
