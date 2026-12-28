<template>
  <div tabindex="0">
    <DataTable :columns="columns">
      <TransitionGroup name="event-fade" tag="tbody" class="divide-y divide-border-default">
        <tr v-for="event in events" :key="event.id" class="hover:bg-surface-hover transition-colors">
          <td class="px-4 py-3 whitespace-nowrap text-text-muted">{{ formatDate(event.created_at) }}</td>
          <td class="px-4 py-3">
             <Badge :variant="badgeVariant(event.event_type)" :label="event.event_type" v-tooltip="badgeTooltip(event.event_type)" />
          </td>
          <td class="px-4 py-3 font-mono text-xs truncate max-w-xs text-primary-text" v-tooltip="getDetails(event)">
             {{ getDetails(event) }}
          </td>
          <td class="px-4 py-3 text-xs text-text-faint truncate max-w-[100px]" v-tooltip="event.session_id">{{ event.session_id }}</td>
        </tr>
        <tr v-if="events.length === 0" key="empty-row">
            <td colspan="4">
              <EmptyState icon="inbox" title="No recent events" message="No recent events found." />
            </td>
        </tr>
      </TransitionGroup>
    </DataTable>
  </div>
</template>

<script lang="ts" setup>
import { formatDistanceToNow } from 'date-fns'
import type { TrackerEvent } from '../api'
import { formatUrl, formatReferrer, formatOutboundUrl } from '../utils/formatters'
import Badge from './ui/Badge.vue'
import DataTable from './ui/DataTable.vue'
import type { DataTableColumn } from './ui/DataTable.vue'
import EmptyState from './ui/EmptyState.vue'

const columns: DataTableColumn[] = [
  { key: 'time', label: 'Time' },
  { key: 'type', label: 'Type' },
  { key: 'details', label: 'Selector/Details' },
  { key: 'session', label: 'Session' },
];

defineProps<{
  events: TrackerEvent[],
  isRealtime?: boolean
}>()

function formatDate(date: string) {
    try {
        return formatDistanceToNow(new Date(date), { addSuffix: true, includeSeconds: true })
    } catch {
        return date;
    }
}

function badgeTooltip(type: string): string {
    switch(type) {
        case 'pageview': { return 'Page was viewed by a visitor';
        }
        case 'click': { return 'Element was clicked';
        }
        case 'input': { return 'Form input interaction';
        }
        case 'scroll': { return 'Page scroll depth recorded';
        }
        case 'error': { return 'JavaScript error captured';
        }
        case 'performance': { return 'Page load performance metrics';
        }
        case 'form': { return 'Form start or submission';
        }
        case 'context': { return 'Session context (referrer, device)';
        }
        case 'outbound': { return 'Outbound link click (external site)';
        }
        default: { return type;
        }
    }
}

function badgeVariant(type: string): 'info' | 'success' | 'warning' | 'error' | 'admin' | 'cyan' | 'pink' | 'teal' | 'neutral' {
    switch(type) {
        case 'pageview': return 'info';
        case 'click': return 'success';
        case 'input': return 'warning';
        case 'scroll': return 'admin';
        case 'error': return 'error';
        case 'performance': return 'cyan';
        case 'form': return 'pink';
        case 'context': return 'neutral';
        case 'outbound': return 'cyan';
        default: return 'neutral';
    }
}

function getDetails(event: TrackerEvent): string {
    const payload = event.payload as Record<string, unknown> | undefined;

    switch(event.event_type) {
        case 'pageview': {
            return formatUrl(payload?.url as string);
        }
        case 'click': {
            return String(payload?.text || event.element_selector || 'click');
        }
        case 'input': {
            return `${payload?.name || 'input'} (${payload?.type || 'text'})`;
        }
        case 'scroll': {
            return `${payload?.depth || 0}% depth`;
        }
        case 'error': {
            return String(payload?.message || 'Error').slice(0, 50);
        }
        case 'performance': {
            return `Load: ${payload?.loadTime || 0}ms, LCP: ${payload?.lcp || 0}ms`;
        }
        case 'form': {
            return `${payload?.formName || 'form'} - ${payload?.action || 'interaction'}`;
        }
        case 'context': {
            return payload?.referrer ? formatReferrer(payload.referrer as string) : 'Direct';
        }
        case 'outbound': {
            return payload?.url ? formatOutboundUrl(payload.url as string) : 'outbound link';
        }
        case 'custom': {
            return String(payload?.name || payload?.event || event.element_selector || 'custom event');
        }
        default: {
            if (event.element_selector) return event.element_selector;
            if (payload?.name) return String(payload.name);
            return payload ? JSON.stringify(payload).slice(0, 50) : '-';
        }
    }
}


</script>

<style scoped>
.event-fade-enter-active {
  transition: all 0.3s ease;
}

.event-fade-enter-from {
  opacity: 0;
  background: var(--color-accent-bg-strong);
}

.event-fade-move {
  transition: transform 0.3s ease;
}
</style>