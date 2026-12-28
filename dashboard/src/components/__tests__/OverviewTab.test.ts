import { describe, it, expect, vi, beforeEach } from 'vitest';
import { shallowMount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';

// Mock child chart/UI components
vi.mock('../BarChart.vue', () => ({
  default: { template: '<div class="mock-bar-chart">BarChart</div>' }
}));
vi.mock('../TrendChart.vue', () => ({
  default: { template: '<div class="mock-trend-chart">TrendChart</div>' }
}));
vi.mock('../HourlyChart.vue', () => ({
  default: { template: '<div class="mock-hourly-chart">HourlyChart</div>' }
}));
vi.mock('../RecentEvents.vue', () => ({
  default: { template: '<div class="mock-recent-events">RecentEvents</div>' }
}));
vi.mock('../DeviceChart.vue', () => ({
  default: { template: '<div class="mock-device-chart">DeviceChart</div>' }
}));
vi.mock('../DayOfWeekChart.vue', () => ({
  default: { template: '<div class="mock-dayofweek-chart">DayOfWeekChart</div>' }
}));
vi.mock('../ChartAnnotationPopover.vue', () => ({
  default: { template: '<div class="mock-annotation-popover">ChartAnnotationPopover</div>', props: ['annotation'], emits: ['close', 'save'] }
}));
vi.mock('../ChartExportButton.vue', () => ({
  default: { template: '<div class="mock-chart-export">ChartExportButton</div>' }
}));
vi.mock('../ConfirmDialog.vue', () => ({
  default: { template: '<div class="mock-confirm-dialog">ConfirmDialog</div>', props: ['show', 'title', 'message', 'confirmLabel', 'cancelLabel', 'variant'], emits: ['confirm', 'cancel'] }
}));
vi.mock('../GoalsPanel.vue', () => ({
  default: { template: '<div class="mock-goals-panel">GoalsPanel</div>' }
}));

// Mock composables
vi.mock('../../composables/useDateRange', async () => {
  const { ref } = await import('vue');
  return {
    useDateRange: () => ({
      dateRange: ref({ startDate: null, endDate: null }),
      dateRangeParams: ref({}),
      dateRangeLabel: ref('Last 30 days'),
      activePreset: ref('30d'),
      isCustomRange: ref(false),
    }),
  };
});

vi.mock('../../composables/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), show: vi.fn() })
}));

vi.mock('../../composables/useExport', () => ({
  exportElementAsPdf: vi.fn(),
  exporting: { value: false }
}));

vi.mock('../../composables/useFilters', async () => {
  const { ref, computed } = await import('vue');
  return {
    useFilters: () => {
      const filters = ref({});
      const filterParams = computed(() => ({}));
      const hasFilters = computed(() => false);
      return { filters, filterParams, hasFilters };
    },
  };
});

// Mock API
vi.mock('../../api', () => ({
  fetchAnnotations: vi.fn().mockResolvedValue([]),
  createAnnotation: vi.fn().mockResolvedValue({}),
  updateAnnotation: vi.fn().mockResolvedValue({}),
  deleteAnnotation: vi.fn().mockResolvedValue({}),
}));

import OverviewTab from '../tabs/OverviewTab.vue';
// Inline stubs for shared UI components that render title/slot content
const BaseCardStub = {
  template: '<div class="base-card-stub"><span v-if="title">{{ title }}</span><slot /><slot name="header-action" /></div>',
  props: ['title', 'description', 'noPadding'],
};
const EmptyStateStub = {
  template: '<div class="empty-state-stub">{{ title }}{{ message }}</div>',
  props: ['title', 'message', 'icon'],
};
const StatCardStub = {
  template: '<div class="stat-card-stub bg-surface-card" :class="[color, clickable ? \'cursor-pointer\' : \'\']">{{ label }}{{ value }}{{ subtitle }}<slot name="footer" /></div>',
  props: ['label', 'value', 'color', 'subtitle', 'loading', 'tooltip', 'clickable', 'size'],
  emits: ['click'],
};
const ChartCardStub = {
  template: '<div class="chart-card-stub"><span>{{ title }}</span><slot name="actions" /><slot /></div>',
  props: ['title'],
};
const SectionHeaderStub = {
  template: '<div class="section-header-stub">{{ title }}</div>',
  props: ['title', 'description', 'level'],
};
const ListCardStub = {
  template: '<div class="list-card-stub"><span v-if="title">{{ title }}</span><slot /></div>',
  props: ['title', 'items', 'labelKey', 'valueKey', 'maxHeight', 'emptyText', 'valueColor', 'labelColor', 'clickable', 'monoLabel'],
};

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div />' } }],
});

