import { useTheme } from '../composables/useTheme'

/** Fallbacks for environments without stylesheets (tests, detached exports). */
const FALLBACKS = {
  '--color-chart-grid': '#1d2731',
  '--color-chart-tick': '#8b96a6',
  '--color-chart-tooltip-bg': '#151c24',
  '--color-chart-tooltip-border': '#33424b',
  '--color-chart-tooltip-text': '#edf3f6',
  '--color-chart-1': '#1fae6b',
  '--color-chart-2': '#8468ff',
  '--color-chart-3': '#d08a10',
  '--color-chart-4': '#e0567f',
  '--color-chart-5': '#2795c9',
  '--color-error-indicator': '#ff5f56',
} as const;

/** Read a CSS custom property from the document root. */
function cssVar(name: keyof typeof FALLBACKS): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || FALLBACKS[name]
}

/**
 * Theme-aware chart colors, read from the CSS tokens in style.css.
 * Call inside a computed: it tracks the active theme, so charts recolor on toggle.
 */
export function getChartColors() {
  void useTheme().resolvedTheme.value
  return {
    grid: cssVar('--color-chart-grid'),
    tick: cssVar('--color-chart-tick'),
    title: cssVar('--color-chart-tick'),
    tooltipBg: cssVar('--color-chart-tooltip-bg'),
    tooltipBorder: cssVar('--color-chart-tooltip-border'),
    tooltipText: cssVar('--color-chart-tooltip-text'),
    green: cssVar('--color-chart-1'),
    violet: cssVar('--color-chart-2'),
    amber: cssVar('--color-chart-3'),
    pink: cssVar('--color-chart-4'),
    blue: cssVar('--color-chart-5'),
    red: cssVar('--color-error-indicator'),
  }
}

/** Add an alpha channel to a #rrggbb color. */
export function withAlpha(hex: string, alpha: number): string {
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0')
}

const EVENT_TYPE_COLORS: Record<string, string> = {
  pageview: 'bg-blue-500',
  click: 'bg-green-500',
  input: 'bg-yellow-500',
  error: 'bg-red-500',
  scroll: 'bg-cyan-500',
  performance: 'bg-purple-500',
  form: 'bg-orange-500',
  custom: 'bg-pink-500',
  outbound: 'bg-teal-500',
}

/** Background class for an event type, the same everywhere in the dashboard. */
export function eventTypeColor(type: string): string {
  return EVENT_TYPE_COLORS[type] ?? 'bg-text-faint'
}
