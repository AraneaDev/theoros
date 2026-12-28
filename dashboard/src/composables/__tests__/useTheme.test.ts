import { describe, it, expect, beforeEach, vi } from 'vitest';
import { nextTick } from 'vue';

// Mock matchMedia before importing useTheme
const listeners: Array<(e: { matches: boolean }) => void> = [];
const mockMatchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: (_event: string, cb: (e: { matches: boolean }) => void) => { listeners.push(cb); },
  removeEventListener: vi.fn(),
});
Object.defineProperty(globalThis, 'matchMedia', { value: mockMatchMedia, writable: true });

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('light');
    document.documentElement.style.colorScheme = '';
    listeners.length = 0;
    vi.resetModules();
    // Restore default mock (prefers-color-scheme: light = false → dark)
    mockMatchMedia.mockReturnValue({
      matches: false,
      addEventListener: (_event: string, cb: (e: { matches: boolean }) => void) => { listeners.push(cb); },
      removeEventListener: vi.fn(),
    });
  });

  it('defaults to dark when no stored theme and system has no light preference', async () => {
    // matchMedia('(prefers-color-scheme: light)').matches = false → dark
    const { useTheme } = await import('../useTheme');
    const { theme, resolvedTheme } = useTheme();
    expect(theme.value).toBe('dark');
    expect(resolvedTheme.value).toBe('dark');
    expect(document.documentElement.classList.contains('light')).toBe(false);
  });

  it('defaults to light when no stored theme and system prefers light', async () => {
    // matchMedia('(prefers-color-scheme: light)').matches = true → light
    mockMatchMedia.mockReturnValue({
      matches: true,
      addEventListener: (_event: string, cb: (e: { matches: boolean }) => void) => { listeners.push(cb); },
      removeEventListener: vi.fn(),
    });
    const { useTheme } = await import('../useTheme');
    const { theme, resolvedTheme } = useTheme();
    expect(theme.value).toBe('light');
    expect(resolvedTheme.value).toBe('light');
  });

  it('persists theme to localStorage', async () => {
    const { useTheme } = await import('../useTheme');
    const { setTheme, theme } = useTheme();
    setTheme('light');
    await nextTick();
    expect(theme.value).toBe('light');
    expect(localStorage.getItem('usage-tracker-theme')).toBe('light');
  });

  it('reads persisted theme from localStorage', async () => {
    localStorage.setItem('usage-tracker-theme', 'light');
    const { useTheme } = await import('../useTheme');
    const { theme, resolvedTheme } = useTheme();
    expect(theme.value).toBe('light');
    expect(resolvedTheme.value).toBe('light');
  });

  it('applies .light class for light theme', async () => {
    const { useTheme } = await import('../useTheme');
    const { setTheme } = useTheme();
    setTheme('light');
    await nextTick();
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('removes .light class for dark theme', async () => {
    localStorage.setItem('usage-tracker-theme', 'light');
    const { useTheme } = await import('../useTheme');
    const { setTheme } = useTheme();
    expect(document.documentElement.classList.contains('light')).toBe(true);
    setTheme('dark');
    await nextTick();
    expect(document.documentElement.classList.contains('light')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('toggle switches between dark and light', async () => {
    localStorage.setItem('usage-tracker-theme', 'dark');
    const { useTheme } = await import('../useTheme');
    const { theme, toggle } = useTheme();
    expect(theme.value).toBe('dark');
    toggle();
    expect(theme.value).toBe('light');
    toggle();
    expect(theme.value).toBe('dark');
  });
});