function shallowMountOverview(options: Record<string, any> = {}) {
  return shallowMount(OverviewTab, {
    ...options,
    global: {
      ...options.global,
      plugins: [router, ...(options.global?.plugins || [])],
      stubs: {
        BaseCard: BaseCardStub,
        StatCard: StatCardStub,
        ChartCard: ChartCardStub,
        EmptyState: EmptyStateStub,
        SectionHeader: SectionHeaderStub,
        ListCard: ListCardStub,
        ...options.global?.stubs,
      },
    },
  });
}

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z',
};

const mockStats = {
  total: '1000',
  byType: [
    { event_type: 'pageview', count: '600' },
    { event_type: 'click', count: '400' },
  ],
  recent: [],
  chartData: [{ date: '2026-01-17', count: '50' }],
  uniqueSessions: '150',
  uniquePages: '25',
  todayEvents: '75',
  topPages: [{ url: 'http://test.com/', views: '100' }],
  hourlyActivity: [{ hour: 12, count: '30' }],
  bounceRate: '25.5',
  avgEventsPerSession: '4.2',
  avgSessionDuration: '185',
  avgScrollDepth: '68',
  avgLoadTime: '1500',
  errorCount: '12',
  deviceBreakdown: [
    { device: 'Desktop', count: '120' },
    { device: 'Mobile', count: '80' },
  ],
  exitPages: [
    { url: 'http://test.com/checkout', exits: '45' },
  ],
  entryPages: [
    { url: 'http://test.com/', entries: '80' },
  ],
  topReferrers: [
    { referrer: 'https://google.com', count: '50' },
  ],
  topClickedElements: [
    { text: 'Sign Up', clicks: '85' },
  ],
  dayOfWeekActivity: [
    { day: 0, count: '50' },
    { day: 1, count: '120' },
  ],
};

function setupTeleportTargets() {
  for (const id of ['tab-actions', 'tab-filters']) {
    if (!document.getElementById(id)) {
      const el = document.createElement('div');
      el.id = id;
      document.body.append(el);
    }
  }
}

