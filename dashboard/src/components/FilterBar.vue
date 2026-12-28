<script lang="ts" setup>
import { ref, computed, watch, nextTick, useAttrs, onMounted, onUnmounted } from 'vue';
import DropdownMenu from './ui/DropdownMenu.vue';
import DateRangePicker from './DateRangePicker.vue';
import { useRoute, useRouter } from 'vue-router';
import type { StatsFilter } from '@shared/types';
import { useDateRange } from '../composables/useDateRange';

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();

defineProps<{
  showDatePicker?: boolean;
  showFilters?: boolean;
}>();

const route = useRoute();
const router = useRouter();

const { activePreset, isCustomRange, dateRangeLabel, setPreset } = useDateRange();

const emit = defineEmits<{
  (e: 'change', filters: StatsFilter): void;
  (e: 'clear-all'): void;
}>();

// Filter dimension definitions
const DEVICE_OPTIONS = [
  { value: 'desktop', label: 'Desktop' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'mobile', label: 'Mobile' },
] as const;

const SOURCE_OPTIONS = [
  { value: 'direct', label: 'Direct' },
  { value: 'search', label: 'Search' },
  { value: 'social', label: 'Social' },
  { value: 'referral', label: 'Referral' },
  { value: 'campaign', label: 'Campaign' },
] as const;

// Active filter state — initialized from route query params
const activeFilters = ref<StatsFilter>(loadFromQuery());

// Dropdown open states
const openDropdown = ref<string | null>(null);
const focusedOptionIndex = ref(-1);
const textInputValue = ref('');
const activeTextFilter = ref<'referrer' | 'entryPage' | 'eventType' | null>(null);

// Mobile drawer state
const mobileDrawerOpen = ref(false);
const mobileFilters = ref<StatsFilter>({});

function loadFromQuery(): StatsFilter {
  const q = route.query;
  const f: StatsFilter = {};
  if (q.device && ['desktop', 'tablet', 'mobile'].includes(String(q.device))) {
    f.device = String(q.device) as StatsFilter['device'];
  }
  if (q.source && ['direct', 'search', 'social', 'referral', 'campaign'].includes(String(q.source))) {
    f.source = String(q.source) as StatsFilter['source'];
  }
  if (q.referrer) f.referrer = String(q.referrer);
  if (q.entryPage) f.entryPage = String(q.entryPage);
  if (q.eventType) f.eventType = String(q.eventType);
  return f;
}

function syncToQuery() {
  const query = { ...route.query };
  // Remove old filter params
  delete query.device;
  delete query.source;
  delete query.referrer;
  delete query.entryPage;
  delete query.eventType;
  // Add active ones
  const f = activeFilters.value;
  if (f.device) query.device = f.device;
  if (f.source) query.source = f.source;
  if (f.referrer) query.referrer = f.referrer;
  if (f.entryPage) query.entryPage = f.entryPage;
  if (f.eventType) query.eventType = f.eventType;
  router.replace({ query });
}

function setFilter(key: keyof StatsFilter, value: string | undefined) {
  if (value) {
    activeFilters.value = { ...activeFilters.value, [key]: value };
  } else {
    const next = { ...activeFilters.value };
    delete next[key];
    activeFilters.value = next;
  }
  openDropdown.value = null;
  textInputValue.value = '';
  activeTextFilter.value = null;
  syncToQuery();
  emit('change', activeFilters.value);
}

function removeFilter(key: keyof StatsFilter) {
  setFilter(key, undefined);
}

function clearAll() {
  activeFilters.value = {};
  openDropdown.value = null;
  // Reset date range to default
  if (hasDateRangeChip.value) {
    setPreset('30d');
  }
  syncToQuery();
  emit('change', activeFilters.value);
  emit('clear-all');
  // Notify external chips (teleported by tabs) to clear via DOM event
  tabFiltersEl.value?.dispatchEvent(new CustomEvent('clear-all', { bubbles: true }));
  tabFilterChipsEl.value?.dispatchEvent(new CustomEvent('clear-all', { bubbles: true }));
}

