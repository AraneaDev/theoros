<template>
  <div class="flex flex-col gap-3 sm:gap-4">
    <!-- Filters -->
    <div class="flex gap-3 items-end flex-wrap">
      <FormField label="Level" type="select" v-model="filters.level" @change="loadLogs(1)">
        <option value="">All levels</option>
        <option value="debug">Debug</option>
        <option value="info">Info</option>
        <option value="warn">Warn</option>
        <option value="error">Error</option>
        <option value="fatal">Fatal</option>
      </FormField>
      <FormField label="Service" type="select" v-model="filters.service" @change="loadLogs(1)">
        <option value="">All services</option>
        <option v-for="s in services" :key="s" :value="s">{{ s }}</option>
      </FormField>
      <FormField label="Search" v-model="filters.search" @input="debouncedSearch" placeholder="Search logs..." class="w-full max-w-64" />
      <FormField label="Per Page" type="select" :model-value="perPage" @update:model-value="changePerPage(Number($event))">
        <option :value="10">10</option>
        <option :value="25">25</option>
        <option :value="50">50</option>
        <option :value="100">100</option>
      </FormField>
      <div class="flex items-center gap-3 ml-auto">
        <label class="flex items-center gap-2 text-sm cursor-pointer select-none">
          <ToggleSwitch :model-value="liveMode" @update:model-value="liveMode = $event" />
          <span class="text-text-muted flex items-center gap-1.5">
            <StatusDot v-if="liveMode" status="success" :pulse="true" />
            Live
          </span>
        </label>
        <IconButton label="Refresh" tooltip="Refresh" @click="loadLogs(1)">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
          </svg>
        </IconButton>
      </div>
    </div>

    <!-- Active Filters -->
    <div v-if="hasActiveFilters" class="flex gap-2 flex-wrap">
      <FilterChip v-if="filters.level" label="Level" :value="filters.level" @dismiss="filters.level = ''; loadLogs(1)" />
      <FilterChip v-if="filters.service" label="Service" :value="filters.service" @dismiss="filters.service = ''; loadLogs(1)" />
      <FilterChip v-if="filters.search" label="Search" :value="filters.search" @dismiss="filters.search = ''; loadLogs(1)" />
      <ActionButton variant="ghost" size="xs" @click="clearFilters">Clear all</ActionButton>
    </div>

    <!-- Log Table -->
    <BaseCard :no-padding="true">
      <DataTable :columns="tableColumns" :loading="loading && logs.length === 0">
        <tbody class="divide-y divide-border-default">
          <tr v-if="!loading && logs.length === 0">
            <td :colspan="tableColumns.length">
              <EmptyState icon="inbox" title="No log entries found" :message="hasActiveFilters ? 'Try adjusting your filters' : 'Logs will appear here as the system generates them'" />
            </td>
          </tr>
          <tr v-for="entry in logs" :key="entry.id" class="hover:bg-surface-hover font-mono text-xs" :class="rowClass(entry.level)">
            <td class="p-3 text-text-muted whitespace-nowrap">{{ formatTime(entry.created_at) }}</td>
            <td class="p-3">
              <Badge :variant="levelBadgeVariant(entry.level)" size="xs" :label="entry.level.toUpperCase()" />
            </td>
            <td class="p-3">
              <Badge variant="neutral" size="xs" :label="entry.service" />
            </td>
            <td class="p-3 text-text-primary max-w-0 truncate">
              <span>{{ entry.message }}</span>
              <span v-if="hasMetaKeys(entry.meta)" class="text-text-faint ml-2">{{ formatMeta(entry.meta) }}</span>
            </td>
          </tr>
        </tbody>
      </DataTable>
    </BaseCard>

    <!-- Pagination -->
    <PaginationBar :pagination="pagination" :loading="loading" @change="loadLogs" />
  </div>
</template>

<script lang="ts" setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { fetchSystemLogs, fetchLogServices, type SystemLogEntry, type Pagination, WS_URL, auth } from '../api';
import { usePagination } from '../composables/usePagination';
import BaseCard from './ui/BaseCard.vue';
import DataTable from './ui/DataTable.vue';
import Badge from './ui/Badge.vue';
import PaginationBar from './ui/PaginationBar.vue';
import EmptyState from './ui/EmptyState.vue';
import FilterChip from './ui/FilterChip.vue';
import StatusDot from './ui/StatusDot.vue';
import FormField from './ui/FormField.vue';
import ToggleSwitch from './ui/ToggleSwitch.vue';
import ActionButton from './ui/ActionButton.vue';
import IconButton from './ui/IconButton.vue';

