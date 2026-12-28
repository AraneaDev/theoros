import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import FunnelsTab from '../tabs/FunnelsTab.vue';

vi.mock('../../api', () => ({
  fetchFunnels: vi.fn(),
  createFunnel: vi.fn(),
  deleteFunnel: vi.fn(),
  analyzeFunnel: vi.fn(),
  fetchFunnelResults: vi.fn(),
}));

vi.mock('../FunnelBuilder.vue', () => ({
  default: {
    template: '<div class="mock-funnel-builder"><slot /><button class="analyze-btn" @click="$emit(\'analyze\')">Analyze</button><button class="save-btn" @click="$emit(\'save\')">Save</button></div>',
    props: ['steps', 'timeWindow'],
    emits: ['update:steps', 'update:timeWindow', 'analyze', 'save'],
  }
}));

vi.mock('../FunnelVisualization.vue', () => ({
  default: {
    template: '<div class="mock-funnel-viz">FunnelVisualization</div>',
    props: ['result', 'loading'],
  }
}));

vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({ dateRangeParams: ref({}) })
}));

vi.mock('../../composables/useFilters', () => ({
  useFilters: () => ({ filterParams: ref({}) })
}));

import { fetchFunnels, deleteFunnel, analyzeFunnel } from '../../api';

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-123',
  created_at: '2026-01-01T00:00:00Z',
};

const mockSavedFunnels = [
  {
    id: 'funnel-1',
    project_id: 'proj-1',
    name: 'Signup Flow',
    steps: [
      { type: 'pageview' as const, match: '/pricing' },
      { type: 'click' as const, match: 'Sign Up' },
      { type: 'pageview' as const, match: '/signup' },
    ],
    time_window_seconds: 1800,
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'funnel-2',
    project_id: 'proj-1',
    name: 'Purchase Flow',
    steps: [
      { type: 'pageview' as const, match: '/product' },
      { type: 'custom' as const, match: 'add_to_cart' },
    ],
    time_window_seconds: 3600,
    created_at: '2026-01-02T00:00:00Z',
  },
];

describe('FunnelsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fetchFunnels as ReturnType<typeof vi.fn>).mockResolvedValue(mockSavedFunnels);
    (analyzeFunnel as ReturnType<typeof vi.fn>).mockResolvedValue({
      totalSessions: 100,
      steps: [
        { name: '/pricing', count: 100, rate: 100, dropoff: 0 },
        { name: 'Sign Up', count: 60, rate: 60, dropoff: 40 },
      ],
      overallConversion: 60,
      medianTimeToConvert: 120,
      timeBetweenSteps: [null, 45],
    });
  });

  afterEach(() => {
    // Clean up teleported elements
    const teleported = document.body.querySelectorAll('.fixed');
    teleported.forEach(el => el.remove());
  });

  it('loads and displays saved funnels', async () => {
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(fetchFunnels).toHaveBeenCalledWith('proj-1');
    expect(wrapper.text()).toContain('Signup Flow');
    expect(wrapper.text()).toContain('Purchase Flow');
    expect(wrapper.text()).toContain('3 steps');
    expect(wrapper.text()).toContain('2 steps');
  });

  it('shows skeleton loader while fetching funnels', () => {
    (fetchFunnels as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    expect(wrapper.find('.animate-pulse').exists()).toBe(true);
  });

  it('shows empty state when no saved funnels', async () => {
    (fetchFunnels as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('No saved funnels yet');
  });

  it('shows analyze validation error when steps are empty', async () => {
    // Return no saved funnels so auto-select doesn't populate steps
    (fetchFunnels as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // Click Analyze button (steps are empty by default)
    const analyzeBtn = wrapper.find('.analyze-btn');
    await analyzeBtn.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('At least 2 steps with values are required');
  });

  it('opens save dialog when save is clicked', async () => {
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const saveBtn = wrapper.find('.save-btn');
    await saveBtn.trigger('click');
    await flushPromises();

    // Dialog should be teleported to body
    const dialogText = document.body.textContent || '';
    expect(dialogText).toContain('Save Funnel');
  });

  it('disables save button when funnel name is empty', async () => {
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    const saveBtn = wrapper.find('.save-btn');
    await saveBtn.trigger('click');
    await flushPromises();

    // Find the Save button in the dialog
    const buttons = document.body.querySelectorAll('button');
    let saveDialogBtn: HTMLButtonElement | null = null;
    for (const btn of buttons) {
      if ((btn.textContent || '').trim() === 'Save') {
        saveDialogBtn = btn as HTMLButtonElement;
        break;
      }
    }
    expect(saveDialogBtn).toBeTruthy();
    expect(saveDialogBtn?.disabled).toBe(true);
  });

  it('shows delete confirmation before deleting a funnel', async () => {
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // Click the delete button on the first funnel
    const deleteButtons = wrapper.findAll('button[aria-label="Delete funnel"]');
    expect(deleteButtons.length).toBeGreaterThan(0);
    await deleteButtons[0]!.trigger('click');
    await flushPromises();

    // Confirmation dialog should appear
    const dialogText = document.body.textContent || '';
    expect(dialogText).toContain('Delete Funnel');
    expect(dialogText).toContain('Are you sure');
  });

  it('deletes funnel after confirming', async () => {
    (deleteFunnel as ReturnType<typeof vi.fn>).mockResolvedValue();

    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // Click delete on first funnel
    const deleteButtons = wrapper.findAll('button[aria-label="Delete funnel"]');
    await deleteButtons[0]!.trigger('click');
    await flushPromises();

    // Click Delete in dialog
    const buttons = document.body.querySelectorAll('button');
    for (const btn of buttons) {
      if ((btn.textContent || '').trim() === 'Delete') {
        btn.click();
        break;
      }
    }
    await flushPromises();

    expect(deleteFunnel).toHaveBeenCalledWith('proj-1', 'funnel-1');
  });

  it('shows error feedback when delete fails', async () => {
    (deleteFunnel as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Delete failed'));

    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // Click delete on first funnel
    const deleteButtons = wrapper.findAll('button[aria-label="Delete funnel"]');
    await deleteButtons[0]!.trigger('click');
    await flushPromises();

    // Confirm deletion
    const buttons = document.body.querySelectorAll('button');
    for (const btn of buttons) {
      if ((btn.textContent || '').trim() === 'Delete') {
        btn.click();
        break;
      }
    }
    await flushPromises();

    expect(wrapper.text()).toContain('Delete failed');
  });

  it('cancels delete when Cancel is clicked in dialog', async () => {
    const wrapper = mount(FunnelsTab, {
      props: { project: mockProject },
    });
    await flushPromises();

    // Click delete on first funnel
    const deleteButtons = wrapper.findAll('button[aria-label="Delete funnel"]');
    await deleteButtons[0]!.trigger('click');
    await flushPromises();

    // Click Cancel in dialog
    const buttons = document.body.querySelectorAll('button');
    for (const btn of buttons) {
      if ((btn.textContent || '').trim() === 'Cancel') {
        btn.click();
        break;
      }
    }
    await flushPromises();

    expect(deleteFunnel).not.toHaveBeenCalled();
  });
});
