<script lang="ts" setup>
import { ref, nextTick } from 'vue'
import { useDateRange, type PresetKey } from '../composables/useDateRange'
import ActionButton from './ui/ActionButton.vue'

const emit = defineEmits(['change'])

const { activePreset, dateRangeLabel, setPreset, setCustomRange } = useDateRange()

const open = ref(false)
const customStart = ref('')
const customEnd = ref('')
const customError = ref('')
const triggerRef = ref<HTMLElement | null>(null)
const dropdownStyle = ref<Record<string, string>>({})
const focusedPresetIndex = ref(-1)

function toggleOpen() {
  open.value = !open.value
  if (open.value) {
    nextTick(positionDropdown)
  }
}

function positionDropdown() {
  if (!triggerRef.value) return
  const rect = triggerRef.value.getBoundingClientRect()
  const dropdownWidth = 288 // w-72
  const margin = 8
  // Left-align with button, but clamp so it doesn't overflow right edge
  let left = rect.left
  if (left + dropdownWidth > window.innerWidth - margin) {
    left = window.innerWidth - dropdownWidth - margin
  }
  if (left < margin) left = margin
  dropdownStyle.value = {
    position: 'fixed',
    top: `${rect.bottom + 4}px`,
    left: `${left}px`,
  }
}

const presets: { key: PresetKey; label: string }[] = [
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
  { key: '14d', label: '14d' },
  { key: '30d', label: '30d' },
  { key: '90d', label: '90d' },
  { key: '180d', label: '180d' },
]

function selectPreset(key: PresetKey) {
  setPreset(key)
  open.value = false
  focusedPresetIndex.value = -1
  emit('change')
}

function handlePresetKeydown(e: KeyboardEvent) {
  if (!open.value) return
  switch (e.key) {
    case 'ArrowDown':
    case 'ArrowRight':
      e.preventDefault()
      focusedPresetIndex.value = Math.min(focusedPresetIndex.value + 1, presets.length - 1)
      break
    case 'ArrowUp':
    case 'ArrowLeft':
      e.preventDefault()
      focusedPresetIndex.value = Math.max(focusedPresetIndex.value - 1, 0)
      break
    case 'Enter':
    case ' ':
      e.preventDefault()
      if (focusedPresetIndex.value >= 0 && focusedPresetIndex.value < presets.length) {
        selectPreset(presets[focusedPresetIndex.value]!.key)
      }
      break
    case 'Escape':
      e.preventDefault()
      open.value = false
      focusedPresetIndex.value = -1
      break
  }
}

function applyCustom() {
  customError.value = ''
  if (!customStart.value || !customEnd.value) {
    customError.value = 'Both dates required'
    return
  }
  if (new Date(customStart.value) > new Date(customEnd.value)) {
    customError.value = 'Start must be before end'
    return
  }
  setCustomRange(customStart.value, customEnd.value)
  open.value = false
  emit('change')
}
</script>

<template>
  <div class="relative">
    <button
      ref="triggerRef"
      @click="toggleOpen"
      aria-label="Select date range"
      class="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border bg-surface-card border-border-default text-text-secondary hover:bg-surface-hover hover:border-border-input transition-all whitespace-nowrap"
    >
      <svg class="w-3.5 h-3.5 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      {{ dateRangeLabel }}
      <svg class="w-3 h-3 text-text-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <!-- Backdrop + Dropdown teleported together so z-index works -->
    <Teleport to="body">
      <div v-if="open" class="fixed inset-0 z-40" @click="open = false" @keydown.escape="open = false; focusedPresetIndex = -1"></div>
      <Transition
        enter-active-class="transition duration-100 ease-out"
        enter-from-class="opacity-0 scale-95"
        enter-to-class="opacity-100 scale-100"
        leave-active-class="transition duration-75 ease-in"
        leave-from-class="opacity-100 scale-100"
        leave-to-class="opacity-0 scale-95"
      >
        <div
          v-if="open"
          :style="dropdownStyle"
          class="w-72 bg-surface-card rounded-lg shadow-xl border border-border-default p-3 z-50"
        >
          <!-- Preset buttons -->
          <div class="flex gap-1.5 mb-3" role="listbox" aria-label="Date range presets" @keydown="handlePresetKeydown">
            <button
              v-for="(preset, idx) in presets"
              :key="preset.key"
              role="option"
              :aria-selected="activePreset === preset.key"
              @click="selectPreset(preset.key)"
              :class="[
                'flex-1 px-2 py-1.5 text-xs font-medium rounded-lg transition-colors',
                activePreset === preset.key
                  ? 'bg-primary text-on-primary'
                  : focusedPresetIndex === idx
                    ? 'bg-surface-hover text-text-secondary ring-2 ring-focus-ring'
                    : 'bg-surface-raised text-text-secondary hover:bg-surface-hover'
              ]"
            >
              {{ preset.label }}
            </button>
          </div>

          <!-- Custom date inputs -->
          <div class="border-t border-border-default pt-3">
            <div class="text-xs text-text-muted mb-2">Custom range</div>
            <div class="flex gap-2 mb-2">
              <div class="flex-1">
                <label for="daterange-start" class="sr-only">Start date</label>
                <input
                  id="daterange-start"
                  name="daterange-start"
                  v-model="customStart"
                  type="date"
                  class="w-full px-2 py-1 bg-surface-alt text-text-secondary text-xs rounded-lg border border-border-input focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div class="flex-1">
                <label for="daterange-end" class="sr-only">End date</label>
                <input
                  id="daterange-end"
                  name="daterange-end"
                  v-model="customEnd"
                  type="date"
                  class="w-full px-2 py-1 bg-surface-alt text-text-secondary text-xs rounded-lg border border-border-input focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
            <div v-if="customError" class="text-error-text text-xs mb-2">{{ customError }}</div>
            <ActionButton
              @click="applyCustom"
              variant="primary"
              size="sm"
              class="w-full"
            >
              <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7" /></svg></template>
              Apply
            </ActionButton>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
