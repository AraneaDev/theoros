import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import Login from '../../views/Login.vue'
import { createRouter, createWebHistory } from 'vue-router'

// Mock API - return proper user data to prevent undefined errors
const loginMock = vi.fn().mockResolvedValue({
  token: 'test-token',
  user: { id: 'user-1', email: 'test@test.com', role: 'user' }
})
const checkDemoExistsMock = vi.fn().mockResolvedValue(false)
vi.mock('../../api', () => ({
  login: (e: string, p: string) => loginMock(e, p),
  checkDemoExists: () => checkDemoExistsMock()
}))

// Mock Router
const router = createRouter({
    history: createWebHistory(),
    routes: [
        { path: '/', component: { template: '<div>Home</div>' } },
        { path: '/login', component: { template: '<div>Login</div>' } },
        { path: '/register', component: { template: '<div>Register</div>' } },
        { path: '/2fa/setup', component: { template: '<div>2FA Setup</div>' } },
        { path: '/2fa/verify', component: { template: '<div>2FA Verify</div>' } },
    ]
})

describe('Login View', () => {
  beforeEach(() => {
    loginMock.mockClear()
    checkDemoExistsMock.mockClear()
    checkDemoExistsMock.mockResolvedValue(false)
  })

  it('renders login form', async () => {
    const wrapper = mount(Login, {
        global: { plugins: [router] }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('Log in')
    expect(wrapper.find('input[type="email"]').exists()).toBe(true)
  })

  it('calls login api on submit', async () => {
    const wrapper = mount(Login, {
        global: { plugins: [router] }
    })
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('test@test.com')
    await wrapper.find('input[type="password"]').setValue('123')
    await wrapper.find('form').trigger('submit')

    expect(loginMock).toHaveBeenCalledWith('test@test.com', '123')
  })

  it('prefills demo credentials when demo account exists on localhost', async () => {
    // Test environment (happy-dom) uses localhost by default
    checkDemoExistsMock.mockResolvedValue(true)
    const wrapper = mount(Login, {
        global: { plugins: [router] }
    })
    await flushPromises()

    const emailInput = wrapper.find('input[type="email"]')
    const passwordInput = wrapper.find('input[type="password"]')

    expect((emailInput.element as HTMLInputElement).value).toBe('demo@example.com')
    expect((passwordInput.element as HTMLInputElement).value).toBe('demo')
    expect(wrapper.text()).toContain('Demo credentials prefilled')
  })

  it('does not prefill when demo account does not exist', async () => {
    checkDemoExistsMock.mockResolvedValue(false)
    const wrapper = mount(Login, {
        global: { plugins: [router] }
    })
    await flushPromises()

    const emailInput = wrapper.find('input[type="email"]')
    const passwordInput = wrapper.find('input[type="password"]')

    expect((emailInput.element as HTMLInputElement).value).toBe('')
    expect((passwordInput.element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).not.toContain('Demo credentials prefilled')
  })

  it('redirects to /2fa/verify when requires_2fa is true', async () => {
    loginMock.mockResolvedValueOnce({
        requires_2fa: true,
        pending_token: 'pending-token'
    })
    const push = vi.spyOn(router, 'push')
    const wrapper = mount(Login, { global: { plugins: [router] } })
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('admin@test.com')
    await wrapper.find('input[type="password"]').setValue('password')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(push).toHaveBeenCalledWith('/2fa/verify')
  })

  it('redirects to /2fa/setup when requires_2fa_setup is true', async () => {
    loginMock.mockResolvedValueOnce({
        requires_2fa_setup: true,
        pending_token: 'pending-token'
    })
    const push = vi.spyOn(router, 'push')
    const wrapper = mount(Login, { global: { plugins: [router] } })
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('new@test.com')
    await wrapper.find('input[type="password"]').setValue('password')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(push).toHaveBeenCalledWith('/2fa/setup')
  })

  it('redirects to / on normal login', async () => {
    loginMock.mockResolvedValueOnce({
        token: 'full-token',
        user: { id: 'user-1', email: 'demo@example.com', role: 'user' }
    })
    const push = vi.spyOn(router, 'push')
    const wrapper = mount(Login, { global: { plugins: [router] } })
    await flushPromises()

    await wrapper.find('input[type="email"]').setValue('demo@example.com')
    await wrapper.find('input[type="password"]').setValue('demo')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(push).toHaveBeenCalledWith('/')
  })

  it('does not prefill demo credentials when not on localhost', async () => {
    // Mock non-localhost hostname
    const originalHostname = globalThis.location.hostname
    Object.defineProperty(globalThis, 'location', {
      value: { ...globalThis.location, hostname: 'staging.example.com' },
      writable: true
    })

    checkDemoExistsMock.mockResolvedValue(true)
    const wrapper = mount(Login, {
        global: { plugins: [router] }
    })
    await flushPromises()

    const emailInput = wrapper.find('input[type="email"]')
    const passwordInput = wrapper.find('input[type="password"]')

    expect((emailInput.element as HTMLInputElement).value).toBe('')
    expect((passwordInput.element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).not.toContain('Demo credentials prefilled')
    // checkDemoExists should not even be called when not on localhost
    expect(checkDemoExistsMock).not.toHaveBeenCalled()

    // Restore
    Object.defineProperty(globalThis, 'location', {
      value: { ...globalThis.location, hostname: originalHostname },
      writable: true
    })
  })
})