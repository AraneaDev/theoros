<script lang="ts" setup>
import { ref, watch, computed, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { fetchErrorListCancellable, type ErrorListItem, type ErrorFilterValues, type ErrorListFilters, type Pagination } from '../api';
import { useDateRange } from '../composables/useDateRange';
import { useFilters } from '../composables/useFilters';
import { usePagination } from '../composables/usePagination';
import { formatTimeAgo, severityColor } from '../utils/formatters';
import Badge from './ui/Badge.vue';
import PaginationBar from './ui/PaginationBar.vue';
import EmptyState from './ui/EmptyState.vue';
import BaseCard from './ui/BaseCard.vue';
import IconButton from './ui/IconButton.vue';
import ActionButton from './ui/ActionButton.vue';
import FormField from './ui/FormField.vue';

const props = defineProps<{
  projectId: string;
  sourceFilter: 'all' | 'client' | 'server';
  filterValues?: ErrorFilterValues;
  urlFilter?: string;
  sessionFilter?: string;
}>();

const emit = defineEmits<{
  'select-error': [error: ErrorListItem];
  'error-context': [errors: ErrorListItem[], index: number];
}>();

const router = useRouter();
const { dateRangeParams } = useDateRange();
const { filterParams } = useFilters();
const { page, limit: perPage, goToPage, setTotal, reset: resetPage } = usePagination(10);

// Internal filter/sort state
const search = ref('');
const severity = ref('');
const httpStatus = ref('');
const errorClass = ref('');
const runtime = ref('');
const sortBy = ref<'created_at' | 'message' | 'severity'>('created_at');
const sortDir = ref<'asc' | 'desc'>('desc');

const errors = ref<ErrorListItem[]>([]);
const pagination = ref<Pagination | null>(null);
const loading = ref(false);

let searchDebounce: ReturnType<typeof setTimeout> | null = null;
let pendingAbort: (() => void) | null = null;

const hasActiveFilters = computed(() =>
  search.value || severity.value || httpStatus.value || errorClass.value || runtime.value
);

function clearFilters() {
  search.value = '';
  severity.value = '';
  httpStatus.value = '';
  errorClass.value = '';
  runtime.value = '';
  resetPage();
}

function toggleSort(col: 'created_at' | 'message' | 'severity') {
  if (sortBy.value === col) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortBy.value = col;
    sortDir.value = col === 'created_at' ? 'desc' : 'asc';
  }
}

function sortIcon(col: string): string {
  if (sortBy.value !== col) return '\u2195';
  return sortDir.value === 'asc' ? '\u2191' : '\u2193';
}

async function loadErrors() {
  if (pendingAbort) {
    pendingAbort();
    pendingAbort = null;
  }

  loading.value = true;
  const filters: ErrorListFilters = {
    ...dateRangeParams.value,
    ...filterParams.value,
    page: page.value,
    limit: perPage.value,
    sortBy: sortBy.value,
    sortDir: sortDir.value,
  };
  if (props.sourceFilter !== 'all') filters.source = props.sourceFilter;
  if (search.value.trim()) filters.search = search.value.trim();
  if (severity.value) filters.severity = severity.value;
  if (httpStatus.value) filters.httpStatus = httpStatus.value;
  if (errorClass.value) filters.errorClass = errorClass.value;
  if (runtime.value) filters.runtime = runtime.value;
  if (props.urlFilter) filters.url = props.urlFilter;
  if (props.sessionFilter) (filters as Record<string, unknown>).session_id = props.sessionFilter;

  const { promise, abort } = fetchErrorListCancellable(props.projectId, filters);
  pendingAbort = abort;

  try {
    const result = await promise;
    errors.value = result.data;
    pagination.value = result.pagination;
    if (result.pagination) setTotal(result.pagination.total);
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') return;
    console.error('Failed to load error list:', error);
  } finally {
    loading.value = false;
    pendingAbort = null;
  }
}

function onSearchInput() {
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    resetPage();
    loadErrors();
  }, 300);
}

// Coalesced load: when multiple reactive deps change in the same tick,
// only fire one request instead of one per watcher.
// Uses nextTick to wait until Vue finishes flushing all pending watchers.
let loadPending = false;
function coalescedLoad() {
  if (loadPending) return;
  loadPending = true;
  nextTick(() => {
    loadPending = false;
    loadErrors();
  });
}

function resetAndLoad() {
  resetPage();
  coalescedLoad();
}

// Reset page on filter changes
watch([severity, httpStatus, errorClass, runtime], resetAndLoad);
watch([sortBy, sortDir, page, perPage], coalescedLoad);
watch(() => props.sourceFilter, resetAndLoad);
watch(() => props.urlFilter, resetAndLoad);
watch(() => props.sessionFilter, resetAndLoad);
watch(() => dateRangeParams.value, resetAndLoad);
watch(() => filterParams.value, resetAndLoad);
watch(() => props.projectId, resetAndLoad, { immediate: true });

