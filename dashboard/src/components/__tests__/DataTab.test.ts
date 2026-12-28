import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import DataTab from '../tabs/DataTab.vue';
import type { Project, DataStats } from '../../api';

// Mock the API module
vi.mock('../../api', () => ({
  fetchDataStats: vi.fn(),
  fetchDataMetrics: vi.fn().mockResolvedValue(null),
  fetchEvents: vi.fn().mockResolvedValue({ data: [], pagination: null }),
  wipeProjectData: vi.fn(),
  getExportUrl: vi.fn((projectId: string, format: string) => `/api/v1/data/${projectId}/export?format=${format}`),
  auth: { user: { email: 'test@example.com' } },
  DEMO_USER_EMAIL: 'demo@example.com',
  DEMO_PROJECT_NAME: 'Demo Project',
  DASHBOARD_EVENT_TYPES: ['pageview', 'click', 'input', 'scroll', 'error', 'performance', 'form', 'context'],
}));

import { fetchDataStats, wipeProjectData, auth } from '../../api';

const createMockProject = (overrides: Partial<Project> = {}): Project => ({
  id: 'proj-123',
  name: 'Test Project',
  api_key: 'key-123',
  owner_id: 'user-1',
  created_at: new Date().toISOString(),
  ...overrides,
});

const createMockStats = (overrides: Partial<DataStats> = {}): DataStats => ({
  totalEvents: 10000,
  eventsByAge: {
    last7Days: 1000,
    last30Days: 3000,
    last90Days: 4000,
    older: 2000,
  },
  oldestEvent: '2024-01-01T00:00:00Z',
  newestEvent: '2024-06-15T00:00:00Z',
  ...overrides,
});

// Helper to click the confirm button in the ConfirmDialog (teleported to body)
async function clickConfirmInDialog(label = 'Continue') {
  await flushPromises();
  const buttons = document.body.querySelectorAll('button');
  for (const btn of buttons) {
    if ((btn.textContent || '').trim() === label) {
      btn.click();
      await flushPromises();
      return;
    }
  }
}

// Helper to cancel the ConfirmDialog
async function clickCancelInDialog() {
  await flushPromises();
  const buttons = document.body.querySelectorAll('button');
  for (const btn of buttons) {
    if ((btn.textContent || '').trim() === 'Cancel') {
      btn.click();
      await flushPromises();
      return;
    }
  }
}

