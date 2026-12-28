import { test, expect } from '@playwright/test';
import { loginAsDemo, loginAsAdmin, DEMO_EMAIL, DEMO_PASSWORD } from './helpers';

test.describe('Authentication', () => {
  test.describe.configure({ timeout: 60000 });

  test('login with valid demo credentials loads dashboard', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.fill('input[type="email"]', DEMO_EMAIL);
    await page.fill('input[type="password"]', DEMO_PASSWORD);
    await page.click('button[type="submit"]');

    // Sidebar should show Demo Project
    const projectLink = page.locator('aside >> text="Demo Project"');
    await projectLink.waitFor({ state: 'visible', timeout: 20000 });
    await expect(projectLink).toBeVisible();

    // Select project and verify stat cards appear (text-metric utility is used on stat values)
    await projectLink.click();
    await page.waitForTimeout(2000);
    const statValues = page.locator('.text-metric');
    await expect(statValues.first()).toBeVisible({ timeout: 10000 });
  });

  test('login with wrong password shows error', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.fill('input[type="email"]', DEMO_EMAIL);
    await page.fill('input[type="password"]', 'wrongpassword');
    await page.click('button[type="submit"]');

    // Error message should appear (could be "Invalid credentials" or rate-limit message)
    const errorDiv = page.locator('div.text-error-text');
    await expect(errorDiv).toBeVisible({ timeout: 10000 });
    // Should still be on /login
    expect(page.url()).toContain('/login');
  });

  test('admin login with 2FA completes full flow', async ({ page }) => {
    const secret = await loginAsAdmin(page);

    // Should have left the login / 2FA pages
    expect(page.url()).not.toContain('/login');
    expect(page.url()).not.toContain('/2fa');

    // Admin link should be visible (admin-only feature)
    const adminLink = page.locator('a:has-text("Admin")');
    await expect(adminLink.first()).toBeVisible({ timeout: 10000 });
  });

  test('session persists across tabs', async ({ page }) => {
    await loginAsDemo(page);

    // Open a new page in the same browser context
    const newPage = await page.context().newPage();
    await newPage.goto('/');
    await newPage.waitForLoadState('networkidle');

    // Should load dashboard without login redirect
    const projectLink = newPage.locator('aside >> text="Demo Project"');
    await projectLink.waitFor({ state: 'visible', timeout: 30000 });
    await expect(projectLink).toBeVisible();

    await newPage.close();
  });

  test('logout redirects to login', async ({ page }) => {
    await loginAsDemo(page);

    // Open user menu and sign out
    await page.click('button[aria-label="User menu"]');
    await page.waitForTimeout(300);
    await page.click('button:has-text("Sign out")');

    // Should redirect to /login
    await page.waitForURL('**/login', { timeout: 10000 });
    expect(page.url()).toContain('/login');

    // Navigating to / should redirect back to /login (token cleared)
    await page.goto('/');
    await page.waitForURL('**/login', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });
});
