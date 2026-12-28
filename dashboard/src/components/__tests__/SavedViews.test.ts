import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import SavedViews from '../SavedViews.vue';
import type { SavedView } from '../../api';

// Mock the API module
vi.mock('../../api', () => ({
  fetchSavedViews: vi.fn(),
  createSavedView: vi.fn(),
  updateSavedView: vi.fn(),
  deleteSavedView: vi.fn(),
}));

import { fetchSavedViews, createSavedView, updateSavedView, deleteSavedView } from '../../api';

const mockFetchSavedViews = fetchSavedViews as ReturnType<typeof vi.fn>;
const mockCreateSavedView = createSavedView as ReturnType<typeof vi.fn>;
const mockUpdateSavedView = updateSavedView as ReturnType<typeof vi.fn>;
const mockDeleteSavedView = deleteSavedView as ReturnType<typeof vi.fn>;

function makeView(overrides: Partial<SavedView> = {}): SavedView {
  return {
    id: 'v1',
    name: 'My View',
    config: { tab: 'overview', datePreset: '7d', filters: { device: 'mobile' } },
    is_default: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'overview', component: { template: '<div/>' } },
      { path: '/pages', name: 'pages', component: { template: '<div/>' } },
    ],
  });
}

async function mountSavedViews(
  opts: {
    views?: SavedView[];
    props?: Record<string, unknown>;
    query?: Record<string, string>;
  } = {}
) {
  const views = opts.views ?? [];
  mockFetchSavedViews.mockResolvedValue(views);

  const router = createTestRouter();
  router.push({ path: '/', query: opts.query ?? {} });
  await router.isReady();

  const wrapper = mount(SavedViews, {
    props: {
      projectId: 'p1',
      currentTab: 'overview',
      datePreset: '30d',
      filters: {},
      ...opts.props,
    },
    global: { plugins: [router] },
  });
  await flushPromises();
  return { wrapper, router };
}

