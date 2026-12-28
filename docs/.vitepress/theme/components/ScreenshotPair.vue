<template>
  <div class="theme-screenshots">
    <figure class="dark-theme">
      <img :src="thumbDark" :alt="caption ? caption + ' (dark)' : 'Dark theme'" loading="lazy" @click="openLightbox(fullDark, 'dark')" />
    </figure>
    <figure class="light-theme">
      <img :src="thumbLight" :alt="caption ? caption + ' (light)' : 'Light theme'" loading="lazy" @click="openLightbox(fullLight, 'light')" />
    </figure>
    <figcaption v-if="caption" class="theme-screenshots-caption">{{ caption }}</figcaption>
    <ScreenshotLightbox
      :open="lightboxOpen"
      :src="lightboxSrc"
      :alt="caption ? caption + ` (${lightboxTheme})` : lightboxTheme + ' theme'"
      :caption="caption ? `${caption} (${lightboxTheme} theme)` : undefined"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import ScreenshotLightbox from './ScreenshotLightbox.vue'
import { toThumb } from '../utils'

const props = defineProps<{
  dark: string
  light: string
  caption?: string
}>()

const fullDark = computed(() => withBase(props.dark))
const fullLight = computed(() => withBase(props.light))
const thumbDark = computed(() => withBase(toThumb(props.dark)))
const thumbLight = computed(() => withBase(toThumb(props.light)))

const lightboxOpen = ref(false)
const lightboxSrc = ref('')
const lightboxTheme = ref('')

function openLightbox(src: string, theme: string) {
  lightboxSrc.value = src
  lightboxTheme.value = theme
  lightboxOpen.value = true
}
</script>
