import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import OverviewTab from '../tabs/OverviewTab.vue'

const defaultRouter = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div />' } }],
});

// Mock Dashboard.vue to avoid importing its complex dependency tree
vi.mock('../Dashboard.vue', () => ({
  default: {
    template: `<div>
      <nav><span v-for="tab in tabs" :key="tab.name"><router-link :to="{ name: tab.name }">{{ tab.label }}</router-link></span></nav>
      <router-view v-bind="$attrs" />
    </div>`,
    props: ['project', 'stats'],
    setup() {
      const tabs = [
        { name: 'overview', label: 'Overview' },
        { name: 'pages', label: 'Pages' },
        { name: 'sessions', label: 'Sessions' },
        { name: 'engagement', label: 'Engagement' },
        { name: 'attribution', label: 'Attribution' },
        { name: 'custom-events', label: 'Custom Events' },
        { name: 'funnels', label: 'Funnels' },
        { name: 'cohorts', label: 'Cohorts' },
        { name: 'analytics', label: 'Analytics' },
        { name: 'journey', label: 'Journey Map' },
        { name: 'performance', label: 'Performance' },
        { name: 'errors', label: 'Errors' },
        { name: 'data', label: 'Data' },
        { name: 'settings', label: 'Settings' },
      ]
      return { tabs }
    }
  }
}))

// Mock child components that use WebGL or Chart.js (not available in test env)
vi.mock('../JourneyMap.vue', () => ({
  default: { template: '<div class="mock-journey-map">JourneyMap</div>' }
}))
vi.mock('../TrendChart.vue', () => ({
  default: { template: '<div class="mock-trend-chart">TrendChart</div>' }
}))
vi.mock('../BarChart.vue', () => ({
  default: { template: '<div class="mock-bar-chart">BarChart</div>' }
}))
vi.mock('../HourlyChart.vue', () => ({
  default: { template: '<div class="mock-hourly-chart">HourlyChart</div>' }
}))
vi.mock('../DeviceChart.vue', () => ({
  default: { template: '<div class="mock-device-chart">DeviceChart</div>' }
}))
vi.mock('../DayOfWeekChart.vue', () => ({
  default: { template: '<div class="mock-dayofweek-chart">DayOfWeekChart</div>' }
}))
vi.mock('../PerformanceTrendChart.vue', () => ({
  default: { template: '<div class="mock-performance-trend-chart">PerformanceTrendChart</div>' }
}))
vi.mock('../ErrorTrendChart.vue', () => ({
  default: { template: '<div class="mock-error-trend-chart">ErrorTrendChart</div>' }
}))
vi.mock('../RecentEvents.vue', () => ({
  default: { template: '<div class="mock-recent-events">RecentEvents</div>' }
}))
vi.mock('../ChartAnnotationPopover.vue', () => ({
  default: { template: '<div class="mock-annotation-popover">ChartAnnotationPopover</div>' }
}))
vi.mock('../ChartExportButton.vue', () => ({
  default: { template: '<div class="mock-chart-export">ChartExportButton</div>' }
}))
vi.mock('../ConfirmDialog.vue', () => ({
  default: { template: '<div class="mock-confirm-dialog">ConfirmDialog</div>', props: ['show', 'title', 'message', 'confirmLabel', 'cancelLabel', 'variant'], emits: ['confirm', 'cancel'] }
}))
vi.mock('../GoalsPanel.vue', () => ({
  default: { template: '<div class="mock-goals-panel">GoalsPanel</div>' }
}))

// Mock vue-chartjs (OverviewTab now directly uses Line and Bar for visitor insights charts)
vi.mock('vue-chartjs', () => ({
  Line: { template: '<div class="mock-line-chart">Line</div>' },
  Bar: { template: '<div class="mock-bar-chart-raw">Bar</div>' },
  Doughnut: { template: '<div class="mock-doughnut-chart">Doughnut</div>' },
}))

vi.mock('../../composables/useDateRange', async () => {
  const { ref } = await import('vue')
  return {
    useDateRange: () => ({
      dateRange: ref({ startDate: null, endDate: null }),
      dateRangeParams: ref({}),
      activePreset: ref('30d'),
      isCustomRange: ref(false),
    }),
  }
})

vi.mock('../../composables/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() })
}))

vi.mock('../../composables/useExport', () => ({
  exportElementAsPdf: vi.fn(),
  exporting: { value: false }
}))

// Mock useFilters composable (OverviewTab uses it but tests don't have a router)
vi.mock('../../composables/useFilters', async () => {
  const { ref, computed } = await import('vue')
  return {
    useFilters: () => {
      const filters = ref({})
      const filterParams = computed(() => ({}))
      const hasFilters = computed(() => false)
      return { filters, filterParams, hasFilters }
    },
  }
})

