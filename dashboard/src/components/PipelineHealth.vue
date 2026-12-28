<template>
  <div class="flex flex-col gap-3 sm:gap-4">
    <div v-if="loading" class="animate-pulse flex flex-col gap-3">
      <div class="h-20 rounded-lg bg-surface-hover"></div>
      <div class="h-20 rounded-lg bg-surface-hover"></div>
    </div>

    <!-- Health check error banner -->
    <AlertBanner v-if="fetchError && !loading" variant="warning">
      Health check unavailable — data below may be stale. Retrying automatically...
    </AlertBanner>

    <template v-if="!loading">
      <!-- Service Status -->
      <BaseCard title="Service Status">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="bg-surface-alt/50 p-3 sm:p-4 rounded-lg border border-border-default">
            <div class="text-label">Database</div>
            <div class="flex items-center gap-2 mt-1">
              <span class="w-2.5 h-2.5 rounded-full" :class="health?.database === 'connected' ? 'bg-success-indicator' : 'bg-error-indicator'"></span>
              <span class="text-sm text-text-primary">{{ health?.database ?? 'unknown' }}</span>
            </div>
          </div>
          <div v-if="health?.redis !== 'disabled'" class="bg-surface-alt/50 p-3 sm:p-4 rounded-lg border border-border-default">
            <div class="text-label">Redis</div>
            <div class="flex items-center gap-2 mt-1">
              <span class="w-2.5 h-2.5 rounded-full" :class="health?.redis === 'connected' ? 'bg-success-indicator' : 'bg-warning-indicator'"></span>
              <span class="text-sm text-text-primary">{{ health?.redis ?? 'unknown' }}</span>
            </div>
          </div>
          <div class="bg-surface-alt/50 p-3 sm:p-4 rounded-lg border border-border-default">
            <div class="text-label">Backend</div>
            <div class="flex items-center gap-2 mt-1">
              <span class="w-2.5 h-2.5 rounded-full bg-primary-text"></span>
              <span class="text-sm text-text-primary">{{ bufferStats?.backend ?? 'unknown' }}</span>
            </div>
          </div>
        </div>
      </BaseCard>

      <!-- Ingest Buffer -->
      <BaseCard title="Ingest Buffer">
        <div class="flex justify-between items-center mb-2">
          <span class="text-sm text-text-primary">{{ bufferStats?.size ?? 0 }} / {{ bufferStats?.maxSize ?? 0 }}</span>
        </div>
        <div class="w-full h-3 rounded-full bg-surface-hover overflow-hidden">
          <div class="h-full rounded-full transition-all duration-500" :class="bufferColor" :style="{ width: bufferPercent + '%' }"></div>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
          <StatCard label="Flush rate" :value="bufferStats?.flushRate ?? '-'" />
          <StatCard label="Total pushed" :value="formatNum(bufferStats?.totalPushed)" />
          <StatCard label="Total flushed" :value="formatNum(bufferStats?.totalFlushed)" />
          <StatCard label="Last flush" :value="bufferStats?.lastFlushAt ? timeAgo(bufferStats.lastFlushAt) : 'never'" />
        </div>
      </BaseCard>

      <!-- Write-Ahead Log -->
      <BaseCard title="Write-Ahead Log">
        <div class="grid grid-cols-2 gap-3">
          <StatCard label="Files" :value="bufferStats?.wal?.fileCount ?? 0" />
          <StatCard label="Total size" :value="formatBytes(bufferStats?.wal?.totalSizeBytes)" />
        </div>
      </BaseCard>

      <!-- Errors -->
      <div v-if="bufferStats?.lastFlushError" class="bg-surface-card rounded-lg border border-error-border">
        <div class="p-3 sm:p-4 border-b border-error-border bg-error-bg">
          <h3 class="text-label text-error-text">Last Flush Error</h3>
        </div>
        <div class="p-3 sm:p-4">
          <div class="text-sm text-error-text font-mono break-all">{{ bufferStats.lastFlushError }}</div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { fetchHealthStatus, fetchBufferStats } from '../api';
import type { PipelineHealth } from '../api';
import BaseCard from './ui/BaseCard.vue';
import StatCard from './ui/StatCard.vue';
import AlertBanner from './ui/AlertBanner.vue';

const health = ref<PipelineHealth | null>(null);
const bufferStats = ref<Awaited<ReturnType<typeof fetchBufferStats>> | null>(null);
const loading = ref(true);
const fetchError = ref(false);
let timer: ReturnType<typeof setInterval> | null = null;

const bufferPercent = computed(() => {
  if (!bufferStats.value) return 0;
  return Math.min(100, Math.round((bufferStats.value.size / bufferStats.value.maxSize) * 100));
});

const bufferColor = computed(() => {
  const pct = bufferPercent.value;
  if (pct >= 80) return 'bg-error-indicator';
  if (pct >= 50) return 'bg-warning-indicator';
  return 'bg-success-indicator';
});

function formatNum(n?: number): string {
  if (n === undefined || n === null) return '-';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

function formatBytes(b?: number): string {
  if (b === undefined || b === null) return '0 B';
  if (b >= 1_073_741_824) return (b / 1_073_741_824).toFixed(1) + ' GB';
  if (b >= 1_048_576) return (b / 1_048_576).toFixed(1) + ' MB';
  if (b >= 1024) return (b / 1024).toFixed(1) + ' KB';
  return b + ' B';
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return Math.round(diff / 1000) + 's ago';
  if (diff < 3_600_000) return Math.round(diff / 60_000) + 'm ago';
  return Math.round(diff / 3_600_000) + 'h ago';
}

async function refresh() {
  try {
    const [h, b] = await Promise.all([fetchHealthStatus(), fetchBufferStats()]);
    health.value = h;
    bufferStats.value = b;
    fetchError.value = false;
  } catch {
    fetchError.value = true;
  }
  loading.value = false;
}

onMounted(() => {
  refresh();
  timer = setInterval(refresh, 10_000);
});
onUnmounted(() => { if (timer) clearInterval(timer); });
</script>
