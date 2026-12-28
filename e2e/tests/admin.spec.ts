import { test, expect } from '@playwright/test';
import { loginAsAdmin, getAdminToken, BASE_URL } from './helpers';

test.describe('Admin operations', () => {
  test.describe.configure({ timeout: 90000 });

  let adminToken: string;
  let adminSecret: string;
  let testUserEmail: string;
  let testUserId: string;

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(90000);
    const page = await browser.newPage();
    const result = await getAdminToken(page);
    adminToken = result.token;
    adminSecret = result.secret;
    await page.close();

    // Clean up leftover e2e-test users from prior failed runs
    try {
      const res = await fetch(`${BASE_URL}/api/v1/admin/users?search=${encodeURIComponent('e2e-test-')}&limit=100`, {
        headers: { 'Authorization': `Bearer ${adminToken}`, 'Origin': BASE_URL },
      });
      const data = await res.json();
      for (const user of (data.data || []).filter((u: { email: string }) => u.email.startsWith('e2e-test-'))) {
        await fetch(`${BASE_URL}/api/v1/admin/users/${user.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${adminToken}`, 'Origin': BASE_URL },
        });
      }
    } catch {
      // Best-effort
    }
  });

  test.afterAll(async () => {
    if (!adminToken) return;
    try {
      // Clean up ALL e2e-test users (catches leftovers from prior failed runs too)
      const res = await fetch(`${BASE_URL}/api/v1/admin/users?search=${encodeURIComponent('e2e-test-')}&limit=100`, {
        headers: { 'Authorization': `Bearer ${adminToken}`, 'Origin': BASE_URL },
      });
      const data = await res.json();
      const e2eUsers = (data.data || []).filter(
        (u: { email: string }) => u.email.startsWith('e2e-test-')
      );
      for (const user of e2eUsers) {
        await fetch(`${BASE_URL}/api/v1/admin/users/${user.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${adminToken}`, 'Origin': BASE_URL },
        });
      }
    } catch {
      // Best-effort cleanup
    }
  });

  test('create user appears in list', async ({ page }) => {
    await loginAsAdmin(page, adminSecret);
    await page.goto('/admin');
    await page.waitForTimeout(1000);

    // Switch to Users & Invites tab, then ensure Users sub-tab is active
    await page.click('button:has-text("Users & Invites")');
    await page.waitForTimeout(1000);

    // Fill create user form (scoped to form with Create button)
    testUserEmail = `e2e-test-${Date.now()}@example.com`;
    const form = page.locator('form:has(button:has-text("Create"))');
    await form.locator('input[type="email"]').fill(testUserEmail);
    await form.locator('input[type="password"]').fill('E2eTestPass123!');
    await form.locator('select').selectOption('user');

    // Submit
    await form.locator('button:has-text("Create")').click();
    await page.waitForTimeout(2000);

    // Search for the created user to ensure it's visible in the table
    const searchInput = page.locator('input[placeholder="Search by email..."]');
    if (await searchInput.count() > 0) {
      await searchInput.fill(testUserEmail);
      await page.waitForTimeout(1000);
    }

    // Assert user appears in the table
    await expect(page.locator(`text=${testUserEmail}`)).toBeVisible({ timeout: 10000 });

    // Store user ID for cleanup
    const res = await fetch(`${BASE_URL}/api/v1/admin/users?search=${encodeURIComponent(testUserEmail)}`, {
      headers: { 'Authorization': `Bearer ${adminToken}` },
    });
    const data = await res.json();
    const user = data.data.find((u: any) => u.email === testUserEmail);
    if (user) testUserId = user.id;
  });

  test('disable user blocks dashboard access', async ({ page }) => {
    await loginAsAdmin(page, adminSecret);
    await page.goto('/admin');
    await page.waitForTimeout(1000);

    // Switch to Users & Invites tab
    await page.click('button:has-text("Users & Invites")');
    await page.waitForTimeout(1000);

    // Search for the test user
    await page.fill('input[placeholder="Search by email..."]', testUserEmail);
    await page.waitForTimeout(2000);

    // Wait for user row to appear (may need search to complete)
    const userRow = page.locator(`tr:has-text("${testUserEmail}")`);
    await userRow.first().waitFor({ state: 'visible', timeout: 15000 });

    // Click Disable icon button (data-tooltip="Disable") in the test user's row
    await userRow.locator('button[data-tooltip="Disable"]').click();

    // Confirm in the dialog
    await page.waitForSelector('[role="dialog"]:has-text("Disable")', { state: 'visible', timeout: 5000 });
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Disable', exact: true }).click();
    await page.waitForTimeout(2000);

    // Re-search to refresh the table
    await page.fill('input[placeholder="Search by email..."]', '');
    await page.waitForTimeout(500);
    await page.fill('input[placeholder="Search by email..."]', testUserEmail);
    await page.waitForTimeout(1000);

    // Status cell (3rd column) should now show "Disabled"
    const userRowAfter = page.locator(`tr:has-text("${testUserEmail}")`);
    await expect(userRowAfter.locator('td').nth(2)).toContainText('Disabled', { timeout: 5000 });

    // Verify disabled user's API calls are rejected (login route doesn't check disabled,
    // but the authenticate middleware does — so API calls with the token return 401)
    const loginRes = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Origin': BASE_URL },
      body: JSON.stringify({ email: testUserEmail, password: 'E2eTestPass123!' }),
    });
    const loginData = await loginRes.json();
    // Login may succeed (returns token) since login route doesn't check disabled
    // But any authenticated API call should fail with 401
    if (loginData.token) {
      const apiRes = await fetch(`${BASE_URL}/api/v1/projects`, {
        headers: { 'Authorization': `Bearer ${loginData.token}`, 'Origin': BASE_URL },
      });
      expect(apiRes.status).toBe(401);
    }

    // Re-enable the user so cleanup can proceed — icon button now uses data-tooltip="Enable"
    await userRowAfter.locator('button[data-tooltip="Enable"]').click();
    await page.waitForTimeout(1000);
    // Confirm enable dialog (default variant → bg-primary)
    await page.waitForSelector('[role="dialog"]:has-text("Enable")', { state: 'visible', timeout: 5000 });
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Enable', exact: true }).click();
    await page.waitForTimeout(1000);
  });

  test('setting change persists after reload', async ({ page }) => {
    await loginAsAdmin(page, adminSecret);
    await page.goto('/admin');
    await page.waitForTimeout(1000);

    // Switch to Settings tab
    await page.click('button:has-text("Settings")');
    await page.waitForTimeout(1000);

    // Wait for settings to load — boolean toggles use role="switch"
    const toggleLocator = page.locator('button[role="switch"]');
    await toggleLocator.first().waitFor({ state: 'visible', timeout: 10000 });
    const toggle = toggleLocator.first();
    await toggle.scrollIntoViewIfNeeded();

    // Check current state
    const isActive = await toggle.evaluate(el => el.getAttribute('aria-checked') === 'true');

    // Click to flip
    await toggle.click();
    await page.waitForTimeout(2000);

    // Verify state changed
    const newIsActive = await toggle.evaluate(el => el.getAttribute('aria-checked') === 'true');
    expect(newIsActive).toBe(!isActive);

    // Reload and navigate back to Settings
    await page.reload();
    await page.waitForTimeout(2000);
    await page.click('button:has-text("Settings")');
    await page.waitForTimeout(1000);

    // Wait for settings to load again
    await toggleLocator.first().waitFor({ state: 'visible', timeout: 10000 });

    // Toggle state should have persisted
    const toggleAfterReload = toggleLocator.first();
    const persistedState = await toggleAfterReload.evaluate(el => el.getAttribute('aria-checked') === 'true');
    expect(persistedState).toBe(!isActive);

    // Restore original state
    await toggleAfterReload.click();
    await page.waitForTimeout(1000);
  });
});
