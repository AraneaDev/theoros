import { describe, it, expect, vi, beforeEach } from 'vitest';
import { shallowMount, flushPromises } from '@vue/test-utils';

// Mock child components
vi.mock('../ErrorTrendChart.vue', () => ({
  default: { template: '<div class="mock-error-trend-chart">ErrorTrendChart</div>', props: ['data', 'annotations'] }
}));
vi.mock('../ErrorListTable.vue', () => ({
  default: { template: '<div class="mock-error-list-table">ErrorListTable</div>', props: ['projectId', 'sourceFilter', 'filterValues', 'urlFilter'], emits: ['select-error', 'error-context'] }
}));
vi.mock('../ChartExportButton.vue', () => ({
  default: { template: '<div class="mock-chart-export">ChartExportButton</div>' }
}));
vi.mock('../ChartAnnotationPopover.vue', () => ({
  default: { template: '<div class="mock-annotation-popover">ChartAnnotationPopover</div>', props: ['annotation'], emits: ['close', 'save'] }
}));
vi.mock('../SessionTimeline.vue', () => ({
  default: { template: '<div class="mock-session-timeline">SessionTimeline</div>', props: ['projectId', 'sessionId', 'scrollToTimestamp', 'compact'] }
}));
vi.mock('../SkeletonLoader.vue', () => ({
  default: { template: '<div class="mock-skeleton">SkeletonLoader</div>', props: ['type', 'count'] }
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

vi.mock('../../composables/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), show: vi.fn() })
}));

vi.mock('../../composables/useExport', () => ({
  exportElementAsPdf: vi.fn(),
  exporting: { value: false }
}));

vi.mock('../../composables/useFocusTrap', () => ({
  useFocusTrap: () => ({ activate: vi.fn(), deactivate: vi.fn() })
}));

const mockRouterPush = vi.fn();
const mockRouterReplace = vi.fn();
let mockRouteQuery: Record<string, string> = {};

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mockRouteQuery }),
  useRouter: () => ({ push: mockRouterPush, replace: mockRouterReplace }),
}));

// Mock the API module
const mockFetchErrors = vi.fn();
const mockFetchErrorSessions = vi.fn();
const mockFetchAnnotations = vi.fn();
const mockCreateAnnotation = vi.fn();
const mockExportErrorsCsv = vi.fn();
const mockFetchPerformance = vi.fn();

vi.mock('../../api', () => ({
  fetchErrors: (...args: unknown[]) => mockFetchErrors(...args),
  fetchErrorSessions: (...args: unknown[]) => mockFetchErrorSessions(...args),
  fetchAnnotations: (...args: unknown[]) => mockFetchAnnotations(...args),
  createAnnotation: (...args: unknown[]) => mockCreateAnnotation(...args),
  exportErrorsCsv: (...args: unknown[]) => mockExportErrorsCsv(...args),
  fetchPerformance: (...args: unknown[]) => mockFetchPerformance(...args),
}));

import ErrorsTab from '../tabs/ErrorsTab.vue';

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z',
};

const mockErrorData = {
  total: '25',
  totalClient: '15',
  totalServer: '10',
  priorTotal: '20',
  distinctAffectedSessions: '10',
  byMessage: [
    { message: 'TypeError: undefined', filename: 'app.js', lineno: '42', count: '15', affected_sessions: '10', affected_visitors: '5', first_seen: '2026-01-16', last_seen: '2026-01-17', source: 'client' },
  ],
  byPage: [
    { url: 'http://test.com/checkout', count: '12', pageviews: '500', error_rate: '2.40' },
  ],
  byEndpoint: [
    { endpoint: '/api/orders', count: '5' },
  ],
  trend: [
    { date: '2026-01-17', count: '5', client_count: '3', server_count: '2' },
  ],
  errorSessionRate: { error_sessions: '10', total_sessions: '100' },
  filterValues: { severities: [], errorClasses: [], runtimes: [], httpStatuses: [] },
};

function setupTeleportTargets() {
  for (const id of ['tab-actions', 'tab-filters', 'tab-filter-chips']) {
    if (!document.getElementById(id)) {
      const el = document.createElement('div');
      el.id = id;
      document.body.append(el);
    }
  }
}

// Shared mount options to render UI wrapper components instead of stubbing them
const shallowMountOptions = {
  global: {
    stubs: {
      BaseCard: false,
      StatCard: false,
      AlertBanner: false,
      ListCard: false,
    },
  },
};

