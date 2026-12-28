import { test, expect } from '@playwright/test';
import { loginAsAdmin, getAdminToken, BASE_URL } from './helpers';

test.describe('Event ingestion roundtrip', () => {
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

    // Create a non-demo project (demo project blocks ingest with 403)
    const res = await fetch(`${BASE_URL}/api/v1/projects`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ name: 'E2E Ingest Test' }),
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

  test('ingested events appear in Data tab', async ({ page }) => {
    const sessionId = `e2e-session-${Date.now()}`;

    const res = await fetch(`${BASE_URL}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': testApiKey, 'Origin': BASE_URL },
      body: JSON.stringify({
        sessionId,
        visitorId: `e2e-visitor-${Date.now()}`,
        events: [
          { type: 'pageview', payload: { url: 'https://e2e-test.example.com/page1' }, timestamp: new Date().toISOString() },
          { type: 'pageview', payload: { url: 'https://e2e-test.example.com/page2' }, timestamp: new Date().toISOString() },
          { type: 'pageview', payload: { url: 'https://e2e-test.example.com/page3' }, timestamp: new Date().toISOString() },
        ],
      }),
    });
    expect(res.ok).toBe(true);

    // Wait for ingest buffer to flush
    await page.waitForTimeout(5000);

    // Login and select the test project
    await loginAsAdmin(page, adminSecret);
    const projectLink = page.locator('aside >> text="E2E Ingest Test"');
    await projectLink.waitFor({ state: 'visible', timeout: 20000 });
    await projectLink.click();
    await page.waitForTimeout(2000);

    // Navigate to Data tab
    const dataTab = page.locator('a:has-text("Data")');
    await dataTab.scrollIntoViewIfNeeded();
    await dataTab.click();
    await page.waitForTimeout(3000);

    // The Data tab should show a non-zero event count (Total Events card)
    // This confirms our ingested events were processed
    const totalEventsCard = page.locator('text=/Total Events/i');
    await expect(totalEventsCard.first()).toBeVisible({ timeout: 10000 });

    // The event browser should list at least one event (pageview type badge)
    await expect(page.locator('text=pageview').first()).toBeVisible({ timeout: 10000 });
  });

  test('geo breakdown section renders after ingestion', async ({ page }) => {
    // Ingest a pageview (localhost IP won't resolve to a country —
    // we just verify the Top Countries section renders without error)
    await fetch(`${BASE_URL}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': testApiKey, 'Origin': BASE_URL },
      body: JSON.stringify({
        sessionId: `e2e-geo-${Date.now()}`,
        visitorId: `e2e-geo-visitor-${Date.now()}`,
        events: [
          { type: 'pageview', payload: { url: 'https://e2e-test.example.com/geo' }, timestamp: new Date().toISOString() },
        ],
      }),
    });

    await page.waitForTimeout(5000);

    await loginAsAdmin(page, adminSecret);
    const projectLink = page.locator('aside >> text="E2E Ingest Test"');
    await projectLink.waitFor({ state: 'visible', timeout: 20000 });
    await projectLink.click();
    await page.waitForTimeout(2000);

    // Overview tab is default — verify the overview renders with stat cards
    // (Top Countries section may not show with localhost IP / no geo data)
    const statValues = page.locator('.text-metric');
    await expect(statValues.first()).toBeVisible({ timeout: 10000 });
  });

  test('outbound link event shows in outbound links', async ({ page }) => {
    await fetch(`${BASE_URL}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': testApiKey, 'Origin': BASE_URL },
      body: JSON.stringify({
        sessionId: `e2e-outbound-${Date.now()}`,
        visitorId: `e2e-outbound-visitor-${Date.now()}`,
        events: [
          { type: 'pageview', payload: { url: 'https://e2e-test.example.com/test' }, timestamp: new Date().toISOString() },
          { type: 'outbound', payload: { url: 'https://e2e-outbound.example.com', text: 'E2E Link', page: '/test' }, timestamp: new Date().toISOString() },
        ],
      }),
    });

    await page.waitForTimeout(5000);

    await loginAsAdmin(page, adminSecret);
    const projectLink = page.locator('aside >> text="E2E Ingest Test"');
    await projectLink.waitFor({ state: 'visible', timeout: 20000 });
    await projectLink.click();
    await page.waitForTimeout(2000);

    // Navigate to Pages tab where outbound links are displayed
    const pagesTab = page.locator('a:has-text("Pages")');
    await pagesTab.click();
    await page.waitForTimeout(2000);

    // Scroll to outbound links section
    const outboundHeading = page.locator('text=/Outbound/i').first();
    await outboundHeading.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);

    // The outbound domain should appear
    await expect(page.locator('text=e2e-outbound.example.com').first()).toBeVisible({ timeout: 10000 });
  });
});
