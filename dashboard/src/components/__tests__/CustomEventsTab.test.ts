import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import CustomEventsTab from '../tabs/CustomEventsTab.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('../../api', () => ({
  fetchCustomEvents: vi.fn(),
  fetchCustomEventTrend: vi.fn(),
  fetchEventDefinitions: vi.fn(),
  parseCount: (v: unknown) => {
    if (v === undefined || v === null) return 0;
    if (typeof v === 'number') return v;
    const parsed = Number.parseInt(String(v), 10);
    return Number.isNaN(parsed) ? 0 : parsed;
  },
}));

vi.mock('../TrendChart.vue', () => ({
  default: { template: '<div class="mock-trend-chart">TrendChart</div>' }
}));

vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({ dateRangeParams: ref({}) })
}));

vi.mock('../../utils/formatters', () => ({
  formatNumber: (val: string | number | undefined) => {
    if (val === undefined || val === null) return '0';
    const num = typeof val === 'string' ? Number.parseInt(val, 10) : val;
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  },
}));

import { fetchCustomEvents, fetchCustomEventTrend, fetchEventDefinitions } from '../../api';

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z',
};

const mockEventsData = {
  events: [
    { event_name: 'signup_click', count: '150' },
    { event_name: 'purchase', count: '45' },
    { event_name: 'add_to_cart', count: '80' },
  ],
  trend: [],
  attributes: {
    signup_click: [
      { key: 'plan', values: [{ value: 'pro', count: '100' }, { value: 'free', count: '50' }] }
    ],
  },
};

describe('CustomEventsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // CustomEventsTab uses <Teleport to="#tab-actions" defer>
    if (!document.querySelector('#tab-actions')) {
      const el = document.createElement('div');
      el.id = 'tab-actions';
      document.body.append(el);
    }
    (fetchCustomEvents as ReturnType<typeof vi.fn>).mockResolvedValue(mockEventsData);
    (fetchCustomEventTrend as ReturnType<typeof vi.fn>).mockResolvedValue([
      { bucket: '2026-01-15', count: '10' },
      { bucket: '2026-01-16', count: '20' },
    ]);
    (fetchEventDefinitions as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });

  it('shows loading state while data is being fetched', () => {
    (fetchCustomEvents as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    expect(wrapper.find('.animate-pulse').exists()).toBe(true);
  });

  it('displays event list after loading', async () => {
    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('signup_click');
    expect(wrapper.text()).toContain('purchase');
    expect(wrapper.text()).toContain('add_to_cart');
  });

  it('displays summary cards with correct values', async () => {
    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Total Custom Events');
    expect(wrapper.text()).toContain('275'); // 150 + 45 + 80
    expect(wrapper.text()).toContain('Unique Event Types');
    expect(wrapper.text()).toContain('3');
    expect(wrapper.text()).toContain('Most Frequent');
  });

  it('shows empty state when no events exist', async () => {
    (fetchCustomEvents as ReturnType<typeof vi.fn>).mockResolvedValue({
      events: [],
      trend: [],
      attributes: {},
    });

    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('No custom events tracked yet');
  });

  it('filters events based on search query', async () => {
    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const searchInput = wrapper.find('input[placeholder="Search events..."]');
    await searchInput.setValue('signup');
    await flushPromises();

    expect(wrapper.text()).toContain('signup_click');
    // Other events should not be in the visible list buttons
    const buttons = wrapper.findAll('button');
    const eventButtons = buttons.filter(b => b.text().includes('purchase'));
    expect(eventButtons.length).toBe(0);
  });

  it('selects an event and shows details', async () => {
    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // First event should be auto-selected
    expect(wrapper.text()).toContain('signup_click');
    expect(wrapper.text()).toContain('plan'); // attribute key
  });

  it('shows error state on fetch failure', async () => {
    (fetchCustomEvents as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));

    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Something went wrong');
    expect(wrapper.text()).toContain('Try Again');
  });

  it('retries loading when Try Again is clicked', async () => {
    (fetchCustomEvents as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(mockEventsData);

    const wrapper = mount(CustomEventsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Something went wrong');

    const retryButton = wrapper.findAll('button').find(b => b.text().includes('Try Again'));
    await retryButton?.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('signup_click');
  });
});
