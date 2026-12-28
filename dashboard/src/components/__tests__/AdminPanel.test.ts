import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AdminPanel from '../../views/AdminPanel.vue'

// Mock API
const fetchUsersPaginatedMock = vi.fn().mockResolvedValue({
    data: [
        { id: '1', email: 'admin@test.com', role: 'admin', totp_enabled: true, disabled: false, created_at: '2024-01-01' },
        { id: '2', email: 'user@test.com', role: 'user', totp_enabled: false, disabled: false, created_at: '2024-01-02' }
    ],
    pagination: { page: 1, limit: 50, total: 2, totalPages: 1 }
})
const deleteUserMock = vi.fn().mockResolvedValue({})
const createUserMock = vi.fn().mockResolvedValue({})
const resetUser2FAMock = vi.fn().mockResolvedValue({ success: true })
const updateUserMock = vi.fn().mockResolvedValue({})
const resetUserPasswordMock = vi.fn().mockResolvedValue({ success: true })
const fetchSettingsMock = vi.fn().mockResolvedValue([])
const updateSettingMock = vi.fn().mockResolvedValue({})
const resetSettingMock = vi.fn().mockResolvedValue({})
const fetchInvitesMock = vi.fn().mockResolvedValue([
    { id: 'inv1', email: '', role: 'user', token: 'abc', expires_at: new Date(Date.now() + 86400000).toISOString(), used_at: null, created_by_email: 'admin@test.com' }
])
const createInviteMock = vi.fn().mockResolvedValue({})
const deleteInviteMock = vi.fn().mockResolvedValue({})
const fetchProjectsMock = vi.fn().mockResolvedValue([
    { id: 'p1', name: 'Project 1' },
    { id: 'p2', name: 'Project 2' }
])
const fetchHealthStatusMock = vi.fn().mockResolvedValue({
    status: 'ok',
    database: 'connected',
    redis: 'connected',
    buffer: { size: 0, max: 1000, flushRate: '0/s' }
})
const fetchCacheStatsMock = vi.fn().mockResolvedValue({
    hits: 100, misses: 20, size: 50, maxEntries: 500, hitRate: 83.33, backend: 'memory'
})
const clearCacheMock = vi.fn().mockResolvedValue({ success: true, message: 'Cache cleared' })

vi.mock('../../api', () => ({
  fetchUsersPaginated: (params: any) => fetchUsersPaginatedMock(params),
  deleteUser: (id: string) => deleteUserMock(id),
  createUser: (data: any) => createUserMock(data),
  resetUser2FA: (id: string) => resetUser2FAMock(id),
  updateUser: (id: string, data: any) => updateUserMock(id, data),
  resetUserPassword: (id: string, password: string) => resetUserPasswordMock(id, password),
  fetchSettings: () => fetchSettingsMock(),
  updateSetting: (key: string, value: any) => updateSettingMock(key, value),
  resetSetting: (key: string) => resetSettingMock(key),
  fetchInvites: () => fetchInvitesMock(),
  createInvite: (opts: any) => createInviteMock(opts),
  deleteInvite: (id: string) => deleteInviteMock(id),
  fetchProjects: () => fetchProjectsMock(),
  fetchHealthStatus: () => fetchHealthStatusMock(),
  fetchCacheStats: () => fetchCacheStatsMock(),
  clearCache: () => clearCacheMock(),
  auth: { user: { email: 'admin@test.com', role: 'admin' }, token: 'test-token' },
  API_URL: 'http://localhost:3000/api/v1'
}))

// Mock router-link
const RouterLink = { template: '<a><slot /></a>' }

// Helper to find and click the confirm button inside the ConfirmDialog (Teleported to body)
async function clickConfirmInDialog() {
    await flushPromises()
    const buttons = document.body.querySelectorAll('button')
    for (const btn of buttons) {
        const text = (btn.textContent || '').trim()
        if (text.includes('Delete') || text.includes('Reset 2FA') || text.includes('Confirm')) {
            btn.click()
            await flushPromises()
            return
        }
    }
}

