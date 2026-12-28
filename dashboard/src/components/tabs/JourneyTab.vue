<script lang="ts" setup>
import { fetchFlow, type FlowData } from '../../api';
import type { Project } from '../../api';
import JourneyMap from '../JourneyMap.vue';
import { useDateRange } from '../../composables/useDateRange';
import { useFilters } from '../../composables/useFilters';
import { useAsyncData } from '../../composables/useAsyncData';
import ActionButton from '../ui/ActionButton.vue';

const props = defineProps<{
  project: Project;
}>();

const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();

const { data: flowData, loading, error, refresh } = useAsyncData<FlowData>(
  () => fetchFlow(props.project.id, { ...dateRangeParams.value, ...filterParams.value }),
  [() => props.project.id, dateRangeParams, filterParams],
  { initialValue: { nodes: [], links: [] } },
);
</script>

<template>
  <div tabindex="0" class="h-full overflow-hidden">
      <!-- Loading skeleton: fake flow diagram -->
      <div v-if="loading" class="flex items-center justify-center h-full">
          <div class="animate-pulse flex flex-col items-center gap-4 w-full max-w-md">
              <!-- Tier 1 -->
              <div class="flex gap-6 justify-center">
                  <div class="w-24 h-10 bg-surface-raised rounded-lg"></div>
                  <div class="w-24 h-10 bg-surface-raised rounded-lg"></div>
              </div>
              <!-- Connectors -->
              <div class="flex gap-16 justify-center">
                  <div class="w-0.5 h-8 bg-surface-raised"></div>
                  <div class="w-0.5 h-8 bg-surface-raised"></div>
              </div>
              <!-- Tier 2 -->
              <div class="flex gap-4 justify-center">
                  <div class="w-20 h-10 bg-surface-raised rounded-lg"></div>
                  <div class="w-20 h-10 bg-surface-raised rounded-lg"></div>
                  <div class="w-20 h-10 bg-surface-raised rounded-lg"></div>
              </div>
              <!-- Connectors -->
              <div class="flex gap-12 justify-center">
                  <div class="w-0.5 h-8 bg-surface-raised"></div>
                  <div class="w-0.5 h-8 bg-surface-raised"></div>
                  <div class="w-0.5 h-8 bg-surface-raised"></div>
              </div>
              <!-- Tier 3 -->
              <div class="flex gap-6 justify-center">
                  <div class="w-24 h-10 bg-surface-raised rounded-lg"></div>
                  <div class="w-24 h-10 bg-surface-raised rounded-lg"></div>
              </div>
          </div>
      </div>

      <!-- Error state -->
      <div v-else-if="error" class="flex flex-col items-center justify-center py-16 text-center">
        <div class="text-error-text text-lg mb-2">Something went wrong</div>
        <div class="text-text-faint text-sm mb-4">{{ error }}</div>
        <ActionButton size="md" @click="refresh">
          <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg></template>
          Try Again
        </ActionButton>
      </div>

      <JourneyMap v-else :data="flowData" class="h-full" />
  </div>
</template>
