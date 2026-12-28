<template>
  <div class="highlight-box" :class="type">
    <h4 v-if="title">{{ title }}</h4>
    <p><slot /></p>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  type: 'privacy' | 'security' | 'warning'
  title?: string
}>()
</script>
