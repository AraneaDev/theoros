import { test, type BrowserContext, type Page } from '@playwright/test';
import { loginAsDemo } from './helpers';

// Screenshot viewport (1440p)
const VP = { width: 2560, height: 1440 };

// Theme configurations
const themes = [
  { name: 'dark', suffix: '' },
  { name: 'light', suffix: '-light' },
] as const;

// Helper to wait for tab content to finish loading.
async function waitForContent(page: Page, minWait = 500) {
  await page.waitForTimeout(minWait);
  for (let i = 0; i < 8; i++) {
    const hasSkeleton = await page.evaluate(() => {
      const tabContent = document.querySelector('.flex-1.min-h-0');
      return tabContent ? tabContent.querySelectorAll('.animate-pulse').length > 0 : false;
    });
    if (!hasSkeleton) break;
    await page.waitForTimeout(500);
  }
}

// Helper to take a viewport screenshot
async function capture(page: Page, name: string) {
  await page.setViewportSize(VP);
  await page.screenshot({ path: `../docs/public/screenshots/${name}.png`, fullPage: false });
}

async function switchToLightTheme(page: Page) {
  const themeBtn = page.locator('button[data-tooltip="Switch to light"]');
  if (await themeBtn.count() > 0 && await themeBtn.first().isVisible()) {
    await themeBtn.first().click();
    await page.waitForTimeout(500);
  } else {
    await page.evaluate(() => {
      localStorage.setItem('usage-tracker-theme', 'light');
      document.documentElement.classList.add('light');
      document.documentElement.style.colorScheme = 'light';
    });
    await page.waitForTimeout(500);
  }
}

async function switchToDarkTheme(page: Page) {
  const themeBtn = page.locator('button[data-tooltip="Switch to dark"]');
  if (await themeBtn.count() > 0 && await themeBtn.first().isVisible()) {
    await themeBtn.first().click();
    await page.waitForTimeout(500);
  } else {
    await page.evaluate(() => {
      localStorage.setItem('usage-tracker-theme', 'dark');
      document.documentElement.classList.remove('light');
      document.documentElement.style.colorScheme = 'dark';
    });
    await page.waitForTimeout(500);
  }
}

// Helper to capture in both themes — runs action for each theme then restores dark
async function inBothThemes(page: Page, action: (suffix: string) => Promise<void>) {
  for (const theme of themes) {
    if (theme.name === 'light') await switchToLightTheme(page);
    else await switchToDarkTheme(page);
    await action(theme.suffix);
  }
  await switchToDarkTheme(page);
}

// Navigate to a tab and wait for content.
// If the tab link isn't visible (e.g. on a detail subpage), navigate back to dashboard first.
async function goToTab(page: Page, label: string, waitTime = 1000) {
  const tabLink = page.locator(`a:has-text("${label}")`);
  const visible = await tabLink.first().isVisible().catch(() => false);
  if (!visible) {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const pl = page.locator('aside >> text="Demo Project"');
    await pl.waitFor({ state: 'visible', timeout: 10000 });
    await pl.click();
    await page.waitForTimeout(2000);
  }
  await tabLink.scrollIntoViewIfNeeded();
  await tabLink.click({ timeout: 10000 });
  await waitForContent(page, waitTime);
}

// Scroll helper for tall tabs
async function captureWithBottomScroll(page: Page, name: string, suffix: string) {
  await capture(page, `${name}${suffix}`);
  const needsBottom = await page.evaluate(() => {
    const container = document.querySelector('.flex-1.min-h-0.overflow-y-auto') ||
                      document.querySelector('.flex-1.min-h-0 .overflow-y-auto');
    if (!container) return false;
    return container.scrollHeight > container.clientHeight * 1.5;
  });
  if (needsBottom) {
    await page.evaluate(() => {
      const container = document.querySelector('.flex-1.min-h-0.overflow-y-auto') ||
                        document.querySelector('.flex-1.min-h-0 .overflow-y-auto');
      if (container) container.scrollTo(0, container.scrollHeight);
    });
    await page.waitForTimeout(500);
    await capture(page, `${name}-bottom${suffix}`);
    await page.evaluate(() => {
      const container = document.querySelector('.flex-1.min-h-0.overflow-y-auto') ||
                        document.querySelector('.flex-1.min-h-0 .overflow-y-auto');
      if (container) container.scrollTo(0, 0);
    });
  }
}

// ===== Test suite =====

