<script lang="ts" setup>
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  show: boolean
  align?: 'left' | 'right'
  width?: string
  maxHeight?: string
}>(), {
  align: 'left',
  width: 'w-48',
  maxHeight: undefined,
})

defineEmits<{
  close: []
}>()

const alignClass = computed(() => props.align === 'right' ? 'right-0' : 'left-0')
</script>

<template>
  <Transition
    enter-active-class="transition duration-150 ease-out"
    enter-from-class="opacity-0 scale-95"
    enter-to-class="opacity-100 scale-100"
    leave-active-class="transition duration-100 ease-in"
    leave-from-class="opacity-100 scale-100"
    leave-to-class="opacity-0 scale-95"
  >
    <div
      v-if="show"
      class="absolute top-full mt-1 bg-surface-card border border-border-default rounded-lg shadow-xl z-30 py-1"
      :class="[alignClass, width]"
    >
      <div v-if="maxHeight" class="overflow-y-auto custom-scrollbar" :style="{ maxHeight }">
        <slot />
      </div>
      <slot v-else />
    </div>
  </Transition>
</template>
