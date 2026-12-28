<template>
  <div class="h-full min-h-[150px] overflow-hidden">
    <Bar v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Bar chart" />
    <DataTableView v-else :columns="tableColumns" :rows="tableRows" />
  </div>
</template>

<script lang="ts" setup>
import { Bar } from 'vue-chartjs'
import { computed, ref } from 'vue'
import { parseCount, type CountValue } from '../api'
import { getChartColors } from '../constants/colors'
import { useChartConfig } from '../composables/useChartConfig'
import DataTableView from './ui/DataTableView.vue'

const { resolvedTheme, barOptions } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Bar> | null>(null)
defineExpose({ chartRef, showTable })

const props = defineProps<{
  data: { event_type: string; count: CountValue }[]
}>()

const tableColumns = [
  { key: 'event_type', label: 'Event Type' },
  { key: 'count', label: 'Count', align: 'right' as const },
]

const tableRows = computed(() => props.data.map(row => ({
  event_type: row.event_type,
  count: parseCount(row.count).toLocaleString(),
})))

const chartData = computed(() => ({
  labels: props.data.map(d => d.event_type),
  datasets: [
    {
      label: 'Count',
      backgroundColor: getChartColors().green,
      data: props.data.map(d => parseCount(d.count))
    }
  ]
}))

const chartOptions = computed(() => barOptions({
  tooltip: {
    formatValue: (v: number, label?: string) => (label ? label + ': ' : '') + v.toLocaleString(),
  },
  yLabel: 'Count',
  xLabel: 'Event Type',
}))
</script>