// Mock the API module
vi.mock('../../api', () => ({
  API_URL: 'http://localhost:3000/api/v1',
  isAuthenticated: vi.fn().mockReturnValue(true),
  fetchPages: vi.fn().mockResolvedValue({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNext: false, hasPrev: false } }),
  fetchSessions: vi.fn().mockResolvedValue({ data: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 0, hasNext: false, hasPrev: false } }),
  fetchPagesCancellable: vi.fn().mockReturnValue({ promise: Promise.resolve({ data: [], pagination: {} }), abort: vi.fn() }),
  fetchSessionsCancellable: vi.fn().mockReturnValue({ promise: Promise.resolve({ data: [], pagination: {} }), abort: vi.fn() }),
  fetchFlow: vi.fn().mockResolvedValue({ nodes: [], links: [] }),
  fetchDataStats: vi.fn().mockResolvedValue({ totalEvents: 0, eventsByAge: { last7Days: 0, last30Days: 0, last90Days: 0, older: 0 } }),
  fetchDataMetrics: vi.fn().mockResolvedValue({ eventCount: 0, payloadSize: '0 B', payloadBytes: 0, estimatedTotalSize: 0, byType: [], dailyTrend: [], avgEventsPerDay: 0 }),
  fetchEvents: vi.fn().mockResolvedValue({ data: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 0, hasNext: false, hasPrev: false } }),
  wipeProjectData: vi.fn(),
  getExportUrl: vi.fn().mockReturnValue('http://localhost:3000/api/v1/data/test/export?format=json'),
  auth: { user: null },
  DEMO_USER_EMAIL: 'demo@example.com',
  DEMO_PROJECT_NAME: 'Demo Project',
  fetchPerformance: vi.fn().mockResolvedValue({
    byPage: [{ url: 'http://test.com/', samples: '50', avg_load_time: '1500', avg_fcp: '800', avg_lcp: '1200', avg_cls: '0.05', avg_inp: '150' }],
    vitals: { avg_load_time: '1800', avg_fcp: '900', avg_lcp: '1400', avg_cls: '0.08', avg_inp: '180', total_samples: '200' },
    byDevice: [{ device: 'Desktop', avg_load_time: '1500', samples: '120' }],
    slowest: [{ url: 'http://test.com/slow', avg_load_time: '4500' }],
    trend: [{ date: '2026-01-17', avg_load_time: '1800', avg_lcp: '1400' }]
  }),
  fetchErrors: vi.fn().mockResolvedValue({
    total: '25',
    priorTotal: '20',
    distinctAffectedSessions: '10',
    byMessage: [{ message: 'TypeError: undefined', filename: 'app.js', lineno: '42', count: '15', affected_sessions: '10', affected_visitors: '5', first_seen: '2026-01-16', last_seen: '2026-01-17', source: 'client' }],
    byPage: [{ url: 'http://test.com/checkout', count: '12', pageviews: '500', error_rate: '2.40' }],
    trend: [{ date: '2026-01-17', count: '5', client_count: '3', server_count: '2' }],
    errorSessionRate: { error_sessions: '10', total_sessions: '100' },
  }),
  fetchClickPatterns: vi.fn().mockResolvedValue({ rageClicks: [], deadClicks: [] }),
  fetchFormAbandonment: vi.fn().mockResolvedValue({ fields: [] }),
  fetchCampaignPerformance: vi.fn().mockResolvedValue({ campaigns: [] }),
  fetchAttribution: vi.fn().mockResolvedValue({ channels: [], utmSources: [], utmMediums: [], utmCampaigns: [], referrerDomains: [], totalSessions: '0' }),
  fetchTrends: vi.fn().mockResolvedValue({
    trend: [{ date: '2026-01-17', count: '50' }],
    summary: { total: 50, average: 50, change_percent: 10 }
  }),
  fetchVisitorStats: vi.fn().mockResolvedValue({
    summary: { totalVisitors: 0, newVisitors: 0, returningVisitors: 0, returnRate: 0 },
    trend: [],
    frequencyDistribution: [],
    behaviorComparison: {
      new: { avgSessionDuration: 0, avgPagesPerSession: 0, bounceRate: 0 },
      returning: { avgSessionDuration: 0, avgPagesPerSession: 0, bounceRate: 0 },
    },
  }),
  fetchAnnotations: vi.fn().mockResolvedValue([]),
  createAnnotation: vi.fn().mockResolvedValue({}),
  updateAnnotation: vi.fn().mockResolvedValue({}),
  deleteAnnotation: vi.fn().mockResolvedValue({}),
  fetchEngagement: vi.fn().mockResolvedValue({
    scroll: {
      byPage: [{ url: 'http://test.com/', avg_depth: '72', samples: '100' }],
      distribution: [{ depth_range: '0-25%', count: '20' }, { depth_range: '75-100%', count: '45' }],
      avgDepth: 68
    },
    forms: {
      stats: [{ form_name: 'signup', action: 'submit', count: '30' }],
      completion: [{ form_name: 'signup', starts: '50', submits: '30', completion_rate: '60' }],
      timing: [{ form_name: 'signup', avg_seconds: '25' }]
    },
    traffic: {
      referrers: [{ referrer: 'https://google.com', count: '85' }],
      sources: [{ source_type: 'Search', count: '120' }]
    }
  })
}))

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z'
}

