<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="show"
        ref="modalRef"
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay-heavy"
        role="dialog"
        aria-modal="true"
        @click.self="$emit('close')"
        @keydown.escape="$emit('close')"
      >
        <div class="bg-surface-card rounded-xl shadow-2xl border border-border-default w-full" :class="[maxWidthClass, noPadding ? '' : 'p-6']">
          <h3 v-if="title" class="text-lg font-bold text-text-primary mb-4" :class="noPadding ? 'px-6 pt-6' : ''">{{ title }}</h3>
          <slot />
          <div v-if="$slots.footer" class="flex items-center justify-end gap-2 mt-4 pt-4 border-t border-border-default" :class="noPadding ? 'px-6 pb-6' : ''">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import { useFocusTrap } from '../../composables/useFocusTrap';

const props = withDefaults(defineProps<{
  show: boolean;
  title: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  noPadding?: boolean;
}>(), {
  maxWidth: 'md',
  noPadding: false,
});

defineEmits<{
  close: [];
}>();

const modalRef = ref<HTMLElement | null>(null);
useFocusTrap(modalRef);

const maxWidthClass = computed(() => {
  const map = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-4xl' };
  return map[props.maxWidth];
});
</script>