describe('SavedViews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ─── Rendering ───────────────────────────────────────────
  describe('rendering', () => {
    it('renders Views button with count', async () => {
      const { wrapper } = await mountSavedViews({ views: [makeView(), makeView({ id: 'v2', name: 'Second' })] });
      expect(wrapper.text()).toContain('Views');
      expect(wrapper.text()).toContain('(2)');
    });

    it('shows empty state when no views', async () => {
      const { wrapper } = await mountSavedViews({ views: [] });
      await wrapper.find('button').trigger('click');
      await flushPromises();
      expect(wrapper.text()).toContain('No saved views yet');
    });

    it('opens dropdown on button click', async () => {
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      expect(wrapper.text()).not.toContain('Save current view');
      await wrapper.find('button').trigger('click');
      await flushPromises();
      expect(wrapper.text()).toContain('Save current view');
      expect(wrapper.text()).toContain('My View');
    });

    it('closes dropdown on second click', async () => {
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      const btn = wrapper.find('button');
      await btn.trigger('click');
      expect(wrapper.text()).toContain('Save current view');
      await btn.trigger('click');
      await flushPromises();
      expect(wrapper.text()).not.toContain('Save current view');
    });
  });

  // ─── Save flow ───────────────────────────────────────────
  describe('save flow', () => {
    it('opens save dialog when "Save current view" is clicked', async () => {
      const { wrapper } = await mountSavedViews();
      await wrapper.find('button').trigger('click');
      const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Save current view'));
      await saveBtn!.trigger('click');
      await flushPromises();
      expect(wrapper.find('input[placeholder="View name"]').exists()).toBe(true);
    });

    it('save dialog stays open after click (click.stop prevents outside-handler race)', async () => {
      const { wrapper } = await mountSavedViews();
      await wrapper.find('button').trigger('click');
      const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Save current view'));
      await saveBtn!.trigger('click');
      await flushPromises();
      // The save dialog must be visible (dropdown closed, dialog open)
      expect(wrapper.find('input[placeholder="View name"]').exists()).toBe(true);
      // The dropdown must be closed
      expect(wrapper.text()).not.toContain('No saved views yet');
    });

    it('calls createSavedView with correct config on confirm', async () => {
      mockCreateSavedView.mockResolvedValue(makeView());
      const { wrapper } = await mountSavedViews({
        props: {
          currentTab: 'pages',
          datePreset: '7d',
          filters: { device: 'desktop' },
        },
      });
      // Open dropdown → save dialog
      await wrapper.find('button').trigger('click');
      const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Save current view'));
      await saveBtn!.trigger('click');
      await flushPromises();

      // Type a name and confirm
      const input = wrapper.find('input[placeholder="View name"]');
      await input.setValue('Test View');
      const confirmBtn = wrapper.findAll('button').find(b => b.text() === 'Save');
      await confirmBtn!.trigger('click');
      await flushPromises();

      expect(mockCreateSavedView).toHaveBeenCalledWith('p1', {
        name: 'Test View',
        config: {
          tab: 'pages',
          datePreset: '7d',
          customStart: undefined,
          customEnd: undefined,
          filters: { device: 'desktop' },
        },
      });
    });

    it('does not save with empty name', async () => {
      const { wrapper } = await mountSavedViews();
      await wrapper.find('button').trigger('click');
      const saveBtn = wrapper.findAll('button').find(b => b.text().includes('Save current view'));
      await saveBtn!.trigger('click');
      await flushPromises();

      // Try to confirm with empty name
      const confirmBtn = wrapper.findAll('button').find(b => b.text() === 'Save');
      await confirmBtn!.trigger('click');
      await flushPromises();

      expect(mockCreateSavedView).not.toHaveBeenCalled();
    });
  });

  // ─── Apply flow ──────────────────────────────────────────
  describe('apply flow', () => {
    it('pushes route with flat filter keys on apply', async () => {
      const view = makeView({ config: { tab: 'pages', datePreset: '14d', filters: { device: 'mobile', source: 'search' } } });
      const { wrapper, router } = await mountSavedViews({ views: [view] });

      await wrapper.find('button').trigger('click');
      // Click on the view item (the div with cursor-pointer)
      const viewItem = wrapper.findAll('[class*="cursor-pointer"]')[0];
      await viewItem.trigger('click');
      await flushPromises();

      // Verify flat filter keys, not filter[key] format
      const currentRoute = router.currentRoute.value;
      expect(currentRoute.query.device).toBe('mobile');
      expect(currentRoute.query.source).toBe('search');
      expect(currentRoute.query.datePreset).toBe('14d');
      expect(currentRoute.query['filter[device]']).toBeUndefined();
    });

    it('emits apply event with the view', async () => {
      const view = makeView();
      const { wrapper } = await mountSavedViews({ views: [view] });

      await wrapper.find('button').trigger('click');
      const viewItem = wrapper.findAll('[class*="cursor-pointer"]')[0];
      await viewItem.trigger('click');
      await flushPromises();

      const emitted = wrapper.emitted('apply');
      expect(emitted).toBeTruthy();
      expect(emitted![0]![0]).toEqual(view);
    });

    it('sets date query params from view config', async () => {
      const view = makeView({
        config: { tab: 'overview', customStart: '2026-01-01', customEnd: '2026-01-31' },
      });
      const { wrapper, router } = await mountSavedViews({ views: [view] });

      await wrapper.find('button').trigger('click');
      const viewItem = wrapper.findAll('[class*="cursor-pointer"]')[0];
      await viewItem.trigger('click');
      await flushPromises();

      const currentRoute = router.currentRoute.value;
      expect(currentRoute.query.startDate).toBe('2026-01-01');
      expect(currentRoute.query.endDate).toBe('2026-01-31');
    });
  });

  // ─── Edit / Delete ───────────────────────────────────────
  describe('edit and delete', () => {
    it('starts inline editing on rename click', async () => {
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      await wrapper.find('button').trigger('click');
      await flushPromises();

      // Click the rename button (pencil icon)
      const renameBtn = wrapper.find('button[aria-label="Rename view"]');
      await renameBtn.trigger('click');
      await flushPromises();

      // Should show an input with the current name
      const editInput = wrapper.find('input[aria-label="View name"]');
      expect(editInput.exists()).toBe(true);
      expect((editInput.element as HTMLInputElement).value).toBe('My View');
    });

    it('calls updateSavedView on rename enter', async () => {
      mockUpdateSavedView.mockResolvedValue(makeView({ name: 'Renamed' }));
      mockFetchSavedViews.mockResolvedValue([makeView({ name: 'Renamed' })]);
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      await wrapper.find('button').trigger('click');

      const renameBtn = wrapper.find('button[aria-label="Rename view"]');
      await renameBtn.trigger('click');
      await flushPromises();

      const editInput = wrapper.find('input[aria-label="View name"]');
      await editInput.setValue('Renamed');
      await editInput.trigger('keyup.enter');
      await flushPromises();

      expect(mockUpdateSavedView).toHaveBeenCalledWith('v1', { name: 'Renamed' });
    });

    it('calls deleteSavedView and reloads on delete click', async () => {
      mockDeleteSavedView.mockResolvedValue();
      mockFetchSavedViews.mockResolvedValueOnce([makeView()]).mockResolvedValueOnce([]);
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      await wrapper.find('button').trigger('click');

      const deleteBtn = wrapper.find('button[aria-label="Delete view"]');
      await deleteBtn.trigger('click');
      await flushPromises();

      expect(mockDeleteSavedView).toHaveBeenCalledWith('v1');
      // Reloads views after delete
      expect(mockFetchSavedViews).toHaveBeenCalledTimes(2);
    });
  });

  // ─── Default view ────────────────────────────────────────
  describe('default view', () => {
    it('toggles default via star button', async () => {
      mockUpdateSavedView.mockResolvedValue(makeView({ is_default: true }));
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      await wrapper.find('button').trigger('click');

      // Click the star toggle button
      const starBtn = wrapper.findAll('button').find(b => b.attributes('title') === 'Set as default')!;
      await starBtn.trigger('click');
      await flushPromises();

      expect(mockUpdateSavedView).toHaveBeenCalledWith('v1', { is_default: true });
    });

    it('auto-applies default view on mount when no query params', async () => {
      const defaultView = makeView({ is_default: true, config: { tab: 'pages', datePreset: '7d' } });
      const { router } = await mountSavedViews({ views: [defaultView] });

      const currentRoute = router.currentRoute.value;
      expect(currentRoute.name).toBe('pages');
      expect(currentRoute.query.datePreset).toBe('7d');
    });

    it('skips auto-apply when query params already exist', async () => {
      const defaultView = makeView({ is_default: true, config: { tab: 'pages', datePreset: '7d' } });
      const { router } = await mountSavedViews({
        views: [defaultView],
        query: { device: 'mobile' },
      });

      // Should stay on overview since query params exist
      const currentRoute = router.currentRoute.value;
      expect(currentRoute.name).toBe('overview');
    });
  });

  // ─── Click outside ───────────────────────────────────────
  describe('click outside', () => {
    it('closes dropdown on outside click', async () => {
      const { wrapper } = await mountSavedViews({ views: [makeView()] });
      await wrapper.find('button').trigger('click');
      expect(wrapper.text()).toContain('Save current view');

      // Simulate click outside
      document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flushPromises();

      expect(wrapper.text()).not.toContain('Save current view');
    });
  });
});
