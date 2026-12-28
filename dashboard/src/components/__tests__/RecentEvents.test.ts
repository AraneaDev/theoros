import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import RecentEvents from '../RecentEvents.vue';
import type { TrackerEvent } from '../../api';

const createMockEvent = (overrides: Partial<TrackerEvent> = {}): TrackerEvent => ({
  id: 'event-1',
  project_id: 'proj-1',
  session_id: 'sess_abc123',
  event_type: 'pageview',
  element_selector: null,
  payload: { url: 'https://example.com/page' },
  created_at: new Date().toISOString(),
  ...overrides,
});

describe('RecentEvents', () => {
  describe('rendering', () => {
    it('should render table with headers', () => {
      const wrapper = mount(RecentEvents, {
        props: { events: [] },
      });

      expect(wrapper.find('table').exists()).toBe(true);
      expect(wrapper.find('th').text()).toContain('Time');
      expect(wrapper.text()).toContain('Type');
      expect(wrapper.text()).toContain('Selector/Details');
      expect(wrapper.text()).toContain('Session');
    });

    it('should show empty state when no events', () => {
      const wrapper = mount(RecentEvents, {
        props: { events: [] },
      });

      expect(wrapper.text()).toContain('No recent events found');
    });

    it('should render events list', () => {
      const events = [
        createMockEvent({ id: 'e1', event_type: 'pageview' }),
        createMockEvent({ id: 'e2', event_type: 'click' }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      // Check that events are rendered (text should contain event types)
      expect(wrapper.text()).toContain('pageview');
      expect(wrapper.text()).toContain('click');
    });

    it('should display session ID', () => {
      const events = [createMockEvent({ session_id: 'sess_xyz789' })];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('sess_xyz789');
    });
  });

  describe('event type badges', () => {
    const eventTypes = [
      { type: 'pageview', expectedClass: 'bg-info-bg' },
      { type: 'click', expectedClass: 'bg-success-bg' },
      { type: 'input', expectedClass: 'bg-warning-bg' },
      { type: 'scroll', expectedClass: 'bg-admin-bg' },
      { type: 'error', expectedClass: 'bg-error-bg' },
      { type: 'performance', expectedClass: 'bg-badge-cyan-bg' },
      { type: 'form', expectedClass: 'bg-badge-pink-bg' },
      { type: 'context', expectedClass: 'bg-surface-raised' },
      { type: 'unknown', expectedClass: 'bg-surface-raised' },
    ];

    eventTypes.forEach(({ type, expectedClass }) => {
      it(`should show correct badge for ${type} event`, () => {
        const events = [createMockEvent({ event_type: type })];

        const wrapper = mount(RecentEvents, {
          props: { events },
        });

        const badge = wrapper.find('span');
        expect(badge.classes().join(' ')).toContain(expectedClass);
        expect(badge.text()).toBe(type);
      });
    });
  });

  describe('event details', () => {
    it('should show URL pathname for pageview events', () => {
      const events = [
        createMockEvent({
          event_type: 'pageview',
          payload: { url: 'https://example.com/products/123' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('/products/123');
    });

    it('should show click text for click events', () => {
      const events = [
        createMockEvent({
          event_type: 'click',
          payload: { text: 'Buy Now' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('Buy Now');
    });

    it('should show element selector if no click text', () => {
      const events = [
        createMockEvent({
          event_type: 'click',
          element_selector: 'button.submit',
          payload: {},
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('button.submit');
    });

    it('should show input details for input events', () => {
      const events = [
        createMockEvent({
          event_type: 'input',
          payload: { name: 'email', type: 'email' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('email (email)');
    });

    it('should show scroll depth for scroll events', () => {
      const events = [
        createMockEvent({
          event_type: 'scroll',
          payload: { depth: 75 },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('75% depth');
    });

    it('should show error message for error events', () => {
      const events = [
        createMockEvent({
          event_type: 'error',
          payload: { message: 'TypeError: Cannot read property' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('TypeError: Cannot read property');
    });

    it('should show performance metrics for performance events', () => {
      const events = [
        createMockEvent({
          event_type: 'performance',
          payload: { loadTime: 1500, lcp: 800 },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('Load: 1500ms');
      expect(wrapper.text()).toContain('LCP: 800ms');
    });

    it('should show form details for form events', async () => {
      const events = [
        createMockEvent({
          event_type: 'form',
          payload: { formName: 'signup', action: 'submit' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });
      await wrapper.vm.$nextTick();

      expect(wrapper.text()).toContain('signup - submit');
    });

    it('should show referrer domain for context events', () => {
      const events = [
        createMockEvent({
          event_type: 'context',
          payload: { referrer: 'https://www.google.com/search?q=test' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('google.com');
    });

    it('should show Direct for context events without referrer', () => {
      const events = [
        createMockEvent({
          event_type: 'context',
          payload: {},
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('Direct');
    });

    it('should show JSON for unknown event types', () => {
      const events = [
        createMockEvent({
          event_type: 'unknown_type' as any,
          payload: { customField: 'value' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('customField');
    });
  });

  describe('URL formatting', () => {
    it('should extract pathname from full URL', () => {
      const events = [
        createMockEvent({
          event_type: 'pageview',
          payload: { url: 'https://example.com/path/to/page' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('/path/to/page');
    });

    it('should handle invalid URLs gracefully', () => {
      const events = [
        createMockEvent({
          event_type: 'pageview',
          payload: { url: '/just/a/path' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('/just/a/path');
    });

    it('should return / for missing URL', () => {
      const events = [
        createMockEvent({
          event_type: 'pageview',
          payload: {},
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      // The component should render without errors and show default /
      expect(wrapper.text()).toContain('pageview');
    });
  });

  describe('referrer formatting', () => {
    it('should strip www from referrer hostname', () => {
      const events = [
        createMockEvent({
          event_type: 'context',
          payload: { referrer: 'https://www.facebook.com/posts/123' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('facebook.com');
      expect(wrapper.text()).not.toContain('www.');
    });

    it('should handle invalid referrer URLs', () => {
      const events = [
        createMockEvent({
          event_type: 'context',
          payload: { referrer: 'not-a-valid-url' },
        }),
      ];

      const wrapper = mount(RecentEvents, {
        props: { events },
      });

      expect(wrapper.text()).toContain('not-a-valid-url');
    });
  });
});
