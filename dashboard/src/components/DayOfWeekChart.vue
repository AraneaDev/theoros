<template>
  <div class="h-full min-h-[150px] overflow-hidden">
    <Bar v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Day of week chart" />
    <DataTableView v-else :columns="tableColumns" :rows="tableRows" />
  </div>
</template>

<script lang="ts" setup>
import { Bar } from 'vue-chartjs'
import { computed, ref } from 'vue'
import { getChartColors } from '../constants/colors'
import { useChartConfig } from '../composables/useChartConfig'
import DataTableView from './ui/DataTableView.vue'

const { resolvedTheme, barOptions } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Bar> | null>(null)
defineExpose({ chartRef, showTable })

const props = defineProps<{
  data: Array<{ day: number; count: string }>
}>()

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const FULL_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const tableColumns = [
  { key: 'day', label: 'Day' },
  { key: 'count', label: 'Events', align: 'right' as const },
]

const tableRows = computed(() => {
  const dayCounts = Array.from<number>({length: 7}).fill(0)
  props.data.forEach(d => { dayCounts[d.day] = Number.parseInt(d.count, 10) })
  return FULL_DAY_NAMES.map((name, i) => ({ day: name, count: dayCounts[i]!.toLocaleString() }))
})

const chartData = computed(() => {
  // Create full 7-day array
  const dayCounts = Array.from<number>({length: 7}).fill(0)
  props.data.forEach(d => {
    dayCounts[d.day] = Number.parseInt(d.count, 10)
  })

  return {
    labels: DAY_NAMES,
    datasets: [
      {
        label: 'Events',
        backgroundColor: getChartColors().green,
        data: dayCounts,
        borderRadius: 4
      }
    ]
  }
})

const chartOptions = computed(() => barOptions({
  tooltip: {
    formatTitle: (l: string): string => {
      const idx = DAY_NAMES.indexOf(l)
      return idx === -1 ? l : FULL_DAY_NAMES[idx]!
    },
    formatValue: (v: number) => v.toLocaleString() + ' events',
  },
  yLabel: 'Events',
  xLabel: 'Day',
}))
</script>