describe('OverviewTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupTeleportTargets();
  });

  it('renders stat cards with correct data', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    const text = wrapper.text();
    expect(text).toContain('Total Events');
    expect(text).toContain('Today');
    expect(text).toContain('Bounce Rate');
    expect(text).toContain('Avg Events');
    expect(text).toContain('Avg Duration');
  });

  it('displays total events value', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    // 1000 -> "1.0K" via formatNumber
    expect(wrapper.text()).toContain('1.0K');
  });

  it('displays today events', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('75');
  });

  it('displays bounce rate value', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('25.5%');
  });

  it('displays avg events per session', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('4.2');
    expect(wrapper.text()).toContain('Per session');
  });

  it('displays avg duration formatted', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    // 185 seconds = 3m 5s
    expect(wrapper.text()).toContain('3m 5s');
  });

  it('shows "Total errors" label (not "JS errors")', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Total errors');
    expect(wrapper.text()).not.toContain('JS errors');
    expect(wrapper.text()).not.toContain('JS Errors');
  });

  it('shows error count in errors card', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Errors');
    expect(wrapper.text()).toContain('12');
  });

  it('shows scroll depth card', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Scroll Depth');
    expect(wrapper.text()).toContain('68%');
  });

  it('shows load time card', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Load Time');
  });

  it('shows pages card', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Pages');
    expect(wrapper.text()).toContain('25');
  });

  it('displays entry pages section', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Entry Pages');
  });

  it('displays top pages section', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Top Pages');
  });

  it('displays exit pages section', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Exit Pages');
    expect(wrapper.text()).toContain('/checkout');
    expect(wrapper.text()).toContain('45');
  });

  it('displays top referrers section', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Top Referrers');
  });

  it('displays top clicked elements section', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('Top Clicked');
    expect(wrapper.text()).toContain('Sign Up');
    expect(wrapper.text()).toContain('85');
  });

  it('shows empty state when no data', () => {
    const emptyStats = {
      total: '0',
      byType: [],
      recent: [],
    };

    const wrapper = shallowMountOverview({
      props: { stats: emptyStats, project: mockProject },
    });

    expect(wrapper.text()).toContain('No data yet');
  });

  it('shows "No data" for empty exit pages', () => {
    const statsNoExitPages = { ...mockStats, exitPages: [] };

    const wrapper = shallowMountOverview({
      props: { stats: statsNoExitPages, project: mockProject },
    });

    expect(wrapper.text()).toContain('No data');
  });

  it('shows "No click data" for empty clicked elements', () => {
    const statsNoClicks = { ...mockStats, topClickedElements: [] };

    const wrapper = shallowMountOverview({
      props: { stats: statsNoClicks, project: mockProject },
    });

    expect(wrapper.text()).toContain('No click data');
  });

  it('handles null bounce rate gracefully', () => {
    const nullBounce = { ...mockStats, bounceRate: null };

    const wrapper = shallowMountOverview({
      props: { stats: nullBounce, project: mockProject },
    });

    expect(wrapper.text()).toContain('Bounce Rate');
    expect(wrapper.text()).toContain('-%');
  });

  it('handles null avg session duration gracefully', () => {
    const nullDuration = { ...mockStats, avgSessionDuration: null };

    const wrapper = shallowMountOverview({
      props: { stats: nullDuration, project: mockProject },
    });

    expect(wrapper.text()).toContain('Avg Duration');
  });

  it('renders comparison arrows when comparison data provided', () => {
    const statsWithComparison = {
      ...mockStats,
      comparison: {
        periodDays: 30,
        pageviews: { current: 1000, prior: 800, change_percent: 25 },
        sessions: { current: 150, prior: 120, change_percent: 25 },
        visitors: { current: 100, prior: 80, change_percent: 25 },
        bounceRate: { current: 25, prior: 30, change_percent: -17 },
        avgDuration: { current: 185, prior: 160, change_percent: 16 },
        errors: { current: 12, prior: 8, change_percent: 50 },
      },
    };

    const wrapper = shallowMountOverview({
      props: { stats: statsWithComparison, project: mockProject },
    });

    const text = wrapper.text();
    // Should contain up arrow for positive changes
    expect(text).toContain('\u2191');
    expect(text).toContain('+25%');
  });

  it('renders down arrow for negative comparison', () => {
    const statsWithComparison = {
      ...mockStats,
      comparison: {
        periodDays: 30,
        pageviews: { current: 800, prior: 1000, change_percent: -20 },
        sessions: { current: 120, prior: 150, change_percent: -20 },
        visitors: { current: 80, prior: 100, change_percent: -20 },
        bounceRate: { current: 30, prior: 25, change_percent: 20 },
        avgDuration: { current: 160, prior: 185, change_percent: -14 },
        errors: { current: 8, prior: 12, change_percent: -33 },
      },
    };

    const wrapper = shallowMountOverview({
      props: { stats: statsWithComparison, project: mockProject },
    });

    const text = wrapper.text();
    // Should contain down arrow
    expect(text).toContain('\u2193');
    expect(text).toContain('-20%');
  });

  it('shows sessions label when no visitor data', () => {
    const statsNoVisitors = { ...mockStats, uniqueVisitors: undefined };

    const wrapper = shallowMountOverview({
      props: { stats: statsNoVisitors, project: mockProject },
    });

    expect(wrapper.text()).toContain('Sessions');
    expect(wrapper.text()).toContain('150');
  });

  it('shows visitors label when visitor data is available', { timeout: 15000 }, async () => {
    const statsWithVisitors = { ...mockStats, uniqueVisitors: '200', newVisitors: '120', returningVisitors: '80' };

    const wrapper = shallowMountOverview({
      props: { stats: statsWithVisitors, project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Visitors');
    expect(wrapper.text()).toContain('200');
  });

  it('applies green color for low bounce rate', () => {
    const wrapper = shallowMountOverview({
      props: { stats: { ...mockStats, bounceRate: '25.5' }, project: mockProject },
    });

    const bounceCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Bounce Rate'));
    expect(bounceCard?.html()).toContain('text-success-text');
  });

  it('applies red color for high bounce rate', () => {
    const wrapper = shallowMountOverview({
      props: { stats: { ...mockStats, bounceRate: '75.0' }, project: mockProject },
    });

    const bounceCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Bounce Rate'));
    expect(bounceCard?.html()).toContain('text-error-text');
  });

  it('renders Export PDF button', () => {
    const wrapper = shallowMountOverview({
      props: { stats: mockStats, project: mockProject },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });

    // Verify the teleport stub contains the export button (now using ActionButton component)
    const teleportStubs = wrapper.findAll('teleport-stub');
    const allHtml = teleportStubs.map(s => s.html()).join('');
    // The ExportDropdown stub should be present within the teleport
    expect(allHtml).toContain('export-dropdown-stub');
  });

  it('shows green color for zero errors', () => {
    const wrapper = shallowMountOverview({
      props: { stats: { ...mockStats, errorCount: '0' }, project: mockProject },
    });

    const errorCard = wrapper.findAll('.bg-surface-card').find(el =>
      el.text().includes('Errors') && el.text().includes('Total errors')
    );
    expect(errorCard?.html()).toContain('text-success-text');
  });

  it('shows red color for non-zero errors', () => {
    const wrapper = shallowMountOverview({
      props: { stats: { ...mockStats, errorCount: '12' }, project: mockProject },
    });

    const errorCard = wrapper.findAll('.bg-surface-card').find(el =>
      el.text().includes('Errors') && el.text().includes('Total errors')
    );
    expect(errorCard?.html()).toContain('text-error-text');
  });
});
