<template>
  <div class="section-header">
    <div class="section-number">{{ String(number).padStart(2, '0') }}</div>
    <h2 :id="id">{{ title }}</h2>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  number: number
  title: string
  id?: string
}>()
</script>
