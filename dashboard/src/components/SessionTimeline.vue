<template>
  <!-- Loading skeleton -->
  <div v-if="loading" class="relative pl-4 border-l-2 border-border-default space-y-6 my-2">
    <div v-for="i in 4" :key="i" class="relative animate-pulse">
      <div class="absolute -left-[21px] top-1 w-3 h-3 rounded-full bg-surface-raised"></div>
      <div class="flex flex-col gap-1.5">
        <div class="h-2 w-16 bg-surface-raised rounded"></div>
        <div class="h-3 w-20 bg-surface-raised rounded"></div>
        <div class="h-2 w-32 bg-surface-raised rounded"></div>
      </div>
    </div>
  </div>
  <div v-else-if="errorMsg" class="relative pl-4 border-l-2 border-error/50 space-y-6 my-2 text-error text-sm">
    <div class="flex items-center gap-2">
      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      {{ errorMsg }}
    </div>
  </div>
  <div v-else-if="events.length === 0" class="relative pl-4 text-text-muted text-sm italic py-4">
    No events recorded in this session.
  </div>
  <div v-else class="relative pl-3 border-l-2 border-border-default my-1">
      <div
        v-for="(event, idx) in events"
        :key="event.id"
        :data-timeline-idx="idx"
        :class="['relative group rounded-sm', idx === highlightIndex ? 'bg-warning-bg/40 -mx-1 px-1' : '']"
      >
          <!-- Single-line event row -->
          <div class="flex items-center gap-1.5 min-w-0 h-7">
            <!-- Timeline dot -->
            <div :class="['absolute -left-[15px] w-2 h-2 rounded-full ring-2 ring-surface-alt flex-shrink-0', eventTypeColor(event.event_type)]"></div>

            <!-- Time -->
            <span class="text-2xs text-text-faint tabular-nums flex-shrink-0 w-[52px]">{{ formatTime(event.created_at) }}</span>

            <!-- Icon (hardcoded SVGs only, no user input) -->
            <!-- eslint-disable-next-line vue/no-v-html -->
            <span :class="['flex-shrink-0 w-3 h-3', iconColor(event.event_type)]" v-html="icon(event.event_type)"></span>

            <!-- Content (clickable) -->
            <span :class="['min-w-0 flex-1 truncate text-xs', !props.compact && 'cursor-pointer hover:underline decoration-text-faint/40']" @click="!props.compact && toggleDetail(idx)">
              <template v-if="event.event_type === 'pageview'"><span class="text-info-text font-medium">{{ pathOf(event.payload?.url) }}</span></template>
              <template v-else-if="event.event_type === 'click'"><span class="text-success-text font-medium">{{ event.payload?.text ? `"${event.payload.text}"` : 'click' }}</span><span v-if="event.element_selector" class="text-text-faint ml-1 font-mono text-2xs">{{ event.element_selector }}</span></template>
              <template v-else-if="event.event_type === 'input'"><span class="text-warning-text font-medium">{{ event.payload?.name || 'input' }}</span><span v-if="event.element_selector" class="text-text-faint ml-1 font-mono text-2xs">{{ event.element_selector }}</span></template>
              <template v-else-if="event.event_type === 'scroll'"><span class="text-info-text font-medium">{{ event.payload?.depth || 0 }}%</span> <span class="text-text-muted">depth</span></template>
              <template v-else-if="event.event_type === 'error'"><span class="text-error-text cursor-pointer hover:underline decoration-error-text/40" @click.stop="router.push({ name: 'errors', query: { error_message: String(event.payload?.message || ''), filename: String(event.payload?.filename || '') } })">{{ truncate(event.payload?.message, 60) }}</span><span v-if="event.payload?.filename" class="text-text-faint ml-1 font-mono text-2xs">{{ event.payload.filename }}:{{ event.payload.lineno }}</span></template>
              <template v-else-if="event.event_type === 'performance'"><span class="text-text-faint">Load</span> <span class="text-admin-text">{{ event.payload?.loadTime }}ms</span> <span class="text-text-faint ml-1">LCP</span> <span class="text-admin-text">{{ event.payload?.lcp }}ms</span> <span class="text-text-faint ml-1">FCP</span> <span class="text-admin-text">{{ event.payload?.fcp }}ms</span><template v-if="event.payload?.cls != null"> <span class="text-text-faint ml-1">CLS</span> <span class="text-admin-text">{{ event.payload.cls }}</span></template></template>
              <template v-else-if="event.event_type === 'form'"><span class="text-warning-text font-medium">{{ event.payload?.formName || 'Form' }}</span> <span class="text-text-faint">&middot;</span> <span class="text-text-secondary">{{ event.payload?.action || 'submit' }}</span><span v-if="event.payload?.fieldCount" class="text-text-faint ml-1">({{ event.payload.fieldCount }} fields<template v-if="event.payload?.timeToComplete">, {{ Math.round(Number(event.payload.timeToComplete) / 1000) }}s</template>)</span></template>
              <template v-else-if="event.event_type === 'context'"><span v-if="event.payload?.referrer" class="text-info-text">{{ formatReferrer(event.payload.referrer) }}</span><span v-else class="text-text-muted italic">Direct</span><template v-if="event.payload?.utmSource"> <span class="text-text-faint">|</span> <span class="text-text-muted">utm: {{ event.payload.utmSource }}<template v-if="event.payload?.utmMedium">/{{ event.payload.utmMedium }}</template></span></template><template v-if="event.payload?.language"> <span class="text-text-faint">|</span> <span class="text-text-faint">{{ event.payload.language }}</span></template><template v-if="event.payload?.screenWidth"> <span class="text-text-faint">|</span> <span class="text-text-faint">{{ event.payload.screenWidth }}&times;{{ event.payload.screenHeight }}</span></template></template>
              <template v-else-if="event.event_type === 'outbound'"><span class="text-badge-teal-text">{{ domainOf(event.payload?.url) }}</span><span v-if="event.payload?.text" class="text-text-faint ml-1">"{{ event.payload.text }}"</span></template>
              <template v-else-if="event.event_type === 'custom'"><span class="text-badge-pink-text font-medium">{{ event.payload?.name || event.payload?.event || 'custom' }}</span><template v-if="customDetail(event.payload)"> <span class="text-text-faint">&mdash; {{ customDetail(event.payload) }}</span></template></template>
              <template v-else><span class="text-text-muted">{{ event.element_selector || summarizeFallback(event.payload) }}</span></template>
            </span>
          </div>

          <!-- Inline detail panel -->
          <div v-if="!props.compact && expandedIdx === idx" class="ml-[72px] mb-1 mt-0.5 bg-surface-card border border-border-default rounded-lg shadow-lg overflow-hidden max-w-md">
            <div class="flex items-center justify-between px-3 py-1.5 bg-surface-hover border-b border-border-default">
              <span class="text-label">{{ event.event_type }} payload</span>
              <IconButton label="Close" @click="expandedIdx = -1">
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </IconButton>
            </div>
            <pre class="px-3 py-2 text-2xs font-mono text-text-secondary leading-relaxed overflow-x-auto custom-scrollbar max-h-[200px]">{{ formatJson(event) }}</pre>
          </div>
      </div>
  </div>
