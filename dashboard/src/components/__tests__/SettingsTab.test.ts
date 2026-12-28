import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import SettingsTab from '../tabs/SettingsTab.vue';

const mockFetchProjectSettings = vi.fn();
const mockRenameProject = vi.fn();
const mockUpdateSilenceThreshold = vi.fn();
const mockRotateApiKey = vi.fn();
const mockRevokePreviousKey = vi.fn();
const mockFetchKeyStatus = vi.fn();
const mockDeleteProject = vi.fn();
const mockFetchAnomalyConfig = vi.fn();
const mockUpdateAnomalyConfig = vi.fn();
const mockFetchWebhooks = vi.fn();
const mockFetchReportSchedules = vi.fn();
const mockCreateReportSchedule = vi.fn();
const mockDeleteReportSchedule = vi.fn();

vi.mock('../../api', () => ({
  fetchProjectSettings: (...args: unknown[]) => mockFetchProjectSettings(...args),
  renameProject: (...args: unknown[]) => mockRenameProject(...args),
  updateSilenceThreshold: (...args: unknown[]) => mockUpdateSilenceThreshold(...args),
  rotateApiKey: (...args: unknown[]) => mockRotateApiKey(...args),
  revokePreviousKey: (...args: unknown[]) => mockRevokePreviousKey(...args),
  fetchKeyStatus: (...args: unknown[]) => mockFetchKeyStatus(...args),
  deleteProject: (...args: unknown[]) => mockDeleteProject(...args),
  fetchAnomalyConfig: (...args: unknown[]) => mockFetchAnomalyConfig(...args),
  updateAnomalyConfig: (...args: unknown[]) => mockUpdateAnomalyConfig(...args),
  fetchWebhooks: (...args: unknown[]) => mockFetchWebhooks(...args),
  fetchReportSchedules: (...args: unknown[]) => mockFetchReportSchedules(...args),
  createReportSchedule: (...args: unknown[]) => mockCreateReportSchedule(...args),
  deleteReportSchedule: (...args: unknown[]) => mockDeleteReportSchedule(...args),
  auth: { user: { email: 'admin@example.com', role: 'admin' } },
}));

vi.mock('../WebhookSettings.vue', () => ({
  default: {
    template: '<div class="mock-webhook-settings">WebhookSettings</div>',
    props: ['project'],
  }
}));

vi.mock('../ConfirmDialog.vue', () => ({
  default: {
    template: `
      <div v-if="show" class="mock-confirm-dialog">
        <span>{{ title }}</span>
        <span>{{ message }}</span>
        <button class="confirm-btn" @click="$emit('confirm')">{{ confirmLabel || 'Confirm' }}</button>
        <button class="cancel-btn" @click="$emit('cancel')">Cancel</button>
      </div>
    `,
    props: ['show', 'title', 'message', 'confirmLabel', 'cancelLabel', 'variant'],
    emits: ['confirm', 'cancel'],
  }
}));

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock('../../composables/useToast', () => ({
  useToast: () => mockToast,
}));

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key-abc-123',
  owner_id: 'user-1',
  created_at: '2026-01-01T00:00:00Z',
};

const mockSettings = {
  name: 'Test Project',
  silence_threshold_minutes: 360,
  created_at: '2026-01-01T00:00:00Z',
  owner_id: 'user-1',
};

const mockKeyStatus = {
  key_rotated_at: null,
  previous_key_expires_at: null,
  has_previous_key: false,
};

