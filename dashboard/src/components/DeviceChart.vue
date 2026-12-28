<template>
  <div class="h-full min-h-[150px] overflow-hidden">
    <Doughnut v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Device breakdown chart" />
    <DataTableView v-else :columns="tableColumns" :rows="tableRows" />
  </div>
</template>

<script lang="ts" setup>
import {
  Chart as ChartJS,
  type Chart,
  type ChartEvent,
  type LegendItem,
  type LegendElement,
  type TooltipItem,
} from 'chart.js'
import { Doughnut } from 'vue-chartjs'
import { computed, ref } from 'vue'
import { getChartTooltipStyle } from '../composables/useChartTooltip'
import { useChartConfig } from '../composables/useChartConfig'
import { getChartColors } from '../constants/colors'
import DataTableView from './ui/DataTableView.vue'

const { resolvedTheme, doughnutOptions } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Doughnut> | null>(null)
defineExpose({ chartRef, showTable })

// Ensure Chart.js uses theme-aware text color
if (ChartJS.defaults) {
  ChartJS.defaults.color = getChartColors().tick
}

const props = defineProps<{
  data: Array<{ device: string; count: string }>
}>()

const tableColumns = [
  { key: 'device', label: 'Device' },
  { key: 'count', label: 'Count', align: 'right' as const },
  { key: 'percentage', label: '%', align: 'right' as const },
]

const tableRows = computed(() => {
  const total = props.data.reduce((sum, d) => sum + Number.parseInt(d.count, 10), 0)
  return props.data.map(d => {
    const count = Number.parseInt(d.count, 10)
    return {
      device: d.device,
      count: count.toLocaleString(),
      percentage: total > 0 ? ((count / total) * 100).toFixed(1) + '%' : '0%',
    }
  })
})

const chartData = computed(() => {
  const colors = getChartColors()
  const deviceColors: Record<string, string> = { Desktop: colors.green, Tablet: colors.violet, Mobile: colors.amber }
  const labels = props.data.map(d => d.device)
  const counts = props.data.map(d => Number.parseInt(d.count, 10))
  const bgColors = labels.map(label => deviceColors[label] || colors.tick)

  return {
    labels,
    datasets: [
      {
        data: counts,
        backgroundColor: bgColors,
        borderColor: colors.tooltipBg,
        borderWidth: 2
      }
    ]
  }
})

const chartOptions = computed(() => {
  const colors = getChartColors()
  return {
    ...doughnutOptions(),
    plugins: {
      legend: {
        position: 'bottom' as const,
        labels: {
          color: colors.tick,
          padding: 12,
          usePointStyle: true,
          pointStyle: 'circle',
          generateLabels: (chart: Chart<'doughnut'>) => {
            const ds = chart.data.datasets[0]
            if (!ds) return []
            const data = ds.data as number[]
            const bgColors = ds.backgroundColor as string[]
            const total = data.reduce((a, b) => a + b, 0)
            return (chart.data.labels as string[]).map((label, i) => {
              const value = data[i] ?? 0
              const pct = total > 0 ? ((value / total) * 100).toFixed(1) : '0'
              return {
                text: `${label} (${pct}%)`,
                fontColor: colors.tick,
                fillStyle: bgColors[i] ?? colors.tick,
                strokeStyle: (ds.borderColor as string) ?? colors.tooltipBg,
                lineWidth: (ds.borderWidth as number) ?? 2,
                hidden: !chart.getDatasetMeta(0).data[i]?.active && (chart.getDatasetMeta(0).data[i] as unknown as { hidden?: boolean })?.hidden === true,
                index: i,
                pointStyle: 'circle' as const,
              }
            })
          },
        },
        onClick: (_e: ChartEvent, legendItem: LegendItem, legend: LegendElement<'doughnut'>) => {
          const index = legendItem.index
          if (index == null) return
          const ci = legend.chart
          const meta = ci.getDatasetMeta(0)
          const element = meta.data[index] as unknown as { hidden?: boolean }
          if (element) {
            element.hidden = !element.hidden
          }
          ci.update()
        },
      },
      tooltip: {
        ...getChartTooltipStyle(),
        displayColors: true,
        callbacks: {
          label: function(context: TooltipItem<'doughnut'>) {
            const data = context.dataset.data as number[]
            const total = data.reduce((a, b) => a + b, 0)
            const value = context.raw as number
            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0
            return ` ${context.label}: ${value.toLocaleString()} (${percentage}%)`
          }
        }
      }
    }
  }
})
</script>
