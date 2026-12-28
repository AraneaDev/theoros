#!/usr/bin/env npx tsx
/**
 * Demo Event Generator
 *
 * Sends fake events to test the real-time dashboard functionality.
 *
 * Usage:
 *   npx tsx scripts/demo-events.ts [options]
 *
 * Options:
 *   --key <api_key>    API key (auto-fetches from DB if not provided)
 *   --interval <ms>    Delay between event batches (default: 2000)
 *   --batch <n>        Events per batch (default: 1-3 random)
 *   --url <url>        Ingest endpoint URL (default: http://localhost:9000/ingest)
 *   --once             Send one batch and exit
 *
 * Example:
 *   npx tsx scripts/demo-events.ts --interval 1000
 *   npx tsx scripts/demo-events.ts --key abc123 --once
 */

import { execSync } from 'child_process';
import pg from 'pg';

async function getApiKeyFromDbDirect(): Promise<{ key: string; name: string } | null> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;

  const client = new pg.Client({ connectionString: databaseUrl });
  try {
    await client.connect();
    const result = await client.query('SELECT name, api_key FROM projects WHERE is_demo = TRUE LIMIT 1');
    if (result.rows.length > 0) {
      return { name: result.rows[0].name, key: result.rows[0].api_key };
    }
    return null;
  } catch {
    return null;
  } finally {
    await client.end();
  }
}

function getApiKeyFromDocker(): { key: string; name: string } | null {
  try {
    // Query the database via Docker to get the first project's API key
    const result = execSync(
      `docker exec usage-tracker-app-1 ut psql -t -A -c "SELECT name, api_key FROM projects WHERE is_demo = TRUE LIMIT 1;"`,
      { encoding: 'utf-8', timeout: 5000, stdio: ['pipe', 'pipe', 'pipe'] }
    ).trim();

    if (!result) {
      return null;
    }

    // Parse result (format: "name|api_key")
    const [name, key] = result.split('|');
    if (name && key) {
      return { name, key };
    }
    return null;
  } catch {
    // Docker or psql command failed
    return null;
  }
}

async function getApiKeyFromDb(): Promise<{ key: string; name: string } | null> {
  // First try direct database connection (works inside container)
  const directResult = await getApiKeyFromDbDirect();
  if (directResult) return directResult;

  // Fall back to docker exec (works from host)
  return getApiKeyFromDocker();
}

let API_KEY: string | null = null;

// Detect if running inside container (DATABASE_URL is set)
const isInsideContainer = !!process.env.DATABASE_URL;

// Parse options
const args = process.argv.slice(2);
let interval = 2000;
let batchSize: number | null = null;
// Inside the container the server listens on its own port, not the published one
let ingestUrl = isInsideContainer ? `http://127.0.0.1:${process.env.PORT || 3000}/ingest` : 'http://localhost:9000/ingest';
let once = false;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  const nextArg = args[i + 1];
  if (arg === '--key' && nextArg) {
    API_KEY = nextArg;
    i++;
  } else if (arg === '--interval' && nextArg) {
    interval = parseInt(nextArg, 10);
    i++;
  } else if (arg === '--batch' && nextArg) {
    batchSize = parseInt(nextArg, 10);
    i++;
  } else if (arg === '--url' && nextArg) {
    ingestUrl = nextArg;
    i++;
  } else if (arg === '--once') {
    once = true;
  } else if (arg === '--help' || arg === '-h') {
    console.log(`
Demo Event Generator - Sends fake events to test real-time dashboard

Usage: npx tsx scripts/demo-events.ts [options]

Options:
  --key <api_key>    API key (auto-fetches from DB if not provided)
  --interval <ms>    Delay between event batches (default: 2000)
  --batch <n>        Events per batch (default: 1-3 random)
  --url <url>        Ingest endpoint URL (default: http://localhost:9000/ingest)
  --once             Send one batch and exit
  --help, -h         Show this help message
`);
    process.exit(0);
  }
}