function toggleDropdown(name: string) {
  if (openDropdown.value === name) {
    openDropdown.value = null;
    activeTextFilter.value = null;
    focusedOptionIndex.value = -1;
  } else {
    openDropdown.value = name;
    activeTextFilter.value = null;
    textInputValue.value = '';
    focusedOptionIndex.value = -1;
  }
}

function handleDropdownKeydown(e: KeyboardEvent, options: readonly { value: string; label: string }[], filterKey: keyof StatsFilter) {
  if (!openDropdown.value || openDropdown.value !== filterKey) return;
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      focusedOptionIndex.value = Math.min(focusedOptionIndex.value + 1, options.length - 1);
      break;
    case 'ArrowUp':
      e.preventDefault();
      focusedOptionIndex.value = Math.max(focusedOptionIndex.value - 1, 0);
      break;
    case 'Enter':
      e.preventDefault();
      if (focusedOptionIndex.value >= 0 && focusedOptionIndex.value < options.length) {
        setFilter(filterKey, options[focusedOptionIndex.value]!.value);
        focusedOptionIndex.value = -1;
      }
      break;
    case 'Escape':
      e.preventDefault();
      openDropdown.value = null;
      focusedOptionIndex.value = -1;
      break;
  }
}

function openTextInput(filterKey: 'referrer' | 'entryPage' | 'eventType') {
  activeTextFilter.value = filterKey;
  textInputValue.value = activeFilters.value[filterKey] ?? '';
  openDropdown.value = filterKey;
  nextTick(() => {
    const input = document.querySelector('.filter-text-input') as HTMLInputElement;
    if (input) input.focus();
  });
}

function submitTextFilter() {
  if (activeTextFilter.value && textInputValue.value.trim()) {
    setFilter(activeTextFilter.value, textInputValue.value.trim());
  }
}

// Refs to detect external content in teleport targets
const tabFiltersEl = ref<HTMLElement | null>(null);
const tabFilterChipsEl = ref<HTMLElement | null>(null);
const hasExternalControls = ref(false);
const hasExternalChips = ref(false);

// Watch for external content in teleport targets via MutationObserver
let tabFiltersObserver: MutationObserver | null = null;
let tabChipsObserver: MutationObserver | null = null;

function checkExternalControls() {
  hasExternalControls.value = !!(tabFiltersEl.value && tabFiltersEl.value.children.length > 0);
}

function checkExternalChips() {
  hasExternalChips.value = !!(tabFilterChipsEl.value && tabFilterChipsEl.value.children.length > 0);
}

onMounted(() => {
  if (tabFiltersEl.value) {
    tabFiltersObserver = new MutationObserver(checkExternalControls);
    tabFiltersObserver.observe(tabFiltersEl.value, { childList: true, subtree: true });
    checkExternalControls();
  }
  if (tabFilterChipsEl.value) {
    tabChipsObserver = new MutationObserver(checkExternalChips);
    tabChipsObserver.observe(tabFilterChipsEl.value, { childList: true, subtree: true });
    checkExternalChips();
  }
});

onUnmounted(() => {
  tabFiltersObserver?.disconnect();
  tabChipsObserver?.disconnect();
});

// Active filter tags for display
const filterTags = computed(() => {
  const tags: Array<{ key: keyof StatsFilter; label: string; value: string }> = [];
  const f = activeFilters.value;
  if (f.device) tags.push({ key: 'device', label: 'Device', value: f.device.charAt(0).toUpperCase() + f.device.slice(1) });
  if (f.source) tags.push({ key: 'source', label: 'Source', value: f.source.charAt(0).toUpperCase() + f.source.slice(1) });
  if (f.referrer) tags.push({ key: 'referrer', label: 'Referrer', value: f.referrer });
  if (f.entryPage) tags.push({ key: 'entryPage', label: 'Entry Page', value: f.entryPage });
  if (f.eventType) tags.push({ key: 'eventType', label: 'Event Type', value: f.eventType });
  return tags;
});

