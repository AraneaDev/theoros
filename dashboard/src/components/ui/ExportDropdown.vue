<script lang="ts" setup>
import { ref } from 'vue'
import DropdownMenu from './DropdownMenu.vue'

export interface ExportOption {
  key: string
  label: string
  activeLabel?: string
  handler: () => void | Promise<void>
}

defineProps<{
  options: ExportOption[]
}>()

const open = ref(false)
const activeKey = ref<string | null>(null)

async function handleClick(opt: ExportOption) {
  open.value = false
  activeKey.value = opt.key
  try {
    await opt.handler()
  } finally {
    activeKey.value = null
  }
}

function handleClickOutside(e: MouseEvent) {
  const target = e.target as HTMLElement
  if (!target.closest('.export-dropdown-container')) {
    open.value = false
  }
}
</script>

<template>
  <div class="relative export-dropdown-container" @click.capture="handleClickOutside">
    <!-- Single option: render as a direct button (no dropdown) -->
    <button
      v-if="options.length === 1"
      @click="handleClick(options[0]!)"
      :disabled="!!activeKey"
      class="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors disabled:opacity-50"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      {{ activeKey ? (options[0]!.activeLabel ?? 'Exporting...') : options[0]!.label }}
    </button>

    <!-- Multiple options: dropdown -->
    <template v-else>
      <button
        @click.stop="open = !open"
        :disabled="!!activeKey"
        class="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors disabled:opacity-50"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        {{ activeKey ? (options.find(o => o.key === activeKey)?.activeLabel ?? 'Exporting...') : 'Export' }}
        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      <DropdownMenu :show="open" align="right" width="min-w-[120px]">
        <button
          v-for="opt in options"
          :key="opt.key"
          @click.stop="handleClick(opt)"
          :disabled="!!activeKey"
          class="block w-full text-left px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors disabled:opacity-50"
        >
          {{ opt.label }}
        </button>
      </DropdownMenu>
    </template>
  </div>
</template>
