<template>
  <label
    class="inline-flex items-center gap-2 cursor-pointer"
    :class="disabled ? 'opacity-50 cursor-not-allowed' : ''"
  >
    <button
      role="switch"
      type="button"
      :aria-checked="modelValue"
      class="relative w-9 h-5 rounded-full transition-colors"
      :class="modelValue ? 'bg-primary' : 'bg-surface-raised'"
      @click="!disabled && $emit('update:modelValue', !modelValue)"
    >
      <span
        class="absolute top-0.5 left-0 w-4 h-4 rounded-full shadow transition-transform duration-200"
        :class="modelValue ? 'bg-on-primary translate-x-[18px]' : 'bg-text-muted translate-x-0.5'"
      />
    </button>
    <span v-if="label" class="text-xs text-text-secondary">{{ label }}</span>
  </label>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{
  modelValue: boolean;
  label?: string;
  disabled?: boolean;
}>(), {
  label: undefined,
  disabled: false,
});

defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();
</script>
