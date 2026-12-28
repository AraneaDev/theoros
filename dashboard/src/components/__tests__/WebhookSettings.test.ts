import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import WebhookSettings from '../WebhookSettings.vue';

// Mock the API module
const fetchWebhooksMock = vi.fn();
const createWebhookMock = vi.fn();
const deleteWebhookMock = vi.fn();
const testWebhookMock = vi.fn();

vi.mock('../../api', () => ({
  fetchWebhooks: (...args: unknown[]) => fetchWebhooksMock(...args),
  createWebhook: (...args: unknown[]) => createWebhookMock(...args),
  deleteWebhook: (...args: unknown[]) => deleteWebhookMock(...args),
  testWebhook: (...args: unknown[]) => testWebhookMock(...args),
}));

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key',
  created_at: '2026-01-01T00:00:00Z',
};

const mockWebhooks = [
  {
    id: 'wh-1',
    project_id: 'proj-1',
    url: 'https://hooks.slack.com/services/T/B/xxx',
    events: ['uptime:silent', 'error:spike'],
    enabled: true,
    consecutive_failures: 0,
    last_failure_at: null,
    created_at: '2026-01-15T00:00:00Z',
  },
  {
    id: 'wh-2',
    project_id: 'proj-1',
    url: 'https://discord.com/api/webhooks/123/abc',
    events: ['goal:completed'],
    enabled: true,
    consecutive_failures: 3,
    last_failure_at: '2026-02-10T00:00:00Z',
    created_at: '2026-01-20T00:00:00Z',
  },
  {
    id: 'wh-3',
    project_id: 'proj-1',
    url: 'https://example.com/webhook/disabled',
    events: ['error:spike'],
    enabled: false,
    consecutive_failures: 10,
    last_failure_at: '2026-02-15T00:00:00Z',
    created_at: '2026-01-25T00:00:00Z',
  },
];

function mountWebhookSettings(webhooks = mockWebhooks) {
  fetchWebhooksMock.mockResolvedValue(webhooks);
  return mount(WebhookSettings, {
    props: { project: mockProject },
  });
}

describe('WebhookSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchWebhooksMock.mockResolvedValue([]);
    createWebhookMock.mockResolvedValue({ id: 'new-wh' });
    deleteWebhookMock.mockResolvedValue();
    testWebhookMock.mockResolvedValue({ success: true, message: 'Test sent' });
  });

  it('renders webhook table with URL and events columns', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    expect(wrapper.text()).toContain('URL');
    expect(wrapper.text()).toContain('Events');
    expect(wrapper.text()).toContain('Status');
  });

  it('shows empty state when no webhooks exist', async () => {
    const wrapper = mountWebhookSettings([]);
    await flushPromises();

    expect(wrapper.text()).toContain('No webhooks configured');
  });

  it('loads and displays webhooks on mount', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    expect(fetchWebhooksMock).toHaveBeenCalledWith('proj-1');
    expect(wrapper.text()).toContain('hooks.slack.com');
    expect(wrapper.text()).toContain('discord.com');
  });

  it('displays event badges for each webhook', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    expect(wrapper.text()).toContain('uptime:silent');
    expect(wrapper.text()).toContain('error:spike');
    expect(wrapper.text()).toContain('goal:completed');
  });

  it('shows correct status for healthy webhook', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    expect(wrapper.text()).toContain('Healthy');
  });

  it('shows correct status for failing webhook', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    expect(wrapper.text()).toContain('Failing');
    // Should show failure count
    expect(wrapper.text()).toContain('(3)');
  });

  it('shows correct status for disabled webhook', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    expect(wrapper.text()).toContain('Disabled');
  });

  it('has test and delete buttons for each webhook', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    const testButtons = wrapper.findAll('button[aria-label="Test webhook"]');
    const deleteButtons = wrapper.findAll('button[aria-label="Delete webhook"]');
    expect(testButtons.length).toBe(3);
    expect(deleteButtons.length).toBe(3);
  });

  it('shows create form when openForm is called', async () => {
    const wrapper = mountWebhookSettings([]);
    await flushPromises();

    // openForm is exposed via defineExpose, called by parent
    (wrapper.vm as unknown as { openForm: () => void }).openForm();
    await flushPromises();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog!.textContent).toContain('Add Webhook');
    expect(dialog!.textContent).toContain('Webhook URL');
    expect(dialog!.textContent).toContain('Events to subscribe');
    expect(dialog!.textContent).toContain('Uptime Silent');
    expect(dialog!.textContent).toContain('Error Spike');
    expect(dialog!.textContent).toContain('Goal Completed');
    expect(dialog!.textContent).toContain('Create Webhook');
  });

  it('shows delete confirmation when delete button is clicked', async () => {
    const wrapper = mountWebhookSettings();
    await flushPromises();

    const deleteButtons = wrapper.findAll('button[aria-label="Delete webhook"]');
    await deleteButtons[0]!.trigger('click');
    await flushPromises();

    // Multiple teleported dialogs may exist; find the delete confirmation specifically
    const dialogs = document.querySelectorAll('[role="dialog"]');
    const deleteDialog = [...dialogs].find(d => d.textContent?.includes('Delete Webhook'));
    expect(deleteDialog).toBeTruthy();
    expect(deleteDialog!.textContent).toContain('Are you sure');
  });

  it('shows error state when API fails', async () => {
    fetchWebhooksMock.mockRejectedValue(new Error('Server error'));
    const wrapper = mount(WebhookSettings, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Server error');
  });

  it('truncates long URLs', async () => {
    const longUrlWebhook = [{
      ...mockWebhooks[0],
      url: 'https://hooks.slack.com/services/VERY/LONG/URL/THAT/EXCEEDS/FIFTY/CHARS/AND/MORE',
    }];
    const wrapper = mountWebhookSettings(longUrlWebhook);
    await flushPromises();

    // URL should be truncated with "..."
    expect(wrapper.text()).toContain('...');
  });
});
