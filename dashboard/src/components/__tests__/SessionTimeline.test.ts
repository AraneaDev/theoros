import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises, config } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import SessionTimeline from '../SessionTimeline.vue';
import type { TrackerEvent } from '../../api';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div />' } }],
});

// Stub the v-tooltip directive and provide router globally for all tests in this file
config.global.directives = { tooltip: {} };
config.global.plugins = [router];

// Mock the API
vi.mock('../../api', () => ({
  fetchSessionEvents: vi.fn(),
}));

import { fetchSessionEvents } from '../../api';

const createMockEvent = (overrides: Partial<TrackerEvent> = {}): TrackerEvent => ({
  id: 'event-1',
  project_id: 'proj-1',
  session_id: 'sess_123',
  event_type: 'pageview',
  element_selector: null,
  payload: { url: 'https://example.com/page' },
  created_at: new Date().toISOString(),
  ...overrides,
});

describe('SessionTimeline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('loading state', () => {
    it('should show loading message initially', () => {
      (fetchSessionEvents as any).mockReturnValue(new Promise(() => {})); // Never resolves

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      expect(wrapper.find('.animate-pulse').exists()).toBe(true);
    });

    it('should hide loading after events load', async () => {
      (fetchSessionEvents as any).mockResolvedValue([createMockEvent()]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      expect(wrapper.text()).not.toContain('Loading timeline...');
    });
  });

  describe('event display', () => {
    it('should display events from API', async () => {
      const events = [
        createMockEvent({ id: 'e1', event_type: 'pageview', payload: { url: 'https://example.com/home' } }),
        createMockEvent({ id: 'e2', event_type: 'click', payload: { text: 'Submit' } }),
      ];
      (fetchSessionEvents as any).mockResolvedValue(events);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('/home');
      expect(wrapper.text()).toContain('Submit');
    });

    it('should show event time', async () => {
      const event = createMockEvent({
        created_at: '2024-06-15T14:30:00Z',
      });
      (fetchSessionEvents as any).mockResolvedValue([event]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      // Time will be formatted based on locale
      expect(wrapper.find('.text-text-faint').exists()).toBe(true);
    });
  });

  describe('event colors', () => {
    it('should use blue for pageview events', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({ event_type: 'pageview' }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      const dot = wrapper.find('.rounded-full');
      expect(dot.classes()).toContain('bg-blue-500');
    });

    it('should use green for click events', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({ event_type: 'click' }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      const dot = wrapper.find('.rounded-full');
      expect(dot.classes()).toContain('bg-green-500');
    });

    it('should use yellow for input events', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({ event_type: 'input' }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      const dot = wrapper.find('.rounded-full');
      expect(dot.classes()).toContain('bg-yellow-500');
    });

    it('should use pink for custom event types', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({ event_type: 'custom' }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      const dot = wrapper.find('.rounded-full');
      expect(dot.classes()).toContain('bg-pink-500');
    });

    it('should use gray for unknown event types', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({ event_type: 'unknown_type' as any }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      const dot = wrapper.find('.rounded-full');
      expect(dot.classes()).toContain('bg-text-faint');
    });
  });

  describe('event details', () => {
    it('should show element selector if present', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({
          event_type: 'click',
          element_selector: 'button.submit-btn',
        }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('button.submit-btn');
    });

    it('should show URL for pageview events', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({
          event_type: 'pageview',
          element_selector: null,
          payload: { url: 'https://example.com/products' },
        }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('/products');
    });

    it('should show name for custom events', async () => {
      (fetchSessionEvents as any).mockResolvedValue([
        createMockEvent({
          event_type: 'custom',
          element_selector: null,
          payload: { name: 'signup_click', value: 123 },
        }),
      ]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('signup_click');
    });
  });

  describe('API calls', () => {
    it('should fetch events with correct projectId and sessionId', async () => {
      (fetchSessionEvents as any).mockResolvedValue([]);

      mount(SessionTimeline, {
        props: {
          projectId: 'my-project',
          sessionId: 'my-session',
        },
      });

      await flushPromises();

      expect(fetchSessionEvents).toHaveBeenCalledWith('my-project', 'my-session');
    });

    it('should handle empty events list', async () => {
      (fetchSessionEvents as any).mockResolvedValue([]);

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      // Should not show loading, should render empty timeline
      expect(wrapper.text()).not.toContain('Loading timeline...');
    });

    it('should display error message on API failure', async () => {
      (fetchSessionEvents as any).mockRejectedValue(new Error('Network Error!'));

      const wrapper = mount(SessionTimeline, {
        props: {
          projectId: 'proj-1',
          sessionId: 'sess_123',
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('Network Error!');
      expect(wrapper.find('svg').exists()).toBe(true); // check error icon is rendered
    });
  });
});