</template>

<script lang="ts" setup>
import { eventTypeColor } from '../constants/colors';
import { ref, nextTick, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { fetchSessionEvents, type TrackerEvent } from '../api';
import IconButton from './ui/IconButton.vue';

const router = useRouter();

const props = defineProps<{
  projectId: string,
  sessionId: string,
  scrollToTimestamp?: string,
  compact?: boolean
}>()

const events = ref<TrackerEvent[]>([]);
const loading = ref(true);
const errorMsg = ref<string | null>(null);
const highlightIndex = ref(-1);
const expandedIdx = ref(-1);

function toggleDetail(idx: number) {
    expandedIdx.value = expandedIdx.value === idx ? -1 : idx;
}

onMounted(async () => {
    try {
        errorMsg.value = null;
        events.value = await fetchSessionEvents(props.projectId, props.sessionId);
    } catch (error: any) {
        errorMsg.value = error.message || 'Failed to load timeline';
    } finally {
        loading.value = false;
    }

    if (props.scrollToTimestamp && events.value.length > 0) {
        const target = new Date(props.scrollToTimestamp).getTime();
        let best = 0;
        let bestDiff = Infinity;
        for (let i = 0; i < events.value.length; i++) {
            const diff = Math.abs(new Date(events.value[i]!.created_at).getTime() - target);
            if (diff < bestDiff) { bestDiff = diff; best = i; }
        }
        highlightIndex.value = best;
        await nextTick();
        await nextTick();
        const el = document.querySelector(`[data-timeline-idx="${best}"]`) as HTMLElement | null;
        if (el) {
            const scrollParent = el.closest('.overflow-y-auto');
            if (scrollParent) {
                scrollParent.scrollTop = el.offsetTop - scrollParent.clientHeight / 2 + el.clientHeight / 2;
            }
        }
    }
});

function formatTime(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

function iconColor(type: string): string {
    const map: Record<string, string> = {
        pageview: 'text-info-text', click: 'text-success-text', input: 'text-warning-text',
        error: 'text-error-text', scroll: 'text-info-text', performance: 'text-admin-text',
        form: 'text-warning-text', custom: 'text-badge-pink-text', outbound: 'text-badge-teal-text',
        context: 'text-primary-text',
    };
    return map[type] || 'text-text-faint';
}

function icon(type: string): string {
    const s = 'w-3 h-3';
    const icons: Record<string, string> = {
        pageview: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h18M3 6h18M3 18h18"/></svg>`,
        click: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 15l-2 5L9 9l11 4-5 2z"/></svg>`,
        input: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h4"/></svg>`,
        error: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>`,
        scroll: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14m0 0l-4-4m4 4l4-4"/></svg>`,
        performance: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`,
        form: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 12l2 2 4-4"/></svg>`,
        custom: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
        outbound: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
        context: `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>`,
    };
    return icons[type] || `<svg class="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/></svg>`;
}

function pathOf(url?: unknown): string {
    if (!url || typeof url !== 'string') return 'Page view';
    try { return new URL(url).pathname || '/'; } catch { return String(url); }
}

function domainOf(url?: unknown): string {
    if (!url || typeof url !== 'string') return 'link';
    try {
        const u = new URL(url);
        return u.hostname + (u.pathname === '/' ? '' : u.pathname);
    } catch { return String(url); }
}

function formatReferrer(ref: unknown): string {
    if (!ref || typeof ref !== 'string') return '';
    try { const u = new URL(ref); return u.hostname + (u.pathname === '/' ? '' : u.pathname); } catch { return String(ref); }
}

function truncate(val: unknown, max: number): string {
    const s = String(val || '');
    return s.length > max ? s.slice(0, max) + '...' : s;
}

function customDetail(payload?: Record<string, unknown> | null): string {
    if (!payload) return '';
    const skip = new Set(['name', 'event']);
    const parts: string[] = [];
    for (const [k, v] of Object.entries(payload)) {
        if (skip.has(k) || v == null) continue;
        if (k === 'query') { parts.push(`"${v}"`); continue; }
        if (k === 'results_count') { parts.push(`${v} results`); continue; }
        if (k === 'amount' && payload.currency) { parts.push(`${payload.currency} ${v}`); continue; }
        if (k === 'currency') continue;
        if (k === 'duration' && payload.video) continue;
        if (k === 'video') { parts.push(`${v} (${payload.duration}s)`); continue; }
        if (k === 'format' && payload.rows) continue;
        if (k === 'rows') { parts.push(`${v} rows (${payload.format})`); continue; }
        parts.push(`${v}`);
    }
    return parts.join(', ');
}

function summarizeFallback(payload?: Record<string, unknown> | null): string {
    if (!payload) return '-';
    const keys = Object.keys(payload);
    if (keys.length === 0) return '-';
    return keys.slice(0, 3).join(', ');
}

function formatJson(event: TrackerEvent): string {
    const obj: Record<string, unknown> = {};
    if (event.element_selector) obj.selector = event.element_selector;
    if (event.payload) Object.assign(obj, event.payload);
    return JSON.stringify(obj, null, 2);
}
</script>