// Auto-fetch API key if not provided (async IIFE to handle await)
async function initApiKey() {
  if (!API_KEY) {
    console.log('🔑 No API key provided, fetching from database...');
    const dbResult = await getApiKeyFromDb();
    if (!dbResult) {
      console.error('❌ Could not fetch demo project API key from database.');
      console.error('   Make sure Docker containers are running and the demo project exists (run seed first).');
      console.error('   Or provide a key manually: --key <api_key>');
      process.exit(1);
    }
    API_KEY = dbResult.key;
    console.log(`   Found project: "${dbResult.name}"`);
  }
}

// Demo data - matches seed-demo.ts exactly
const BASE_URL = 'http://localhost:9000';

// Pages from seed data
const PAGES = [
  '/',
  '/features',
  '/pricing',
  '/signup',
  '/login',
  '/dashboard',
  '/projects',
  '/projects/1',
  '/blog',
  '/blog/1',
  '/blog/2',
  '/settings',
  '/admin/users',
  '/admin/settings',
];

// Click targets matching seed data's pageConfig
const PAGE_BUTTONS: Record<string, Array<{ text: string; selector: string }>> = {
  '/': [
    { text: 'Get Started', selector: 'button.Get-Started' },
    { text: 'Sign In', selector: 'button.Sign-In' },
    { text: 'Learn More', selector: 'button.Learn-More' },
    { text: 'View Demo', selector: 'button.View-Demo' },
  ],
  '/features': [
    { text: 'Learn More', selector: 'button.Learn-More' },
    { text: 'Try Free', selector: 'button.Try-Free' },
    { text: 'Get Started', selector: 'button.Get-Started' },
  ],
  '/pricing': [
    { text: 'Start Free Trial', selector: 'button.Start-Free-Trial' },
    { text: 'Subscribe Now', selector: 'button.Subscribe-Now' },
    { text: 'Contact Sales', selector: 'button.Contact-Sales' },
  ],
  '/signup': [
    { text: 'Create Account', selector: 'button.Create-Account' },
    { text: 'Sign Up with Google', selector: 'button.Sign-Up-with-Google' },
  ],
  '/login': [
    { text: 'Sign In', selector: 'button.Sign-In' },
    { text: 'Forgot Password', selector: 'button.Forgot-Password' },
    { text: 'Create Account', selector: 'button.Create-Account' },
  ],
  '/dashboard': [
    { text: 'View Projects', selector: 'button.View-Projects' },
    { text: 'Settings', selector: 'button.Settings' },
    { text: 'Refresh Data', selector: 'button.Refresh-Data' },
    { text: 'Notifications', selector: 'button.Notifications' },
  ],
  '/projects': [
    { text: 'Create Project', selector: 'button.Create-Project' },
    { text: 'View Details', selector: 'button.View-Details' },
    { text: 'Edit Project', selector: 'button.Edit-Project' },
  ],
  '/projects/1': [
    { text: 'View Analytics', selector: 'button.View-Analytics' },
    { text: 'Edit Project', selector: 'button.Edit-Project' },
    { text: 'Delete', selector: 'button.Delete' },
  ],
  '/blog': [
    { text: 'Read More', selector: 'button.Read-More' },
    { text: 'Subscribe', selector: 'button.Subscribe' },
    { text: 'Share', selector: 'button.Share' },
  ],
  '/blog/1': [
    { text: 'Read More', selector: 'button.Read-More' },
    { text: 'Share', selector: 'button.Share' },
    { text: 'Subscribe', selector: 'button.Subscribe' },
  ],
  '/blog/2': [
    { text: 'Read More', selector: 'button.Read-More' },
    { text: 'Share', selector: 'button.Share' },
  ],
  '/settings': [
    { text: 'Save Changes', selector: 'button.Save-Changes' },
    { text: 'Cancel', selector: 'button.Cancel' },
  ],
  '/admin/users': [
    { text: 'Add User', selector: 'button.Add-User' },
    { text: 'Edit User', selector: 'button.Edit-User' },
    { text: 'Delete', selector: 'button.Delete' },
  ],
  '/admin/settings': [
    { text: 'Save Changes', selector: 'button.Save-Changes' },
    { text: 'Reset', selector: 'button.Reset' },
  ],
};