const mockStats = {
  total: '1000',
  byType: [
    { event_type: 'pageview', count: '600' },
    { event_type: 'click', count: '400' }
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
  deviceBreakdown: [
    { device: 'Desktop', count: '120' },
    { device: 'Mobile', count: '80' },
    { device: 'Tablet', count: '25' }
  ],
  exitPages: [
    { url: 'http://test.com/checkout', exits: '45' },
    { url: 'http://test.com/pricing', exits: '30' }
  ],
  dayOfWeekActivity: [
    { day: 0, count: '50' },
    { day: 1, count: '120' },
    { day: 2, count: '115' },
    { day: 3, count: '130' },
    { day: 4, count: '125' },
    { day: 5, count: '90' },
    { day: 6, count: '45' }
  ],
  topClickedElements: [
    { text: 'Sign Up', clicks: '85' },
    { text: 'Learn More', clicks: '62' }
  ]
}

// Helper to create a router for Dashboard + tab route tests
function createTestRouter(_initialRoute = '/') {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/',
        component: () => import('../Dashboard.vue'),
        children: [
          { path: '', name: 'overview', component: OverviewTab },
          { path: 'pages', name: 'pages', component: { template: '<div>PagesTab</div>' } },
          { path: 'sessions', name: 'sessions', component: { template: '<div>SessionsTab</div>' } },
          { path: 'engagement', name: 'engagement', component: { template: '<div>EngagementTab</div>' } },
          { path: 'attribution', name: 'attribution', component: { template: '<div>AttributionTab</div>' } },
          { path: 'custom-events', name: 'custom-events', component: { template: '<div>CustomEventsTab</div>' } },
          { path: 'funnels', name: 'funnels', component: { template: '<div>FunnelsTab</div>' } },
          { path: 'analytics', name: 'analytics', component: { template: '<div>AnalyticsTab</div>' } },
          { path: 'journey', name: 'journey', component: { template: '<div>JourneyTab</div>' } },
          { path: 'performance', name: 'performance', component: { template: '<div>PerformanceTab</div>' } },
          { path: 'errors', name: 'errors', component: { template: '<div>ErrorsTab</div>' } },
          { path: 'data', name: 'data', component: { template: '<div>DataTab</div>' } },
          { path: 'settings', name: 'settings', component: { template: '<div>SettingsTab</div>' } },
          { path: 'cohorts', name: 'cohorts', component: { template: '<div>CohortsTab</div>' } },
        ]
      }
    ]
  })
}

function mountOverviewTab(options: Record<string, any> = {}) {
  return mount(OverviewTab, {
    ...options,
    global: { plugins: [defaultRouter], ...options.global },
  })
}

