import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import EngagementTab from '../tabs/EngagementTab.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('../../api', () => ({
  fetchEngagement: vi.fn(),
  fetchClickPatterns: vi.fn(),
  fetchFormAbandonment: vi.fn(),
  fetchFormFieldAnalysis: vi.fn(),
  parseCount: (v: string | number | undefined | null) => {
    if (v === undefined || v === null) return 0;
    return typeof v === 'number' ? v : Number.parseInt(v, 10) || 0;
  },
}));

vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({ dateRangeParams: ref({}) })
}));

vi.mock('../../utils/formatters', () => ({
  formatUrl: (url: string) => {
    if (!url) return '/';
    try {
      const u = new URL(url);
      return u.pathname || '/';
    } catch {
      return url.replace(/https?:\/\/[^/]+/, '') || '/';
    }
  },
  formatReferrer: (referrer: string) => {
    if (!referrer) return 'Direct';
    try {
      const url = new URL(referrer);
      return url.hostname.replace(/^www\./, '');
    } catch {
      return referrer.slice(0, 30);
    }
  },
}));

import { fetchEngagement, fetchClickPatterns, fetchFormAbandonment } from '../../api';

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z',
};

const mockEngagementData = {
  scroll: {
    byPage: [
      { url: 'http://test.com/', avg_depth: '72', samples: '100' },
      { url: 'http://test.com/about', avg_depth: '85', samples: '50' },
    ],
    distribution: [
      { depth_range: '0-25%', count: '20' },
      { depth_range: '25-50%', count: '30' },
      { depth_range: '50-75%', count: '40' },
      { depth_range: '75-100%', count: '45' },
    ],
    avgDepth: 68,
  },
  forms: {
    stats: [{ form_name: 'signup', action: 'submit', count: '30' }],
    completion: [
      { form_name: 'signup', starts: '50', submits: '30', completion_rate: '60' },
      { form_name: 'contact', starts: '20', submits: '5', completion_rate: '25' },
    ],
    timing: [{ form_name: 'signup', avg_seconds: '25' }],
  },
  traffic: {
    referrers: [{ referrer: 'https://google.com', count: '85' }],
    sources: [
      { source_type: 'Search', count: '120' },
      { source_type: 'Direct', count: '80' },
    ],
  },
};

const mockClickPatterns = {
  rageClicks: [
    { element_selector: 'button.submit', url: 'http://test.com/form', rage_click_count: '12', affected_sessions: '5' },
  ],
  deadClicks: [
    { element_selector: 'div.banner', url: 'http://test.com/', click_count: '8' },
  ],
  quickClicks: [
    { url: '/dashboard', affected_sessions: '3', total_quick_clicks: '10' },
  ],
};

const mockFormAbandonment = {
  fields: [
    { field_name: 'email', field_type: 'email', abandonment_count: '15' },
    { field_name: 'phone', field_type: 'tel', abandonment_count: '10' },
  ],
};

