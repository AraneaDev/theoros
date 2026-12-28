import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import FunnelBuilder from '../FunnelBuilder.vue';
import type { FunnelStep } from '../../api';

const defaultSteps: FunnelStep[] = [
  { type: 'pageview', match: '' },
  { type: 'pageview', match: '' },
];

function mountBuilder(steps: FunnelStep[] = defaultSteps, timeWindow = 1800) {
  return mount(FunnelBuilder, {
    props: { steps, timeWindow },
  });
}

describe('FunnelBuilder', () => {
  it('renders 2 initial steps', () => {
    const wrapper = mountBuilder();
    // Each step has a number badge
    const badges = wrapper.findAll('.rounded-full.bg-primary');
    expect(badges.length).toBe(2);
    expect(badges[0]!.text()).toBe('1');
    expect(badges[1]!.text()).toBe('2');
  });

  it('emits add step when + Add Step is clicked', async () => {
    const wrapper = mountBuilder();
    const addBtn = wrapper.findAll('button').find(b => b.text().includes('Add Step'));
    expect(addBtn).toBeTruthy();
    await addBtn!.trigger('click');

    const emitted = wrapper.emitted('update:steps');
    expect(emitted).toBeTruthy();
    expect(emitted![0]![0]).toHaveLength(3);
  });

  it('disables add step button when at 10 steps', () => {
    const tenSteps: FunnelStep[] = Array.from({ length: 10 }, () => ({ type: 'pageview' as const, match: '' }));
    const wrapper = mountBuilder(tenSteps);
    const addBtn = wrapper.findAll('button').find(b => b.text().includes('Add Step'));
    expect(addBtn?.attributes('disabled')).toBeDefined();
  });

  it('emits remove step when remove button is clicked', async () => {
    const threeSteps: FunnelStep[] = [
      { type: 'pageview', match: '/a' },
      { type: 'click', match: 'btn' },
      { type: 'pageview', match: '/b' },
    ];
    const wrapper = mountBuilder(threeSteps);

    // There should be remove buttons (SVG buttons)
    const removeButtons = wrapper.findAll('button[aria-label="Remove step"]');
    expect(removeButtons.length).toBe(3);

    await removeButtons[1]!.trigger('click');

    const emitted = wrapper.emitted('update:steps');
    expect(emitted).toBeTruthy();
    const newSteps = emitted![0]![0] as FunnelStep[];
    expect(newSteps).toHaveLength(2);
    expect(newSteps[0]!.match).toBe('/a');
    expect(newSteps[1]!.match).toBe('/b');
  });

  it('does not show remove buttons when only 2 steps', () => {
    const wrapper = mountBuilder();
    const removeButtons = wrapper.findAll('button[aria-label="Remove step"]');
    expect(removeButtons.length).toBe(0);
  });

  it('renders type dropdown with all options', () => {
    const wrapper = mountBuilder();
    const selects = wrapper.findAll('select');
    // 2 step selects + 1 time window select = 3
    expect(selects.length).toBe(3);

    const options = selects[0]!.findAll('option');
    expect(options.length).toBe(4);
    expect(options.map(o => o.text())).toEqual(['Page visit', 'Click', 'Custom event', 'Form submit']);
  });

  it('emits type change when dropdown is changed', async () => {
    const wrapper = mountBuilder();
    const selects = wrapper.findAll('select');
    await selects[0]!.setValue('click');

    const emitted = wrapper.emitted('update:steps');
    expect(emitted).toBeTruthy();
    const newSteps = emitted![0]![0] as FunnelStep[];
    expect(newSteps[0]!.type).toBe('click');
  });

  it('emits match value change when input is modified', async () => {
    const wrapper = mountBuilder();
    const inputs = wrapper.findAll('input');
    await inputs[0]!.setValue('/pricing');

    const emitted = wrapper.emitted('update:steps');
    expect(emitted).toBeTruthy();
    const newSteps = emitted![0]![0] as FunnelStep[];
    expect(newSteps[0]!.match).toBe('/pricing');
  });

  it('emits analyze event when Analyze button is clicked', async () => {
    const wrapper = mountBuilder();
    const analyzeBtn = wrapper.findAll('button').find(b => b.text() === 'Analyze');
    await analyzeBtn!.trigger('click');
    expect(wrapper.emitted('analyze')).toBeTruthy();
  });

  it('emits save event when Save button is clicked', async () => {
    const wrapper = mountBuilder();
    const saveBtn = wrapper.findAll('button').find(b => b.text() === 'Save');
    await saveBtn!.trigger('click');
    expect(wrapper.emitted('save')).toBeTruthy();
  });

  it('emits time window change', async () => {
    const wrapper = mountBuilder();
    const selects = wrapper.findAll('select');
    const timeSelect = selects.at(-1)!;
    await timeSelect.setValue('3600');

    expect(wrapper.emitted('update:timeWindow')).toBeTruthy();
    expect(wrapper.emitted('update:timeWindow')![0]![0]).toBe(3600);
  });
});