describe('SettingsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchProjectSettings.mockResolvedValue(mockSettings);
    mockFetchKeyStatus.mockResolvedValue(mockKeyStatus);
    mockRenameProject.mockResolvedValue({ id: 'proj-1', name: 'Renamed Project' });
    mockUpdateSilenceThreshold.mockResolvedValue();
    mockRotateApiKey.mockResolvedValue({ api_key: 'new-key-456', gracePeriodHours: 24 });
    mockDeleteProject.mockResolvedValue();
    mockRevokePreviousKey.mockResolvedValue({ success: true });
    mockFetchAnomalyConfig.mockResolvedValue([]);
    mockUpdateAnomalyConfig.mockResolvedValue([]);
    mockFetchWebhooks.mockResolvedValue([]);
    mockFetchReportSchedules.mockResolvedValue([]);
    mockCreateReportSchedule.mockResolvedValue({ id: 'sched-1' });
    mockDeleteReportSchedule.mockResolvedValue();
  });

  afterEach(() => {
    // Clean up teleported elements
    const teleported = document.body.querySelectorAll('.fixed');
    teleported.forEach(el => el.remove());
  });

  function mountComponent(overrides: Record<string, unknown> = {}) {
    return mount(SettingsTab, {
      props: { project: mockProject, ...overrides },
      global: {
        provide: {
          renameProject: vi.fn(),
          deleteProject: vi.fn(),
          openSetupWizard: vi.fn(),
        },
      },
    });
  }

  it('shows loading state while fetching settings', () => {
    mockFetchProjectSettings.mockReturnValue(new Promise(() => {}));
    const wrapper = mountComponent();
    expect(wrapper.find('.animate-pulse').exists()).toBe(true);
  });

  it('displays project settings after loading', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(mockFetchProjectSettings).toHaveBeenCalledWith('proj-1');
    expect(wrapper.text()).toContain('General');
    expect(wrapper.text()).toContain('Project Name');
    expect(wrapper.text()).toContain('Test Project');
    expect(wrapper.text()).toContain('Project ID');
    expect(wrapper.text()).toContain('proj-1');
  });

  it('displays all settings sections', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('General');
    expect(wrapper.text()).toContain('Uptime Monitoring');
    expect(wrapper.text()).toContain('API Key');
    expect(wrapper.text()).toContain('Danger Zone');
  });

  it('shows toast error when settings load fails', async () => {
    mockFetchProjectSettings.mockRejectedValue(new Error('Network error'));
    mountComponent();
    await flushPromises();

    expect(mockToast.error).toHaveBeenCalledWith('Network error');
  });

  it('enters edit mode for project name on edit button click', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    const editBtn = wrapper.find('button[aria-label="Edit project name"]');
    expect(editBtn.exists()).toBe(true);
    await editBtn.trigger('click');

    // Should now show an input with the current project name
    const input = wrapper.find('input[maxlength="100"]');
    expect(input.exists()).toBe(true);
    expect((input.element as HTMLInputElement).value).toBe('Test Project');
  });

  it('saves renamed project and shows toast', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    // Enter edit mode
    const editBtn = wrapper.find('button[aria-label="Edit project name"]');
    await editBtn.trigger('click');

    // Change the name
    const input = wrapper.find('input[maxlength="100"]');
    await input.setValue('Renamed Project');

    // Save (click the check button)
    const saveBtn = wrapper.find('button[aria-label="Save"]');
    await saveBtn.trigger('click');
    await flushPromises();

    expect(mockRenameProject).toHaveBeenCalledWith('proj-1', 'Renamed Project');
    expect(mockToast.success).toHaveBeenCalledWith('Project renamed');
  });

  it('displays uptime monitoring threshold with presets', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('Silence Threshold');
    expect(wrapper.text()).toContain('Save Threshold');
    // Verify threshold presets are rendered
    expect(wrapper.text()).toContain('15m');
    expect(wrapper.text()).toContain('1h');
    expect(wrapper.text()).toContain('6h');
    expect(wrapper.text()).toContain('12h');
    expect(wrapper.text()).toContain('24h');
  });

  it('saves silence threshold and shows toast', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    // Click Save Threshold
    const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Save Threshold'));
    expect(saveBtn).toBeDefined();
    await saveBtn!.trigger('click');
    await flushPromises();

    expect(mockUpdateSilenceThreshold).toHaveBeenCalledWith('proj-1', 360);
    expect(mockToast.success).toHaveBeenCalledWith('Silence threshold updated');
  });

  it('displays API key section with current key', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('API Key');
    expect(wrapper.text()).toContain('Current Key');
    expect(wrapper.text()).toContain('test-key-abc-123');
    expect(wrapper.text()).toContain('Rotate API Key');
  });

  it('displays rotate key button and grace period selector', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('Rotate Key');
    expect(wrapper.text()).toContain('Grace period:');
    expect(wrapper.text()).toContain('Rotate API Key');

    const select = wrapper.find('#settings-grace-period');
    expect(select.exists()).toBe(true);
  });

  it('rotates API key and shows toast', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    const rotateBtn = wrapper.findAll('button').find(b => b.text().includes('Rotate API Key'));
    expect(rotateBtn).toBeDefined();
    await rotateBtn!.trigger('click');
    await flushPromises();

    expect(mockRotateApiKey).toHaveBeenCalledWith('proj-1', 24);
    expect(mockToast.success).toHaveBeenCalled();
  });

  it('shows previous key warning when key was rotated with grace period', async () => {
    mockFetchKeyStatus.mockResolvedValue({
      key_rotated_at: '2026-01-15T00:00:00Z',
      previous_key_expires_at: new Date(Date.now() + 3600000).toISOString(), // 1h from now
      has_previous_key: true,
    });

    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('Previous Key Active');
    expect(wrapper.text()).toContain('Revoke Now');
  });

  it('revokes previous key and shows toast', async () => {
    mockFetchKeyStatus.mockResolvedValue({
      key_rotated_at: '2026-01-15T00:00:00Z',
      previous_key_expires_at: new Date(Date.now() + 3600000).toISOString(),
      has_previous_key: true,
    });

    const wrapper = mountComponent();
    await flushPromises();

    const revokeBtn = wrapper.findAll('button').find(b => b.text().includes('Revoke Now'));
    expect(revokeBtn).toBeDefined();
    await revokeBtn!.trigger('click');
    await flushPromises();

    expect(mockRevokePreviousKey).toHaveBeenCalledWith('proj-1');
    expect(mockToast.success).toHaveBeenCalledWith('Previous key revoked');
  });

  it('shows delete project button in danger zone', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('Danger Zone');
    expect(wrapper.text()).toContain('Delete project');
    expect(wrapper.text()).toContain('Permanently delete this project');
    expect(wrapper.text()).toContain('Delete Project');
  });

  it('shows delete confirmation dialog and deletes on confirm', async () => {
    const onDeleteProject = vi.fn();
    const wrapper = mount(SettingsTab, {
      props: { project: mockProject },
      global: {
        provide: {
          renameProject: vi.fn(),
          deleteProject: onDeleteProject,
          openSetupWizard: vi.fn(),
        },
      },
    });
    await flushPromises();

    // Click Delete Project button
    const deleteBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Delete Project');
    expect(deleteBtn).toBeDefined();
    await deleteBtn!.trigger('click');
    await flushPromises();

    // The mock ConfirmDialog should now be visible
    expect(wrapper.find('.mock-confirm-dialog').exists()).toBe(true);
    expect(wrapper.text()).toContain('Delete Project');

    // Click confirm in the dialog
    const confirmBtn = wrapper.find('.confirm-btn');
    await confirmBtn.trigger('click');
    await flushPromises();

    expect(mockDeleteProject).toHaveBeenCalledWith('proj-1');
    expect(mockToast.success).toHaveBeenCalledWith('Project deleted');
  });

  it('cancels delete when cancel is clicked in confirmation dialog', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    // Click Delete Project button
    const deleteBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Delete Project');
    await deleteBtn!.trigger('click');
    await flushPromises();

    // Click cancel in the dialog
    const cancelBtn = wrapper.find('.cancel-btn');
    await cancelBtn.trigger('click');
    await flushPromises();

    expect(mockDeleteProject).not.toHaveBeenCalled();
  });

  it('shows delete option in danger zone (rename removed)', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.text()).toContain('Delete project');
    expect(wrapper.text()).toContain('Permanently delete');

    // Rename was removed from danger zone (kept in General section only)
    const dangerZone = wrapper.find('.border-danger-border');
    expect(dangerZone.exists()).toBe(true);
    expect(dangerZone.text()).not.toContain('Rename project');
  });

  it('renders WebhookSettings child component', async () => {
    const wrapper = mountComponent();
    await flushPromises();

    expect(wrapper.find('.mock-webhook-settings').exists()).toBe(true);
  });

  it('shows toast error when threshold save fails', async () => {
    mockUpdateSilenceThreshold.mockRejectedValue(new Error('Server error'));
    const wrapper = mountComponent();
    await flushPromises();

    const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Save Threshold'));
    await saveBtn!.trigger('click');
    await flushPromises();

    expect(mockToast.error).toHaveBeenCalledWith('Server error');
  });
});
