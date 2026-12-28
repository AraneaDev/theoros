import { test } from '@playwright/test';
import { loginAsAdmin } from './helpers';

// Screenshot viewport (1440p)
const VP = { width: 2560, height: 1440 };

// Helper to take screenshot — writes directly to docs/public/screenshots/
async function screenshot(page: any, name: string) {
  await page.screenshot({
    path: `../docs/public/screenshots/${name}.png`,
    fullPage: true
  });
}

// Helper to set viewport, wait, and take screenshot
async function capture(page: any, name: string, waitTime = 500) {
  await page.setViewportSize(VP);
  await page.waitForTimeout(waitTime);
  await screenshot(page, name);
}

// Set theme directly via localStorage + DOM (works on any page, no button needed)
async function setTheme(page: any, theme: 'dark' | 'light') {
  await page.evaluate((t: string) => {
    localStorage.setItem('usage-tracker-theme', t);
    if (t === 'light') {
      document.documentElement.classList.add('light');
      document.documentElement.style.colorScheme = 'light';
    } else {
      document.documentElement.classList.remove('light');
      document.documentElement.style.colorScheme = 'dark';
    }
  }, theme);
  await page.waitForTimeout(500);
}

// Admin-only screenshot test
test('capture admin screenshots', async ({ page }) => {
  test.setTimeout(600000); // 10 minutes

  await page.setViewportSize(VP);

  // Set dark theme before login so 2FA pages render in dark mode
  await page.goto('/login');
  await setTheme(page, 'dark');

  const adminSecret = await loginAsAdmin(page);

  // Only capture admin screenshots if login succeeded (empty secret = couldn't authenticate)
  if (adminSecret || !page.url().includes('/2fa')) {
    // Navigate to Admin via SPA link (keeps auth context)
    const adminLink = page.locator('a:has-text("Admin")');
    if (await adminLink.count() > 0 && await adminLink.first().isVisible()) {
      await adminLink.first().click();
      await page.waitForTimeout(1000);

      // Capture all admin tabs in dark theme first, then light
      const themes = [
        { name: 'dark', suffix: '' },
        { name: 'light', suffix: '-light' },
      ];

      for (const theme of themes) {
        await setTheme(page, theme.name as 'dark' | 'light');

        // Admin Dashboard tab (default)
        await page.click('button:has-text("Dashboard")');
        await page.waitForTimeout(1000);
        await capture(page, `admin-dashboard${theme.suffix}`);

        // Admin Users & Invites tab — Users sub-tab
        await page.click('button:has-text("Users & Invites")');
        await page.waitForTimeout(1000);
        await capture(page, `admin-users${theme.suffix}`);

        // Admin Users & Invites tab — Invites sub-tab
        await page.getByRole('button', { name: 'Invites', exact: true }).click();
        await page.waitForTimeout(1000);
        await capture(page, `admin-invites${theme.suffix}`);

        // Admin System tab (Pipeline Health + Data Retention + Cache Stats)
        await page.click('button:has-text("System")');
        await page.waitForTimeout(1000);
        await capture(page, `admin-system${theme.suffix}`);

        // Admin Logs tab
        await page.click('button:has-text("Logs")');
        await page.waitForTimeout(1000);
        await capture(page, `admin-logs${theme.suffix}`);

        // Admin Settings tab
        await page.click('button:has-text("Settings")');
        await page.waitForTimeout(1000);
        await capture(page, `admin-settings${theme.suffix}`);
      }
    }
  }
});
