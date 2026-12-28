<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <h3 class="text-sm text-label text-text-secondary">Custom Events</h3>
      <span v-if="data" class="text-xs text-text-faint">{{ data.events.length }} event type{{ data.events.length !== 1 ? 's' : '' }}</span>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="space-y-2">
      <SkeletonLoader type="list-row" :count="4" />
    </div>

    <!-- Empty state -->
    <EmptyState v-else-if="!data || data.events.length === 0" icon="inbox" title="No custom events tracked yet" message="Use tracker.track('event_name', { key: 'value' }) in your site's JavaScript to track custom events." />

    <!-- Event list -->
    <div v-else class="space-y-2">
      <div v-for="event in data.events" :key="event.event_name"
           class="bg-surface-card rounded-lg border border-border-default overflow-hidden">
        <!-- Event header (clickable to expand) -->
        <button @click="toggleExpanded(event.event_name)"
                class="w-full flex items-center justify-between p-3 hover:bg-surface-hover transition-colors text-left">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-2 h-2 rounded-full bg-primary flex-shrink-0"></div>
            <span class="text-sm font-medium text-text-primary truncate">{{ event.event_name }}</span>
          </div>
          <div class="flex items-center gap-3 flex-shrink-0">
            <span class="text-sm font-bold text-text-secondary">{{ formatNumber(event.count) }}</span>
            <!-- Sparkline placeholder: simple bar relative to max -->
            <div class="w-16 h-3 bg-surface-raised rounded-full overflow-hidden hidden sm:block">
              <div class="h-full bg-primary/60 rounded-full" :style="{ width: sparkWidth(event.count) }"></div>
            </div>
            <svg :class="['w-4 h-4 text-text-faint transition-transform', expanded.has(event.event_name) ? 'rotate-180' : '']"
                 fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </button>

        <!-- Expanded: attribute breakdown -->
        <div v-if="expanded.has(event.event_name)" class="border-t border-border-default p-3 bg-surface-card">
          <div v-if="data?.attributes?.[event.event_name]?.length">
            <div v-for="attr in data!.attributes[event.event_name]" :key="attr.key" class="mb-3 last:mb-0">
              <div class="text-label mb-1.5">{{ attr.key }}</div>
              <div class="space-y-1">
                <div v-for="val in attr.values" :key="val.value" class="flex items-center gap-2">
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between mb-0.5">
                      <span class="text-xs text-text-secondary truncate">{{ val.value }}</span>
                      <span class="text-xs text-text-faint flex-shrink-0 ml-2">{{ val.count }}</span>
                    </div>
                    <div class="w-full h-1 bg-surface-raised rounded-full overflow-hidden">
                      <div class="h-full bg-primary/40 rounded-full"
                           :style="{ width: attrBarWidth(attr.values, val.count) }"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="text-xs text-text-faint text-center py-2">No attributes recorded for this event</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { fetchCustomEvents, type CustomEventsData } from '../api'
import { useDateRange } from '../composables/useDateRange'
import { useAsyncData } from '../composables/useAsyncData'
import { formatNumber } from '../utils/formatters'
import SkeletonLoader from './SkeletonLoader.vue'
import EmptyState from './ui/EmptyState.vue'

const props = defineProps<{
  projectId: string
}>()

const { dateRangeParams } = useDateRange()
const data = ref<CustomEventsData | null>(null)
const expanded = ref<Set<string>>(new Set())

const maxCount = ref(1)

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { loading, refresh: _load } = useAsyncData(
  async () => {
    try {
      data.value = await fetchCustomEvents(props.projectId, dateRangeParams.value)
      if (data.value && data.value.events.length > 0) {
        maxCount.value = Math.max(1, Number.parseInt(data.value.events[0]!.count, 10))
      }
    } catch {
      data.value = null
    }
  },
  [() => props.projectId, dateRangeParams],
)

function toggleExpanded(name: string) {
  if (expanded.value.has(name)) {
    expanded.value.delete(name)
  } else {
    expanded.value.add(name)
  }
}

function sparkWidth(count: string): string {
  const n = Number.parseInt(count, 10)
  return Math.max(5, (n / maxCount.value) * 100) + '%'
}

function attrBarWidth(values: Array<{ count: string }>, count: string): string {
  const max = Math.max(1, Number.parseInt(values[0]?.count ?? '1', 10))
  return Math.max(5, (Number.parseInt(count, 10) / max) * 100) + '%'
}


</script>