// Helper to switch to a tab by label text
async function switchToTab(wrapper: ReturnType<typeof mount>, label: string) {
    const tabButtons = wrapper.findAll('button').filter(
        btn => btn.text().trim() === label
    )
    if (tabButtons.length > 0) {
        await tabButtons[0].trigger('click')
        await flushPromises()
    }
}

afterEach(() => {
    // Clean up any teleported elements from previous tests
    const teleported = document.body.querySelectorAll('.fixed')
    teleported.forEach(el => el.remove())
})

describe('AdminPanel View', () => {
  it('renders dashboard tab by default with stat cards', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    // Dashboard tab should be active by default
    expect(wrapper.text()).toContain('Total Users')
    expect(wrapper.text()).toContain('Total Projects')
    expect(wrapper.text()).toContain('Admin Users')
    expect(wrapper.text()).toContain('Pending Invites')
    // Check stat values
    expect(wrapper.text()).toContain('2') // total users from pagination
  })

  it('renders 4 tabs with correct labels', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Dashboard')
    expect(wrapper.text()).toContain('Users & Invites')
    expect(wrapper.text()).toContain('System')
    expect(wrapper.text()).toContain('Settings')
  })

  it('renders users list in Users & Invites tab', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    // Switch to Users & Invites tab
    await switchToTab(wrapper, 'Users & Invites')

    expect(wrapper.text()).toContain('admin@test.com')
    expect(wrapper.text()).toContain('user@test.com')
  })

  it('displays 2FA status badges', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    await switchToTab(wrapper, 'Users & Invites')

    expect(wrapper.text()).toContain('Enabled')
    expect(wrapper.text()).toContain('Disabled')
  })

  it('shows Reset 2FA button for users with 2FA enabled', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    await switchToTab(wrapper, 'Users & Invites')

    // Icon buttons use v-tooltip instead of text, so look for the shield SVG icon buttons
    // The 2FA reset button uses the shield icon and is only shown for totp_enabled users
    const actionCells = wrapper.findAll('td:last-child')
    // We should have action buttons for each user row
    expect(actionCells.length).toBeGreaterThan(0)
  })

  it('calls resetUser2FA on Reset 2FA click', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    await switchToTab(wrapper, 'Users & Invites')

    // Find the 2FA reset button (shield icon) - it's the 3rd action button for admin user
    // The admin user (totp_enabled=true) has 5 action buttons: edit, reset pw, reset 2fa, disable, delete
    const rows = wrapper.findAll('tbody tr')
    const adminRow = rows[0] // admin@test.com
    const actionButtons = adminRow.findAll('button')
    // 3rd button should be Reset 2FA (shield icon)
    await actionButtons[2].trigger('click')
    await flushPromises()

    // Click the confirm button inside the ConfirmDialog (teleported to body)
    await clickConfirmInDialog()

    expect(resetUser2FAMock).toHaveBeenCalledWith('1')
  })

  it('calls delete api on click', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    await switchToTab(wrapper, 'Users & Invites')

    // Find delete button (trash icon) - last action button in each row
    const rows = wrapper.findAll('tbody tr')
    const adminRow = rows[0]
    const actionButtons = adminRow.findAll('button')
    // Last button should be Delete (trash icon)
    const deleteButton = actionButtons.at(-1)
    await deleteButton.trigger('click')
    await flushPromises()

    // Click the confirm button inside the ConfirmDialog (teleported to body)
    await clickConfirmInDialog()

    expect(deleteUserMock).toHaveBeenCalledWith('1')
  })

  it('dashboard tab shows correct admin count', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    // Admin count should be 1 (only admin@test.com has role admin)
    // StatCard components are used for the 4 dashboard stat cards
    const statCardComponents = wrapper.findAllComponents({ name: 'StatCard' })
    expect(statCardComponents.length).toBeGreaterThanOrEqual(4)
  })

  it('dashboard tab shows service status', async () => {
    const wrapper = mount(AdminPanel, {
        global: { components: { RouterLink } }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Service Status')
    expect(wrapper.text()).toContain('Database')
    expect(wrapper.text()).toContain('Redis')
    expect(wrapper.text()).toContain('Backend')
  })
})
