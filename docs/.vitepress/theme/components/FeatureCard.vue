<template>
  <div class="feature-card">
    <div v-if="icon" class="icon" :class="iconColor">
      <LucideIcon :name="icon" :size="20" />
    </div>
    <h4>{{ title }}</h4>
    <p><slot /></p>
  </div>
</template>

<script setup lang="ts">
import LucideIcon from './LucideIcon.vue'

defineProps<{
  icon?: string
  iconColor?: string
  title: string
}>()
</script>
