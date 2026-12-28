import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import ErrorListTable from '../ErrorListTable.vue';
import type { ErrorListItem, ErrorFilterValues } from '../../api';

// Mock the API module
const mockFetchErrorListCancellable = vi.fn();
vi.mock('../../api', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
    fetchErrorListCancellable: (...args: unknown[]) => mockFetchErrorListCancellable(...args),
  };
});

// Mock composables
vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({
    dateRangeParams: { value: { startDate: '2026-02-01', endDate: '2026-02-28' } },
  }),
}));

vi.mock('../../composables/useFilters', () => ({
  useFilters: () => ({
    filterParams: { value: {} },
  }),
}));

// Mock vue-router
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

const createMockError = (overrides: Partial<ErrorListItem> = {}): ErrorListItem => ({
  message: 'TypeError: Cannot read properties of undefined',
  filename: 'app.js',
  line: '42',
  column: '10',
  url: 'https://example.com/dashboard',
  session_id: 'sess-1',
  created_at: '2026-02-28T10:00:00Z',
  source: 'client',
  ...overrides,
});

const mockFilterValues: ErrorFilterValues = {
  severities: ['error', 'warning', 'fatal'],
  errorClasses: ['PDOException', 'TypeError'],
  runtimes: ['php-8.2', 'node-20'],
  httpStatuses: ['500', '404', '503'],
};

describe('ErrorListTable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetchErrorListCancellable.mockReturnValue({
      promise: Promise.resolve({
        data: [createMockError()],
        pagination: { page: 1, limit: 25, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
      }),
      abort: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('renders filter bar and table', async () => {
    const wrapper = mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'all',
        filterValues: mockFilterValues,
      },
    });

    await vi.advanceTimersByTimeAsync(100);
    await wrapper.vm.$nextTick();

    // Filter bar should have a search input
    const searchInput = wrapper.find('input[placeholder="Search errors..."]');
    expect(searchInput.exists()).toBe(true);

    // Table should be present
    expect(wrapper.find('table').exists()).toBe(true);

    // Should have column headers
    expect(wrapper.text()).toContain('Source');
    expect(wrapper.text()).toContain('Message');
    expect(wrapper.text()).toContain('Time');
  });

  it('renders severity dropdown when filterValues has severities', async () => {
    const wrapper = mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'all',
        filterValues: mockFilterValues,
      },
    });

    await vi.advanceTimersByTimeAsync(100);
    await wrapper.vm.$nextTick();

    // Should have severity select
    const selects = wrapper.findAll('select');
    const severitySelect = selects.find(s => s.text().includes('All Severities'));
    expect(severitySelect).toBeTruthy();
  });

  it('hides server-specific filters when sourceFilter is client', async () => {
    const wrapper = mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'client',
        filterValues: mockFilterValues,
      },
    });

    await vi.advanceTimersByTimeAsync(100);
    await wrapper.vm.$nextTick();

    // HTTP status, error class, runtime dropdowns should be hidden
    const selects = wrapper.findAll('select');
    const httpSelect = selects.find(s => s.text().includes('All HTTP Status'));
    const classSelect = selects.find(s => s.text().includes('All Error Classes'));
    const runtimeSelect = selects.find(s => s.text().includes('All Runtimes'));

    expect(httpSelect).toBeUndefined();
    expect(classSelect).toBeUndefined();
    expect(runtimeSelect).toBeUndefined();
  });

  it('shows server-specific filters when sourceFilter is server', async () => {
    const wrapper = mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'server',
        filterValues: mockFilterValues,
      },
    });

    await vi.advanceTimersByTimeAsync(100);
    await wrapper.vm.$nextTick();

    const selects = wrapper.findAll('select');
    const httpSelect = selects.find(s => s.text().includes('All HTTP Status'));
    expect(httpSelect).toBeTruthy();
  });

  it('emits select-error on row click', async () => {
    const mockError = createMockError();
    mockFetchErrorListCancellable.mockReturnValue({
      promise: Promise.resolve({
        data: [mockError],
        pagination: { page: 1, limit: 25, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
      }),
      abort: vi.fn(),
    });

    const wrapper = mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'all',
      },
    });

    await vi.advanceTimersByTimeAsync(100);
    await wrapper.vm.$nextTick();

    // Click the quick preview button in the table row
    const rows = wrapper.findAll('tbody tr');
    const dataRow = rows.find(r => r.text().includes('TypeError'));
    if (dataRow) {
      const previewBtn = dataRow.find('button[aria-label="Quick preview"]');
      await previewBtn.trigger('click');
      expect(wrapper.emitted('select-error')).toBeDefined();
      expect(wrapper.emitted('select-error')![0][0]).toMatchObject({
        message: mockError.message,
      });
    }
  });

  it('calls API with source filter when not all', async () => {
    mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'server',
      },
    });

    await vi.advanceTimersByTimeAsync(100);

    expect(mockFetchErrorListCancellable).toHaveBeenCalledWith(
      'proj-1',
      expect.objectContaining({ source: 'server' })
    );
  });

  it('does not include source filter when sourceFilter is all', async () => {
    mount(ErrorListTable, {
      props: {
        projectId: 'proj-1',
        sourceFilter: 'all',
      },
    });

    await vi.advanceTimersByTimeAsync(100);

    const lastCall = mockFetchErrorListCancellable.mock.calls.at(-1);
    expect(lastCall?.[1]).not.toHaveProperty('source');
  });
});
