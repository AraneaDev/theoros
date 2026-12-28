import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import ConfirmDialog from '../ConfirmDialog.vue';

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(ConfirmDialog, {
    props: {
      show: true,
      title: 'Delete Item',
      message: 'Are you sure?',
      ...props,
    },
    global: {
      stubs: { Teleport: true },
    },
  });
}

describe('ConfirmDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders title and message when shown', () => {
    const wrapper = mountDialog();
    expect(wrapper.text()).toContain('Delete Item');
    expect(wrapper.text()).toContain('Are you sure?');
  });

  it('does not render content when hidden', () => {
    const wrapper = mountDialog({ show: false });
    expect(wrapper.text()).not.toContain('Delete Item');
  });

  it('emits confirm on confirm button click', async () => {
    const wrapper = mountDialog();
    const confirmBtn = wrapper.findAll('button').find(b => b.text().includes('Confirm'));
    await confirmBtn!.trigger('click');
    expect(wrapper.emitted('confirm')).toBeTruthy();
  });

  it('emits cancel on cancel button click', async () => {
    const wrapper = mountDialog();
    const cancelBtn = wrapper.findAll('button').find(b => b.text().includes('Cancel'));
    await cancelBtn!.trigger('click');
    expect(wrapper.emitted('cancel')).toBeTruthy();
  });

  it('emits cancel on overlay click', async () => {
    const wrapper = mountDialog();
    const overlay = wrapper.find('.fixed.inset-0');
    await overlay.trigger('click');
    expect(wrapper.emitted('cancel')).toBeTruthy();
  });

  it('applies danger variant styling', () => {
    const wrapper = mountDialog({ variant: 'danger' });
    const confirmBtn = wrapper.findAll('button').find(b => b.text().includes('Confirm'));
    expect(confirmBtn!.classes().join(' ')).toContain('bg-danger-button');
  });

  it('uses custom labels', () => {
    const wrapper = mountDialog({
      confirmLabel: 'Yes, delete',
      cancelLabel: 'No, keep',
    });
    expect(wrapper.text()).toContain('Yes, delete');
    expect(wrapper.text()).toContain('No, keep');
  });
});
