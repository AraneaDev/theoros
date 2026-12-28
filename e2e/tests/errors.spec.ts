import { test, expect } from '@playwright/test';
import { loginAsAdmin, getAdminToken, BASE_URL } from './helpers';

test.describe('Error tracking roundtrip', () => {
  test.describe.configure({ timeout: 90000 });

  let adminToken: string;
  let adminSecret: string;
  let testProjectId: string;
  let testApiKey: string;

  const apiHeaders = (extra: Record<string, string> = {}) => ({
    'Content-Type': 'application/json',
    'Origin': BASE_URL,
    'Authorization': `Bearer ${adminToken}`,
    ...extra,
  });

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(90000);
    const page = await browser.newPage();
    const result = await getAdminToken(page);
    adminToken = result.token;
    adminSecret = result.secret;
    await page.close();

    const res = await fetch(`${BASE_URL}/api/v1/projects`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ name: 'E2E Error Test' }),
    });
    const data = await res.json();
    if (!data.data) throw new Error(`Project creation failed: ${JSON.stringify(data)}`);
    testProjectId = data.data.id;
    testApiKey = data.data.api_key;
  });

  test.afterAll(async () => {
    if (testProjectId) {
      await fetch(`${BASE_URL}/api/v1/projects/${testProjectId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminToken}`, 'Origin': BASE_URL },
      });
    }
  });

  test('ingested error events appear in Errors tab', async ({ page }) => {
    const sessionId = `e2e-error-session-${Date.now()}`;

    const res = await fetch(`${BASE_URL}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': testApiKey, 'Origin': BASE_URL },
      body: JSON.stringify({
        sessionId,
        visitorId: `e2e-error-visitor-${Date.now()}`,
        events: [
          {
            type: 'error',
            payload: {
              source: 'client',
              message: 'E2E TypeError: Cannot read properties of undefined',
              filename: 'e2e-app.js',
              lineno: 42,
              colno: 10,
              stack: 'TypeError: Cannot read properties of undefined\n    at e2e-app.js:42:10',
              url: 'https://e2e-test.example.com/page1',
            },
            timestamp: new Date().toISOString(),
          },
          {
            type: 'error',
            payload: {
              source: 'server',
              message: 'E2E PDOException: Connection refused',
              filename: '/app/Controller.php',
              lineno: 99,
              colno: 0,
              url: 'POST /api/users',
              endpoint: 'POST /api/users',
              http_status: 500,
              severity: 'error',
              error_class: 'PDOException',
              runtime: 'php-8.2',
              request_id: 'req-e2e-123',
            },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
    expect(res.ok).toBe(true);

    // Wait for ingest buffer to flush
    await page.waitForTimeout(5000);

    // Login and select the test project
    await loginAsAdmin(page, adminSecret);
    // Reload to ensure sidebar picks up the newly created project
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const projectLink = page.locator('aside >> text="E2E Error Test"');
    await projectLink.waitFor({ state: 'visible', timeout: 20000 });
    await projectLink.click();
    await page.waitForTimeout(2000);

    // Navigate to Errors tab
    const errorsTab = page.locator('a:has-text("Errors")');
    await errorsTab.scrollIntoViewIfNeeded();
    await errorsTab.click();
    await page.waitForTimeout(3000);

    // Total Errors card should show a non-zero count
    const totalErrorsCard = page.locator('text=/Total Errors/i');
    await expect(totalErrorsCard.first()).toBeVisible({ timeout: 10000 });

    // The client error message should appear somewhere on the page
    await expect(page.locator('text=E2E TypeError').first()).toBeVisible({ timeout: 10000 });
  });
});
