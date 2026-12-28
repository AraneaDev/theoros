<template>
  <div class="h-full min-h-[200px] overflow-hidden">
    <Line v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Performance trend chart" />
    <DataTableView v-else :columns="tableColumns" :rows="tableRows" />
  </div>
</template>

<script lang="ts" setup>
import {
  type Chart,
  type ActiveElement,
  type TooltipItem,
  type ChartEvent,
  type LegendItem,
  type LegendElement,
} from 'chart.js'
import { Line } from 'vue-chartjs'
import { computed, ref, toRef } from 'vue'
import { getChartTooltipStyle } from '../composables/useChartTooltip'
import { formatChartDate, fillDateGaps } from '../utils/formatters'
import type { Annotation } from '../api'
import { useAnnotationLines } from '../composables/useAnnotationLines'
import { getChartColors, withAlpha } from '../constants/colors'
import { useChartConfig } from '../composables/useChartConfig'
import DataTableView from './ui/DataTableView.vue'

const { resolvedTheme, buildScales } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Line> | null>(null)
defineExpose({ chartRef, showTable })

const props = defineProps<{
  data: { date: string; avg_load_time: string; avg_lcp: string }[]
  annotations?: Annotation[]
}>()

const filledData = computed(() => fillDateGaps(props.data, { avg_load_time: '0', avg_lcp: '0' }))

const tableColumns = [
  { key: 'date', label: 'Date' },
  { key: 'loadTime', label: 'Load Time (s)', align: 'right' as const },
  { key: 'lcp', label: 'LCP (s)', align: 'right' as const },
]

const tableRows = computed(() => filledData.value.map(row => ({
  date: formatChartDate(row.date),
  loadTime: (Number.parseInt(row.avg_load_time) / 1000).toFixed(2),
  lcp: (Number.parseInt(row.avg_lcp) / 1000).toFixed(2),
})))

const chartData = computed(() => ({
  labels: filledData.value.map(d => formatChartDate(d.date)),
  datasets: [
    {
      label: 'Load Time',
      borderColor: getChartColors().green,
      backgroundColor: withAlpha(getChartColors().green, 0.1),
      data: filledData.value.map(d => Number.parseInt(d.avg_load_time) / 1000),
      tension: 0.4,
      fill: false
    },
    {
      label: 'LCP',
      borderColor: getChartColors().violet,
      backgroundColor: withAlpha(getChartColors().violet, 0.1),
      data: filledData.value.map(d => Number.parseInt(d.avg_lcp) / 1000),
      tension: 0.4,
      fill: false
    }
  ]
}))

const chartDates = computed(() => filledData.value.map(d => formatChartDate(d.date)))
const annotationLines = useAnnotationLines(toRef(props, 'annotations'), chartDates)

const chartOptions = computed(() => {
  const scales = buildScales({ yLabel: 'Time (seconds)', xLabel: 'Date', kSuffixY: false })
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index' as const,
      intersect: false,
    },
    plugins: {
      legend: {
        display: true,
        labels: {
          color: scales.y.ticks.color,
          usePointStyle: true,
          pointStyle: 'circle',
        },
        onClick: (_e: ChartEvent, legendItem: LegendItem, legend: LegendElement<'line'>) => {
          const index = legendItem.datasetIndex
          if (index == null) return
          const ci = legend.chart
          const meta = ci.getDatasetMeta(index)
          meta.hidden = !meta.hidden
          ci.update()
        },
      },
      tooltip: {
        ...getChartTooltipStyle(),
        displayColors: true,
        callbacks: {
          title: (items: TooltipItem<'line'>[]) => items[0] ? 'Date: ' + items[0].label : '',
          label: (ctx: TooltipItem<'line'>) => ` ${ctx.dataset.label}: ${(ctx.raw as number).toFixed(2)}s`,
        }
      },
      ...(Object.keys(annotationLines.value).length > 0 && {
        annotation: { annotations: annotationLines.value }
      }),
    },
    onHover: (_event: ChartEvent, elements: ActiveElement[], chart: Chart<'line'>) => {
      const datasets = chart.data.datasets
      if (elements.length > 0) {
        const hoveredIdx = elements[0]!.datasetIndex
        datasets.forEach((_ds, i) => {
          const meta = chart.getDatasetMeta(i)
          if (!meta.dataset) return
          meta.dataset.options.borderWidth = i === hoveredIdx ? 3 : 1
          meta.dataset.options.borderColor = i === hoveredIdx
            ? (datasets[i]?.borderColor ?? getChartColors().green) as string
            : ((datasets[i]?.borderColor ?? getChartColors().green) as string) + '40'
        })
      } else {
        datasets.forEach((_ds, i) => {
          const meta = chart.getDatasetMeta(i)
          if (!meta.dataset) return
          meta.dataset.options.borderWidth = 2
          meta.dataset.options.borderColor = (datasets[i]?.borderColor ?? getChartColors().green) as string
        })
      }
      chart.update('none')
    },
    scales: {
      y: {
        ...scales.y,
        ticks: {
          ...scales.y.ticks,
          callback: (value: string | number) => value + 's'
        },
        title: {
          display: true,
          text: 'Time (seconds)',
          color: scales.y.ticks.color,
        }
      },
      x: scales.x,
    }
  }
})
</script>
