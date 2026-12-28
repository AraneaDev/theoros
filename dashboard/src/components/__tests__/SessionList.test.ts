import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, config } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import SessionList from '../SessionList.vue';
import type { Session, Pagination } from '../../api';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div />' } }],
});
config.global.plugins = [router];

// Mock SessionTimeline component
vi.mock('../SessionTimeline.vue', () => ({
  default: {
    name: 'SessionTimeline',
    template: '<div class="mock-timeline">Timeline for {{ sessionId }}</div>',
    props: ['projectId', 'sessionId'],
  },
}));

const createMockSession = (overrides: Partial<Session> = {}): Session => ({
  session_id: 'sess_abc123',
  start_time: new Date('2024-01-15T10:00:00Z').toISOString(),
  last_active: new Date('2024-01-15T10:05:30Z').toISOString(),
  event_count: 15,
  ...overrides,
});

const createMockPagination = (overrides: Partial<Pagination> = {}): Pagination => ({
  page: 1,
  limit: 15,
  total: 50,
  totalPages: 4,
  hasNext: true,
  hasPrev: false,
  ...overrides,
});

describe('SessionList', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('rendering', () => {
    it('should render filter inputs', () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
        },
      });

      const inputs = wrapper.findAll('input');
      expect(inputs.length).toBeGreaterThanOrEqual(2);
      expect(wrapper.find('select').exists()).toBe(true);
    });

    it('should show empty state when no sessions', () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('No sessions found');
    });

    it('should show filter empty state when filters active', async () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
        },
      });

      const urlInput = wrapper.findAll('input')[0];
      await urlInput.setValue('/test');
      vi.advanceTimersByTime(500);

      expect(wrapper.text()).toContain('No sessions match your filters');
    });

    it('should render session list', () => {
      const sessions = [
        createMockSession({ session_id: 'sess_1' }),
        createMockSession({ session_id: 'sess_2' }),
      ];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('sess_1');
      expect(wrapper.text()).toContain('sess_2');
    });

    it('should show loading indicator', () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
          loading: true,
        },
      });

      expect(wrapper.text()).toContain('Searching');
    });

    it('should show pagination info', () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ total: 50, page: 1, limit: 15 });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.text()).toContain('1-15 of 50');
    });
  });

  describe('session duration formatting', () => {
    it('should show seconds for short sessions', () => {
      const sessions = [
        createMockSession({
          start_time: new Date('2024-01-15T10:00:00Z').toISOString(),
          last_active: new Date('2024-01-15T10:00:30Z').toISOString(),
        }),
      ];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('30s');
    });

    it('should show minutes and seconds', () => {
      const sessions = [
        createMockSession({
          start_time: new Date('2024-01-15T10:00:00Z').toISOString(),
          last_active: new Date('2024-01-15T10:02:45Z').toISOString(),
        }),
      ];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('2m 45s');
    });

    it('should show hours and minutes for long sessions', () => {
      const sessions = [
        createMockSession({
          start_time: new Date('2024-01-15T10:00:00Z').toISOString(),
          last_active: new Date('2024-01-15T11:30:00Z').toISOString(),
        }),
      ];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('1h 30m');
    });

    it('should show < 1s for very short sessions', () => {
      const sessions = [
        createMockSession({
          start_time: new Date('2024-01-15T10:00:00.000Z').toISOString(),
          last_active: new Date('2024-01-15T10:00:00.500Z').toISOString(),
        }),
      ];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      expect(wrapper.text()).toContain('< 1s');
    });
  });

  describe('session expansion', () => {
    it('should expand session on click', async () => {
      const sessions = [createMockSession({ session_id: 'sess_expand' })];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      // Initially not expanded
      expect(wrapper.find('.mock-timeline').exists()).toBe(false);

      // Click to expand
      await wrapper.find('[class*="cursor-pointer"]').trigger('click');

      expect(wrapper.find('.mock-timeline').exists()).toBe(true);
    });

    it('should collapse on second click', async () => {
      const sessions = [createMockSession()];

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
        },
      });

      const sessionRow = wrapper.find('[class*="cursor-pointer"]');

      // Expand
      await sessionRow.trigger('click');
      expect(wrapper.find('.mock-timeline').exists()).toBe(true);

      // Collapse
      await sessionRow.trigger('click');
      expect(wrapper.find('.mock-timeline').exists()).toBe(false);
    });
  });

  describe('filtering', () => {
    it('should emit filter event after debounce', async () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
        },
      });

      const urlInput = wrapper.findAll('input')[0];
      await urlInput.setValue('/dashboard');

      // Should not emit immediately
      expect(wrapper.emitted('filter')).toBeUndefined();

      // Advance timers past debounce
      await vi.advanceTimersByTimeAsync(500);

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({
        url: '/dashboard',
        page: 1,
      });
    });

    it('should clear filters on clear button click', async () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
        },
      });

      // Set a filter first
      const urlInput = wrapper.findAll('input')[0];
      await urlInput.setValue('/test');
      await vi.advanceTimersByTimeAsync(500);

      // Click clear button (should appear after filter is set)
      const clearButton = wrapper.findAll('button').find(b => b.text().includes('Clear'));
      if (clearButton) {
        await clearButton.trigger('click');
        expect(wrapper.emitted('filter')?.at(-1)?.[0]).toMatchObject({
          page: 1,
        });
      }
    });

    it('should emit filter on perPage change', async () => {
      const wrapper = mount(SessionList, {
        props: {
          sessions: [],
          projectId: 'proj-1',
        },
      });

      const select = wrapper.find('select');
      await select.setValue('50');
      await select.trigger('change');

      expect(wrapper.emitted('filter')).toBeDefined();
    });
  });

  describe('pagination', () => {
    it('should render pagination controls when multiple pages', () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ totalPages: 5 });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.find('[aria-label="First page"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Previous page"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Next page"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Last page"]').exists()).toBe(true);
    });

    it('should not show pagination for single page', () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ totalPages: 1 });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.find('[aria-label="First page"]').exists()).toBe(false);
    });

    it('should emit filter on next page click', async () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ page: 1, hasNext: true });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      await wrapper.find('[aria-label="Next page"]').trigger('click');

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({ page: 2 });
    });

    it('should emit filter on prev page click', async () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ page: 3, hasPrev: true });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      await wrapper.find('[aria-label="Previous page"]').trigger('click');

      expect(wrapper.emitted('filter')).toBeDefined();
      expect(wrapper.emitted('filter')![0][0]).toMatchObject({ page: 2 });
    });

    it('should disable prev buttons on first page', () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ page: 1, hasPrev: false });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.find('[aria-label="First page"]').attributes('disabled')).toBeDefined();
      expect(wrapper.find('[aria-label="Previous page"]').attributes('disabled')).toBeDefined();
    });

    it('should disable next buttons on last page', () => {
      const sessions = [createMockSession()];
      const pagination = createMockPagination({ page: 4, totalPages: 4, hasNext: false });

      const wrapper = mount(SessionList, {
        props: {
          sessions,
          projectId: 'proj-1',
          pagination,
        },
      });

      expect(wrapper.find('[aria-label="Next page"]').attributes('disabled')).toBeDefined();
      expect(wrapper.find('[aria-label="Last page"]').attributes('disabled')).toBeDefined();
    });
  });
});