// Input fields for login/signup pages
const INPUT_FIELDS = [
  { selector: 'input#email', name: 'email', type: 'email', id: 'email' },
  { selector: 'input#password', name: 'password', type: 'password', id: 'password' },
  { selector: 'input#name', name: 'name', type: 'text', id: 'name' },
];

// Referrer sources for context events
const REFERRERS = [
  'https://google.com/search?q=usage+tracker',
  'https://google.com/search?q=analytics+dashboard',
  'https://twitter.com/status/123456',
  'https://reddit.com/r/webdev',
  'https://news.ycombinator.com',
  'https://linkedin.com/feed',
  '', // direct traffic
  '', // direct traffic (weighted more)
];

// Client-side error messages
const ERROR_MESSAGES = [
  'TypeError: Cannot read property of undefined',
  'ReferenceError: x is not defined',
  'NetworkError: Failed to fetch',
  'SyntaxError: Unexpected token',
  'RangeError: Maximum call stack size exceeded',
  'TypeError: null is not an object',
  'Error: API request failed with status 500',
  'ChunkLoadError: Loading chunk 3 failed',
];

// Server-side error definitions
const SERVER_ERRORS = [
  { message: 'PDOException: SQLSTATE[HY000] Connection refused', error_class: 'PDOException', endpoint: 'POST /api/users', http_status: 500, severity: 'fatal' as const, runtime: 'php-8.2.14' },
  { message: 'TypeError: Cannot read properties of null (reading "id")', error_class: 'TypeError', endpoint: 'GET /api/products', http_status: 500, severity: 'error' as const, runtime: 'node-20.11.0' },
  { message: 'ConnectionError: Connection pool exhausted', error_class: 'ConnectionError', endpoint: 'POST /api/checkout', http_status: 503, severity: 'fatal' as const, runtime: 'python-3.12.1' },
  { message: 'ValidationError: Invalid email format', error_class: 'ValidationError', endpoint: 'POST /api/signup', http_status: 422, severity: 'warning' as const, runtime: 'node-20.11.0' },
  { message: 'TimeoutError: Request timeout after 30s', error_class: 'TimeoutError', endpoint: 'GET /api/reports', http_status: 504, severity: 'error' as const, runtime: 'python-3.12.1' },
  { message: 'Unauthorized: JWT token expired', error_class: 'AuthenticationError', endpoint: 'GET /api/dashboard', http_status: 401, severity: 'warning' as const, runtime: 'node-20.11.0' },
];


// Device types matching seed data
const VIEWPORTS = [
  { w: 1920, h: 1080, weight: 0.55 }, // Desktop
  { w: 1366, h: 768, weight: 0.15 },  // Desktop Small
  { w: 768, h: 1024, weight: 0.12 },  // Tablet
  { w: 375, h: 812, weight: 0.10 },   // Mobile iPhone
  { w: 412, h: 915, weight: 0.08 },   // Mobile Android
];

// Utilities
function randomItem<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)] as T;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function weightedRandomItem<T extends { weight: number }>(arr: readonly T[]): T {
  const total = arr.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of arr) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return arr[arr.length - 1] as T;
}

