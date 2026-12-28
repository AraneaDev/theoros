import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

// Mock Chart.js components
vi.mock('../TrendChart.vue', () => ({
  default: { template: '<div class="mock-trend-chart">TrendChart</div>' }
}))
vi.mock('../ChartAnnotationPopover.vue', () => ({
  default: { template: '<div class="mock-annotation-popover">ChartAnnotationPopover</div>' }
}))

const mockFetchTrends = vi.fn()
const mockFetchAnnotations = vi.fn()
const mockCreateAnnotation = vi.fn()
const mockDeleteAnnotation = vi.fn()

vi.mock('../../api', () => ({
  API_URL: 'http://localhost:3000/api/v1',
  fetchTrends: (...args: any[]) => mockFetchTrends(...args),
  fetchAnnotations: (...args: any[]) => mockFetchAnnotations(...args),
  createAnnotation: (...args: any[]) => mockCreateAnnotation(...args),
  deleteAnnotation: (...args: any[]) => mockDeleteAnnotation(...args),
}))

vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({
    dateRangeParams: ref({ startDate: undefined, endDate: undefined }),
    dateRangeLabel: ref('Last 30 days'),
  })
}))

vi.mock('../../composables/useFilters', () => ({
  useFilters: () => ({
    filters: ref({}),
    filterParams: ref({}),
    hasFilters: ref(false),
  })
}))

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z'
}

const mockTrendsResponse = {
  trend: [
    { date: '2026-01-15', count: '100' },
    { date: '2026-01-16', count: '150' },
    { date: '2026-01-17', count: '200' },
  ],
  summary: {
    total: 450,
    average: 150,
    change_percent: 25.5
  }
}

const mockErrorsResponse = {
  trend: [
    { date: '2026-01-15', count: '5' },
    { date: '2026-01-16', count: '8' },
    { date: '2026-01-17', count: '3' },
  ],
  summary: {
    total: 16,
    average: 5,
    change_percent: -12
  }
}

const mockAnnotations = [
  { id: 'a1', project_id: 'proj-1', timestamp: '2026-01-16T12:00:00Z', content: 'Deploy v2.0', created_at: '2026-01-16T12:00:00Z' }
]

describe('AnalyticsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchTrends.mockResolvedValue(mockTrendsResponse)
    mockFetchAnnotations.mockResolvedValue(mockAnnotations)
    mockCreateAnnotation.mockResolvedValue({ id: 'a2', project_id: 'proj-1', timestamp: '2026-01-17T10:00:00Z', content: 'New note', created_at: '2026-01-17T10:00:00Z' })
    mockDeleteAnnotation.mockResolvedValue()
  })

  async function mountComponent() {
    const AnalyticsTab = (await import('../tabs/AnalyticsTab.vue')).default
    const wrapper = mount(AnalyticsTab, {
      props: { project: mockProject },
      global: {
        stubs: {
          TrendChart: { template: '<div class="mock-trend-chart">TrendChart</div>' },
          ChartAnnotationPopover: { template: '<div class="mock-annotation-popover">ChartAnnotationPopover</div>' },
          Teleport: true,
        }
      }
    })
    await flushPromises()
    return wrapper
  }

  it('fetches all metrics in parallel on mount', async () => {
    await mountComponent()
    expect(mockFetchTrends).toHaveBeenCalledTimes(2)
    expect(mockFetchTrends).toHaveBeenCalledWith('proj-1', 'pageviews', 'day', undefined, undefined, {})
    expect(mockFetchTrends).toHaveBeenCalledWith('proj-1', 'sessions', 'day', undefined, undefined, {})
  }, 30000)

  it('displays all metric labels', async () => {
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('Pageviews')
    expect(wrapper.text()).toContain('Sessions')
  })

  it('displays summary cards with totals for each metric', async () => {
    const wrapper = await mountComponent()
    // Both metrics share the same mock response
    const text = wrapper.text()
    expect(text).toContain('450')
    expect(text).toContain('150')
  })

  it('does not display granularity selector', async () => {
    const wrapper = await mountComponent()
    // The granularity selector buttons (Day/Week/Month) should not exist
    const buttons = wrapper.findAll('button')
    const granularityButtons = buttons.filter(b => {
      const text = b.text()
      return text === 'Day' || text === 'Week' || text === 'Month'
    })
    expect(granularityButtons.length).toBe(0)
  })

  it('always uses day granularity', async () => {
    await mountComponent()
    expect(mockFetchTrends).toHaveBeenCalledTimes(2)
    for (const call of mockFetchTrends.mock.calls) {
      expect(call[2]).toBe('day')
    }
  })

  it('displays error state on fetch failure', async () => {
    mockFetchTrends.mockRejectedValue(new Error('Network error'))
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('Something went wrong')
    expect(wrapper.text()).toContain('Network error')
    expect(wrapper.text()).toContain('Try Again')
  })

  it('displays annotations', async () => {
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('Deploy v2.0')
  })

  it('renders 2 TrendChart instances', async () => {
    const wrapper = await mountComponent()
    const charts = wrapper.findAll('.mock-trend-chart')
    expect(charts.length).toBe(2)
  })

  it('shows change percent with correct colors', async () => {
    // Use different responses: positive for pageviews, negative for sessions
    mockFetchTrends.mockImplementation((_pid: string, metric: string) => {
      if (metric === 'sessions') return Promise.resolve(mockErrorsResponse)
      return Promise.resolve(mockTrendsResponse)
    })
    const wrapper = await mountComponent()
    const html = wrapper.html()
    // Positive changes should have green
    expect(html).toContain('text-success-text')
    // Negative changes should have red
    expect(html).toContain('text-error-text')
  })

  it('does not have metric selector tabs', async () => {
    const wrapper = await mountComponent()
    // Should NOT have a metric selector button group - the old design had
    // buttons that toggled between metrics. The new design shows all simultaneously.
    // Verify there's no button group with metric switching functionality
    const buttons = wrapper.findAll('button')
    const metricButtons = buttons.filter(b => {
      const text = b.text()
      return (text === 'Pageviews' || text === 'Sessions' || text === 'Performance' || text === 'Errors')
    })
    // These labels exist as chart headers, not as clickable selector buttons
    expect(metricButtons.length).toBe(0)
  })

  it('shows empty state when no data', async () => {
    mockFetchTrends.mockResolvedValue({ trend: [], summary: { total: 0, average: 0, change_percent: null } })
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('No trend data available')
  })

  it('displays Add Note button', async () => {
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('Add Note')
  })
})
