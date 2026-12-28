import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref, computed } from 'vue';
import DateRangePicker from '../DateRangePicker.vue';

// Mock the composable with real refs so template auto-unwrapping works
const mockSetPreset = vi.fn();
const mockSetCustomRange = vi.fn();
const mockActivePreset = ref('30d');
const mockDateRangeLabel = computed(() => 'Last 30 days');

vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({
    activePreset: mockActivePreset,
    dateRangeLabel: mockDateRangeLabel,
    setPreset: mockSetPreset,
    setCustomRange: mockSetCustomRange,
  }),
}));

function mountPicker() {
  return mount(DateRangePicker, {
    global: {
      stubs: { Teleport: true },
    },
  });
}

describe('DateRangePicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockActivePreset.value = '30d';
  });

  it('renders the date range label', () => {
    const wrapper = mountPicker();
    expect(wrapper.text()).toContain('Last 30 days');
  });

  it('opens dropdown on click', async () => {
    const wrapper = mountPicker();
    await wrapper.find('button').trigger('click');
    await flushPromises();
    // Should show preset buttons
    expect(wrapper.text()).toContain('24h');
    expect(wrapper.text()).toContain('7d');
    expect(wrapper.text()).toContain('30d');
    expect(wrapper.text()).toContain('Custom range');
  });

  it('closes dropdown on second click', async () => {
    const wrapper = mountPicker();
    const btn = wrapper.find('button');
    await btn.trigger('click');
    expect(wrapper.text()).toContain('Custom range');
    await btn.trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('Custom range');
  });

  it('highlights the active preset', async () => {
    mockActivePreset.value = '7d';
    const wrapper = mountPicker();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    const presetButtons = wrapper.findAll('button').filter(b => b.text().trim() === '7d');
    // The dropdown preset button should have the active class (check full class string)
    const activeBtn = presetButtons.find(b => b.attributes('class')?.includes('bg-primary'));
    expect(activeBtn).toBeTruthy();
  });

  it('calls setPreset and emits change on preset click', async () => {
    const wrapper = mountPicker();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    const btn14d = wrapper.findAll('button').find(b => b.text().trim() === '14d');
    await btn14d!.trigger('click');
    await flushPromises();

    expect(mockSetPreset).toHaveBeenCalledWith('14d');
    expect(wrapper.emitted('change')).toBeTruthy();
  });

  it('shows error when custom range has missing dates', async () => {
    const wrapper = mountPicker();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    // Click Apply without filling dates
    const applyBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Apply');
    await applyBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Both dates required');
    expect(mockSetCustomRange).not.toHaveBeenCalled();
  });

  it('shows error when start date is after end date', async () => {
    const wrapper = mountPicker();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    const startInput = wrapper.find('#daterange-start');
    const endInput = wrapper.find('#daterange-end');
    await startInput.setValue('2026-03-15');
    await endInput.setValue('2026-03-01');

    const applyBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Apply');
    await applyBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Start must be before end');
    expect(mockSetCustomRange).not.toHaveBeenCalled();
  });

  it('calls setCustomRange and emits change on valid custom range', async () => {
    const wrapper = mountPicker();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    const startInput = wrapper.find('#daterange-start');
    const endInput = wrapper.find('#daterange-end');
    await startInput.setValue('2026-01-01');
    await endInput.setValue('2026-01-31');

    const applyBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Apply');
    await applyBtn!.trigger('click');
    await flushPromises();

    expect(mockSetCustomRange).toHaveBeenCalledWith('2026-01-01', '2026-01-31');
    expect(wrapper.emitted('change')).toBeTruthy();
  });
});
