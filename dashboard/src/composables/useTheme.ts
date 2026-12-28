import { ref, computed, watchEffect } from 'vue'

export type ThemeMode = 'dark' | 'light'

const STORAGE_KEY = 'usage-tracker-theme'

// If no theme is stored, use system preference; fall back to dark
function getInitialTheme(): ThemeMode {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'dark' || stored === 'light') return stored
  // No stored preference — use system, default to dark if undetermined
  return globalThis.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

const theme = ref<ThemeMode>(getInitialTheme())

const resolvedTheme = computed<'dark' | 'light'>(() => theme.value)

// Apply theme to DOM whenever it changes
watchEffect(() => {
  const html = document.documentElement
  html.classList.toggle('light', theme.value === 'light');
  html.style.colorScheme = theme.value
  localStorage.setItem(STORAGE_KEY, theme.value)
})

/** Composable providing dark/light theme state and toggle controls. */
export function useTheme() {
  function setTheme(t: ThemeMode) {
    theme.value = t
  }

  function toggle() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  return {
    theme,
    resolvedTheme,
    setTheme,
    toggle,
  }
}
