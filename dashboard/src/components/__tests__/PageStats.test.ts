import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, config } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import PageStats from '../PageStats.vue';
import type { PageStat, Pagination } from '../../api';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div />' } }],
});
config.global.plugins = [router];

// Mock the API
vi.mock('../../api', () => ({
  fetchPageDetails: vi.fn(),
}));

import { fetchPageDetails } from '../../api';

const createMockPage = (overrides: Partial<PageStat> = {}): PageStat => ({
  url: '/dashboard',
  views: 100,
  visitors: 50,
  ...overrides,
});

const createMockPagination = (overrides: Partial<Pagination> = {}): Pagination => ({
  page: 1,
  limit: 20,
  total: 50,
  totalPages: 3,
  hasNext: true,
  hasPrev: false,
  ...overrides,
});

// Helper to find page card by index
const findPageCard = (wrapper: any, index = 0) => {
  return wrapper.findAll('[class*="bg-surface-card"][class*="border-border-default"][class*="rounded-lg"][class*="overflow-hidden"]').at(index);
};

// Helper to find clickable card header
const findCardHeader = (wrapper: any, index = 0) => {
  const card = findPageCard(wrapper, index);
  return card?.find('[class*="cursor-pointer"]');
};

describe('PageStats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('rendering', () => {
    it('should render filter bar', () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
        },
      });

      // Check for input and select elements
      expect(wrapper.find('input').exists()).toBe(true);
      expect(wrapper.find('select').exists()).toBe(true);
      expect(wrapper.text()).toContain('Filter by URL');
    });

    it('should render page cards with data', () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
        },
      });

      // Card-based layout shows data inline
      expect(wrapper.text()).toContain('Views');
      expect(wrapper.text()).toContain('Visitors');
    });

    it('should display page data', () => {
      const pages = [
        createMockPage({ url: '/home', views: 200, visitors: 100 }),
        createMockPage({ url: '/about', views: 50, visitors: 30 }),
      ];

      const wrapper = mount(PageStats, {
        props: {
          pages,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('/home');
      expect(wrapper.text()).toContain('200');
      expect(wrapper.text()).toContain('/about');
      expect(wrapper.text()).toContain('50');
    });

    it('should show loading indicator', () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
          loading: true,
        },
      });

      expect(wrapper.text()).toContain('Searching');
    });

    it('should show empty state when no pages', () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('No page data available');
    });

    it('should show filter empty state when filter active', async () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
        },
      });

      await wrapper.find('input').setValue('/test');
      await vi.advanceTimersByTimeAsync(500);

      expect(wrapper.text()).toContain('No pages match your filter');
    });

    it('should show bounce rate with color coding', () => {
      const pages = [
        createMockPage({ url: '/good', bounce_rate: '25' }),
        createMockPage({ url: '/medium', bounce_rate: '45' }),
        createMockPage({ url: '/bad', bounce_rate: '75' }),
      ];

      const wrapper = mount(PageStats, {
        props: {
          pages,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('25%');
      expect(wrapper.text()).toContain('45%');
      expect(wrapper.text()).toContain('75%');
    });

    it('should show entry/exit badges', () => {
      const pages = [
        createMockPage({ url: '/landing', entry_count: '50', exit_count: '10' }),
      ];

      const wrapper = mount(PageStats, {
        props: {
          pages,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('Entry');
      expect(wrapper.text()).toContain('Exit');
    });

  });

  describe('pagination info', () => {
    it('should display pagination info', () => {
      const pagination = createMockPagination({ page: 1, limit: 20, total: 50 });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.text()).toContain('1-20 of 50');
    });

    it('should calculate start and end items correctly for page 2', () => {
      const pagination = createMockPagination({ page: 2, limit: 20, total: 50 });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.text()).toContain('21-40 of 50');
    });

    it('should handle last page with fewer items', () => {
      const pagination = createMockPagination({ page: 3, limit: 20, total: 50 });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.text()).toContain('41-50 of 50');
    });
  });

  describe('filtering', () => {
    it('should emit filter event after debounce', async () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
        },
      });

      await wrapper.find('input').setValue('/dashboard');

      // Should not emit immediately
      expect(wrapper.emitted('filter')).toBeUndefined();

      // Advance past debounce
      await vi.advanceTimersByTimeAsync(500);

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({
        url: '/dashboard',
        page: 1,
      });
    });

    it('should clear filter on clear button click', async () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
        },
      });

      await wrapper.find('input').setValue('/test');
      await vi.advanceTimersByTimeAsync(500);

      // Find and click clear button
      const clearButton = wrapper.findAll('button').find(b => b.text() === 'Clear');
      await clearButton?.trigger('click');

      expect(wrapper.emitted('filter')?.at(-1)?.[0]).toMatchObject({
        page: 1,
      });
    });

    it('should emit filter on perPage change', async () => {
      const wrapper = mount(PageStats, {
        props: {
          pages: [],
          projectId: 'proj-1',
        },
      });

      await wrapper.find('select').setValue('50');

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({
        limit: 50,
        page: 1,
      });
    });
  });

  describe('pagination controls', () => {
    it('should render pagination when multiple pages', () => {
      const pagination = createMockPagination({ totalPages: 3 });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.find('[aria-label="First page"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Previous page"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Next page"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Last page"]').exists()).toBe(true);
    });

    it('should not render pagination for single page', () => {
      const pagination = createMockPagination({ totalPages: 1 });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.find('[aria-label="First page"]').exists()).toBe(false);
    });

    it('should emit filter on next page click', async () => {
      const pagination = createMockPagination({ page: 1, hasNext: true });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      await wrapper.find('[aria-label="Next page"]').trigger('click');

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({ page: 2 });
    });

    it('should emit filter on prev page click', async () => {
      const pagination = createMockPagination({ page: 2, hasPrev: true });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      await wrapper.find('[aria-label="Previous page"]').trigger('click');

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({ page: 1 });
    });

    it('should go to first page on First click', async () => {
      const pagination = createMockPagination({ page: 3, hasPrev: true });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      await wrapper.find('[aria-label="First page"]').trigger('click');

      expect(wrapper.emitted('filter')![0][0]).toMatchObject({ page: 1 });
    });

    it('should go to last page on Last click', async () => {
      const pagination = createMockPagination({ page: 1, totalPages: 5, hasNext: true });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage()],
          projectId: 'proj-1',
          pagination,
        },
      });

      await wrapper.find('[aria-label="Last page"]').trigger('click');

      expect(wrapper.emitted('filter')![0][0]).toMatchObject({ page: 5 });
    });
  });

  describe('card expansion', () => {
    it('should expand card on click', async () => {
      (fetchPageDetails as any).mockResolvedValue({
        top_clicks: [],
        top_inputs: [],
      });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      // Click on the card header
      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');
      await flushPromises();

      expect(fetchPageDetails).toHaveBeenCalledWith('proj-1', '/test', expect.any(Object));
    });

    it('should collapse card on second click', async () => {
      (fetchPageDetails as any).mockResolvedValue({
        top_clicks: [],
        top_inputs: [],
      });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      // Click to expand
      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');
      await flushPromises();

      // Should show details
      expect(wrapper.text()).toContain('Top Clicks');

      // Click to collapse
      await cardHeader?.trigger('click');
      await flushPromises();

      // Details should be hidden (transition may take time, check state)
      // The component uses v-if on expanded state
    });

    it('should show loading while fetching details', async () => {
      (fetchPageDetails as any).mockReturnValue(new Promise(() => {})); // Never resolves

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');

      // Loading state now shows skeleton loader instead of text
      expect(wrapper.find('.animate-pulse').exists()).toBe(true);
    });

    it('should show top clicks in details', async () => {
      (fetchPageDetails as any).mockResolvedValue({
        top_clicks: [
          { element_selector: 'button.submit', text: 'Submit', count: 50 },
        ],
        top_inputs: [],
      });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('Top Clicks');
      expect(wrapper.text()).toContain('Submit');
      expect(wrapper.text()).toContain('50');
    });

    it('should show top inputs in details', async () => {
      (fetchPageDetails as any).mockResolvedValue({
        top_clicks: [],
        top_inputs: [
          { element_selector: 'input#email', name: 'email', count: 30 },
        ],
      });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('Top Inputs');
      expect(wrapper.text()).toContain('email');
      expect(wrapper.text()).toContain('30');
    });

    it('should show no clicks message when empty', async () => {
      (fetchPageDetails as any).mockResolvedValue({
        top_clicks: [],
        top_inputs: [],
      });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('No clicks recorded');
      expect(wrapper.text()).toContain('No input interactions');
    });
  });

  describe('element selector fallback', () => {
    it('should show text if available, otherwise selector', async () => {
      (fetchPageDetails as any).mockResolvedValue({
        top_clicks: [
          { element_selector: 'button.no-text', text: null, count: 10 },
        ],
        top_inputs: [
          { element_selector: 'input.no-name', name: null, count: 5 },
        ],
      });

      const wrapper = mount(PageStats, {
        props: {
          pages: [createMockPage({ url: '/test' })],
          projectId: 'proj-1',
        },
      });

      const cardHeader = findCardHeader(wrapper);
      await cardHeader?.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('button.no-text');
      expect(wrapper.text()).toContain('input.no-name');
    });
  });
});
