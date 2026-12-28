import { computed } from 'vue'
import { getChartColors } from '../constants/colors'
import { buildTooltipOptions, getChartTooltipStyle, kSuffix, type TooltipBuilderOptions } from './useChartTooltip'
import { useTheme } from './useTheme'
import { ensureChartSetup } from '../chartSetup'

export type ChartType = 'line' | 'bar' | 'doughnut'

export interface ChartConfigOptions {
  /** Chart type — determines default option shape */
  type?: ChartType
  /** Override or extend tooltip config */
  tooltip?: TooltipBuilderOptions
  /** Y-axis label */
  yLabel?: string
  /** X-axis label */
  xLabel?: string
  /** Show legend (default: false for line/bar, true for doughnut) */
  showLegend?: boolean
  /** Use kSuffix on Y-axis ticks (default: true for line/bar) */
  kSuffixY?: boolean
  /** Additional options merged on top */
  overrides?: Record<string, unknown>
}

/** Composable that provides theme-aware Chart.js configuration. */
export function useChartConfig() {
  ensureChartSetup()
  const { resolvedTheme } = useTheme()

  const colors = computed(() => getChartColors())

  /** Base options common to all chart types. */
  const baseOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
  }))

  /** Build line/bar scale options. */
  function buildScales(opts: {
    yLabel?: string
    xLabel?: string
    kSuffixY?: boolean
    yExtra?: Record<string, unknown>
    xExtra?: Record<string, unknown>
  } = {}) {
    const c = getChartColors()
    return {
      y: {
        beginAtZero: true,
        grid: { color: c.grid },
        ticks: {
          color: c.tick,
          ...(opts.kSuffixY !== false && {
            callback: (value: number | string) => kSuffix(value),
          }),
        },
        title: opts.yLabel
          ? { display: true, text: opts.yLabel, color: c.title }
          : undefined,
        ...opts.yExtra,
      },
      x: {
        grid: { display: false },
        ticks: { color: c.tick },
        title: opts.xLabel
          ? { display: true, text: opts.xLabel, color: c.title }
          : undefined,
        ...opts.xExtra,
      },
    }
  }

  /** Build complete line or bar chart options (identical config). */
  function lineBarOptions(opts: ChartConfigOptions = {}) {
    const tooltip = opts.tooltip
      ? buildTooltipOptions(opts.tooltip)
      : buildTooltipOptions({})
    return {
      ...baseOptions.value,
      plugins: {
        legend: { display: opts.showLegend ?? false },
        tooltip,
      },
      scales: buildScales({
        yLabel: opts.yLabel,
        xLabel: opts.xLabel,
        kSuffixY: opts.kSuffixY,
      }),
      ...opts.overrides,
    }
  }

  /** Build complete line chart options. */
  const lineOptions = lineBarOptions

  /** Build complete bar chart options. */
  const barOptions = lineBarOptions

  /** Build complete doughnut chart options. */
  function doughnutOptions(opts: ChartConfigOptions & { cutout?: string } = {}) {
    const c = getChartColors()
    const tooltip = opts.tooltip
      ? { ...getChartTooltipStyle(), ...buildTooltipOptions(opts.tooltip) }
      : getChartTooltipStyle()
    return {
      ...baseOptions.value,
      cutout: opts.cutout ?? '55%',
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: {
            color: c.tick,
            padding: 12,
            usePointStyle: true,
            pointStyle: 'circle',
          },
          display: opts.showLegend ?? true,
        },
        tooltip,
      },
      ...opts.overrides,
    }
  }

  return {
    resolvedTheme,
    colors,
    baseOptions,
    buildScales,
    lineOptions,
    barOptions,
    doughnutOptions,
  }
}
