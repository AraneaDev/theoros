<template>
  <div class="space-y-3 sm:space-y-4">
    <!-- Filter Bar -->
    <div class="bg-surface-card border border-border-default rounded-lg p-3 sm:p-4">
      <div class="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:items-end">
        <div class="flex-1 min-w-0 sm:min-w-[180px]">
          <FormField
            id="sessions-url-filter"
            label="Filter by URL"
            v-model="urlFilter"
            placeholder="e.g. /dashboard, /login"
            name="sessions-url-filter"
            @update:model-value="debouncedFilter"
          />
        </div>
        <div class="flex-1 min-w-0 sm:min-w-[180px]">
          <FormField
            id="sessions-element-filter"
            label="Filter by Element/Input"
            v-model="elementFilter"
            placeholder="e.g. button, Submit, email"
            name="sessions-element-filter"
            @update:model-value="debouncedFilter"
          />
        </div>
        <div class="flex items-end gap-2 flex-shrink-0">
          <div>
            <FormField
              id="sessions-sort"
              label="Sort"
              type="select"
              v-model="sortBy"
              name="sessions-sort"
              @update:model-value="applySort"
            >
              <option value="recent">Recent</option>
              <option value="worst">Worst Quality</option>
            </FormField>
          </div>
          <div>
            <FormField
              id="sessions-per-page"
              label="Per Page"
              type="select"
              v-model="perPage"
              name="sessions-per-page"
              @update:model-value="changePerPage"
            >
              <option :value="10">10</option>
              <option :value="15">15</option>
              <option :value="20">20</option>
              <option :value="50">50</option>
              <option :value="100">100</option>
            </FormField>
          </div>
          <button
            v-if="urlFilter || elementFilter"
            @click="clearFilters"
            class="text-xs px-2 py-1 bg-surface-raised hover:bg-surface-hover text-text-secondary rounded border border-border-input transition-colors flex items-center gap-1"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M6 18L18 6M6 6l12 12" /></svg>
            Clear
          </button>
        </div>
      </div>
      <div v-if="loading" class="mt-2 sm:mt-3 text-2xs sm:text-xs text-text-muted">Searching...</div>
      <div v-else-if="pagination" class="mt-2 sm:mt-3 text-2xs sm:text-xs text-text-muted">
        Showing {{ startItem }}-{{ endItem }} of {{ pagination.total }} session{{ pagination.total !== 1 ? 's' : '' }}
      </div>
    </div>

    <!-- Session List -->
    <div class="space-y-2">
      <div v-for="session in sessions" :key="session.session_id" class="bg-surface-card border border-border-default rounded-lg overflow-hidden shadow-sm">
        <div
          @click="toggle(session.session_id)"
          :class="[
            'py-2 sm:py-2.5 px-3 sm:px-4 cursor-pointer transition-colors',
            expanded === session.session_id ? 'bg-surface-hover' : 'hover:bg-surface-hover'
          ]"
        >
          <!-- Mobile Layout -->
          <div class="sm:hidden">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-mono text-primary-text truncate flex-1" v-tooltip="session.session_id">{{ session.session_id.slice(0, 16) }}...</span>
              <Badge v-if="session.error_count && session.error_count > 0" variant="error" size="xs" class="flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity" v-tooltip="session.error_count + ' error' + (session.error_count !== 1 ? 's' : '')" @click.stop="router.push({ name: 'errors', query: { session_id: session.session_id } })">{{ session.error_count }} err</Badge>
              <Badge v-if="session.quality_score != null" :variant="qualityVariant(session.quality_score)" size="xs" class="flex-shrink-0" v-tooltip="qualityTooltip(session)">Q{{ session.quality_score }}</Badge>
              <Badge variant="neutral" size="xs" class="flex-shrink-0">{{ getDuration(session) }}</Badge>
            </div>
            <div class="flex items-center justify-between gap-2 mt-1.5 text-2xs">
              <span class="text-text-muted">{{ new Date(session.start_time).toLocaleString() }}</span>
              <span class="text-text-secondary font-medium">{{ session.event_count }} events</span>
            </div>
          </div>
          <!-- Desktop Layout -->
          <div class="hidden sm:flex justify-between items-center">
            <div class="flex items-center gap-3 min-w-0">
              <span class="text-sm font-mono text-primary-text truncate max-w-[200px]" v-tooltip="session.session_id">{{ session.session_id }}</span>
              <Badge v-if="session.error_count && session.error_count > 0" variant="error" size="sm" class="cursor-pointer hover:opacity-80 transition-opacity" v-tooltip="session.error_count + ' error' + (session.error_count !== 1 ? 's' : '')" @click.stop="router.push({ name: 'errors', query: { session_id: session.session_id } })">{{ session.error_count }} err</Badge>
              <Badge v-if="session.quality_score != null" :variant="qualityVariant(session.quality_score)" size="sm" v-tooltip="qualityTooltip(session)">Q{{ session.quality_score }}</Badge>
              <span class="text-xs text-text-muted whitespace-nowrap">{{ new Date(session.start_time).toLocaleString() }}</span>
            </div>
            <div class="flex items-center gap-2 text-sm flex-shrink-0">
              <span class="text-text-secondary font-medium text-xs">{{ session.event_count }} events</span>
              <Badge variant="neutral" size="sm">{{ getDuration(session) }}</Badge>
            </div>
          </div>
        </div>

        <!-- Expanded Details -->
        <Transition
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 max-h-0"
          enter-to-class="opacity-100 max-h-[500px]"
          leave-active-class="transition-all duration-150 ease-in"
          leave-from-class="opacity-100 max-h-[500px]"
          leave-to-class="opacity-0 max-h-0"
        >
          <div v-if="expanded === session.session_id" class="border-t border-border-default bg-surface-alt p-3 sm:p-4 overflow-hidden">
              <SessionTimeline :project-id="projectId" :session-id="session.session_id" />
          </div>
        </Transition>
      </div>
      <EmptyState
        v-if="sessions.length === 0 && !loading"
        :icon="(urlFilter || elementFilter) ? 'filter' : 'inbox'"
        :title="(urlFilter || elementFilter) ? 'No sessions match your filters' : 'No sessions found'"
        :message="(urlFilter || elementFilter) ? 'Try adjusting your filter criteria.' : 'Sessions will appear here once visitors are tracked.'"
      />
    </div>

    <!-- Pagination Controls -->
    <PaginationBar :pagination="pagination ?? null" :loading="loading" @change="goToPage" />
  </div>
