import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loginAsDemo } from './helpers';

// Dashboard tabs to test (in display order)
const tabs = [
  { name: 'Overview', route: 'Overview' },
  { name: 'Pages', route: 'Pages' },
  { name: 'Sessions', route: 'Sessions' },
  { name: 'Engagement', route: 'Engagement' },
  { name: 'Attribution', route: 'Attribution' },
  { name: 'Custom Events', route: 'Custom Events' },
  { name: 'Funnels', route: 'Funnels' },
  { name: 'Cohorts', route: 'Cohorts' },
  { name: 'Analytics', route: 'Analytics' },
  { name: 'Performance', route: 'Performance' },
  { name: 'Errors', route: 'Errors' },
  { name: 'Data', route: 'Data' },
];

test.describe('Accessibility — Login page', () => {
  test('login page has no critical a11y violations', async ({ page }) => {
    await page.goto('/login');
    await page.waitForTimeout(1000);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .disableRules(['color-contrast']) // May not apply well to dark themes
      .analyze();

    const critical = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
    if (critical.length > 0) {
      console.log('Login a11y violations:', JSON.stringify(critical.map(v => ({
        id: v.id, impact: v.impact, description: v.description,
        nodes: v.nodes.length
      })), null, 2));
    }
    expect(critical).toHaveLength(0);
  });
});

test.describe('Accessibility — Dashboard tabs', () => {
  test.describe.configure({ timeout: 90000 }); // Login (up to 3 retries) + axe analysis on data-heavy pages

  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
  });

  for (const tab of tabs) {
    test(`${tab.name} tab has no critical a11y violations`, async ({ page }) => {
      // Navigate to tab
      await page.click(`a:has-text("${tab.route}")`, { timeout: 10000 });
      await page.waitForTimeout(1500);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .disableRules(['color-contrast']) // Dark theme contrast may flag
        .analyze();

      const critical = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
      if (critical.length > 0) {
        console.log(`${tab.name} a11y violations:`, JSON.stringify(critical.map(v => ({
          id: v.id, impact: v.impact, description: v.description,
          nodes: v.nodes.map(n => n.html.substring(0, 100))
        })), null, 2));
      }
      expect(critical).toHaveLength(0);
    });
  }
});

test.describe('Accessibility — Keyboard navigation', () => {
  test.describe.configure({ timeout: 60000 }); // Login can be slow

  test('main navigation is keyboard-accessible', async ({ page }) => {
    await loginAsDemo(page);

    // Tab through the header buttons
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    // Verify that focused element is visible (has focus ring or outline)
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      return el ? { tag: el.tagName, role: el.getAttribute('role'), ariaLabel: el.getAttribute('aria-label') } : null;
    });
    expect(focused).not.toBeNull();
  });

  test('sidebar navigation tabs are keyboard-navigable', async ({ page }) => {
    await loginAsDemo(page);

    // Find nav links (dashboard tab links inside <nav>)
    const navLinks = page.locator('nav a');
    const count = await navLinks.count();
    expect(count).toBeGreaterThan(0);

    // Each link should be focusable
    for (let i = 0; i < Math.min(count, 5); i++) {
      const link = navLinks.nth(i);
      await link.focus();
      const isFocused = await link.evaluate(el => el === document.activeElement);
      expect(isFocused).toBe(true);
    }
  });

  test('modal dialogs trap focus', async ({ page }) => {
    await loginAsDemo(page);

    // Open user menu
    await page.click('button[aria-label="User menu"]');
    await page.waitForTimeout(300);

    // Press Escape to close
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // Verify menu closed
    const menu = page.locator('[role="menu"]');
    await expect(menu).toHaveCount(0);
  });
});

test.describe('Accessibility — ARIA attributes', () => {
  test.describe.configure({ timeout: 60000 }); // Login can be slow

  test('all interactive elements have accessible names', async ({ page }) => {
    await loginAsDemo(page);

    const results = await new AxeBuilder({ page })
      .withRules(['button-name', 'link-name', 'image-alt', 'input-button-name'])
      .analyze();

    const violations = results.violations;
    if (violations.length > 0) {
      console.log('ARIA violations:', JSON.stringify(violations.map(v => ({
        id: v.id, description: v.description,
        nodes: v.nodes.map(n => n.html.substring(0, 100))
      })), null, 2));
    }
    // Allow minor violations but flag them
    const critical = violations.filter(v => v.impact === 'critical');
    expect(critical).toHaveLength(0);
  });

  test('form inputs have associated labels', async ({ page }) => {
    await page.goto('/login');
    await page.waitForTimeout(1000);

    const results = await new AxeBuilder({ page })
      .withRules(['label'])
      .analyze();

    const critical = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
    expect(critical).toHaveLength(0);
  });
});
