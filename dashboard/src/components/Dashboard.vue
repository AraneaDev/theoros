<script lang="ts" setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { type TrackerEvent } from '../api'
import type { Project, Stats } from '../api'
import type { ActiveSession } from '../composables/useRealtimeStats'
import type { ErrorNotification } from '../composables/useWebSocket'
import FilterBar from './FilterBar.vue'
import SavedViews from './SavedViews.vue'
import { useDateRange, isValidPreset } from '../composables/useDateRange'
import { useFilters } from '../composables/useFilters'
import type { SavedView } from '../api'

const props = defineProps<{
  project?: Project,
  stats?: Stats,
  liveEvents?: TrackerEvent[],
  isRealtime?: boolean,
  // Real-time WebSocket data
  activeSessions?: Map<string, ActiveSession>,
  recentErrors?: ErrorNotification[],
  statsLoading?: boolean,
  lastUpdatedText?: string,
  isStale?: boolean
}>()

const emit = defineEmits(['refresh'])

const route = useRoute();
const router = useRouter();

const { activePreset, isCustomRange, dateRange, setPreset, setCustomRange } = useDateRange();
const { filterParams } = useFilters();

function handleApplyView(view: SavedView) {
  const cfg = view.config;
  if (cfg.customStart && cfg.customEnd) {
    setCustomRange(cfg.customStart, cfg.customEnd);
  } else if (cfg.datePreset && isValidPreset(cfg.datePreset)) {
    setPreset(cfg.datePreset);
  }
  emit('refresh');
}

// Tabs that support date range filtering
const dateRangeTabs = new Set(['overview', 'pages', 'sessions', 'engagement', 'attribution', 'journey', 'performance', 'errors', 'data', 'custom-events', 'funnels', 'analytics', 'cohorts']);
const showDatePicker = computed(() => dateRangeTabs.has(String(route.name)));

// Tabs that support segment filters (useFilters composable or filtered stats via props)
const filterTabs = new Set(['overview', 'pages', 'sessions', 'engagement', 'attribution', 'performance', 'errors', 'custom-events', 'analytics', 'funnels', 'cohorts']);
const showFilters = computed(() => filterTabs.has(String(route.name)));

// Pages that hide the tab navigation bar (full-page detail views)
const isDetailView = computed(() => route.name === 'error-detail');

// Tab definitions for navigation
const tabs = [
    // Traffic
    { name: 'overview', label: 'Overview' },
    { name: 'pages', label: 'Pages' },
    { name: 'attribution', label: 'Attribution' },
    // Behavior
    { name: 'sessions', label: 'Sessions' },
    { name: 'engagement', label: 'Engagement' },
    { name: 'custom-events', label: 'Custom Events' },
    { name: 'funnels', label: 'Funnels' },
    { name: 'cohorts', label: 'Cohorts' },
    { name: 'analytics', label: 'Analytics' },
    { name: 'journey', label: 'Journey Map' },
    // Technical
    { name: 'performance', label: 'Performance' },
    { name: 'errors', label: 'Errors' },
    // Management
    { name: 'data', label: 'Data' },
    { name: 'settings', label: 'Settings' },
] as const;

function isActiveTab(name: string): boolean {
    return route.name === name || (name === 'errors' && route.name === 'error-detail');
}

// Keyboard shortcuts: Alt+1..9,0 to switch tabs
function handleTabShortcut(e: KeyboardEvent) {
    if (!props.project) return;
    if (!e.altKey) return;
    const target = e.target as HTMLElement;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;

    const key = e.key;
    let idx = -1;
    if (key >= '1' && key <= '9') idx = Number.parseInt(key) - 1;
    else if (key === '0') idx = 9;
    else return;

    if (idx < tabs.length) {
        e.preventDefault();
        router.push({ name: tabs[idx]!.name });
    }
}

// Bidirectional scroll fade on tab navigation
const tabNavRef = ref<HTMLElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);

function updateScrollFade() {
    const el = tabNavRef.value;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = scrollWidth - clientWidth;
    if (maxScroll <= 0) {
        canScrollLeft.value = false;
        canScrollRight.value = false;
        return;
    }
    const atStart = scrollLeft <= 1;
    const atEnd = scrollLeft >= maxScroll - 1;
    canScrollLeft.value = !atStart;
    canScrollRight.value = !atEnd;
}

function scrollTabs(direction: 'left' | 'right') {
    const el = tabNavRef.value;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -200 : 200, behavior: 'smooth' });
}

let resizeObserverNav: ResizeObserver | null = null;

onMounted(() => {
    nextTick(updateScrollFade);
    if (tabNavRef.value) {
        resizeObserverNav = new ResizeObserver(updateScrollFade);
        resizeObserverNav.observe(tabNavRef.value);
    }
    globalThis.addEventListener('keydown', handleTabShortcut);
});

onUnmounted(() => {
    resizeObserverNav?.disconnect();
    globalThis.removeEventListener('keydown', handleTabShortcut);
});
</script>

