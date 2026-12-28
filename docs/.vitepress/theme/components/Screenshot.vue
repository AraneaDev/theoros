<template>
  <div class="screenshot" :class="{ 'light-frame': !isDark }">
    <img :src="thumbSrc" :alt="caption || ''" loading="lazy" @click="lightboxOpen = true" />
    <div v-if="caption" class="screenshot-caption">{{ caption }}</div>
    <ScreenshotLightbox :open="lightboxOpen" :src="fullSrc" :alt="caption" :caption="caption" @close="lightboxOpen = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import ScreenshotLightbox from './ScreenshotLightbox.vue'
import { toThumb } from '../utils'

const props = defineProps<{
  src: string
  caption?: string
}>()

const { isDark } = useData()

// Derive light variant: /screenshots/foo.png → /screenshots/foo-light.png
const activeSrc = computed(() =>
  isDark.value ? props.src : props.src.replace(/\.png$/, '-light.png')
)

const fullSrc = computed(() => withBase(activeSrc.value))
const thumbSrc = computed(() => withBase(toThumb(activeSrc.value)))
const lightboxOpen = ref(false)
</script>
