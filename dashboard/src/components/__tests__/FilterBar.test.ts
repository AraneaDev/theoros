import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import FilterBar from '../FilterBar.vue';

// Create a minimal router so the component can use useRoute/useRouter
function createTestRouter(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div>Home</div>' } },
    ],
  });
  // Push initial route with query params
  router.push({ path: '/', query });
  return router;
}

async function mountFilterBar(query: Record<string, string> = {}, props: Record<string, unknown> = {}) {
  const router = createTestRouter(query);
  await router.isReady();
  const wrapper = mount(FilterBar, {
    props: { showFilters: true, showDatePicker: false, ...props },
    global: { plugins: [router] },
  });
  await flushPromises();
  return { wrapper, router };
}

describe('FilterBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders filter buttons for all dimensions', async () => {
    const { wrapper } = await mountFilterBar();

    expect(wrapper.text()).toContain('Filters');
    expect(wrapper.text()).toContain('Device');
    expect(wrapper.text()).toContain('Source');
    expect(wrapper.text()).toContain('Referrer');
    expect(wrapper.text()).toContain('Entry Page');
    expect(wrapper.text()).toContain('Event Type');
  });

  it('does not show active filter tags initially', async () => {
    const { wrapper } = await mountFilterBar();

    expect(wrapper.text()).not.toContain('Clear all');
  });

  it('opens device dropdown on click', async () => {
    const { wrapper } = await mountFilterBar();

    const deviceBtn = wrapper.findAll('button').find(b => b.text().includes('Device'));
    expect(deviceBtn).toBeTruthy();
    await deviceBtn!.trigger('click');
    await flushPromises();

    // Should show device options
    expect(wrapper.text()).toContain('Desktop');
    expect(wrapper.text()).toContain('Tablet');
    expect(wrapper.text()).toContain('Mobile');
  });

  it('emits change event when a device filter is selected', async () => {
    const { wrapper } = await mountFilterBar();

    // Open device dropdown
    const deviceBtn = wrapper.findAll('button').find(b => b.text().includes('Device'));
    await deviceBtn!.trigger('click');
    await flushPromises();

    // Click "Desktop" option
    const desktopBtn = wrapper.findAll('button').find(
      b => b.text().trim() === 'Desktop' && b.classes().some(c => c.includes('w-full'))
    );
    expect(desktopBtn).toBeTruthy();
    await desktopBtn!.trigger('click');
    await flushPromises();

    const emitted = wrapper.emitted('change');
    expect(emitted).toBeTruthy();
    expect(emitted![0]![0]).toEqual(expect.objectContaining({ device: 'desktop' }));
  });

  it('shows active filter tag after selecting a device', async () => {
    const { wrapper } = await mountFilterBar();

    // Open device dropdown and select Desktop
    const deviceBtn = wrapper.findAll('button').find(b => b.text().includes('Device'));
    await deviceBtn!.trigger('click');
    await flushPromises();

    const desktopBtn = wrapper.findAll('button').find(
      b => b.text().trim() === 'Desktop' && b.classes().some(c => c.includes('w-full'))
    );
    await desktopBtn!.trigger('click');
    await flushPromises();

    // Should show the active filter tag
    expect(wrapper.text()).toContain('Device:');
    expect(wrapper.text()).toContain('Desktop');
    expect(wrapper.text()).toContain('Clear all');
  });

  it('opens source dropdown and selects a source filter', async () => {
    const { wrapper } = await mountFilterBar();

    const sourceBtn = wrapper.findAll('button').find(b => b.text().includes('Source'));
    await sourceBtn!.trigger('click');
    await flushPromises();

    // Should show source options
    expect(wrapper.text()).toContain('Direct');
    expect(wrapper.text()).toContain('Search');
    expect(wrapper.text()).toContain('Social');
    expect(wrapper.text()).toContain('Referral');
    expect(wrapper.text()).toContain('Campaign');

    // Select "Search"
    const searchBtn = wrapper.findAll('button').find(
      b => b.text().trim() === 'Search' && b.classes().some(c => c.includes('w-full'))
    );
    await searchBtn!.trigger('click');
    await flushPromises();

    const emitted = wrapper.emitted('change');
    expect(emitted).toBeTruthy();
    expect(emitted![0]![0]).toEqual(expect.objectContaining({ source: 'search' }));
  });

  it('removes a filter when the X button on a tag is clicked', async () => {
    const { wrapper } = await mountFilterBar({ device: 'desktop' });

    // Should show the active filter
    expect(wrapper.text()).toContain('Device:');
    expect(wrapper.text()).toContain('Desktop');

    // Click the remove button (aria-label="Remove Device filter")
    const removeBtn = wrapper.find('button[aria-label="Remove Device filter"]');
    expect(removeBtn.exists()).toBe(true);
    await removeBtn.trigger('click');
    await flushPromises();

    const emitted = wrapper.emitted('change');
    expect(emitted).toBeTruthy();
    // After removal, the filter should be empty
    const lastEmitted = emitted![emitted!.length - 1]![0] as Record<string, unknown>;
    expect(lastEmitted.device).toBeUndefined();
  });

  it('clears all filters when Clear all is clicked', async () => {
    const { wrapper } = await mountFilterBar({ device: 'mobile', source: 'search' });

    expect(wrapper.text()).toContain('Device:');
    expect(wrapper.text()).toContain('Source:');
    expect(wrapper.text()).toContain('Clear all');

    const clearBtn = wrapper.findAll('button').find(b => b.text().includes('Clear all'));
    expect(clearBtn).toBeTruthy();
    await clearBtn!.trigger('click');
    await flushPromises();

    const emitted = wrapper.emitted('change');
    expect(emitted).toBeTruthy();
    const lastEmitted = emitted![emitted!.length - 1]![0] as Record<string, unknown>;
    expect(lastEmitted).toEqual({});
  });

  it('initializes filters from route query params', async () => {
    const { wrapper } = await mountFilterBar({ device: 'tablet', referrer: 'google.com' });

    expect(wrapper.text()).toContain('Device:');
    expect(wrapper.text()).toContain('Tablet');
    expect(wrapper.text()).toContain('Referrer:');
    expect(wrapper.text()).toContain('google.com');
  });

  it('keeps filter buttons visible when a filter is active', async () => {
    const { wrapper } = await mountFilterBar({ device: 'desktop' });

    // All 5 filter dropdowns remain visible even when a filter is active
    // (active filters show their value on the button face)
    const dropdownContainers = wrapper.findAll('.filter-dropdown-container');
    expect(dropdownContainers.length).toBe(5);
  });
});
