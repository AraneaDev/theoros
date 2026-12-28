<template>
  <div class="cover-page">
    <div class="cover-logo">UT</div>
    <h1>{{ title }}</h1>
    <div v-if="subtitle" class="subtitle">{{ subtitle }}</div>
    <div v-if="badges && badges.length" class="badges">
      <span v-for="badge in badges" :key="badge" class="badge">{{ badge }}</span>
    </div>
    <slot />
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  subtitle?: string
  badges?: string[]
}>()
</script>