const tableColumns = [
  { key: 'time', label: 'Time' },
  { key: 'level', label: 'Level' },
  { key: 'service', label: 'Service' },
  { key: 'message', label: 'Message' },
];

const { page, limit: perPage, reset: resetPage } = usePagination(25);
const logs = ref<SystemLogEntry[]>([]);
const services = ref<string[]>([]);
const pagination = ref<Pagination | null>(null);
const loading = ref(false);
const liveMode = ref(false);
const filters = reactive({ level: '', service: '', search: '' });

const hasActiveFilters = computed(() => !!(filters.level || filters.service || filters.search));

let searchTimeout: ReturnType<typeof setTimeout> | null = null;
let ws: InstanceType<typeof globalThis.WebSocket> | null = null;

function debouncedSearch() {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => loadLogs(1), 300);
}

function clearFilters() {
  filters.level = '';
  filters.service = '';
  filters.search = '';
  loadLogs(1);
}

function changePerPage(value: number) {
  perPage.value = value;
  resetPage();
  loadLogs(1);
}

async function loadLogs(p = 1) {
  page.value = p;
  loading.value = true;
  try {
    const result = await fetchSystemLogs({
      level: filters.level || undefined,
      service: filters.service || undefined,
      search: filters.search || undefined,
      page: page.value,
      limit: perPage.value,
    });
    logs.value = result.data;
    pagination.value = result.pagination;
  } catch {
    // ignore
  } finally {
    loading.value = false;
  }
}

async function loadServices() {
  try {
    services.value = await fetchLogServices();
  } catch {
    // ignore
  }
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

function levelBadgeVariant(level: string): 'info' | 'success' | 'warning' | 'error' | 'neutral' | 'admin' {
  switch (level) {
    case 'debug': return 'neutral';
    case 'info': return 'info';
    case 'warn': return 'warning';
    case 'error': return 'error';
    case 'fatal': return 'admin';
    default: return 'neutral';
  }
}

function rowClass(level: string): string {
  if (level === 'error' || level === 'fatal') return 'bg-error-bg/30';
  if (level === 'warn') return 'bg-warning-bg/30';
  return '';
}

function hasMetaKeys(meta: Record<string, unknown>): boolean {
  return meta && Object.keys(meta).length > 0;
}

function formatMeta(meta: Record<string, unknown>): string {
  const entries = Object.entries(meta).filter(([k]) => k !== 'err' && k !== 'service');
  if (entries.length === 0) return '';
  return entries.map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' ');
}

// --- WebSocket live streaming ---

function connectWs() {
  if (ws) return;
  if (!auth.token) return;

  ws = new globalThis.WebSocket(WS_URL);

  ws.onopen = () => {
    ws?.send(JSON.stringify({ type: 'authenticate', token: auth.token }));
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'authenticated') {
        ws?.send(JSON.stringify({ type: 'subscribe-logs' }));
      } else if (msg.type === 'log:entry') {
        const entry = msg.payload as SystemLogEntry;
        // Apply client-side filters
        if (filters.level && entry.level !== filters.level) return;
        if (filters.service && !entry.service.includes(filters.service)) return;
        if (filters.search && !(entry.message || '').toLowerCase().includes(filters.search.toLowerCase())) return;
        // Prepend to top
        logs.value.unshift({ ...entry, id: Date.now() });
        if (logs.value.length > 200) logs.value.pop();
      }
    } catch {
      // ignore
    }
  };

  ws.onclose = () => { ws = null; };
  ws.onerror = () => { ws?.close(); ws = null; };
}

function disconnectWs() {
  if (ws) {
    try { ws.send(JSON.stringify({ type: 'unsubscribe-logs' })); } catch { /* ignore */ }
    ws.close();
    ws = null;
  }
}

watch(liveMode, (on) => {
  if (on) connectWs();
  else disconnectWs();
});

onMounted(() => {
  loadLogs();
  loadServices();
});

onBeforeUnmount(() => {
  disconnectWs();
  if (searchTimeout) clearTimeout(searchTimeout);
});
</script>