function generateSessionId(): string {
  return `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Event generators - match tracker.ts payload format exactly
function generatePageview(pagePath: string) {
  // Tracker only sends URL in pageview payload
  return {
    type: 'pageview',
    selector: '',
    payload: {
      url: `${BASE_URL}${pagePath}`,
    },
  };
}

function generateClick(pagePath: string, viewport: { w: number; h: number }) {
  // Get buttons for this page, or use a generic click
  const buttons = PAGE_BUTTONS[pagePath] || PAGE_BUTTONS['/'];
  const button = randomItem(buttons || [{ text: 'Click', selector: 'button' }]);

  // Parse selector to get tagName and className
  const selectorParts = button.selector.split('.');
  const tagName = selectorParts[0]?.toUpperCase() || 'BUTTON';
  const className = selectorParts.slice(1).join(' ') || '';

  return {
    type: 'click',
    selector: button.selector,
    payload: {
      tagName,
      id: '',
      className,
      text: button.text,
      url: `${BASE_URL}${pagePath}`,
      w: viewport.w,
    },
  };
}

function generateInput(pagePath: string) {
  const field = randomItem(INPUT_FIELDS);

  return {
    type: 'input',
    selector: field.selector,
    payload: {
      tagName: 'INPUT',
      id: field.id,
      name: field.name,
      type: field.type,
      url: `${BASE_URL}${pagePath}`,
    },
  };
}

function generateContext(viewport: { w: number; h: number }) {
  const referrer = randomItem(REFERRERS);
  return {
    type: 'context',
    selector: '',
    payload: {
      referrer: referrer || null,
      language: 'en-US',
      screenWidth: viewport.w,
      screenHeight: viewport.h,
      timezone: 'America/New_York',
      utmSource: Math.random() > 0.7 ? 'google' : null,
      utmMedium: Math.random() > 0.7 ? 'cpc' : null,
      utmCampaign: Math.random() > 0.9 ? 'summer_sale' : null,
    },
  };
}

function generateScroll(pagePath: string, viewport: { w: number; h: number }) {
  const depth = randomItem([25, 50, 75, 90, 100]);
  const contentHeight = viewport.h * (1.5 + Math.random() * 1.5);
  return {
    type: 'scroll',
    selector: '',
    payload: {
      url: `${BASE_URL}${pagePath}`,
      depth,
      maxDepth: depth,
      viewportHeight: viewport.h,
      contentHeight: Math.round(contentHeight),
    },
  };
}

function generatePerformance(pagePath: string) {
  return {
    type: 'performance',
    selector: '',
    payload: {
      url: `${BASE_URL}${pagePath}`,
      loadTime: Math.round(800 + Math.random() * 2500),
      fcp: Math.round(400 + Math.random() * 1200),
      lcp: Math.round(800 + Math.random() * 2000),
      cls: Math.round(Math.random() * 0.25 * 1000) / 1000,
    },
  };
}

function generateError(pagePath: string) {
  return {
    type: 'error',
    selector: '',
    payload: {
      source: 'client',
      message: randomItem(ERROR_MESSAGES),
      filename: 'app.js',
      lineno: randomInt(1, 500),
      colno: randomInt(1, 100),
      stack: null,
      url: `${BASE_URL}${pagePath}`,
    },
  };
}

function generateServerError() {
  const se = randomItem(SERVER_ERRORS);
  const file = `src/${se.endpoint.split(' ')[1]?.replace(/^\/api\//, '')}.ts`;
  const line = randomInt(1, 300);
  return {
    type: 'error',
    selector: '',
    payload: {
      source: 'server',
      message: se.message,
      error_class: se.error_class,
      runtime: se.runtime,
      endpoint: se.endpoint,
      http_status: se.http_status,
      severity: se.severity,
      filename: file,
      lineno: line,
      stack: `${se.error_class}: ${se.message}\n    at handler (${file}:${line}:10)`,
      url: se.endpoint,
      request_id: `req-${Math.random().toString(36).slice(2, 10)}`,
    },
  };
}

function generateForm(pagePath: string, action: 'start' | 'submit', startTime?: number) {
  const formId = pagePath === '/signup' ? 'signup-form' : 'login-form';
  const formName = pagePath === '/signup' ? 'signup' : 'login';
  const fieldCount = pagePath === '/signup' ? 4 : 2;

  return {
    type: 'form',
    selector: `form#${formId}`,
    payload: {
      formId,
      formName,
      action,
      url: `${BASE_URL}${pagePath}`,
      fieldCount,
      timeToComplete: action === 'submit' && startTime ? Date.now() - startTime : null,
    },
  };
}

// Generate a batch of related events (simulating user journey)
function generateEventBatch(count: number) {
  const sessionId = generateSessionId();
  const viewport = weightedRandomItem(VIEWPORTS);
  const events: any[] = [];

  // Start with context event (session start)
  events.push(generateContext(viewport));

  // First pageview with performance metrics
  let currentPage = randomItem(PAGES);
  events.push(generatePageview(currentPage));
  events.push(generatePerformance(currentPage));

  // Track form state for login/signup
  let formStartTime: number | null = null;

  // Add more events
  for (let i = 3; i < count + 3; i++) {
    const eventType = Math.random();

    if (eventType < 0.25) {
      // Navigate to new page (25%)
      currentPage = randomItem(PAGES);
      events.push(generatePageview(currentPage));

      // Sometimes add scroll event after viewing page (60%)
      if (Math.random() < 0.6) {
        events.push(generateScroll(currentPage, viewport));
      }
    } else if (eventType < 0.60) {
      // Click (35%) - slightly reduced to make room for more errors
      events.push(generateClick(currentPage, viewport));
    } else if (eventType < 0.75) {
      // Input/Form (15%) - only on login/signup pages
      if (currentPage === '/login' || currentPage === '/signup') {
        // Start form if not started
        if (!formStartTime) {
          events.push(generateForm(currentPage, 'start'));
          formStartTime = Date.now();
        }
        events.push(generateInput(currentPage));
        // 50% chance to submit after input
        if (Math.random() < 0.5) {
          events.push(generateForm(currentPage, 'submit', formStartTime));
          formStartTime = null;
        }
      } else {
        events.push(generateClick(currentPage, viewport));
      }
    } else if (eventType < 0.88) {
      // Scroll (13%)
      events.push(generateScroll(currentPage, viewport));
    } else if (eventType < 0.94) {
      // Client error (6%)
      events.push(generateError(currentPage));
    } else {
      // Server error (6%)
      events.push(generateServerError());
    }
  }

  return { sessionId, events };
}

// Send events to ingest endpoint
async function sendEvents(sessionId: string, events: any[]) {
  try {
    const response = await fetch(ingestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': API_KEY!,
      },
      body: JSON.stringify({ sessionId, events }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error(`❌ Error: ${response.status} - ${error}`);
      return false;
    }

    const result = await response.json();
    return result.success;
  } catch (err) {
    console.error(`❌ Network error:`, err);
    return false;
  }
}

// Format event for display
function formatEvent(event: any): string {
  switch (event.type) {
    case 'pageview':
      return `📄 ${event.payload.url}`;
    case 'click':
      return `🖱️  Click: "${event.payload.text}" at (${event.payload.x}, ${event.payload.y})`;
    case 'input':
      return `⌨️  Input: ${event.payload.name} (${event.payload.type})`;
    case 'context':
      return `🌐 Context: ${event.payload.referrer || 'direct'} (${event.payload.screenWidth}x${event.payload.screenHeight})`;
    case 'scroll':
      return `📜 Scroll: ${event.payload.depth}% depth on ${event.payload.url}`;
    case 'performance':
      return `⚡ Performance: ${event.payload.loadTime}ms load, FCP=${event.payload.fcp}ms, LCP=${event.payload.lcp}ms`;
    case 'error':
      return event.payload.source === 'server'
        ? `❌ Server Error: [${event.payload.runtime}] ${event.payload.endpoint} - ${event.payload.message}`
        : `❌ Client Error: ${event.payload.message}`;
    case 'form':
      return `📝 Form: ${event.payload.action} "${event.payload.formName}"`;
    default:
      return `❓ ${event.type}`;
  }
}

// Main loop
async function main() {
  // Initialize API key (fetches from DB if not provided via --key)
  await initApiKey();

  console.log('🚀 Demo Event Generator');
  console.log(`   Target: ${ingestUrl}`);
  console.log(`   Interval: ${interval}ms`);
  console.log(`   Mode: ${once ? 'Single batch' : 'Continuous'}`);
  console.log('');

  let totalEvents = 0;
  let batchCount = 0;

  const sendBatch = async () => {
    const count = batchSize ?? randomInt(1, 3);
    const { sessionId, events } = generateEventBatch(count);

    console.log(`\n📦 Batch #${++batchCount} (${events.length} events) - Session: ${sessionId.slice(0, 20)}...`);
    events.forEach(e => console.log(`   ${formatEvent(e)}`));

    const success = await sendEvents(sessionId, events);

    if (success) {
      totalEvents += events.length;
      console.log(`   ✅ Sent! (Total: ${totalEvents} events)`);
    }
  };

  if (once) {
    await sendBatch();
  } else {
    console.log('Press Ctrl+C to stop\n');

    // Send first batch immediately
    await sendBatch();

    // Continue sending
    setInterval(sendBatch, interval);
  }
}

main().catch(console.error);