// Date range chip: show when not using the default 30d preset
const hasDateRangeChip = computed(() => isCustomRange.value || activePreset.value !== '30d');

function clearDateRange() {
  setPreset('30d');
  emit('change', activeFilters.value);
}

const hasFilters = computed(() => filterTags.value.length > 0 || hasDateRangeChip.value);
const filterCount = computed(() => filterTags.value.length + (hasDateRangeChip.value ? 1 : 0));

// Close dropdown when clicking outside
function handleClickOutside(e: MouseEvent) {
  const target = e.target as HTMLElement;
  if (!target.closest('.filter-dropdown-container')) {
    openDropdown.value = null;
    activeTextFilter.value = null;
  }
}

// Mobile drawer helpers
function openMobileDrawer() {
  mobileFilters.value = { ...activeFilters.value };
  mobileDrawerOpen.value = true;
}

function setMobileFilter(key: keyof StatsFilter, value: string | undefined) {
  if (value) {
    mobileFilters.value = { ...mobileFilters.value, [key]: value };
  } else {
    const next = { ...mobileFilters.value };
    delete next[key];
    mobileFilters.value = next;
  }
}

function applyMobileFilters() {
  activeFilters.value = { ...mobileFilters.value };
  syncToQuery();
  emit('change', activeFilters.value);
  mobileDrawerOpen.value = false;
}

function clearMobileFilters() {
  mobileFilters.value = {};
}

// Reload filters from route query when navigating between tabs
watch(() => route.query, () => {
  const loaded = loadFromQuery();
  // Only update if actually different (avoid infinite loop)
  if (JSON.stringify(loaded) !== JSON.stringify(activeFilters.value)) {
    activeFilters.value = loaded;
  }
}, { deep: true });
</script>