describe('OverviewTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // OverviewTab uses <Teleport to="#tab-actions" defer>
    if (!document.querySelector('#tab-actions')) {
      const el = document.createElement('div')
      el.id = 'tab-actions'
      document.body.append(el)
    }
  })

  it('displays bounce rate stat card', () => {
    const wrapper = mountOverviewTab({
      props: { stats: mockStats }
    })

    expect(wrapper.text()).toContain('Bounce Rate')
    expect(wrapper.text()).toContain('25.5%')
  })

  it('displays average events per session stat card', () => {
    const wrapper = mountOverviewTab({
      props: { stats: mockStats }
    })

    expect(wrapper.text()).toContain('Avg Events')
    expect(wrapper.text()).toContain('4.2')
    expect(wrapper.text()).toContain('Per session')
  })

  it('displays average duration stat card', () => {
    const wrapper = mountOverviewTab({
      props: { stats: mockStats }
    })

    expect(wrapper.text()).toContain('Avg Duration')
    // 185 seconds = 3m 5s
    expect(wrapper.text()).toContain('3m 5s')
  })

  it('displays exit pages section', () => {
    const wrapper = mountOverviewTab({
      props: { stats: mockStats }
    })

    expect(wrapper.text()).toContain('Exit Pages')
    expect(wrapper.text()).toContain('/checkout')
    expect(wrapper.text()).toContain('45')
  })

  it('displays top clicked section', () => {
    const wrapper = mountOverviewTab({
      props: { stats: mockStats }
    })

    expect(wrapper.text()).toContain('Top Clicked')
    expect(wrapper.text()).toContain('Sign Up')
    expect(wrapper.text()).toContain('85')
  })

  it('applies correct bounce rate color class for low rate', () => {
    const lowBounceStats = { ...mockStats, bounceRate: '25.5' }
    const wrapper = mountOverviewTab({
      props: { stats: lowBounceStats }
    })

    // Low bounce rate should have green color
    const bounceRateCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Bounce Rate'))
    expect(bounceRateCard?.html()).toContain('text-success-text')
  })

  it('applies correct bounce rate color class for high rate', () => {
    const highBounceStats = { ...mockStats, bounceRate: '75.0' }
    const wrapper = mountOverviewTab({
      props: { stats: highBounceStats }
    })

    // High bounce rate should have red color
    const bounceRateCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Bounce Rate'))
    expect(bounceRateCard?.html()).toContain('text-error-text')
  })

  it('handles null analytics values gracefully', async () => {
    const nullStats = {
      ...mockStats,
      bounceRate: null,
      avgEventsPerSession: null,
      avgSessionDuration: null,
      deviceBreakdown: [],
      exitPages: [],
      topClickedElements: []
    }

    const wrapper = mountOverviewTab({
      props: { stats: nullStats }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Bounce Rate')
    expect(wrapper.text()).toContain('-')
  })

  it('shows empty state for no data', () => {
    const emptyStats = {
      ...mockStats,
      exitPages: [],
      topClickedElements: []
    }

    const wrapper = mountOverviewTab({
      props: { stats: emptyStats }
    })

    expect(wrapper.text()).toContain('No data')
    expect(wrapper.text()).toContain('No click data')
  })

  it('formats duration correctly for various values', async () => {
    // Test seconds only
    const secStats = { ...mockStats, avgSessionDuration: '45' }
    const wrapper1 = mountOverviewTab({
      props: { stats: secStats }
    })
    expect(wrapper1.text()).toContain('45s')
    wrapper1.unmount()

    // Test hours
    const hourStats = { ...mockStats, avgSessionDuration: '3725' }
    const wrapper2 = mountOverviewTab({
      props: { stats: hourStats }
    })
    expect(wrapper2.text()).toContain('1h 2m')
    wrapper2.unmount()
  })
})

describe('Dashboard Tab Navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function createWrapperComponent() {
    return {
      template: '<router-view v-slot="{ Component }"><component :is="Component" :project="project" :stats="stats" /></router-view>',
      setup() {
        return { project: mockProject, stats: mockStats }
      }
    }
  }

  it('renders tabs when project is provided', { timeout: 15000 }, async () => {
    const router = createTestRouter()
    await router.push('/')
    await router.isReady()

    const wrapper = mount(createWrapperComponent(), {
      global: { plugins: [router] }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Overview')
    expect(wrapper.text()).toContain('Pages')
    expect(wrapper.text()).toContain('Sessions')
  })

  it('displays all tab links', { timeout: 15000 }, async () => {
    const router = createTestRouter()
    await router.push('/')
    await router.isReady()

    const wrapper = mount(createWrapperComponent(), {
      global: { plugins: [router] }
    })
    await flushPromises()

    const tabNames = ['Overview', 'Pages', 'Sessions', 'Engagement', 'Attribution', 'Custom Events', 'Funnels', 'Analytics', 'Journey Map', 'Performance', 'Errors', 'Data']
    tabNames.forEach(tab => {
      expect(wrapper.text()).toContain(tab)
    })
  })

  it('navigates to Performance tab via route', async () => {
    const router = createTestRouter()
    await router.push('/performance')
    await router.isReady()

    const wrapper = mount(createWrapperComponent(), {
      global: { plugins: [router] }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('PerformanceTab')
  })

  it('navigates to Errors tab via route', async () => {
    const router = createTestRouter()
    await router.push('/errors')
    await router.isReady()

    const wrapper = mount(createWrapperComponent(), {
      global: { plugins: [router] }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('ErrorsTab')
  })

  it('navigates to Engagement tab via route', async () => {
    const router = createTestRouter()
    await router.push('/engagement')
    await router.isReady()

    const wrapper = mount(createWrapperComponent(), {
      global: { plugins: [router] }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('EngagementTab')
  })
})