describe('ErrorsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRouteQuery = {};
    mockFetchErrors.mockResolvedValue(mockErrorData);
    mockFetchAnnotations.mockResolvedValue([]);
    mockFetchErrorSessions.mockResolvedValue([]);
    mockFetchPerformance.mockResolvedValue({ byPage: [], vitals: null, byDevice: [], slowest: [], trend: [] });
    setupTeleportTargets();
  });

  it('shows loading skeleton while fetching data', () => {
    // Make fetchErrors never resolve
    mockFetchErrors.mockReturnValue(new Promise(() => {}));

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
    });

    // The component should be in loading state - shallowMount renders stubs
    expect(wrapper.findComponent({ name: 'SkeletonLoader' }).exists() || wrapper.html().includes('skeleton-loader-stub')).toBe(true);
  });

  it('shows error state when load fails', async () => {
    mockFetchErrors.mockRejectedValue(new Error('Network error'));

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Something went wrong');
    expect(wrapper.text()).toContain('Network error');
  });

  it('shows Try Again button in error state', async () => {
    mockFetchErrors.mockRejectedValueOnce(new Error('fail'));

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const retryButton = wrapper.findComponent({ name: 'ActionButton' });
    expect(retryButton.exists()).toBe(true);

    // Click retry should call loadErrors again
    mockFetchErrors.mockResolvedValue(mockErrorData);
    await retryButton.trigger('click');
    await flushPromises();

    expect(mockFetchErrors).toHaveBeenCalledTimes(2);
  });

  it('renders error summary cards with correct data', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    const text = wrapper.text();
    expect(text).toContain('Total Errors');
    expect(text).toContain('Unique Errors');
    expect(text).toContain('Affected Pages');
    expect(text).toContain('Affected Sessions');
  });

  it('shows "Total Errors" label (not "JS errors")', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Total Errors');
    expect(wrapper.text()).not.toContain('JS errors');
    expect(wrapper.text()).not.toContain('JS Errors');
  });

  it('displays error delta comparison', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    // 25 vs 20 = +25%
    expect(wrapper.text()).toContain('+25%');
  });

  it('displays error session rate', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    // 10/100 = 10.0% error rate
    expect(wrapper.text()).toContain('10.0%');
    expect(wrapper.text()).toContain('error rate');
  });

  it('displays errors by page section', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Errors by Page');
    expect(wrapper.text()).toContain('/checkout');
    expect(wrapper.text()).toContain('12');
  });

  it('displays errors by endpoint section', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Errors by Endpoint');
    expect(wrapper.text()).toContain('/api/orders');
    expect(wrapper.text()).toContain('5');
  });

  it('reads page_url query param and sets activePageFilter on setup', async () => {
    mockRouteQuery = { page_url: 'http://test.com/checkout' };

    shallowMount(ErrorsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // fetchErrors should have been called with the url filter
    expect(mockFetchErrors).toHaveBeenCalledWith(
      'proj-1',
      expect.any(Object),
      expect.objectContaining({ url: 'http://test.com/checkout' })
    );
  });

  it('clearPageFilter removes filter and updates route', async () => {
    mockRouteQuery = { page_url: 'http://test.com/checkout', other: 'param' };

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      global: {
        stubs: {
          Teleport: true,
          FilterChip: false,
        },
      },
    });
    await flushPromises();

    // With Teleport stubbed, content renders inline in the wrapper
    // Find the dismiss button in the FilterChip component (has aria-label)
    const clearButton = wrapper.find('button[aria-label="Remove Page filter"]');
    expect(clearButton.exists()).toBe(true);

    await clearButton.trigger('click');
    await flushPromises();

    // Route should have been updated without page_url
    expect(mockRouterReplace).toHaveBeenCalledWith({
      query: expect.objectContaining({ other: 'param' })
    });
    // The replaced query should NOT have page_url
    const replacedQuery = mockRouterReplace.mock.calls[0][0].query;
    expect(replacedQuery).not.toHaveProperty('page_url');
  });

  it('loadErrors passes url filter to fetchErrors', async () => {
    mockRouteQuery = { page_url: 'http://test.com/special' };

    shallowMount(ErrorsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(mockFetchErrors).toHaveBeenCalledWith(
      'proj-1',
      expect.any(Object),
      expect.objectContaining({ url: 'http://test.com/special' })
    );
  });

  it('loadErrors passes source filter when not "all"', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      global: {
        stubs: {
          Teleport: true,
          DropdownMenu: false,
        },
      },
    });
    await flushPromises();
    mockFetchErrors.mockClear();

    // With Teleport stubbed, the source dropdown renders inline
    // First open the dropdown (shows "Source" when unfiltered), then click "Client"
    const dropdownTrigger = wrapper.findAll('button').find(b => b.text().includes('Source'));
    expect(dropdownTrigger).toBeTruthy();
    await dropdownTrigger!.trigger('click');

    const clientButton = wrapper.findAll('button').find(b => b.text() === 'Client');
    expect(clientButton).toBeTruthy();

    await clientButton!.trigger('click');
    await flushPromises();

    expect(mockFetchErrors).toHaveBeenCalledWith(
      'proj-1',
      expect.any(Object),
      expect.objectContaining({ source: 'client' })
    );
  });

  it('sourceFilter toggle changes API calls', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      global: {
        stubs: {
          Teleport: true,
          DropdownMenu: false,
        },
      },
    });
    await flushPromises();

    // Initially called with all (no source filter)
    const initialCall = mockFetchErrors.mock.calls[0];
    expect(initialCall[2]).not.toHaveProperty('source');

    mockFetchErrors.mockClear();

    // With Teleport stubbed, open dropdown then click "Server"
    const dropdownTrigger = wrapper.findAll('button').find(b => b.text().includes('Source'));
    expect(dropdownTrigger).toBeTruthy();
    await dropdownTrigger!.trigger('click');

    const serverButton = wrapper.findAll('button').find(b => b.text() === 'Server');
    expect(serverButton).toBeTruthy();

    await serverButton!.trigger('click');
    await flushPromises();

    expect(mockFetchErrors).toHaveBeenCalledWith(
      'proj-1',
      expect.any(Object),
      expect.objectContaining({ source: 'server' })
    );
  });

  it('shows high error warning banner when errors spike', async () => {
    mockFetchErrors.mockResolvedValue({
      ...mockErrorData,
      total: '100',
      priorTotal: '20',
    });

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    // 100 vs 20 = +400% which is > 50%
    expect(wrapper.text()).toContain('Errors increased');
    expect(wrapper.text()).toContain('400%');
  });

  it('shows yellow warning banner for moderate increases (>20%)', async () => {
    mockFetchErrors.mockResolvedValue({
      ...mockErrorData,
      total: '30',
      priorTotal: '20',
    });

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    // 30 vs 20 = +50% which is >= 50%, so it should be red
    // Let's use 25 vs 20 = +25% which is > 20% but <= 50%
    wrapper.unmount();
    mockFetchErrors.mockResolvedValue({
      ...mockErrorData,
      total: '25',
      priorTotal: '20',
    });

    const wrapper2 = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    // 25 vs 20 = +25% which is > 20%
    expect(wrapper2.text()).toContain('Errors increased');
    expect(wrapper2.text()).toContain('25%');
    // Should be warning banner, not error — check AlertBanner has warning styling
    const alertBanners = wrapper2.findAll('[role="alert"]');
    const warningBanner = alertBanners.find(el => el.classes().includes('bg-warning-bg-subtle'));
    const errorBanner = alertBanners.find(el => el.classes().includes('bg-error-bg-subtle'));
    expect(warningBanner).toBeTruthy();
    expect(errorBanner).toBeUndefined();
  });

  it('does not show warning banner for small increases', async () => {
    mockFetchErrors.mockResolvedValue({
      ...mockErrorData,
      total: '22',
      priorTotal: '20',
    });

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    // 22 vs 20 = +10% which is < 20%
    expect(wrapper.text()).not.toContain('Errors increased');
  });

  it('shows client/server split', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Client:');
    expect(wrapper.text()).toContain('Server:');
  });

  it('shows "All clear" when no error data is returned', async () => {
    mockFetchErrors.mockResolvedValue(null);

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const emptyState = wrapper.findComponent({ name: 'EmptyState' });
    expect(emptyState.exists()).toBe(true);
    expect(emptyState.props('title')).toBe('All clear!');
  });

  it('shows "No trend data" message when trend is empty', async () => {
    mockFetchErrors.mockResolvedValue({
      ...mockErrorData,
      trend: [],
    });

    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      ...shallowMountOptions,
    });
    await flushPromises();

    expect(wrapper.text()).toContain('No trend data for this period');
  });

  it('has source filter and export functionality', async () => {
    const wrapper = shallowMount(ErrorsTab, {
      props: { project: mockProject },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    // Verify the teleport stubs contain the source filter and export buttons
    const teleportStubs = wrapper.findAll('teleport-stub');
    const allHtml = teleportStubs.map(s => s.html()).join('');
    // Export dropdown component (stubbed in shallow mount)
    expect(allHtml).toContain('export-dropdown-stub');
    // Source filter dropdown
    expect(allHtml).toContain('Source');
  });
});
