import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import Toast from '../Toast.vue';

// For the Toast.vue component tests, we mock useToast
const mockToasts = ref<Array<{ id: number; message: string; type: string; duration?: number }>>([]);
const mockDismiss = vi.fn((id: number) => {
  const idx = mockToasts.value.findIndex(t => t.id === id);
  if (idx !== -1) mockToasts.value.splice(idx, 1);
});

vi.mock('../../composables/useToast', () => ({
  useToast: () => ({
    toasts: mockToasts,
    dismiss: mockDismiss,
  }),
}));


describe('Toast.vue component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockToasts.value = [];
  });

  function mountToast() {
    return mount(Toast, {
      global: {
        stubs: { Teleport: true },
      },
    });
  }

  it('renders nothing when no toasts', () => {
    const wrapper = mountToast();
    expect(wrapper.findAll('[role="status"]').length).toBe(0);
    expect(wrapper.findAll('[role="alert"]').length).toBe(0);
  });

  it('renders a success toast', async () => {
    mockToasts.value = [{ id: 1, message: 'Saved!', type: 'success' }];
    const wrapper = mountToast();
    await flushPromises();

    expect(wrapper.text()).toContain('Saved!');
    const toast = wrapper.find('[role="status"]');
    expect(toast.exists()).toBe(true);
    expect(toast.classes().join(' ')).toContain('bg-success-bg');
  });

  it('renders an error toast with alert role', async () => {
    mockToasts.value = [{ id: 1, message: 'Failed!', type: 'error' }];
    const wrapper = mountToast();
    await flushPromises();

    expect(wrapper.text()).toContain('Failed!');
    const toast = wrapper.find('[role="alert"]');
    expect(toast.exists()).toBe(true);
    expect(toast.classes().join(' ')).toContain('bg-error-bg');
  });

  it('renders warning and info toasts with correct classes', async () => {
    mockToasts.value = [
      { id: 1, message: 'Watch out', type: 'warning' },
      { id: 2, message: 'FYI', type: 'info' },
    ];
    const wrapper = mountToast();
    await flushPromises();

    expect(wrapper.text()).toContain('Watch out');
    expect(wrapper.text()).toContain('FYI');

    const statuses = wrapper.findAll('[role="status"]');
    const warningToast = statuses.find(el => el.text().includes('Watch out'));
    const infoToast = statuses.find(el => el.text().includes('FYI'));
    expect(warningToast!.classes().join(' ')).toContain('bg-warning-bg');
    expect(infoToast!.classes().join(' ')).toContain('bg-info-bg');
  });

  it('calls dismiss when X button is clicked', async () => {
    mockToasts.value = [{ id: 42, message: 'Dismiss me', type: 'info' }];
    const wrapper = mountToast();
    await flushPromises();

    const dismissBtn = wrapper.find('button[aria-label="Dismiss notification"]');
    await dismissBtn.trigger('click');

    expect(mockDismiss).toHaveBeenCalledWith(42);
  });

  it('renders multiple toasts', async () => {
    mockToasts.value = [
      { id: 1, message: 'First', type: 'success' },
      { id: 2, message: 'Second', type: 'error' },
      { id: 3, message: 'Third', type: 'info' },
    ];
    const wrapper = mountToast();
    await flushPromises();

    expect(wrapper.text()).toContain('First');
    expect(wrapper.text()).toContain('Second');
    expect(wrapper.text()).toContain('Third');
    expect(wrapper.findAll('button[aria-label="Dismiss notification"]').length).toBe(3);
  });

  it('displays correct icons for each type', async () => {
    mockToasts.value = [
      { id: 1, message: 'ok', type: 'success' },
      { id: 2, message: 'bad', type: 'error' },
    ];
    const wrapper = mountToast();
    await flushPromises();

    // The icons are unicode characters in span elements
    const spans = wrapper.findAll('span[aria-hidden="true"]');
    const texts = spans.map(s => s.text());
    expect(texts).toContain('✓');
    expect(texts).toContain('✕');
  });
});
