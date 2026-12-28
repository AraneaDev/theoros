import { ref, computed } from 'vue'

export interface DateRange {
  startDate: string | null
  endDate: string | null
}

export type PresetKey = '24h' | '7d' | '14d' | '30d' | '90d' | '180d'

const VALID_PRESETS: readonly PresetKey[] = ['24h', '7d', '14d', '30d', '90d', '180d']
const STORAGE_KEY = 'dateRange'

/** Check whether a string is a valid date range preset key. */
export function isValidPreset(value: string): value is PresetKey {
  return (VALID_PRESETS as readonly string[]).includes(value)
}

function loadFromSession(): { preset: PresetKey; custom: DateRange } {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored)
      // Handle migration: if stored preset is 'all' or invalid, fall back to '30d'
      if (!isValidPreset(parsed.preset)) {
        return { preset: '30d', custom: parsed.custom ?? { startDate: null, endDate: null } }
      }
      return parsed
    }
  } catch { /* ignore */ }
  return { preset: '30d', custom: { startDate: null, endDate: null } }
}

function saveToSession(preset: PresetKey, custom: DateRange) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ preset, custom }))
}

// Module-level shared state
const initial = loadFromSession()
const activePreset = ref<PresetKey>(initial.preset)
const customRange = ref<DateRange>(initial.custom)

function presetToDates(preset: PresetKey): DateRange {
  const now = new Date()
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) // end of today
  const days = preset === '24h' ? 1 : preset === '7d' ? 7 : preset === '14d' ? 14 : preset === '30d' ? 30 : preset === '90d' ? 90 : 180
  const start = new Date(end)
  start.setDate(start.getDate() - days)
  return {
    startDate: start.toISOString(),
    endDate: end.toISOString()
  }
}

/** Composable providing shared date range state, presets, and query params. */
export function useDateRange() {
  const dateRange = computed<DateRange>(() => {
    if (customRange.value.startDate || customRange.value.endDate) {
      return customRange.value
    }
    return presetToDates(activePreset.value)
  })

  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone

  const dateRangeParams = computed<Record<string, string>>(() => {
    const params: Record<string, string> = {}
    const range = dateRange.value
    if (range.startDate) params.startDate = range.startDate
    if (range.endDate) params.endDate = range.endDate
    params.tz = userTimezone
    return params
  })

  const dateRangeLabel = computed(() => {
    if (!customRange.value.startDate) {
      const labels: Record<PresetKey, string> = {
        '24h': 'Last 24 hours',
        '7d': 'Last 7 days',
        '14d': 'Last 14 days',
        '30d': 'Last 30 days',
        '90d': 'Last 90 days',
        '180d': 'Last 180 days',
      }
      return labels[activePreset.value]
    }
    if (customRange.value.startDate || customRange.value.endDate) {
      const fmt = (iso: string | null) => {
        if (!iso) return '...'
        return new Date(iso).toLocaleDateString()
      }
      return `${fmt(customRange.value.startDate)} - ${fmt(customRange.value.endDate)}`
    }
    return 'Last 30 days'
  })

  function setPreset(preset: PresetKey) {
    activePreset.value = preset
    customRange.value = { startDate: null, endDate: null }
    saveToSession(preset, customRange.value)
  }

  function setCustomRange(start: string, end: string) {
    customRange.value = {
      startDate: new Date(start).toISOString(),
      endDate: new Date(end + 'T23:59:59.999Z').toISOString()
    }
    saveToSession(activePreset.value, customRange.value)
  }

  const isCustomRange = computed(() => !!(customRange.value.startDate || customRange.value.endDate))

  return {
    dateRange,
    activePreset,
    isCustomRange,
    dateRangeParams,
    dateRangeLabel,
    setPreset,
    setCustomRange
  }
}