test.describe.serial('Demo screenshots', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: VP });
    page = await context.newPage();
    await loginAsDemo(page);
  });

  test.afterAll(async () => {
    await context.close();
  });

  // --- Dashboard tab screenshots ---

  const tabConfigs = [
    { name: 'overview', label: 'Overview', waitTime: 1500, tall: true },
    { name: 'pages', label: 'Pages', waitTime: 1000 },
    { name: 'sessions', label: 'Sessions', waitTime: 1000 },
    { name: 'engagement', label: 'Engagement', waitTime: 1000 },
    { name: 'attribution', label: 'Attribution', waitTime: 1000 },
    { name: 'custom-events', label: 'Custom Events', waitTime: 1000 },
    { name: 'funnels', label: 'Funnels', waitTime: 1000 },
    { name: 'cohorts', label: 'Cohorts', waitTime: 2000 },
    { name: 'analytics', label: 'Analytics', waitTime: 1000 },
    { name: 'journey-map', label: 'Journey Map', waitTime: 3000 },
    { name: 'performance', label: 'Performance', waitTime: 1000 },
    { name: 'errors', label: 'Errors', waitTime: 1000, tall: true },
    { name: 'data', label: 'Data', waitTime: 1000 },
    { name: 'settings', label: 'Settings', waitTime: 1000 },
  ];

  for (const tab of tabConfigs) {
    test(`screenshot: ${tab.label} tab`, async () => {
      await inBothThemes(page, async (suffix) => {
        await goToTab(page, tab.label, tab.waitTime);
        if (tab.tall) {
          await captureWithBottomScroll(page, tab.name, suffix);
        } else {
          await capture(page, `${tab.name}${suffix}`);
        }
      });
    });
  }

  // --- Errors: source filter states ---

  test('screenshot: errors source filters', async () => {
    await inBothThemes(page, async (suffix) => {
      await goToTab(page, 'Errors');

      const serverBtn = page.locator('button:has-text("Server")');
      if (await serverBtn.count() > 0 && await serverBtn.first().isVisible()) {
        await serverBtn.first().click();
        await waitForContent(page);
        await capture(page, `errors-server${suffix}`);
      }

      const clientBtn = page.locator('button:has-text("Client")');
      if (await clientBtn.count() > 0 && await clientBtn.first().isVisible()) {
        await clientBtn.first().click();
        await waitForContent(page);
        await capture(page, `errors-client${suffix}`);
      }

      // Reset to All
      const allBtn = page.locator('button:has-text("All")');
      if (await allBtn.count() > 0 && await allBtn.first().isVisible()) {
        await allBtn.first().click();
        await page.waitForTimeout(500);
      }
    });
  });

  // --- Errors: detail page ---

  test('screenshot: errors detail page', async () => {
    await inBothThemes(page, async (suffix) => {
      await goToTab(page, 'Errors');

      const errorRow = page.locator('tr.cursor-pointer').first();
      if (await errorRow.count() > 0 && await errorRow.isVisible()) {
        await errorRow.click();
        await waitForContent(page, 1000);
        await captureWithBottomScroll(page, 'errors-detail', suffix);
        await page.goBack();
        await page.waitForTimeout(1000);
      }
    });
  });

  // --- Errors: bug report expanded ---

  test('screenshot: bug report expanded', async () => {
    test.setTimeout(90000);

    // Save a bug report first (dark mode)
    await switchToDarkTheme(page);
    await goToTab(page, 'Errors');

    const errorRowBug = page.locator('tr.cursor-pointer').first();
    if (await errorRowBug.count() > 0 && await errorRowBug.isVisible()) {
      await errorRowBug.click();
      await waitForContent(page, 1000);

      const saveBugBtn = page.locator('button:has-text("Save Bug Report")');
      if (await saveBugBtn.count() > 0 && await saveBugBtn.isVisible()) {
        await saveBugBtn.click();
        await page.waitForTimeout(2000);
      }

      const backBtn = page.locator('button:has-text("Back to Errors"), a:has-text("Back to Errors")');
      if (await backBtn.count() > 0 && await backBtn.isVisible()) {
        await backBtn.click();
      } else {
        await page.goBack();
      }
      await waitForContent(page, 1500);
    }

    // Capture expanded bug report in both themes
    await inBothThemes(page, async (suffix) => {
      await goToTab(page, 'Errors');

      await page.evaluate(() => {
        const container = document.querySelector('.overflow-auto.custom-scrollbar');
        if (container) container.scrollTo(0, container.scrollHeight);
      });
      await page.waitForTimeout(1500);

      const savedHeading = page.locator('text=Saved Bug Reports');
      if (await savedHeading.count() > 0) {
        await savedHeading.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);

        const alreadyExpanded = await page.locator('.bug-report-grid').count() > 0;
        if (!alreadyExpanded) {
          await page.evaluate(() => {
            const headings = document.querySelectorAll('h3');
            for (const h of headings) {
              if (h.textContent?.trim() === 'Saved Bug Reports') {
                const card = h.closest('.bg-surface-card');
                if (card) {
                  const row = card.querySelector('.cursor-pointer');
                  if (row) { (row as HTMLElement).click(); return; }
                }
              }
            }
          });
          await page.waitForTimeout(2500);
        }

        await page.evaluate(() => {
          const container = document.querySelector('.overflow-auto.custom-scrollbar');
          if (container) container.scrollTo(0, container.scrollHeight);
        });
        await page.waitForTimeout(500);

        if (await page.locator('.bug-report-grid').count() > 0) {
          await capture(page, `bug-report-expanded${suffix}`);
        }
      }
    });
  });

  // --- Sessions: expanded ---

  test('screenshot: sessions expanded', async () => {
    await inBothThemes(page, async (suffix) => {
      await goToTab(page, 'Sessions', 1500);

      const sessionRow = page.locator('.bg-surface-card.border.border-border-default.rounded-lg .cursor-pointer, .bg-gray-800.border.border-gray-700.rounded-lg .cursor-pointer').first();
      if (await sessionRow.count() > 0) {
        await sessionRow.click();
        await page.waitForTimeout(1500);
        await capture(page, `sessions-expanded${suffix}`);
      }
    });
  });

  // --- Journey Map: 2D states ---

  test('screenshot: journey map 2D states', async () => {
    test.setTimeout(120000);

    await inBothThemes(page, async (suffix) => {
      await goToTab(page, 'Journey Map', 5000);
      // The JourneyMap component may not mount after navigating from a detail subpage.
      // If the 2D button isn't visible, reload to force proper mounting.
      const btn2DCheck = page.locator('button:text-is("2D")');
      if (!await btn2DCheck.isVisible().catch(() => false)) {
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(3000);
      }

      const btn2D = page.locator('button:text-is("2D")');
      const sankeyBtn = page.locator('button:text-is("Sankey")');
      const tableBtn = page.locator('button:text-is("Table")');
      const sankeyBars = page.locator('.from-indigo-600').first();

      await btn2D.waitFor({ state: 'visible', timeout: 30000 });

      // Wait for initial data
      await sankeyBars.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});

      // Helper to set panel state by checking DOM visibility
      const isSankeyOpen = () => sankeyBars.isVisible().catch(() => false);
      const isTableOpen = () => page.evaluate(() => {
        const panel = document.querySelector('.border-t.border-border-default.bg-surface-card');
        return panel ? panel.querySelector('table') !== null : false;
      });

      // 2D + none
      await btn2D.click();
      if (await isSankeyOpen()) { await sankeyBtn.click(); await page.waitForTimeout(300); }
      if (await isTableOpen()) { await tableBtn.click(); await page.waitForTimeout(300); }
      await page.waitForTimeout(1000);
      await capture(page, `journey-2d-none${suffix}`);

      // 2D + sankey
      await sankeyBtn.click();
      await page.waitForTimeout(300);
      await sankeyBars.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1000);
      await capture(page, `journey-2d-sankey${suffix}`);

      // 2D + table
      await sankeyBtn.click(); // close sankey
      await page.waitForTimeout(300);
      await tableBtn.click(); // open table
      await page.waitForTimeout(1000);
      await capture(page, `journey-2d-table${suffix}`);

      // Clean up: close table
      await tableBtn.click();
      await page.waitForTimeout(300);
    });
  });

  // --- Journey Map: 3D states ---

  test('screenshot: journey map 3D states', async () => {
    test.setTimeout(120000);

    await inBothThemes(page, async (suffix) => {
      await goToTab(page, 'Journey Map', 5000);

      const btn2D = page.locator('button:text-is("2D")');
      const btn3D = page.locator('button:text-is("3D")');
      const sankeyBtn = page.locator('button:text-is("Sankey")');
      const tableBtn = page.locator('button:text-is("Table")');
      const sankeyBars = page.locator('.from-indigo-600').first();

      await btn2D.waitFor({ state: 'visible', timeout: 30000 });

      await sankeyBars.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});

      const isSankeyOpen = () => sankeyBars.isVisible().catch(() => false);
      const isTableOpen = () => page.evaluate(() => {
        const panel = document.querySelector('.border-t.border-border-default.bg-surface-card');
        return panel ? panel.querySelector('table') !== null : false;
      });

      // 3D + none
      await btn3D.click();
      await page.waitForTimeout(1000);
      if (await isSankeyOpen()) { await sankeyBtn.click(); await page.waitForTimeout(300); }
      if (await isTableOpen()) { await tableBtn.click(); await page.waitForTimeout(300); }
      await page.waitForTimeout(1000);
      await capture(page, `journey-3d-none${suffix}`);

      // 3D + sankey
      await sankeyBtn.click();
      await page.waitForTimeout(300);
      await sankeyBars.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1000);
      await capture(page, `journey-3d-sankey${suffix}`);

      // 3D + table
      await sankeyBtn.click(); // close sankey
      await page.waitForTimeout(300);
      await tableBtn.click(); // open table
      await page.waitForTimeout(1000);
      await capture(page, `journey-3d-table${suffix}`);

      // Clean up: back to 2D, close table
      await btn2D.click();
      await tableBtn.click();
      await page.waitForTimeout(300);
    });
  });

  // --- Share modal ---

  test('screenshot: share modal', async () => {
    await inBothThemes(page, async (suffix) => {
      // Reload fresh to recover from any 3D rendering issues
      await page.goto('/');
      await page.waitForTimeout(3000);
      if (suffix === '-light') {
        await switchToLightTheme(page);
        await page.waitForTimeout(300);
      }

      const shareBtn = page.locator('button.sm\\:flex:has-text("Share")').first();
      if (await shareBtn.count() > 0 && await shareBtn.isVisible()) {
        await shareBtn.click();
        await page.waitForTimeout(1000);
        await capture(page, `share-modal${suffix}`);
        await page.locator('.fixed.inset-0').click({ position: { x: 10, y: 10 } });
        await page.waitForTimeout(500);
      }
    });
  });

  // --- Change password modal ---

  test('screenshot: change password modal', async () => {
    await inBothThemes(page, async (suffix) => {
      await page.setViewportSize(VP);
      await page.waitForTimeout(500);

      const userMenuBtn = page.locator('button[aria-label="User menu"]');
      if (await userMenuBtn.count() > 0 && await userMenuBtn.isVisible()) {
        await userMenuBtn.click();
        await page.waitForTimeout(500);

        const changePwBtn = page.locator('button:has-text("Change Password")');
        if (await changePwBtn.isVisible()) {
          await changePwBtn.click();
          await page.waitForTimeout(500);
          await capture(page, `change-password${suffix}`);

          const cancelBtn = page.locator('button:has-text("Cancel")');
          if (await cancelBtn.isVisible()) {
            await cancelBtn.click();
          } else {
            await page.keyboard.press('Escape');
          }
          await page.waitForTimeout(500);
        }
      }
    });
  });

  // --- Date range picker ---

  test('screenshot: date range picker', async () => {
    // Ensure we're on the dashboard (not login page)
    await page.goto('/');
    await page.waitForTimeout(2000);

    await inBothThemes(page, async (suffix) => {
      const datePickerBtn = page.locator('button:has-text("Last")').first();
      if (await datePickerBtn.count() > 0 && await datePickerBtn.isVisible()) {
        await datePickerBtn.click();
        await page.waitForTimeout(500);
        await capture(page, `date-range-picker${suffix}`);
        await page.locator('.fixed.inset-0.z-40').click();
        await page.waitForTimeout(300);
      }
    });
  });

  // --- API key management modal ---

  test('screenshot: api key management', async () => {
    await inBothThemes(page, async (suffix) => {
      const keyBtn = page.locator('button:has-text("Key")');
      if (await keyBtn.count() > 0 && await keyBtn.first().isVisible()) {
        await keyBtn.first().click();
        await page.waitForTimeout(500);
        await capture(page, `api-key-management${suffix}`);

        const closeBtn = page.locator('button:has-text("Close")');
        if (await closeBtn.count() > 0 && await closeBtn.first().isVisible()) {
          await closeBtn.first().click();
        } else {
          await page.keyboard.press('Escape');
        }
        await page.waitForTimeout(300);
      }
    });
  });

  // --- Login page (last — navigates away from dashboard) ---

  test('screenshot: login page', async () => {
    for (const theme of themes) {
      await page.goto('/login');
      await page.waitForTimeout(500);

      if (theme.name === 'light') {
        await page.evaluate(() => {
          localStorage.setItem('usage-tracker-theme', 'light');
          document.documentElement.classList.add('light');
          document.documentElement.style.colorScheme = 'light';
        });
      } else {
        await page.evaluate(() => {
          localStorage.setItem('usage-tracker-theme', 'dark');
          document.documentElement.classList.remove('light');
          document.documentElement.style.colorScheme = 'dark';
        });
      }
      await page.waitForTimeout(300);
      await capture(page, `login${theme.suffix}`);
    }

    // Re-login so any tests added after this still work
    await page.evaluate(() => {
      localStorage.setItem('usage-tracker-theme', 'dark');
      document.documentElement.classList.remove('light');
      document.documentElement.style.colorScheme = 'dark';
    });
    await loginAsDemo(page);
  });
});
