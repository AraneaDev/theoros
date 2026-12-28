import type { Page } from '@playwright/test';
import { generateSync } from 'otplib';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

export const BASE_URL = process.env.BASE_URL || 'http://localhost:9000';
export const DEMO_EMAIL = 'demo@example.com';
export const DEMO_PASSWORD = 'demo';
export const ADMIN_EMAIL = 'admin@example.com';
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

// Persist TOTP secret across spec files so 2FA verify works after initial setup
const TOTP_SECRET_FILE = join(__dirname, '..', '.admin-totp-secret');

function saveAdminSecret(secret: string) {
  writeFileSync(TOTP_SECRET_FILE, secret);
}

function loadAdminSecret(): string {
  if (existsSync(TOTP_SECRET_FILE)) {
    return readFileSync(TOTP_SECRET_FILE, 'utf-8').trim();
  }
  return '';
}

/**
 * Login as the demo user and select the Demo Project.
 * Retries up to 2 times if the sidebar doesn't appear.
 */
export async function loginAsDemo(page: Page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto('/login');
    // Wait for initial async work (demo auto-fill check) to settle
    await page.waitForLoadState('networkidle');
    await page.fill('input[type="email"]', DEMO_EMAIL);
    await page.fill('input[type="password"]', DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    const projectLink = page.locator('aside >> text="Demo Project"');
    try {
      await projectLink.waitFor({ state: 'visible', timeout: 20000 });
      await projectLink.click();
      await page.waitForTimeout(2000);
      return;
    } catch {
      if (attempt === 2) throw new Error('Login failed after 3 attempts: "Demo Project" not visible in sidebar');
    }
  }
}

/**
 * Login as the admin user, completing 2FA setup or verification as needed.
 * Persists the TOTP secret to disk so subsequent spec files can use it.
 * @param page - Playwright page
 * @param knownSecret - If provided, used for 2FA verification instead of env/file
 * @param onSetup - Called while the 2FA setup page is open
 * @returns The TOTP secret (empty string if unavailable)
 */
export async function loginAsAdmin(page: Page, knownSecret?: string, onSetup?: () => Promise<void>): Promise<string> {
  await page.goto('/login');

  // Wait for the demo auto-fill to finish (Login.vue prefills demo creds on localhost)
  // so it doesn't overwrite our admin credentials after we fill them.
  await page.waitForLoadState('networkidle');

  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', ADMIN_PASSWORD);
  await page.click('button[type="submit"]');

  await page.waitForTimeout(5000);
  const url = page.url();

  if (url.includes('/2fa/setup')) {
    // Fresh seed: 2FA not yet configured
    await page.waitForSelector('.select-all', { timeout: 30000 });
    const secret = (await page.locator('.select-all').textContent())!.trim();
    await onSetup?.();

    const code = generateSync({ secret });
    await page.locator('input[maxlength="6"]').fill(code);
    await page.click('button[type="submit"]');

    // Wait for backup codes page (bcrypt hashing takes time)
    await page.waitForSelector('text=Continue', { timeout: 20000 });
    await page.waitForTimeout(500);
    await page.click('button:has-text("Continue")');
    await page.waitForTimeout(5000);

    saveAdminSecret(secret);
    return secret;
  } else if (url.includes('/2fa/verify')) {
    const secret = knownSecret || process.env.ADMIN_TOTP_SECRET || loadAdminSecret();
    if (secret) {
      const code = generateSync({ secret });
      // Verify page uses maxlength="8" (accepts backup codes too)
      await page.waitForSelector('input[inputmode="numeric"]', { timeout: 10000 });
      await page.locator('input[inputmode="numeric"]').fill(code);
      await page.click('button[type="submit"]');
      await page.waitForTimeout(5000);
      return secret;
    }
    return '';
  }

  // No 2FA required (shouldn't happen with current implementation)
  await page.waitForTimeout(3000);
  return '';
}

/**
 * Login as admin and return the JWT token from localStorage.
 * @returns Object with auth token and TOTP secret
 */
export async function getAdminToken(page: Page): Promise<{ token: string; secret: string }> {
  const secret = await loginAsAdmin(page);
  // Wait for auth token to appear in localStorage (may take time after 2FA)
  let token: string | null = null;
  for (let i = 0; i < 20; i++) {
    token = await page.evaluate(() => localStorage.getItem('auth_token'));
    if (token) break;
    await page.waitForTimeout(1000);
  }
  if (!token) throw new Error('No auth token found in localStorage after admin login');
  return { token, secret };
}

/**
 * Login as the demo user and return the JWT token + Demo Project ID.
 */
export async function getDemoToken(page: Page): Promise<{ token: string; projectId: string }> {
  await loginAsDemo(page);
  const token = await page.evaluate(() => localStorage.getItem('auth_token'));
  if (!token) throw new Error('No auth token found in localStorage after demo login');
  const res = await fetch(`${BASE_URL}/api/v1/projects`, {
    headers: { 'Authorization': `Bearer ${token}`, 'Origin': BASE_URL },
  });
  const data = await res.json();
  const demo = data.data?.find((p: { name: string }) => p.name === 'Demo Project');
  if (!demo) throw new Error('Demo Project not found');
  return { token, projectId: demo.id };
}