<template>
  <!-- Mobile: Date picker + Filters button with badge (visible < lg) -->
  <div v-if="showDatePicker || showFilters" class="lg:hidden contents">
    <DateRangePicker v-if="showDatePicker" @change="emit('change', activeFilters)" />
    <button
      v-if="showFilters"
      @click="openMobileDrawer"
      class="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-all"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
      </svg>
      Filters
      <span
        v-if="filterCount > 0"
        class="inline-flex items-center justify-center w-4 h-4 text-2xs font-bold rounded-full bg-primary text-on-primary"
      >{{ filterCount }}</span>
    </button>
    <!-- Tab-specific filters on mobile -->
    <div id="tab-filters-mobile" class="contents"></div>
    <!-- Active filter chips on mobile — forced to next line, after export via order -->
    <div v-if="hasFilters" class="basis-full order-last flex flex-wrap items-center gap-1.5">
      <span
        v-if="hasDateRangeChip"
        class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-accent-bg-strong text-primary-text border border-accent-border"
      >
        {{ dateRangeLabel }}
        <button
          @click.stop="clearDateRange"
          class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors"
          aria-label="Remove date range filter"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </span>
      <span
        v-for="tag in filterTags"
        :key="tag.key"
        class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-accent-bg-strong text-primary-text border border-accent-border"
      >
        {{ tag.value }}
        <button
          @click.stop="removeFilter(tag.key)"
          class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors"
          :aria-label="'Remove ' + tag.label + ' filter'"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </span>
      <button
        @click.stop="clearAll"
        class="text-xs text-text-faint hover:text-text-secondary transition-colors"
      >Clear all</button>
    </div>
  </div>

  <!-- Mobile bottom drawer -->
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="mobileDrawerOpen"
        class="fixed inset-0 bg-overlay-heavy z-50 lg:hidden"
        @click.self="mobileDrawerOpen = false"
      >
        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="translate-y-full"
          enter-to-class="translate-y-0"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="translate-y-0"
          leave-to-class="translate-y-full"
        >
          <div
            v-if="mobileDrawerOpen"
            class="absolute bottom-0 left-0 right-0 bg-surface-card rounded-t-2xl border-t border-border-default shadow-2xl max-h-[80vh] overflow-y-auto"
          >
            <!-- Drawer handle -->
            <div class="flex justify-center py-2">
              <div class="w-10 h-1 rounded-full bg-border-default"></div>
            </div>

            <div class="px-4 pb-4 space-y-4">
              <!-- Header -->
              <div class="flex items-center justify-between">
                <h3 class="text-sm font-bold text-text-primary">Filters</h3>
                <button @click="mobileDrawerOpen = false" aria-label="Close filters" class="p-1 text-text-faint hover:text-text-primary">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
              </div>

              <!-- Device -->
              <div>
                <div class="text-label mb-2">Device</div>
                <div class="flex flex-wrap gap-2">
                  <button
                    v-for="opt in DEVICE_OPTIONS"
                    :key="opt.value"
                    @click="setMobileFilter('device', mobileFilters.device === opt.value ? undefined : opt.value)"
                    class="px-4 py-2 text-sm rounded-lg border transition-colors min-h-[44px]"
                    :class="mobileFilters.device === opt.value
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border-default bg-surface-raised text-text-secondary hover:bg-surface-hover'"
                  >{{ opt.label }}</button>
                </div>
              </div>

              <!-- Source -->
              <div>
                <div class="text-label mb-2">Source</div>
                <div class="flex flex-wrap gap-2">
                  <button
                    v-for="opt in SOURCE_OPTIONS"
                    :key="opt.value"
                    @click="setMobileFilter('source', mobileFilters.source === opt.value ? undefined : opt.value)"
                    class="px-4 py-2 text-sm rounded-lg border transition-colors min-h-[44px]"
                    :class="mobileFilters.source === opt.value
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border-default bg-surface-raised text-text-secondary hover:bg-surface-hover'"
                  >{{ opt.label }}</button>
                </div>
              </div>

              <!-- Referrer -->
              <div>
                <div class="text-label mb-2">Referrer</div>
                <input
                  v-model="mobileFilters.referrer"
                  placeholder="e.g. google.com"
                  class="w-full px-4 py-2 text-sm bg-surface-alt text-text-secondary rounded-lg border border-border-input focus:outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                />
              </div>

              <!-- Entry Page -->
              <div>
                <div class="text-label mb-2">Entry Page</div>
                <input
                  v-model="mobileFilters.entryPage"
                  placeholder="e.g. /about, /pricing"
                  class="w-full px-4 py-2 text-sm bg-surface-alt text-text-secondary rounded-lg border border-border-input focus:outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                />
              </div>

              <!-- Event Type -->
              <div>
                <div class="text-label mb-2">Event Type</div>
                <input
                  v-model="mobileFilters.eventType"
                  placeholder="e.g. pageview, click"
                  class="w-full px-4 py-2 text-sm bg-surface-alt text-text-secondary rounded-lg border border-border-input focus:outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                />
              </div>

              <!-- Action buttons -->
              <div class="flex gap-2 pt-2">
                <button
                  @click="clearMobileFilters"
                  class="flex-1 px-4 py-2.5 text-sm rounded-lg border border-border-default bg-surface-raised text-text-secondary hover:bg-surface-hover transition-colors min-h-[44px] flex items-center justify-center gap-1"
                ><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>Clear All</button>
                <button
                  @click="applyMobileFilters"
                  class="flex-1 px-4 py-2.5 text-sm rounded-lg bg-primary hover:bg-primary-hover text-on-primary font-medium transition-colors min-h-[44px] flex items-center justify-center gap-1"
                ><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg>Apply</button>
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>

  <!-- Desktop: Inline filter bar (hidden < lg) -->
  <div v-bind="attrs" class="hidden lg:flex items-center gap-2 flex-wrap" @click.capture="handleClickOutside" @keydown.escape="openDropdown = null; activeTextFilter = null">
    <!-- Filter icon -->
    <template v-if="showDatePicker || showFilters">
    <div class="flex items-center gap-1 text-xs text-text-muted">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
      </svg>
    </div>

    <!-- Date Range Picker -->
    <DateRangePicker v-if="showDatePicker" @change="emit('change', activeFilters)" />

    <!-- Separator between date and filters -->
    <div v-if="showDatePicker && showFilters" class="h-4 w-px bg-border-default"></div>

    <template v-if="showFilters">
      <!-- Device dropdown -->
      <div class="relative filter-dropdown-container" @keydown="handleDropdownKeydown($event, DEVICE_OPTIONS, 'device')">
        <button
          @click.stop="activeFilters.device ? removeFilter('device') : toggleDropdown('device')"
          aria-haspopup="listbox"
          :aria-expanded="openDropdown === 'device'"
          :class="activeFilters.device
            ? 'text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors'
            : 'text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors'"
        >
          {{ activeFilters.device ? `Device: ${activeFilters.device.charAt(0).toUpperCase() + activeFilters.device.slice(1)}` : 'Device' }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="openDropdown === 'device' && !activeFilters.device" width="min-w-[120px]">
          <div role="listbox">
            <button
              v-for="(opt, idx) in DEVICE_OPTIONS"
              :key="opt.value"
              role="option"
              :aria-selected="activeFilters.device === opt.value"
              @click.stop="setFilter('device', opt.value)"
              :class="['block w-full text-left px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors', focusedOptionIndex === idx ? 'bg-surface-hover' : '']"
            >
              {{ opt.label }}
            </button>
          </div>
        </DropdownMenu>
      </div>

      <!-- Source dropdown -->
      <div class="relative filter-dropdown-container" @keydown="handleDropdownKeydown($event, SOURCE_OPTIONS, 'source')">
        <button
          @click.stop="activeFilters.source ? removeFilter('source') : toggleDropdown('source')"
          aria-haspopup="listbox"
          :aria-expanded="openDropdown === 'source'"
          :class="activeFilters.source
            ? 'text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors'
            : 'text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors'"
        >
          {{ activeFilters.source ? `Source: ${activeFilters.source.charAt(0).toUpperCase() + activeFilters.source.slice(1)}` : 'Source' }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="openDropdown === 'source' && !activeFilters.source" width="min-w-[120px]">
          <div role="listbox">
            <button
              v-for="(opt, idx) in SOURCE_OPTIONS"
              :key="opt.value"
              role="option"
              :aria-selected="activeFilters.source === opt.value"
              @click.stop="setFilter('source', opt.value)"
              :class="['block w-full text-left px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors', focusedOptionIndex === idx ? 'bg-surface-hover' : '']"
            >
              {{ opt.label }}
            </button>
          </div>
        </DropdownMenu>
      </div>

      <!-- Referrer text input -->
      <div class="relative filter-dropdown-container">
        <button
          @click.stop="activeFilters.referrer ? removeFilter('referrer') : openTextInput('referrer')"
          :class="activeFilters.referrer
            ? 'text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors'
            : 'text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors'"
        >
          {{ activeFilters.referrer ? `Referrer: ${activeFilters.referrer}` : 'Referrer' }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="openDropdown === 'referrer' && activeTextFilter === 'referrer' && !activeFilters.referrer" width="min-w-[200px]">
          <form @submit.prevent="submitTextFilter" class="flex gap-1 p-2">
            <label for="filter-referrer" class="sr-only">Referrer</label>
            <input
              id="filter-referrer"
              name="filter-referrer"
              v-model="textInputValue"
              placeholder="e.g. google.com"
              class="filter-text-input flex-1 px-2 py-1 text-xs bg-surface-alt text-text-secondary rounded border border-border-input focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button type="submit" class="px-2 py-1 text-xs bg-primary hover:bg-primary-hover text-on-primary rounded transition-colors">
              Apply
            </button>
          </form>
        </DropdownMenu>
      </div>

      <!-- Entry Page text input -->
      <div class="relative filter-dropdown-container">
        <button
          @click.stop="activeFilters.entryPage ? removeFilter('entryPage') : openTextInput('entryPage')"
          :class="activeFilters.entryPage
            ? 'text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors'
            : 'text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors'"
        >
          {{ activeFilters.entryPage ? `Entry Page: ${activeFilters.entryPage}` : 'Entry Page' }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="openDropdown === 'entryPage' && activeTextFilter === 'entryPage' && !activeFilters.entryPage" width="min-w-[200px]">
          <form @submit.prevent="submitTextFilter" class="flex gap-1 p-2">
            <label for="filter-entry-page" class="sr-only">Entry Page</label>
            <input
              id="filter-entry-page"
              name="filter-entry-page"
              v-model="textInputValue"
              placeholder="e.g. /about, /pricing"
              class="filter-text-input flex-1 px-2 py-1 text-xs bg-surface-alt text-text-secondary rounded border border-border-input focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button type="submit" class="px-2 py-1 text-xs bg-primary hover:bg-primary-hover text-on-primary rounded transition-colors">
              Apply
            </button>
          </form>
        </DropdownMenu>
      </div>

      <!-- Event Type text input -->
      <div class="relative filter-dropdown-container">
        <button
          @click.stop="activeFilters.eventType ? removeFilter('eventType') : openTextInput('eventType')"
          :class="activeFilters.eventType
            ? 'text-xs px-2.5 py-1 rounded-md border border-primary bg-primary/10 text-primary-text transition-colors'
            : 'text-xs px-2.5 py-1 rounded-md border border-border-default bg-surface-card text-text-muted hover:text-text-secondary hover:border-border-input transition-colors'"
        >
          {{ activeFilters.eventType ? `Event Type: ${activeFilters.eventType}` : 'Event Type' }}
          <svg class="w-3 h-3 ml-1 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <DropdownMenu :show="openDropdown === 'eventType' && activeTextFilter === 'eventType' && !activeFilters.eventType" width="min-w-[200px]">
          <form @submit.prevent="submitTextFilter" class="flex gap-1 p-2">
            <label for="filter-event-type" class="sr-only">Event Type</label>
            <input
              id="filter-event-type"
              name="filter-event-type"
              v-model="textInputValue"
              placeholder="e.g. pageview, click"
              class="filter-text-input flex-1 px-2 py-1 text-xs bg-surface-alt text-text-secondary rounded border border-border-input focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button type="submit" class="px-2 py-1 text-xs bg-primary hover:bg-primary-hover text-on-primary rounded transition-colors">
              Apply
            </button>
          </form>
        </DropdownMenu>
      </div>
    </template>
    </template>

    <!-- Tab-specific filter controls (dropdowns/toggles, always in DOM) -->
    <div id="tab-filters" ref="tabFiltersEl" class="contents"></div>

    <!-- Chips divider (only visible when there are active chips) -->
    <div v-if="hasFilters || hasExternalChips" class="h-4 w-px bg-border-default mx-1"></div>
    <!-- Date range chip -->
    <span
      v-if="hasDateRangeChip"
      class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-accent-bg-strong text-primary-text border border-accent-border"
    >
      <span class="text-primary-text/70">Date:</span>
      {{ dateRangeLabel }}
      <button
        @click.stop="clearDateRange"
        class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors"
        aria-label="Remove date range filter"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </span>
    <!-- Dimension filter chips -->
    <span
      v-for="tag in filterTags"
      :key="tag.key"
      class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-accent-bg-strong text-primary-text border border-accent-border"
    >
      <span class="text-primary-text/70">{{ tag.label }}:</span>
      {{ tag.value }}
      <button
        @click.stop="removeFilter(tag.key)"
        class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors"
        :aria-label="'Remove ' + tag.label + ' filter'"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </span>
    <!-- Tab-specific filter chips (teleport target, always in DOM) -->
    <div id="tab-filter-chips" ref="tabFilterChipsEl" class="contents"></div>
    <!-- Clear all button -->
    <button
      v-if="hasFilters || hasExternalChips"
      @click.stop="clearAll"
      class="text-xs text-text-faint hover:text-text-secondary transition-colors ml-1"
    >
      Clear all
    </button>
  </div>
</template>