</template>

<script lang="ts" setup>
import { ref, computed, watch, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { type Session, type Pagination, type SessionFilters } from '../api';
import SessionTimeline from './SessionTimeline.vue';
import PaginationBar from './ui/PaginationBar.vue';
import EmptyState from './ui/EmptyState.vue';
import Badge from './ui/Badge.vue';
import FormField from './ui/FormField.vue';

const router = useRouter();

const props = defineProps<{
  sessions: Session[],
  projectId: string,
  loading?: boolean,
  pagination?: Pagination | null,
  highlightSessionId?: string | null
}>()

const emit = defineEmits<{
  filter: [filters: SessionFilters]
}>()

const expanded = ref<string | null>(null);
const urlFilter = ref('');
const elementFilter = ref('');
const perPage = ref(15); // Default for sessions
const sortBy = ref('recent');
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

// Auto-expand highlighted session when sessions load
watch(() => [props.sessions, props.highlightSessionId] as const, ([sessions, highlightId]) => {
  if (highlightId && sessions.length > 0) {
    const found = sessions.find(s => s.session_id === highlightId);
    if (found) {
      expanded.value = found.session_id;
    }
  }
}, { immediate: true });

// Cleanup debounce timer on unmount to prevent memory leaks
onUnmounted(() => {
  if (debounceTimer !== undefined) {
    clearTimeout(debounceTimer);
  }
});

const startItem = computed(() => {
    if (!props.pagination) return 0;
    return (props.pagination.page - 1) * props.pagination.limit + 1;
});

const endItem = computed(() => {
    if (!props.pagination) return 0;
    return Math.min(props.pagination.page * props.pagination.limit, props.pagination.total);
});

function toggle(id: string) {
    expanded.value = expanded.value === id ? null : id;
}

function getDuration(s: Session) {
    const start = new Date(s.start_time).getTime();
    const end = new Date(s.last_active).getTime();
    const diffMs = end - start;

    // Show actual duration in seconds/minutes format
    if (diffMs < 1000) return '< 1s';

    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return `${diffSec}s`;

    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;

    const hours = Math.floor(mins / 60);
    const remainMins = mins % 60;
    return remainMins > 0 ? `${hours}h ${remainMins}m` : `${hours}h`;
}

function qualityVariant(score: number): 'success' | 'info' | 'warning' | 'error' {
    if (score >= 80) return 'success';
    if (score >= 60) return 'info';
    if (score >= 40) return 'warning';
    return 'error';
}

function qualityTooltip(session: Session): string {
    const parts: string[] = [`Quality: ${session.quality_score ?? '?'}/100`];
    if (session.error_count) parts.push(`Errors: ${session.error_count}`);
    if (session.rage_click_count) parts.push(`Rage clicks: ${session.rage_click_count}`);
    if (session.dead_click_count) parts.push(`Dead clicks: ${session.dead_click_count}`);
    if (session.form_abandon_count) parts.push(`Form abandons: ${session.form_abandon_count}`);
    if (session.slow_load_count) parts.push(`Slow loads: ${session.slow_load_count}`);
    return parts.join(' | ');
}

function applySort() {
    emit('filter', {
        url: urlFilter.value || undefined,
        element: elementFilter.value || undefined,
        limit: perPage.value,
        page: 1,
        sort: sortBy.value === 'worst' ? 'quality' : undefined,
    });
}

function debouncedFilter() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        emit('filter', {
            url: urlFilter.value || undefined,
            element: elementFilter.value || undefined,
            limit: perPage.value,
            page: 1
        });
    }, 300);
}

function clearFilters() {
    urlFilter.value = '';
    elementFilter.value = '';
    emit('filter', { limit: perPage.value, page: 1 });
}

function changePerPage() {
    emit('filter', {
        url: urlFilter.value || undefined,
        element: elementFilter.value || undefined,
        limit: perPage.value,
        page: 1
    });
}

function goToPage(page: number) {
    emit('filter', {
        url: urlFilter.value || undefined,
        element: elementFilter.value || undefined,
        limit: perPage.value,
        page
    });
}
</script>
