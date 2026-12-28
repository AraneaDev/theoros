/* eslint-disable vue/one-component-per-file */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent } from 'vue';
import ErrorBoundary from '../ErrorBoundary.vue';

describe('ErrorBoundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('renders slot content when no error', () => {
    const wrapper = mount(ErrorBoundary, {
      slots: {
        default: '<div>Hello World</div>',
      },
    });
    expect(wrapper.text()).toContain('Hello World');
    expect(wrapper.text()).not.toContain('Something went wrong');
  });

  it('shows error UI when child component throws during render', async () => {
    const BadChild = defineComponent({
      setup() { throw new Error('Render boom'); },
      render() { return null; },
    });
    const Parent = defineComponent({
      components: { ErrorBoundary, BadChild },
      template: '<ErrorBoundary><BadChild /></ErrorBoundary>',
    });
    const wrapper = mount(Parent);
    await flushPromises();

    expect(wrapper.text()).toContain('Something went wrong');
    expect(wrapper.text()).toContain('Render boom');
  });

  it('shows "Try Again" button in error state', async () => {
    const BadChild = defineComponent({
      setup() { throw new Error('Oops'); },
      render() { return null; },
    });
    const Parent = defineComponent({
      components: { ErrorBoundary, BadChild },
      template: '<ErrorBoundary><BadChild /></ErrorBoundary>',
    });
    const wrapper = mount(Parent);
    await flushPromises();

    const retryBtn = wrapper.find('button');
    expect(retryBtn.exists()).toBe(true);
    expect(retryBtn.text()).toBe('Try Again');
  });

  it('resets error state on "Try Again" click', async () => {
    let shouldThrow = true;
    const MaybeThrows = defineComponent({
      render() {
        if (shouldThrow) throw new Error('Boom');
        return null;
      },
    });
    const Parent = defineComponent({
      components: { ErrorBoundary, MaybeThrows },
      template: '<ErrorBoundary><MaybeThrows /></ErrorBoundary>',
    });
    const wrapper = mount(Parent);
    await flushPromises();
    expect(wrapper.text()).toContain('Something went wrong');

    // Stop throwing, then retry
    shouldThrow = false;
    await wrapper.find('button').trigger('click');
    await flushPromises();

    // Error should be cleared — no error UI visible
    expect(wrapper.text()).not.toContain('Something went wrong');
  });

  it('shows default message when error has empty message', async () => {
    const BadChild = defineComponent({
      setup() { throw new Error(''); },
      render() { return null; },
    });
    const Parent = defineComponent({
      components: { ErrorBoundary, BadChild },
      template: '<ErrorBoundary><BadChild /></ErrorBoundary>',
    });
    const wrapper = mount(Parent);
    await flushPromises();

    expect(wrapper.text()).toContain('An unexpected error occurred');
  });
});