describe('EngagementTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fetchEngagement as ReturnType<typeof vi.fn>).mockResolvedValue(mockEngagementData);
    (fetchClickPatterns as ReturnType<typeof vi.fn>).mockResolvedValue(mockClickPatterns);
    (fetchFormAbandonment as ReturnType<typeof vi.fn>).mockResolvedValue(mockFormAbandonment);
  });

  it('shows skeleton loader while fetching data', () => {
    (fetchEngagement as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    (fetchClickPatterns as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    (fetchFormAbandonment as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    expect(wrapper.find('.animate-pulse').exists()).toBe(true);
  });

  it('shows error state on fetch failure', async () => {
    (fetchEngagement as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Something went wrong');
    expect(wrapper.text()).toContain('Network error');
    expect(wrapper.text()).toContain('Try Again');
  });

  it('retries loading on Try Again click', async () => {
    (fetchEngagement as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce(mockEngagementData);

    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Something went wrong');

    const retryBtn = wrapper.findAll('button').find(b => b.text().includes('Try Again'));
    await retryBtn?.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Avg Scroll Depth');
  });

  it('displays 6 summary cards with correct values', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Avg Scroll Depth');
    expect(wrapper.text()).toContain('68%');
    expect(wrapper.text()).toContain('Form Starts');
    expect(wrapper.text()).toContain('70'); // 50 + 20
    expect(wrapper.text()).toContain('Form Submits');
    expect(wrapper.text()).toContain('35'); // 30 + 5
    expect(wrapper.text()).toContain('Rage Clicks');
    expect(wrapper.text()).toContain('12');
    expect(wrapper.text()).toContain('Dead Clicks');
    expect(wrapper.text()).toContain('8');
    expect(wrapper.text()).toContain('Top Abandoned Field');
    expect(wrapper.text()).toContain('email');

    // Should have 7 summary cards (including Quick Clicks)
    const summaryGrid = wrapper.find('.grid.grid-cols-2.sm\\:grid-cols-4.xl\\:grid-cols-7');
    expect(summaryGrid.exists()).toBe(true);
    const cards = summaryGrid.findAll('.bg-surface-card');
    expect(cards.length).toBe(7);
  });

  it('displays scroll depth by page', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Scroll Depth by Page');
    expect(wrapper.text()).toContain('72%');
    expect(wrapper.text()).toContain('85%');
  });

  it('displays form completion funnel', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Form Completion Funnel');
    expect(wrapper.text()).toContain('signup');
    expect(wrapper.text()).toContain('60%');
    expect(wrapper.text()).toContain('50 starts');
    expect(wrapper.text()).toContain('30 submits');
  });

  it('displays form timing analytics', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Form Timing Analytics');
    expect(wrapper.text()).toContain('25s');
    expect(wrapper.text()).toContain('avg completion time');
  });

  it('does not display traffic sources section (moved to Attribution)', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // Traffic Sources and Top Referrers sections should NOT be present
    const headings = wrapper.findAll('h3');
    const headingTexts = headings.map(h => h.text());
    expect(headingTexts).not.toContain('Traffic Sources');
    expect(headingTexts).not.toContain('Top Referrers');
  });

  it('displays click patterns section with rage clicks table', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Click Patterns');
    expect(wrapper.text()).toContain('Rage Clicks');
    expect(wrapper.text()).toContain('button.submit');
    expect(wrapper.text()).toContain('12');
    expect(wrapper.text()).toContain('5'); // affected sessions
  });

  it('displays click patterns section with dead clicks table', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Dead Clicks');
    expect(wrapper.text()).toContain('div.banner');
    expect(wrapper.text()).toContain('8');
  });

  it('displays form abandonment section', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Form Abandonment');
    expect(wrapper.text()).toContain('email');
    expect(wrapper.text()).toContain('15');
    expect(wrapper.text()).toContain('phone');
    expect(wrapper.text()).toContain('10');
  });

  it('displays scroll depth distribution', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Scroll Depth Distribution');
    expect(wrapper.text()).toContain('0-25%');
    expect(wrapper.text()).toContain('75-100%');
  });

  it('shows empty state when no engagement data', async () => {
    (fetchEngagement as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('No engagement data yet');
  });

  it('applies correct color class for high scroll depth', async () => {
    (fetchEngagement as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...mockEngagementData,
      scroll: { ...mockEngagementData.scroll, avgDepth: 80 },
    });
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const scrollCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Avg Scroll Depth'));
    expect(scrollCard?.html()).toContain('text-success-text');
  });

  it('displays rage clicks card with red color when count > 0', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const rageCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Rage Clicks'));
    expect(rageCard?.html()).toContain('text-error-text');
  });

  it('displays dead clicks card with yellow color when count > 0', async () => {
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const deadCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Dead Clicks'));
    expect(deadCard?.html()).toContain('text-warning-text');
  });

  it('displays green color for rage/dead clicks when count is 0', async () => {
    (fetchClickPatterns as ReturnType<typeof vi.fn>).mockResolvedValue({
      rageClicks: [],
      deadClicks: [],
    });
    const wrapper = mount(EngagementTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const rageCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Rage Clicks'));
    expect(rageCard?.html()).toContain('text-success-text');
    const deadCard = wrapper.findAll('.bg-surface-card').find(el => el.text().includes('Dead Clicks'));
    expect(deadCard?.html()).toContain('text-success-text');
  });
});
