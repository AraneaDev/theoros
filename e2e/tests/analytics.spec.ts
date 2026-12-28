import { test, expect } from '@playwright/test';
import { loginAsDemo, getDemoToken, BASE_URL } from './helpers';

const allTabs = [
  'Overview', 'Pages', 'Sessions', 'Engagement', 'Attribution',
  'Custom Events', 'Funnels', 'Cohorts', 'Analytics', 'Journey Map',
  'Performance', 'Errors', 'Data', 'Settings',
];

test.describe('Analytics interactions', () => {
  test.describe.configure({ timeout: 60000 });

  let demoToken: string;
  let demoProjectId: string;

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    const result = await getDemoToken(page);
    demoToken = result.token;
    demoProjectId = result.projectId;
    await page.close();

    // Clean up leftover E2E Test Goals from prior failed runs
    try {
      const res = await fetch(`${BASE_URL}/api/v1/goals/${demoProjectId}`, {
        headers: { 'Authorization': `Bearer ${demoToken}`, 'Origin': BASE_URL },
      });
      const data = await res.json();
      const e2eGoals = (Array.isArray(data.data) ? data.data : data.data?.goals || []).filter(
        (g: { name: string }) => g.name === 'E2E Test Goal'
      );
      for (const goal of e2eGoals) {
        await fetch(`${BASE_URL}/api/v1/goals/${demoProjectId}/${goal.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${demoToken}`, 'Origin': BASE_URL },
        });
      }
    } catch {
      // Best-effort
    }
  });

  // Clean up any goals created during tests (e.g. "E2E Test Goal")
  test.afterAll(async () => {
    if (!demoToken || !demoProjectId) return;
    try {
      const res = await fetch(`${BASE_URL}/api/v1/goals/${demoProjectId}`, {
        headers: { 'Authorization': `Bearer ${demoToken}`, 'Origin': BASE_URL },
      });
      const data = await res.json();
      const e2eGoals = (Array.isArray(data.data) ? data.data : data.data?.goals || []).filter(
        (g: { name: string }) => g.name === 'E2E Test Goal'
      );
      for (const goal of e2eGoals) {
        await fetch(`${BASE_URL}/api/v1/goals/${demoProjectId}/${goal.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${demoToken}`, 'Origin': BASE_URL },
        });
      }
    } catch {
      // Best-effort cleanup
    }
  });

  test('change date range preset updates display', async ({ page }) => {
    await loginAsDemo(page);
    await page.waitForTimeout(2000);

    // Default range shows "Last 30 days" — click the visible date picker trigger
    const dateBtn = page.locator('button[aria-label="Select date range"]:visible').first();
    await dateBtn.click();
    await page.waitForTimeout(300);

    // Select "24h" preset button inside the dropdown
    await page.click('button:has-text("24h")');
    await page.waitForTimeout(2000);

    // The date range button should now show "Last 24 hours"
    await expect(page.locator('button[aria-label="Select date range"]:visible').first()).toContainText('Last 24 hours');
  });

  test('apply device filter and remove it', async ({ page }) => {
    await loginAsDemo(page);
    await page.waitForTimeout(2000);

    // Click "Device" filter button (in the filter bar, not device chart)
    const filterBar = page.locator('.filter-dropdown-container').filter({ hasText: 'Device' });
    await filterBar.locator('button').first().click();
    await page.waitForTimeout(300);

    // Select "Mobile" from the dropdown options
    await filterBar.locator('button:has-text("Mobile")').click();
    await page.waitForTimeout(1000);

    // Filter tag with "Device" should appear — use the visible one (desktop view)
    const removeBtn = page.locator('button[aria-label="Remove Device filter"]');
    await expect(removeBtn.last()).toBeVisible({ timeout: 5000 });

    // Remove the filter by clicking the visible remove button
    await removeBtn.last().click();
    await page.waitForTimeout(500);

    // Filter tag should be gone
    await expect(removeBtn).toHaveCount(0);
  });

  test('all dashboard tabs load without error', async ({ page }) => {
    await loginAsDemo(page);

    for (const tabName of allTabs) {
      const tabLink = page.locator(`a:has-text("${tabName}")`);
      await tabLink.scrollIntoViewIfNeeded();
      await tabLink.click({ timeout: 10000 });
      await page.waitForTimeout(1500);

      // No JS error overlay should be visible
      const errorOverlay = page.locator('.error-overlay');
      await expect(errorOverlay).toHaveCount(0);

      // Tab content should have rendered something visible
      const body = page.locator('body');
      await expect(body).toBeVisible();
    }
  });

  test('create and delete a goal', async ({ page }) => {
    await loginAsDemo(page);
    await page.waitForTimeout(2000);

    // Scroll to Goals section on Overview (compact mode shows "Top Goals")
    const goalsHeading = page.locator('text=Top Goals');
    await goalsHeading.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);

    // Click "Add Goal"
    await page.click('button:has-text("Add Goal")');
    await page.waitForTimeout(300);

    // Fill goal form
    await page.fill('#goals-name', 'E2E Test Goal');
    await page.selectOption('#goals-type', { label: 'Page visit' });
    await page.fill('#goals-match-pattern', '/pricing');
    await page.selectOption('#goals-match-mode', { label: 'Contains' });

    // Submit
    await page.click('button:has-text("Create Goal")');
    await page.waitForTimeout(2000);

    // Assert goal appears in the table
    await expect(page.locator('text=E2E Test Goal').first()).toBeVisible({ timeout: 10000 });

    // Find the row containing "E2E Test Goal" and click its delete button
    const goalRow = page.locator('tr:has-text("E2E Test Goal")').first();
    const deleteBtn = goalRow.locator('button[aria-label="Delete goal"]');
    await deleteBtn.scrollIntoViewIfNeeded();
    await deleteBtn.click();

    // Wait for the delete confirmation dialog to appear and finish transition
    const dialog = page.locator('[role="dialog"]:has-text("Are you sure")');
    await dialog.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(500);

    // Click the Delete confirmation button (last button in footer is the danger action)
    const confirmBtn = dialog.locator('button:has-text("Delete")').last();
    await confirmBtn.click({ force: true });
    await page.waitForTimeout(3000);

    // The deleted goal should no longer appear
    await expect(page.locator('tr:has-text("E2E Test Goal")')).toHaveCount(0, { timeout: 10000 });
  });
});
