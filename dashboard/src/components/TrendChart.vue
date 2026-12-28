<template>
  <div class="h-full min-h-[200px] overflow-hidden">
    <Line v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Trend chart" />
    <DataTableView v-else :columns="tableColumns" :rows="tableRows" />
  </div>
</template>

<script lang="ts" setup>
import { Line } from 'vue-chartjs'
import { computed, ref, toRef } from 'vue'
import { parseCount, type CountValue } from '../api'
import { formatChartDate, fillDateGaps } from '../utils/formatters'
import type { Annotation } from '../api'
import { useAnnotationLines } from '../composables/useAnnotationLines'
import { getChartColors, withAlpha } from '../constants/colors'
import { useChartConfig } from '../composables/useChartConfig'
import DataTableView from './ui/DataTableView.vue'

const { resolvedTheme, lineOptions } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Line> | null>(null)
defineExpose({ chartRef, showTable })

const props = defineProps<{
  data: { date: string; count: CountValue }[]
  annotations?: Annotation[]
  label?: string
}>()

const filledData = computed(() => fillDateGaps(props.data, { count: '0' as CountValue }))

const tableColumns = computed(() => [
  { key: 'date', label: 'Date' },
  { key: 'count', label: props.label || 'Events', align: 'right' as const },
])

const tableRows = computed(() => filledData.value.map(row => ({
  date: formatChartDate(row.date),
  count: parseCount(row.count).toLocaleString(),
})))

const chartData = computed(() => ({
  labels: filledData.value.map(d => formatChartDate(d.date)),
  datasets: [
    {
      label: props.label || 'Events',
      borderColor: getChartColors().green,
      backgroundColor: withAlpha(getChartColors().green, 0.12),
      data: filledData.value.map(d => parseCount(d.count)),
      tension: 0.4,
      fill: true
    }
  ]
}))

const chartDates = computed(() => filledData.value.map(d => formatChartDate(d.date)))
const annotationLines = useAnnotationLines(toRef(props, 'annotations'), chartDates)

const chartOptions = computed(() => ({
  ...lineOptions({
    tooltip: {
      formatTitle: (l: string) => 'Date: ' + l,
      formatValue: (v: number) => v.toLocaleString() + ' ' + (props.label || 'events').toLowerCase(),
    },
    yLabel: props.label || 'Events',
    xLabel: 'Date',
  }),
  plugins: {
    ...lineOptions({
      tooltip: {
        formatTitle: (l: string) => 'Date: ' + l,
        formatValue: (v: number) => v.toLocaleString() + ' ' + (props.label || 'events').toLowerCase(),
      },
    }).plugins,
    ...(Object.keys(annotationLines.value).length > 0 && {
      annotation: { annotations: annotationLines.value }
    }),
  },
}))
</script>
