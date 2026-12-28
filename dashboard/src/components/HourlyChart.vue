<template>
  <div class="h-full min-h-[150px] overflow-hidden">
    <Bar v-if="!showTable" ref="chartRef" :key="resolvedTheme" :data="chartData" :options="chartOptions" aria-label="Hourly distribution chart" />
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

const { resolvedTheme, barOptions, buildScales } = useChartConfig()

const showTable = ref(false)
const chartRef = ref<InstanceType<typeof Bar> | null>(null)
defineExpose({ chartRef, showTable })

const props = defineProps<{
  data: Array<{ hour: number; count: CountValue }>
}>()

const tableColumns = [
  { key: 'hour', label: 'Hour' },
  { key: 'count', label: 'Events', align: 'right' as const },
]

const tableRows = computed(() => {
  const hourCounts = Array.from<number>({length: 24}).fill(0);
  props.data.forEach(d => { hourCounts[d.hour] = parseCount(d.count); });
  return hourCounts.map((count, i) => ({ hour: `${i}:00`, count: count.toLocaleString() }));
})

const chartData = computed(() => {
  // Create full 24-hour array
  const hourCounts = Array.from<number>({length: 24}).fill(0);
  props.data.forEach(d => {
    hourCounts[d.hour] = parseCount(d.count);
  });

  return {
    labels: Array.from({ length: 24 }, (_, i) => `${i}:00`),
    datasets: [
      {
        label: 'Events',
        backgroundColor: getChartColors().green,
        data: hourCounts,
        borderRadius: 4,
      }
    ]
  }
})

const chartOptions = computed(() => barOptions({
  tooltip: {
    formatTitle: (l: string) => 'Hour: ' + l,
    formatValue: (v: number) => v.toLocaleString() + ' events',
  },
  yLabel: 'Events',
  xLabel: 'Hour of Day',
  overrides: {
    scales: {
      ...buildScales({ yLabel: 'Events', xLabel: 'Hour of Day' }),
      x: {
        ...buildScales({ xLabel: 'Hour of Day' }).x,
        ticks: {
          ...buildScales({ xLabel: 'Hour of Day' }).x.ticks,
          maxRotation: 0,
          callback: function(_val: string | number, index: number) {
            return index % 6 === 0 ? `${index}:00` : '';
          }
        },
      },
    },
  },
}))
</script>
