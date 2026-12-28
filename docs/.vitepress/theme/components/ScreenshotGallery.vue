<template>
  <div>
    <div class="gallery-tabs">
      <button
        v-for="(slide, i) in slides"
        :key="i"
        class="gallery-tab"
        :class="{ active: i === currentIndex }"
        @click="goTo(i)"
      >{{ slide.label }}</button>
    </div>

    <div
      ref="viewport"
      class="gallery-viewport"
      :class="{ zoomed }"
      @click="toggleZoom"
      @mousemove="onMouseMove"
    >
      <img
        class="gallery-img"
        :src="currentFullSrc"
        :alt="currentSlide?.caption || ''"
        :style="zoomed ? { transformOrigin: zoomOrigin } : {}"
      />
    </div>

    <div class="gallery-controls">
      <button class="gallery-btn" aria-label="Previous" @click="prev">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="gallery-counter">{{ currentIndex + 1 }} / {{ slides.length }}</span>
      <button class="gallery-btn" aria-label="Next" @click="next">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      <span class="gallery-caption">{{ currentSlide?.caption }}</span>
      <div class="gallery-theme-toggle">
        <button class="gallery-theme-btn" :class="{ active: theme === 'dark' }" @click="theme = 'dark'">Dark</button>
        <button class="gallery-theme-btn" :class="{ active: theme === 'light' }" @click="theme = 'light'">Light</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { withBase } from 'vitepress'

interface Slide {
  label: string
  caption: string
  dark: string
  light: string
}

const props = defineProps<{ slides: Slide[] }>()

const currentIndex = ref(0)
const theme = ref<'dark' | 'light'>('dark')
const zoomed = ref(false)
const zoomOrigin = ref('center center')
const viewport = ref<HTMLElement>()

const currentSlide = computed(() => props.slides[currentIndex.value])

function rawSrc(): string {
  return (theme.value === 'dark' ? currentSlide.value?.dark : currentSlide.value?.light) || ''
}

const currentFullSrc = computed(() => rawSrc() ? withBase(rawSrc()) : '')

function goTo(i: number) {
  currentIndex.value = i
  zoomed.value = false
}
function prev() {
  currentIndex.value = (currentIndex.value - 1 + props.slides.length) % props.slides.length
  zoomed.value = false
}
function next() {
  currentIndex.value = (currentIndex.value + 1) % props.slides.length
  zoomed.value = false
}
function toggleZoom(e: MouseEvent) {
  zoomed.value = !zoomed.value
  if (zoomed.value && viewport.value) {
    const r = viewport.value.getBoundingClientRect()
    zoomOrigin.value = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`
  }
}
function onMouseMove(e: MouseEvent) {
  if (!zoomed.value || !viewport.value) return
  const r = viewport.value.getBoundingClientRect()
  zoomOrigin.value = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`
}
function onKeydown(e: KeyboardEvent) {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return
  if (e.key === 'ArrowLeft') prev()
  if (e.key === 'ArrowRight') next()
  if (e.key === 'Escape') zoomed.value = false
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))
</script>
