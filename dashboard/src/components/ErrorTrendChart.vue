<template>
  <div class="h-full min-h-[150px] overflow-hidden">
    <Line v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Error trend chart" />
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

const { resolvedTheme, lineOptions, buildScales } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Line> | null>(null)
defineExpose({ chartRef, showTable })

const props = defineProps<{
  data: { date: string; count: CountValue; client_count?: CountValue; server_count?: CountValue }[]
  annotations?: Annotation[]
}>()

const filledData = computed(() => fillDateGaps(props.data, { count: '0' as CountValue, client_count: '0' as CountValue, server_count: '0' as CountValue }))

const hasClientServerSplit = computed(() => filledData.value.some(d => parseCount(d.client_count) > 0 || parseCount(d.server_count) > 0))

const tableColumns = computed(() => hasClientServerSplit.value
  ? [
      { key: 'date', label: 'Date' },
      { key: 'client', label: 'Client', align: 'right' as const },
      { key: 'server', label: 'Server', align: 'right' as const },
      { key: 'total', label: 'Total', align: 'right' as const },
    ]
  : [
      { key: 'date', label: 'Date' },
      { key: 'total', label: 'Errors', align: 'right' as const },
    ]
)

const tableRows = computed(() => filledData.value.map(row => ({
  date: formatChartDate(row.date),
  client: parseCount(row.client_count).toLocaleString(),
  server: parseCount(row.server_count).toLocaleString(),
  total: parseCount(row.count).toLocaleString(),
})))

const chartData = computed(() => {
  const labels = filledData.value.map(d => formatChartDate(d.date))

  if (hasClientServerSplit.value) {
    return {
      labels,
      datasets: [
        {
          label: 'Client',
          borderColor: getChartColors().violet,
          backgroundColor: withAlpha(getChartColors().violet, 0.2),
          data: filledData.value.map(d => parseCount(d.client_count)),
          tension: 0.4,
          fill: true,
          pointRadius: 2,
          pointBackgroundColor: getChartColors().violet,
          order: 2,
        },
        {
          label: 'Server',
          borderColor: getChartColors().amber,
          backgroundColor: withAlpha(getChartColors().amber, 0.2),
          data: filledData.value.map(d => parseCount(d.server_count)),
          tension: 0.4,
          fill: true,
          pointRadius: 2,
          pointBackgroundColor: getChartColors().amber,
          order: 1,
        },
      ]
    }
  }

  return {
    labels,
    datasets: [
      {
        label: 'Errors',
        borderColor: getChartColors().red,
        backgroundColor: withAlpha(getChartColors().red, 0.14),
        data: filledData.value.map(d => parseCount(d.count)),
        tension: 0.4,
        fill: true,
        pointRadius: 3,
        pointBackgroundColor: getChartColors().red
      }
    ]
  }
})

const chartDates = computed(() => filledData.value.map(d => formatChartDate(d.date)))
const annotationLines = useAnnotationLines(toRef(props, 'annotations'), chartDates)

const chartOptions = computed(() => {
  const base = lineOptions({
    tooltip: {
      formatTitle: (l: string) => 'Date: ' + l,
      formatValue: (v: number) => `${v} error${v === 1 ? '' : 's'}`,
    },
    showLegend: hasClientServerSplit.value,
    yLabel: 'Errors',
    xLabel: 'Date',
  })
  const scales = buildScales({ yLabel: 'Errors', xLabel: 'Date' })
  return {
    ...base,
    plugins: {
      ...base.plugins,
      legend: {
        display: hasClientServerSplit.value,
        position: 'top' as const,
        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 6 },
      },
      ...(Object.keys(annotationLines.value).length > 0 && {
        annotation: { annotations: annotationLines.value }
      }),
    },
    scales: {
      y: {
        ...scales.y,
        stacked: hasClientServerSplit.value,
        ticks: { ...scales.y.ticks, precision: 0 },
      },
      x: {
        ...scales.x,
        stacked: hasClientServerSplit.value,
        ticks: { ...scales.x.ticks, maxRotation: 0 },
      },
    },
  }
})
</script>
