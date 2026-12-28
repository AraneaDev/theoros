<template>
  <Teleport to="body">
    <Transition
      enter-active-class="lightbox-enter-active"
      enter-from-class="lightbox-enter-from"
      leave-active-class="lightbox-leave-active"
      leave-to-class="lightbox-leave-to"
    >
      <div v-if="open" class="lightbox-overlay" @click.self="close" @keydown.escape="close">
        <div class="lightbox-container" ref="container">
          <!-- Close button -->
          <button class="lightbox-close" @click="close" aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>

          <!-- Zoom controls -->
          <div class="lightbox-toolbar">
            <button @click="zoomOut" :disabled="scale <= 0.5" aria-label="Zoom out">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="8" y1="11" x2="14" y2="11"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            </button>
            <span class="lightbox-zoom-level">{{ Math.round(scale * 100) }}%</span>
            <button @click="zoomIn" :disabled="scale >= 4" aria-label="Zoom in">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            </button>
            <button @click="resetZoom" aria-label="Reset zoom">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            </button>
          </div>

          <!-- Image viewport -->
          <div
            class="lightbox-viewport"
            ref="viewport"
            @wheel.prevent="onWheel"
            @mousedown="onDragStart"
            @dblclick="onDoubleClick"
          >
            <img
              :src="src"
              :alt="alt"
              class="lightbox-img"
              :style="imgStyle"
              draggable="false"
            />
          </div>

          <!-- Caption -->
          <div v-if="caption" class="lightbox-caption">{{ caption }}</div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'

const props = defineProps<{
  open: boolean
  src: string
  alt?: string
  caption?: string
}>()

const emit = defineEmits<{ close: [] }>()

const scale = ref(1)
const panX = ref(0)
const panY = ref(0)
const dragging = ref(false)
const dragStart = ref({ x: 0, y: 0, panX: 0, panY: 0 })

const imgStyle = computed(() => ({
  transform: `translate(${panX.value}px, ${panY.value}px) scale(${scale.value})`,
  cursor: scale.value > 1 ? (dragging.value ? 'grabbing' : 'grab') : 'zoom-in',
}))

function close() { emit('close') }

function zoomIn() { scale.value = Math.min(scale.value * 1.4, 4) }
function zoomOut() {
  scale.value = Math.max(scale.value / 1.4, 0.5)
  if (scale.value <= 1) { panX.value = 0; panY.value = 0 }
}
function resetZoom() { scale.value = 1; panX.value = 0; panY.value = 0 }

function onWheel(e: WheelEvent) {
  if (e.deltaY < 0) zoomIn()
  else zoomOut()
}

function onDoubleClick() {
  if (scale.value > 1) resetZoom()
  else scale.value = 2
}

function onDragStart(e: MouseEvent) {
  if (scale.value <= 1) return
  dragging.value = true
  dragStart.value = { x: e.clientX, y: e.clientY, panX: panX.value, panY: panY.value }
  document.addEventListener('mousemove', onDragMove)
  document.addEventListener('mouseup', onDragEnd)
}

function onDragMove(e: MouseEvent) {
  if (!dragging.value) return
  panX.value = dragStart.value.panX + (e.clientX - dragStart.value.x)
  panY.value = dragStart.value.panY + (e.clientY - dragStart.value.y)
}

function onDragEnd() {
  dragging.value = false
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
}

function onKeydown(e: KeyboardEvent) {
  if (!props.open) return
  if (e.key === 'Escape') close()
  if (e.key === '+' || e.key === '=') zoomIn()
  if (e.key === '-') zoomOut()
  if (e.key === '0') resetZoom()
}

watch(() => props.open, (val) => {
  if (val) { resetZoom() }
})

onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
})
</script>