<template>
  <div v-if="project" class="p-3 sm:p-4 lg:p-6 h-full flex flex-col gap-3 sm:gap-4">
    <!-- Tabs + Date Range -->
    <div class="flex-shrink-0 flex items-center">
        <button v-if="canScrollLeft" @click="scrollTabs('left')" class="flex-shrink-0 p-1 text-text-muted hover:text-text-primary transition-colors" aria-label="Scroll tabs left">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M15 19l-7-7 7-7" /></svg>
        </button>
        <nav ref="tabNavRef" class="tab-nav flex overflow-x-auto flex-1 min-w-0" aria-label="Dashboard tabs" @scroll="updateScrollFade">
            <template v-for="(tab, idx) in tabs" :key="tab.name">
                <router-link
                    :to="{ name: tab.name }"
                    :aria-current="isActiveTab(tab.name) ? 'page' : undefined"
                    :class="['tab-link', { 'tab-link--active': isActiveTab(tab.name) }]"
                    :title="idx < 10 ? `${tab.label} (Alt+${idx < 9 ? idx + 1 : 0})` : tab.label"
                >
                    {{ tab.label }}
                </router-link>
            </template>
        </nav>
        <button v-if="canScrollRight" @click="scrollTabs('right')" class="flex-shrink-0 p-1 text-text-muted hover:text-text-primary transition-colors" aria-label="Scroll tabs right">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 5l7 7-7 7" /></svg>
        </button>
    </div>

    <!-- Filters + Date Range + Tab Actions -->
    <div class="flex-shrink-0 flex flex-wrap items-center gap-2 sm:gap-3">
        <SavedViews
          v-if="showDatePicker && !isDetailView && project"
          :project-id="project.id"
          :current-tab="String(route.name)"
          :date-preset="activePreset"
          :custom-start="isCustomRange ? dateRange.startDate ?? undefined : undefined"
          :custom-end="isCustomRange ? dateRange.endDate ?? undefined : undefined"
          :filters="filterParams"
          @apply="handleApplyView"
          class="flex-shrink-0"
        />
        <FilterBar
          :show-date-picker="showDatePicker && !isDetailView"
          :show-filters="showFilters"
          @change="emit('refresh')"
          class="min-w-0"
        />
        <div id="tab-actions" class="flex items-center gap-2 sm:ml-auto flex-shrink-0"></div>
        <div v-if="lastUpdatedText" class="hidden xl:flex items-center gap-1.5 flex-shrink-0">
          <span class="text-xs whitespace-nowrap" :class="isStale ? 'text-warning-text' : 'text-text-faint'">
            Updated {{ lastUpdatedText }}
          </span>
          <button
            @click="emit('refresh')"
            :disabled="statsLoading"
            class="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors disabled:opacity-50"
            v-tooltip="'Refresh data'"
            aria-label="Refresh data"
          >
            <svg :class="['w-3.5 h-3.5', statsLoading ? 'animate-spin' : '']" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
    </div>

    <!-- Tab Content -->
    <div class="flex-1 min-h-0 overflow-hidden">
        <router-view v-slot="{ Component }">
          <component :is="Component"
            :project="project"
            :stats="stats"
            :stats-loading="statsLoading"
            :live-events="liveEvents"
            :is-realtime="isRealtime"
            :active-sessions="activeSessions"
            @refresh="emit('refresh')"
          />
        </router-view>
    </div>

  </div>
  <div v-else class="flex flex-col items-center justify-center h-full text-text-faint p-10 text-center">
      <svg class="w-16 h-16 mb-4 opacity-20 text-text-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" /></svg>
      <h2 class="text-2xl font-semibold tracking-tight text-text-primary mb-2">Welcome to Usage Tracker</h2>
      <p class="max-w-md">Select a project from the sidebar to view analytics, or create a new one to get started.</p>
  </div>
</template>

<style scoped>
.tab-nav {
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.tab-nav::-webkit-scrollbar {
  display: none;
}

/* Tabs hang on a thread; the current one is a lit node */
.tab-link {
  position: relative;
  flex-shrink: 0;
  padding: 6px 9px 16px;
  font-family: var(--font-mono);
  font-size: 12px;
  white-space: nowrap;
  color: var(--color-text-muted);
  transition: color 120ms ease;
}
.tab-link:hover {
  color: var(--color-text-primary);
}
.tab-link:focus-visible {
  outline-offset: -2px;
}
.tab-link::before {
  content: "";
  position: absolute;
  inset: auto 0 5px;
  height: 1px;
  background: var(--color-border-default);
}
.tab-link::after {
  content: "";
  position: absolute;
  bottom: 2px;
  left: 50%;
  width: 7px;
  height: 7px;
  translate: -50% 0;
  border: 1px solid var(--color-border-input);
  border-radius: 50%;
  background: var(--color-surface-alt);
  transition: border-color 120ms ease, background-color 120ms ease;
}
.tab-link:hover::after {
  border-color: var(--color-primary);
}
.tab-link--active {
  color: var(--color-primary-text);
}
.tab-link--active::after {
  border-color: var(--color-primary);
  background: var(--color-primary);
}
</style>