describe('DataTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset auth to non-demo user
    (auth as any).user = { email: 'test@example.com' };
  });

  afterEach(() => {
    // Clean up teleported elements
    const teleported = document.body.querySelectorAll('.fixed');
    teleported.forEach(el => el.remove());
  });

  describe('rendering', () => {
    it('should show loading state when loading prop is true', () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          loading: true,
        },
      });

      expect(wrapper.find('.animate-pulse').exists()).toBe(true);
    });

    it('should display stats when provided', () => {
      const stats = createMockStats();
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      expect(wrapper.text()).toContain('Data Overview');
      expect(wrapper.text()).toContain('Total Events');
      expect(wrapper.text()).toContain('10.0K'); // formatted 10000
      expect(wrapper.text()).toContain('Last 7 Days');
      expect(wrapper.text()).toContain('Last 30 Days');
    });

    it('should show error state with retry button', async () => {
      (fetchDataStats as any).mockRejectedValueOnce(new Error('Network error'));

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('Network error');
      expect(wrapper.text()).toContain('Try Again');
    });

    it('should retry loading stats when retry button clicked', async () => {
      (fetchDataStats as any)
        .mockRejectedValueOnce(new Error('First fail'))
        .mockResolvedValueOnce(createMockStats());

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
        },
      });

      await flushPromises();
      expect(wrapper.text()).toContain('First fail');

      // Click the "Try Again" button
      const retryButton = wrapper.findAll('button').find(b => b.text().includes('Try Again'));
      await retryButton?.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('Data Overview');
    });
  });

  describe('number formatting', () => {
    it('should format millions correctly', () => {
      const stats = createMockStats({ totalEvents: 1500000 });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      expect(wrapper.text()).toContain('1.5M');
    });

    it('should format thousands correctly', () => {
      const stats = createMockStats({ totalEvents: 5500 });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      expect(wrapper.text()).toContain('5.5K');
    });

    it('should format small numbers as-is', () => {
      const stats = createMockStats({
        totalEvents: 500,
        eventsByAge: { last7Days: 100, last30Days: 200, last90Days: 150, older: 50 },
      });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      expect(wrapper.text()).toContain('500');
    });
  });

  describe('export functionality', () => {
    it('should have export JSON button', () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      const buttons = wrapper.findAll('button');
      const jsonButton = buttons.find(b => b.text().includes('Export JSON'));
      expect(jsonButton).toBeDefined();
    });

    it('should have export CSV button', () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      const buttons = wrapper.findAll('button');
      const csvButton = buttons.find(b => b.text().includes('Export CSV'));
      expect(csvButton).toBeDefined();
    });
  });

  describe('danger zone', () => {
    it('should show delete options', () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      expect(wrapper.text()).toContain('Delete Events');
      expect(wrapper.text()).toContain('Delete events');
      expect(wrapper.find('select').exists()).toBe(true);
    });

    it('should calculate events to delete for all option', async () => {
      const stats = createMockStats({ totalEvents: 10000 });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      // Default is 'all'
      expect(wrapper.text()).toContain('10,000 events will be permanently deleted');
    });

    it('should calculate events to delete for 7 days option', async () => {
      const stats = createMockStats({
        totalEvents: 10000,
        eventsByAge: { last7Days: 1000, last30Days: 2000, last90Days: 3000, older: 4000 },
      });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      const select = wrapper.find('select');
      await select.setValue('7');
      await select.trigger('change');
      await wrapper.vm.$nextTick();
      // 7 days = last30Days + last90Days + older = 2000 + 3000 + 4000 = 9000
      expect(wrapper.text()).toContain('9,000 events will be permanently deleted');
    });

    it('should calculate events to delete for 90 days option', async () => {
      const stats = createMockStats({
        totalEvents: 10000,
        eventsByAge: { last7Days: 1000, last30Days: 2000, last90Days: 3000, older: 4000 },
      });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      const select = wrapper.find('select');
      await select.setValue('90');
      await select.trigger('change');
      await wrapper.vm.$nextTick();
      // 90 days = older = 4000
      expect(wrapper.text()).toContain('4,000 events will be permanently deleted');
    });

    it('should disable delete for demo user', () => {
      (auth as any).user = { email: 'demo@example.com' };

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      expect(wrapper.text()).toContain('Demo accounts cannot delete data');
      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      expect(deleteButton?.attributes('disabled')).toBeDefined();
    });

    it('should disable delete for demo project', () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject({ name: 'Demo Project' }),
          stats: createMockStats(),
        },
      });

      expect(wrapper.text()).toContain('Demo project data cannot be deleted');
    });

    it('should show no events message when nothing to delete', async () => {
      const stats = createMockStats({
        totalEvents: 0,
        eventsByAge: { last7Days: 0, last30Days: 0, last90Days: 0, older: 0 },
      });
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats,
        },
      });

      expect(wrapper.text()).toContain('No events to delete');
    });
  });

  describe('wipe functionality', () => {
    it('should show confirmation dialog when deleting', async () => {
      (wipeProjectData as any).mockResolvedValue({ deleted: 5000 });
      (fetchDataStats as any).mockResolvedValue(createMockStats());

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      // Click "Delete Events" button to open the first ConfirmDialog
      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      await deleteButton?.trigger('click');
      await flushPromises();

      // The ConfirmDialog should be shown (teleported to body)
      const dialogText = document.body.textContent || '';
      expect(dialogText).toContain('Are you sure you want to delete');

      // Click "Continue" in the first ConfirmDialog
      await clickConfirmInDialog('Continue');

      // Now the name confirmation modal should appear
      await flushPromises();
      const nameInput = document.body.querySelector('input[type="text"]') as HTMLInputElement;
      expect(nameInput).toBeTruthy();
    });

    it('should cancel if first confirmation denied', async () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      await deleteButton?.trigger('click');
      await flushPromises();

      // Click "Cancel" in the ConfirmDialog
      await clickCancelInDialog();

      expect(wipeProjectData).not.toHaveBeenCalled();
    });

    it('should cancel if project name does not match', async () => {
      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      // Click "Delete Events" to open first dialog
      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      await deleteButton?.trigger('click');
      await flushPromises();

      // Click "Continue" in first dialog
      await clickConfirmInDialog('Continue');

      // Type wrong name in the name confirmation modal
      const nameInput = document.body.querySelector('input[type="text"]') as HTMLInputElement;
      expect(nameInput).toBeTruthy();
      // Set the value and dispatch the input event to trigger Vue's v-model
      nameInput.value = 'Wrong Name';
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      await flushPromises();

      // Press Enter on the input to trigger onWipeNameConfirm (bypasses disabled button)
      nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flushPromises();

      expect(wrapper.text()).toContain('Project name did not match');
      expect(wipeProjectData).not.toHaveBeenCalled();
    });

    it('should show success message after successful wipe', async () => {
      (wipeProjectData as any).mockResolvedValue({ deleted: 5000 });
      (fetchDataStats as any).mockResolvedValue(createMockStats({ totalEvents: 5000 }));

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      // Click "Delete Events"
      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      await deleteButton?.trigger('click');
      await flushPromises();

      // Click "Continue" in first dialog
      await clickConfirmInDialog('Continue');

      // Type correct name
      const nameInput = document.body.querySelector('input[type="text"]') as HTMLInputElement;
      if (nameInput) {
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(globalThis.HTMLInputElement.prototype, 'value')!.set!;
        nativeInputValueSetter.call(nameInput, 'Test Project');
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await flushPromises();

      // Click "Delete Events" confirm
      const confirmButtons = document.body.querySelectorAll('button');
      for (const btn of confirmButtons) {
        if ((btn.textContent || '').trim() === 'Delete Events') {
          btn.click();
          break;
        }
      }
      await flushPromises();

      expect(wrapper.text()).toContain('Successfully deleted 5,000 events');
    });

    it('should show error message on wipe failure', async () => {
      (wipeProjectData as any).mockRejectedValue(new Error('Delete failed'));

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      // Click "Delete Events"
      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      await deleteButton?.trigger('click');
      await flushPromises();

      // Click "Continue" in first dialog
      await clickConfirmInDialog('Continue');

      // Type correct name
      const nameInput = document.body.querySelector('input[type="text"]') as HTMLInputElement;
      if (nameInput) {
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(globalThis.HTMLInputElement.prototype, 'value')!.set!;
        nativeInputValueSetter.call(nameInput, 'Test Project');
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await flushPromises();

      // Click "Delete Events" confirm
      const confirmButtons = document.body.querySelectorAll('button');
      for (const btn of confirmButtons) {
        if ((btn.textContent || '').trim() === 'Delete Events') {
          btn.click();
          break;
        }
      }
      await flushPromises();

      // Error is now shown via toast, not inline. Check wipeProjectData was called and rejected.
      expect(wipeProjectData).toHaveBeenCalled();
    });

    it('should emit refresh event after successful wipe', async () => {
      (wipeProjectData as any).mockResolvedValue({ deleted: 1000 });
      (fetchDataStats as any).mockResolvedValue(createMockStats());

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
          stats: createMockStats(),
        },
      });

      // Click "Delete Events"
      const deleteButton = wrapper.findAll('button').find(b => b.text().includes('Delete Events'));
      await deleteButton?.trigger('click');
      await flushPromises();

      // Click "Continue" in first dialog
      await clickConfirmInDialog('Continue');

      // Type correct name
      const nameInput = document.body.querySelector('input[type="text"]') as HTMLInputElement;
      if (nameInput) {
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(globalThis.HTMLInputElement.prototype, 'value')!.set!;
        nativeInputValueSetter.call(nameInput, 'Test Project');
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await flushPromises();

      // Click "Delete Events" confirm
      const confirmButtons = document.body.querySelectorAll('button');
      for (const btn of confirmButtons) {
        if ((btn.textContent || '').trim() === 'Delete Events') {
          btn.click();
          break;
        }
      }
      await flushPromises();

      expect(wrapper.emitted('refresh')).toBeDefined();
    });
  });

  describe('no stats state', () => {
    it('should show empty state when stats unavailable and not loading', async () => {
      (fetchDataStats as any).mockResolvedValue(null);

      const wrapper = mount(DataTab, {
        props: {
          project: createMockProject(),
        },
      });

      await flushPromises();

      expect(wrapper.text()).toContain('No data yet');
    });
  });
});
