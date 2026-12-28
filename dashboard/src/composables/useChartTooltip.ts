import { getChartColors } from '../constants/colors'

/** Returns theme-aware Chart.js tooltip style by reading CSS variables. */
export function getChartTooltipStyle() {
  const c = getChartColors()
  return {
    backgroundColor: c.tooltipBg,
    borderColor: c.tooltipBorder,
    borderWidth: 1,
    titleColor: c.tooltipText,
    bodyColor: c.tooltipText,
    padding: 10,
    cornerRadius: 6,
    displayColors: false,
  }
}

export interface TooltipBuilderOptions {
  multiDataset?: boolean
  formatValue?: (value: number, datasetLabel?: string) => string
  formatTitle?: (label: string) => string
}

/** Build Chart.js tooltip config with theme-aware styling and optional formatters. */
export function buildTooltipOptions(opts: TooltipBuilderOptions = {}) {
  return {
    ...getChartTooltipStyle(),
    displayColors: opts.multiDataset ?? false,
    callbacks: {
      ...(opts.formatTitle && {
        title: (items: Array<{ label: string }>) => items[0] ? opts.formatTitle!(items[0].label) : ''
      }),
      ...(opts.formatValue && {
        label: (ctx: { dataset: { label?: string }; raw: unknown }) =>
          opts.formatValue!(ctx.raw as number, ctx.dataset.label)
      })
    }
  }
}

/** Format a number with k/M suffixes for chart axis labels. */
export function kSuffix(value: number | string): string {
  const num = typeof value === 'string' ? Number.parseFloat(value) : value
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M'
  if (num >= 1000) return (num / 1000).toFixed(1) + 'k'
  return String(num)
}