onBeforeUnmount(() => {
  if (pendingAbort) pendingAbort();
  if (searchDebounce) clearTimeout(searchDebounce);
});

function errorFingerprint(err: ErrorListItem): string {
  const parts = [err.error_class || '', err.filename || '', err.line || '', err.source || ''].join(':');
  let hash = 0;
  for (let i = 0; i < parts.length; i++) {
    hash = ((hash << 5) - hash + parts.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function openErrorDetail(err: ErrorListItem, event: MouseEvent) {
  event.stopPropagation();
  router.push({
    name: 'error-detail',
    params: { fingerprint: errorFingerprint(err) },
    query: {
      message: err.message,
      filename: err.filename || undefined,
      line: err.line || undefined,
      source: err.source || undefined,
      error_class: err.error_class || undefined,
    }
  });
}

function truncate(str: string, len: number): string {
  if (!str) return '';
  return str.length > len ? str.slice(0, len) + '\u2026' : str;
}

/** Extract error class prefix from the message (e.g. "TypeError: ...") */
function extractErrorClass(err: ErrorListItem): string | null {
  if (err.error_class) return err.error_class;
  // Fallback: extract class from message like "TypeError: Cannot read..."
  const match = err.message?.match(/^([A-Z]\w*Error)\s*:/);
  return match?.[1] ?? null;
}

/** Strip error class prefix from message to avoid duplication when showing badge */
function stripErrorClass(message: string, errorClass: string | null): string {
  if (!errorClass || !message) return message;
  const prefix = errorClass + ':';
  if (message.startsWith(prefix)) return message.slice(prefix.length).trim();
  const prefixSpace = errorClass + ': ';
  if (message.startsWith(prefixSpace)) return message.slice(prefixSpace.length).trim();
  return message;
}

/** Check if an error was created within the last 24 hours */
function isNewError(createdAt: string): boolean {
  const created = new Date(createdAt).getTime();
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  return created >= oneDayAgo;
}

/** Build display message: show distinctive part including file:line if truncated */
function displayMessage(err: ErrorListItem, maxLen: number): string {
  const errorClass = extractErrorClass(err);
  const msg = stripErrorClass(err.message, errorClass);
  if (!msg) return '';
  if (msg.length <= maxLen) return msg;
  // If we have file:line info, append it as suffix to help distinguish
  const suffix = err.filename && err.line ? ` (${err.filename.split('/').pop()}:${err.line})` : '';
  const available = maxLen - suffix.length;
  if (available > 20) {
    return msg.slice(0, available) + '\u2026' + suffix;
  }
  return msg.slice(0, maxLen) + '\u2026';
}

function severityClass(sev?: string): string {
  return severityColor(sev).text;
}

function severityDotColor(sev?: string): string {
  return severityColor(sev).dot;
}

function severityBorderColor(sev?: string): string {
  return severityColor(sev).border;
}

// Severity sort is handled server-side via CASE expression in errors.ts

</script>

<template>
  <BaseCard no-padding>
    <!-- Filter Bar -->
    <div class="p-3 border-b border-border-default flex flex-wrap items-center gap-2">
      <div class="relative flex-1 min-w-[180px] max-w-xs">
        <input
          v-model="search"
          @input="onSearchInput"
          type="text"
          placeholder="Search errors..."
          aria-label="Search errors"
          class="w-full text-sm bg-surface-alt border border-border-input rounded-lg px-3 py-2 pl-8 text-text-primary placeholder-text-faint focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <svg class="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-faint" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
      </div>
      <FormField v-if="filterValues?.severities?.length" type="select" v-model="severity" aria-label="Filter by severity">
        <option value="">All Severities</option>
        <option v-for="s in filterValues.severities" :key="s" :value="s">{{ s }}</option>
      </FormField>
      <FormField v-if="filterValues?.httpStatuses?.length && sourceFilter !== 'client'" type="select" v-model="httpStatus" aria-label="Filter by HTTP status">
        <option value="">All HTTP Status</option>
        <option v-for="h in filterValues.httpStatuses" :key="h" :value="h">{{ h }}</option>
      </FormField>
      <FormField v-if="filterValues?.errorClasses?.length && sourceFilter !== 'client'" type="select" v-model="errorClass" aria-label="Filter by error class">
        <option value="">All Error Classes</option>
        <option v-for="c in filterValues.errorClasses" :key="c" :value="c">{{ c }}</option>
      </FormField>
      <FormField v-if="filterValues?.runtimes?.length && sourceFilter !== 'client'" type="select" v-model="runtime" aria-label="Filter by runtime">
        <option value="">All Runtimes</option>
        <option v-for="r in filterValues.runtimes" :key="r" :value="r">{{ r }}</option>
      </FormField>
      <ActionButton v-if="hasActiveFilters" variant="secondary" size="xs" @click="clearFilters">
        <template #icon><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M6 18L18 6M6 6l12 12" /></svg></template>
        Clear
      </ActionButton>
    </div>

    <!-- Table -->
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-surface-alt/50">
          <tr>
            <th class="text-label text-left p-3 w-16">Source</th>
            <th
              class="text-label text-left p-3 cursor-pointer select-none hover:text-text-primary transition-colors"
              @click="toggleSort('message')"
            >
              Message <span class="text-text-faint">{{ sortIcon('message') }}</span>
            </th>
            <th class="text-label text-left p-3 hidden lg:table-cell">File</th>
            <th
              class="text-label text-left p-3 hidden md:table-cell cursor-pointer select-none hover:text-text-primary transition-colors"
              @click="toggleSort('severity')"
            >
              Severity <span class="text-text-faint">{{ sortIcon('severity') }}</span>
            </th>
            <th class="text-label text-left p-3 hidden md:table-cell">HTTP</th>
            <th
              class="text-label text-right p-3 cursor-pointer select-none hover:text-text-primary transition-colors whitespace-nowrap"
              @click="toggleSort('created_at')"
            >
              Time <span class="text-text-faint">{{ sortIcon('created_at') }}</span>
            </th>
            <th class="text-label p-3 w-10"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading && errors.length === 0">
            <td colspan="7" class="p-8 text-center text-text-faint">
              <div class="animate-pulse">Loading errors...</div>
            </td>
          </tr>
          <tr v-else-if="errors.length === 0">
            <td colspan="7">
              <EmptyState
                :icon="hasActiveFilters ? 'filter' : 'inbox'"
                :title="hasActiveFilters ? 'No errors match your filters' : 'No errors recorded'"
                :message="hasActiveFilters ? 'Try adjusting your search or filter criteria.' : 'Errors will appear here once detected.'"
              />
            </td>
          </tr>
          <tr
            v-for="(err, i) in errors"
            :key="i"
            @click="openErrorDetail(err, $event)"
            class="border-t border-border-default hover:bg-surface-hover cursor-pointer transition-colors border-l-2"
            :class="severityBorderColor(err.severity)"
          >
            <td class="p-3">
              <div class="flex items-center gap-1.5">
                <span class="w-2 h-2 rounded-full flex-shrink-0" :class="severityDotColor(err.severity)"></span>
                <Badge :variant="err.source === 'server' ? 'purple' : 'blue'" size="xs">{{ err.source === 'server' ? 'Server' : 'Client' }}</Badge>
              </div>
            </td>
            <td class="p-3 text-error-text max-w-[300px]" :title="err.message">
              <div class="flex items-center gap-1.5 flex-wrap">
                <Badge v-if="extractErrorClass(err)" variant="warning" size="xs" class="flex-shrink-0">{{ extractErrorClass(err) }}</Badge>
                <Badge v-if="isNewError(err.created_at)" variant="success" size="xs" class="flex-shrink-0">New</Badge>
                <span class="min-w-0 truncate">{{ displayMessage(err, 70) }}</span>
              </div>
            </td>
            <td class="p-3 text-text-muted text-xs font-mono hidden lg:table-cell max-w-[200px] truncate" :title="err.filename ? `${err.filename}:${err.line}` : ''">
              {{ err.filename ? `${truncate(err.filename, 30)}:${err.line}` : '-' }}
            </td>
            <td class="p-3 hidden md:table-cell">
              <span v-if="err.severity" class="text-xs font-bold" :class="severityClass(err.severity)">{{ err.severity }}</span>
              <span v-else class="text-text-faint text-xs">-</span>
            </td>
            <td class="p-3 hidden md:table-cell">
              <span v-if="err.http_status" class="text-xs font-bold text-error-text">{{ err.http_status }}</span>
              <span v-else class="text-text-faint text-xs">-</span>
            </td>
            <td class="p-3 text-right text-text-muted text-xs whitespace-nowrap" :title="new Date(err.created_at).toLocaleString()">
              {{ formatTimeAgo(err.created_at) }}
            </td>
            <td class="p-3 text-center">
              <IconButton label="Quick preview" tooltip="Quick preview" @click.stop="emit('select-error', err); emit('error-context', errors, i)">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
              </IconButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Pagination -->
    <PaginationBar :pagination="pagination" :loading="loading" @change="goToPage" />
  </BaseCard>
</template>
