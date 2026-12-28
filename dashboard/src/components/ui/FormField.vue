<template>
  <div v-if="type === 'checkbox'" class="flex items-start gap-2 cursor-pointer group">
    <input
      :id="id"
      type="checkbox"
      :checked="!!checked"
      @change="$emit('update:checked', ($event.target as HTMLInputElement).checked)"
      :disabled="disabled"
      v-bind="$attrs"
      class="mt-0.5 rounded border-border-input bg-surface-alt text-primary focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-0"
    />
    <div>
      <label v-if="label" :for="id" class="text-sm text-text-secondary group-hover:text-text-primary cursor-pointer">{{ label }}</label>
      <p v-if="hint" class="text-xs text-text-faint">{{ hint }}</p>
    </div>
  </div>
  <div v-else>
    <label v-if="label" :for="id" class="block text-xs text-text-muted mb-1">{{ label }} <span v-if="required" class="text-error-text">*</span></label>
    <select
      v-if="type === 'select'"
      :id="id"
      :value="modelValue"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
      :disabled="disabled"
      v-bind="$attrs"
      class="w-full bg-surface-alt border border-border-input rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
    >
      <option v-if="placeholder" value="" disabled>{{ placeholder }}</option>
      <slot />
    </select>
    <textarea
      v-else-if="type === 'textarea'"
      :id="id"
      :value="modelValue"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      :placeholder="placeholder"
      :disabled="disabled"
      :rows="rows"
      v-bind="$attrs"
      class="w-full bg-surface-alt border border-border-input rounded-lg px-3 py-2 text-sm text-text-primary placeholder-text-faint focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
    />
    <input
      v-else
      :id="id"
      :type="type"
      :value="modelValue"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      v-bind="$attrs"
      class="w-full bg-surface-alt border border-border-input rounded-lg px-3 py-2 text-sm text-text-primary placeholder-text-faint focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
    />
    <p v-if="error" class="text-xs text-error-text mt-1">{{ error }}</p>
    <p v-if="hint" class="text-2xs text-text-faint mt-1">{{ hint }}</p>
  </div>
</template>

<script lang="ts" setup>
defineOptions({ inheritAttrs: false });

withDefaults(defineProps<{
  label?: string;
  id?: string;
  type?: string;
  modelValue?: string | number;
  checked?: boolean;
  placeholder?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  readonly?: boolean;
  rows?: number;
}>(), {
  label: undefined,
  id: undefined,
  type: 'text',
  modelValue: undefined,
  placeholder: undefined,
  error: undefined,
  hint: undefined,
  rows: 3,
});

defineEmits<{
  'update:modelValue': [value: string];
  'update:checked': [value: boolean];
}>();
</script>
