import { ref, readonly } from 'vue';

export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
  duration?: number;
}

const toasts = ref<Toast[]>([]);
let nextId = 0;

/** Composable providing toast notification methods and reactive toast list. */
export function useToast() {
  function show(message: string, type: Toast['type'] = 'info', duration = 4000) {
    const id = nextId++;
    toasts.value.push({ id, message, type, duration });

    if (duration > 0) {
      setTimeout(() => {
        dismiss(id);
      }, duration);
    }
  }

  function dismiss(id: number) {
    const index = toasts.value.findIndex(t => t.id === id);
    if (index !== -1) {
      toasts.value.splice(index, 1);
    }
  }

  function success(message: string, duration?: number) {
    show(message, 'success', duration);
  }

  function error(message: string, duration?: number) {
    show(message, 'error', duration);
  }

  function warning(message: string, duration?: number) {
    show(message, 'warning', duration);
  }

  function info(message: string, duration?: number) {
    show(message, 'info', duration);
  }

  return {
    toasts: readonly(toasts),
    show,
    dismiss,
    success,
    error,
    warning,
    info
  };
}
