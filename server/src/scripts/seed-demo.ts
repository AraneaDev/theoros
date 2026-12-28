import { query } from '../db.js';
import { hashPassword } from '../auth.js';
import { ensurePartitionsForRange } from '../services/partitionManager.js';
import dotenv from 'dotenv';
import crypto from 'node:crypto';

dotenv.config();

const seedDemo = async () => {
  const email = 'demo@example.com';
  const password = 'demo'; 

  try {
    console.log('Seeding advanced demo data...');

    // 1. Create Demo User
    let userId;
    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if ((existing.rowCount ?? 0) > 0) {
      userId = existing.rows[0].id;
    } else {
      const hash = await hashPassword(password);
      const res = await query(
        'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
        [email, hash, 'user']
      );
      userId = res.rows[0].id;
    }

    // 1b. Create Admin User
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@example.com';
    const adminPassword = process.env.ADMIN_PASSWORD || crypto.randomBytes(16).toString('base64url');
    const existingAdmin = await query('SELECT id FROM users WHERE email = $1', [adminEmail]);
    if ((existingAdmin.rowCount ?? 0) === 0) {
      const adminHash = await hashPassword(adminPassword);
      await query(
        'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
        [adminEmail, adminHash, 'admin']
      );
      console.log(`Admin user created: ${adminEmail}`);
    } else {
      // Reset admin 2FA and password for fresh test runs
      const adminHash = await hashPassword(adminPassword);
      await query(
        'UPDATE users SET totp_secret = NULL, totp_enabled = FALSE, backup_codes = NULL, password_hash = $1 WHERE email = $2',
        [adminHash, adminEmail]
      );
      console.log('Admin user reset (2FA cleared, password reset)');
    }
    if (!process.env.ADMIN_PASSWORD) {
      console.log(`ADMIN_PASSWORD is not set, generated one: ${adminPassword}`);
    }

    // 2. Create Project
    let projectId;
    let apiKey: string | null = null;
    const existingProj = await query('SELECT id FROM projects WHERE owner_id = $1 AND name = $2', [userId, 'Demo Project']);
    if ((existingProj.rowCount ?? 0) > 0) {
        projectId = existingProj.rows[0].id;
        console.log('Using existing Demo Project');
    } else {
        // Generate API key
        apiKey = crypto.randomBytes(16).toString('hex');
        const res = await query(
            'INSERT INTO projects (name, api_key, owner_id, is_demo) VALUES ($1, $2, $3, TRUE) RETURNING id',
            ['Demo Project', apiKey, userId]
        );
        projectId = res.rows[0].id;
        console.log(`Demo project created with API key: ${apiKey}`);
    }

    // Clear old data
    await query('DELETE FROM events WHERE project_id = $1', [projectId]);
    await query('DELETE FROM annotations WHERE project_id = $1', [projectId]);
    await query('DELETE FROM goals WHERE project_id = $1', [projectId]);
    await query('DELETE FROM funnels WHERE project_id = $1', [projectId]);
    await query('DELETE FROM event_definitions WHERE project_id = $1', [projectId]);
    await query('DELETE FROM webhooks WHERE project_id = $1', [projectId]);
    await query('DELETE FROM project_members WHERE project_id = $1 AND user_id != $2', [projectId, userId]);

    // 3. Generate Realistic Sessions
    const personas = [
        { name: 'Curious Visitor', flow: ['/', '/features', '/', '/pricing', '/features', 'exit'], weight: 0.2 },
        { name: 'Interested Lead', flow: ['/', '/pricing', '/signup', '/login', '/pricing', '/signup', 'exit'], weight: 0.15 },
        { name: 'Active User', flow: ['/login', '/dashboard', '/projects', '/dashboard', '/projects/1', '/dashboard', '/settings', 'exit'], weight: 0.25 },
        { name: 'Admin', flow: ['/login', '/admin/users', '/dashboard', '/admin/settings', '/admin/users', 'exit'], weight: 0.08 },
        { name: 'Blog Reader', flow: ['/', '/blog', '/blog/1', '/blog', '/blog/2', '/pricing', 'exit'], weight: 0.15 },
        // Bounce sessions (single pageview) to showcase bounce rate
        { name: 'Quick Bouncer', flow: ['/', 'exit'], weight: 0.1 },
        { name: 'Pricing Bouncer', flow: ['/pricing', 'exit'], weight: 0.07 }
    ];

    // Device types with viewport dimensions
    const devices = [
        { name: 'Desktop', w: 1920, h: 1080, weight: 0.55 },
        { name: 'Desktop Small', w: 1366, h: 768, weight: 0.15 },
        { name: 'Tablet', w: 768, h: 1024, weight: 0.12 },
        { name: 'Mobile', w: 375, h: 812, weight: 0.1 },
        { name: 'Mobile Android', w: 412, h: 915, weight: 0.08 }
    ];

    // Page-specific button clusters (simulated UI layout)
    // Using common CTA text that will aggregate nicely in "Top Clicked"
    const pageConfig: Record<string, Array<{label: string}>> = {
        '/': [
            {label: 'Get Started'},
            {label: 'Sign In'},
            {label: 'Learn More'},
            {label: 'View Demo'}
        ],
        '/features': [
            {label: 'Learn More'},
            {label: 'Try Free'},
            {label: 'Get Started'}
        ],
        '/pricing': [
            {label: 'Start Free Trial'},
            {label: 'Subscribe Now'},
            {label: 'Contact Sales'}
        ],
        '/signup': [
            {label: 'Create Account'},
            {label: 'Sign Up with Google'}
        ],
        '/login': [
            {label: 'Sign In'},
            {label: 'Forgot Password'},
            {label: 'Create Account'}
        ],
        '/dashboard': [
            {label: 'View Projects'},
            {label: 'Settings'},
            {label: 'Refresh Data'},
            {label: 'Notifications'}
        ],
        '/projects': [
            {label: 'Create Project'},
            {label: 'View Details'},
            {label: 'Edit Project'}
        ],
        '/blog': [
            {label: 'Read More'},
            {label: 'Subscribe'},
            {label: 'Share'}
        ],
        '/blog/1': [
            {label: 'Read More'},
            {label: 'Share'},
            {label: 'Subscribe'}
        ],
        '/blog/2': [
            {label: 'Read More'},
            {label: 'Share'}
        ],
        '/admin/users': [
            {label: 'Add User'},
            {label: 'Edit User'},
            {label: 'Delete'}
        ],
        '/admin/settings': [
            {label: 'Save Changes'},
            {label: 'Reset'}
        ],
        '/settings': [
            {label: 'Save Changes'},
            {label: 'Cancel'}
        ],
        '/projects/1': [
            {label: 'View Analytics'},
            {label: 'Edit Project'},
            {label: 'Delete'}
        ]
    };

    // Page-level performance baselines (ms for time metrics, decimal for CLS, ms for INP)
    const pagePerformanceBaseline: Record<string, { loadTime: number; fcp: number; lcp: number; cls: number; inp: number }> = {
        '/':               { loadTime: 1200, fcp: 500,  lcp: 1000, cls: 0.05, inp: 120 },
        '/features':       { loadTime: 1400, fcp: 600,  lcp: 1200, cls: 0.08, inp: 150 },
        '/pricing':        { loadTime: 1000, fcp: 400,  lcp: 900,  cls: 0.03, inp: 100 },
        '/signup':         { loadTime: 800,  fcp: 350,  lcp: 700,  cls: 0.02, inp: 80 },
        '/login':          { loadTime: 700,  fcp: 300,  lcp: 600,  cls: 0.01, inp: 70 },
        '/dashboard':      { loadTime: 2200, fcp: 800,  lcp: 1800, cls: 0.12, inp: 350 },
        '/projects':       { loadTime: 1800, fcp: 700,  lcp: 1500, cls: 0.1, inp: 280 },
        '/projects/1':     { loadTime: 1900, fcp: 750,  lcp: 1600, cls: 0.1, inp: 300 },
        '/settings':       { loadTime: 1100, fcp: 450,  lcp: 950,  cls: 0.04, inp: 130 },
        '/admin/users':    { loadTime: 1600, fcp: 650,  lcp: 1400, cls: 0.07, inp: 220 },
        '/admin/settings': { loadTime: 1300, fcp: 550,  lcp: 1100, cls: 0.05, inp: 160 },
        '/blog':           { loadTime: 1500, fcp: 600,  lcp: 1300, cls: 0.06, inp: 180 },
        '/blog/1':         { loadTime: 1600, fcp: 650,  lcp: 1400, cls: 0.08, inp: 200 },
        '/blog/2':         { loadTime: 1600, fcp: 650,  lcp: 1400, cls: 0.08, inp: 200 },
    };

    // Custom event configurations
    interface CustomEventConfig {
        name: string;
        pages: string[];
        personaNames: string[];
        probability: number;
        attributes: () => Record<string, string | number>;
    }

    const customEventConfigs: CustomEventConfig[] = [
        {
            name: 'signup_complete',
            pages: ['/signup'],
            personaNames: ['Interested Lead'],
            probability: 0.6,
            attributes: () => ({
                plan: pickOne(['free', 'free', 'free', 'pro']),
                source: pickOne(['organic', 'organic', 'referral', 'referral', 'social']),
            }),
        },
        {
            name: 'feature_used',
            pages: ['/dashboard', '/projects', '/projects/1'],
            personaNames: ['Active User', 'Admin'],
            probability: 0.7,
            attributes: () => ({
                feature: pickOne(['analytics', 'analytics', 'sessions', 'export']),
            }),
        },
        {
            name: 'upgrade_prompt_shown',
            pages: ['/dashboard', '/projects'],
            personaNames: ['Active User'],
            probability: 0.3,
            attributes: () => ({
                trigger: pickOne(['limit_reached', 'feature_gate', 'feature_gate', 'trial_expiry']),
            }),
        },
        {
            name: 'search',
            pages: ['/', '/features', '/blog', '/dashboard'],
            personaNames: ['Curious Visitor', 'Active User', 'Blog Reader'],
            probability: 0.25,
            attributes: () => ({
                query: pickOne(['analytics', 'pricing', 'session replay', 'integration', 'api']),
                results_count: String(Math.floor(Math.random() * 20)),
            }),
        },
        {
            name: 'export_data',
            pages: ['/dashboard', '/projects/1'],
            personaNames: ['Active User', 'Admin'],
            probability: 0.2,
            attributes: () => ({
                format: pickOne(['csv', 'csv', 'pdf']),
                rows: String(50 + Math.floor(Math.random() * 950)),
            }),
        },
        {
            name: 'share_link_created',
            pages: ['/dashboard', '/projects', '/projects/1'],
            personaNames: ['Active User', 'Admin'],
            probability: 0.15,
            attributes: () => ({
                type: pickOne(['public', 'team', 'team']),
            }),
        },
        {
            name: 'purchase_complete',
            pages: ['/pricing'],
            personaNames: ['Curious Visitor', 'Interested Lead'],
            probability: 0.35,
            attributes: () => ({
                plan: pickOne(['pro', 'pro', 'business', 'enterprise']),
                amount: pickOne(['29', '29', '79', '199']),
                currency: 'usd',
            }),
        },
        {
            name: 'newsletter_subscribe',
            pages: ['/blog'],
            personaNames: ['Blog Reader', 'Curious Visitor'],
            probability: 0.4,
            attributes: () => ({
                source: pickOne(['blog_sidebar', 'blog_footer', 'popup']),
            }),
        },
        {
            name: 'video_played',
            pages: ['/', '/features'],
            personaNames: ['Curious Visitor', 'Interested Lead'],
            probability: 0.25,
            attributes: () => ({
                video: pickOne(['product_tour', 'feature_overview', 'customer_testimonial']),
                duration: String(Math.floor(15 + Math.random() * 120)),
            }),
        },
    ];

    const totalSessions = 500;
    const HISTORY_DAYS = 60; // ~2 months of data

    // A fresh database only has partitions from the current month onwards
    const historyStart = new Date();
    historyStart.setDate(historyStart.getDate() - HISTORY_DAYS - 1);
    await ensurePartitionsForRange(historyStart, new Date());
    const now = new Date();

    // Referrer sources for context events
    const referrers = [
        'https://google.com/search?q=usage+tracker',
        'https://google.com/search?q=analytics+dashboard',
        'https://twitter.com/status/123456',
        'https://reddit.com/r/webdev',
        'https://news.ycombinator.com',
        'https://linkedin.com/feed',
        'https://facebook.com',
        '', // direct traffic
        '', // direct traffic (weighted more)
        ''
    ];

    // Client-side error definitions with realistic filenames and stacks
    const clientErrors = [
        { message: "TypeError: Cannot read properties of undefined (reading 'map')", filename: 'components/Dashboard.js', lineno: 142, colno: 18 },
        { message: 'ReferenceError: analytics is not defined', filename: 'lib/tracking.js', lineno: 37, colno: 5 },
        { message: 'NetworkError: Failed to fetch', filename: 'api/client.js', lineno: 89, colno: 12 },
        { message: "SyntaxError: Unexpected token '<'", filename: 'main.js', lineno: 1, colno: 1 },
        { message: 'RangeError: Maximum call stack size exceeded', filename: 'utils/deepClone.js', lineno: 8, colno: 10 },
        { message: "TypeError: Cannot set properties of null (setting 'innerHTML')", filename: 'components/Modal.js', lineno: 56, colno: 22 },
        { message: 'Unhandled Promise Rejection: ChunkLoadError: Loading chunk 7 failed', filename: 'webpack/runtime.js', lineno: 23, colno: 1 },
    ];

    // Server-side error definitions
    const serverErrors = [
        { message: 'PDOException: SQLSTATE[HY000] Connection refused', error_class: 'PDOException', endpoint: 'POST /api/users', http_status: 500, severity: 'fatal' as const, runtime: 'php-8.2.14' },
        { message: 'TypeError: Cannot read properties of null (reading "id")', error_class: 'TypeError', endpoint: 'GET /api/products', http_status: 500, severity: 'error' as const, runtime: 'node-20.11.0' },
        { message: 'ConnectionError: Connection pool exhausted', error_class: 'ConnectionError', endpoint: 'POST /api/checkout', http_status: 503, severity: 'fatal' as const, runtime: 'python-3.12.1' },
        { message: 'ValidationError: Invalid email format', error_class: 'ValidationError', endpoint: 'POST /api/signup', http_status: 422, severity: 'warning' as const, runtime: 'node-20.11.0' },
        { message: 'TimeoutError: Request timeout after 30s', error_class: 'TimeoutError', endpoint: 'GET /api/reports', http_status: 504, severity: 'error' as const, runtime: 'python-3.12.1' },
        { message: 'Unauthorized: JWT token expired', error_class: 'AuthenticationError', endpoint: 'GET /api/dashboard', http_status: 401, severity: 'warning' as const, runtime: 'node-20.11.0' },
        { message: 'OutOfMemoryError: Java heap space', error_class: 'OutOfMemoryError', endpoint: 'POST /api/import', http_status: 500, severity: 'fatal' as const, runtime: 'php-8.2.14' },
        { message: 'RateLimitExceeded: Too many requests', error_class: 'RateLimitError', endpoint: 'POST /api/webhooks', http_status: 429, severity: 'warning' as const, runtime: 'python-3.12.1' },
    ];

    // Helper to select weighted random item
    function selectWeighted<T extends { weight: number }>(items: T[]): T {
        const rand = Math.random();
        let cumulative = 0;
        for (const item of items) {
            cumulative += item.weight;
            if (rand < cumulative) {
                return item;
            }
        }
        return items[0]!;
    }

    function randomReferrer(): string {
        return referrers[Math.floor(Math.random() * referrers.length)]!;
    }

    function randomClientError() {
        return clientErrors[Math.floor(Math.random() * clientErrors.length)]!;
    }

    function pickOne<T>(items: T[]): T {
        return items[Math.floor(Math.random() * items.length)]!;
    }

    // Temporal drift: gradual improvement over the history window with spikes
    function performanceDriftMultiplier(daysAgo: number): number {
        // Older = slower (up to 25% worse at the start of the window)
        const improvement = 1 + (daysAgo / HISTORY_DAYS) * 0.25;
        // Performance regression spike around day 35 (simulates a bad deploy)
        const distFromSpike = Math.abs(daysAgo - 35);
        const spike = distFromSpike < 3 ? 1.4 - (distFromSpike * 0.15) : 1;
        return improvement * spike;
    }

    function jitter(base: number, variance: number): number {
        return base * (1 + (Math.random() - 0.5) * 2 * variance);
    }

    // Country codes with realistic traffic distribution
    const countries = [
        { code: 'US', weight: 0.35 },
        { code: 'GB', weight: 0.12 },
        { code: 'DE', weight: 0.1 },
        { code: 'FR', weight: 0.07 },
        { code: 'CA', weight: 0.06 },
        { code: 'AU', weight: 0.05 },
        { code: 'NL', weight: 0.04 },
        { code: 'IN', weight: 0.04 },
        { code: 'BR', weight: 0.04 },
        { code: 'JP', weight: 0.03 },
        { code: 'SE', weight: 0.03 },
        { code: 'ES', weight: 0.02 },
        { code: 'IT', weight: 0.02 },
        { code: 'PL', weight: 0.02 },
        { code: 'KR', weight: 0.01 },
    ];

    // Outbound link targets (realistic external links from the site)
    const outboundLinks = [
        { url: 'https://github.com/usage-tracker/usage-tracker', text: 'GitHub', pages: ['/', '/features'] },
        { url: 'https://docs.usage-tracker.io/getting-started', text: 'Documentation', pages: ['/', '/features', '/dashboard'] },
        { url: 'https://twitter.com/usagetracker', text: '@usagetracker', pages: ['/', '/blog'] },
        { url: 'https://status.usage-tracker.io', text: 'Status Page', pages: ['/dashboard', '/'] },
        { url: 'https://discord.gg/usage-tracker', text: 'Join Discord', pages: ['/', '/features', '/blog'] },
        { url: 'https://www.youtube.com/watch?v=demo123', text: 'Watch Tutorial', pages: ['/features', '/'] },
        { url: 'https://stackoverflow.com/questions/tagged/usage-tracker', text: 'Stack Overflow', pages: ['/features', '/dashboard'] },
        { url: 'https://dev.to/usagetracker/introducing-v2', text: 'Blog Post on Dev.to', pages: ['/blog'] },
        { url: 'https://npmjs.com/package/usage-tracker-sdk', text: 'NPM Package', pages: ['/features'] },
        { url: 'https://calendly.com/usage-tracker/demo', text: 'Book a Demo', pages: ['/pricing'] },
    ];

    // Batch insert buffer for performance
    const eventBatch: Array<[string, string, string, string, Record<string, unknown>, string | null, Date, string | null]> = [];
    const BATCH_SIZE = 500;

    async function flushBatch() {
        if (eventBatch.length === 0) return;
        const COLS = 8;
        const values: unknown[] = [];
        const placeholders: string[] = [];
        for (const [i, element] of eventBatch.entries()) {
            const base = i * COLS;
            placeholders.push(`($${base+1}, $${base+2}, $${base+3}, $${base+4}, $${base+5}, $${base+6}, $${base+7}, $${base+8})`);
            const e = element!;
            values.push(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7]);
        }
        await query(
            `INSERT INTO events (project_id, session_id, event_type, element_selector, payload, country_code, created_at, visitor_id) VALUES ${placeholders.join(', ')}`,
            values
        );
        eventBatch.length = 0;
    }

    let currentVisitorId: string | null = null;

    function bufferEvent(pid: string, sid: string, type: string, payload: Record<string, unknown>, selector: string, time: Date, countryCode: string | null = null) {
        eventBatch.push([pid, sid, type, selector, payload, countryCode, time, currentVisitorId]);
    }

    // Pre-generate a pool of visitor IDs so ~40% of sessions are "returning visitors"
    // (same visitor_id across multiple sessions)
    const VISITOR_POOL_SIZE = Math.round(totalSessions * 0.6); // 60% unique visitors
    const visitorPool: string[] = [];
    for (let v = 0; v < VISITOR_POOL_SIZE; v++) {
        visitorPool.push(crypto.randomUUID());
    }

    for (let i = 0; i < totalSessions; i++) {
        const persona = selectWeighted(personas);
        const device = selectWeighted(devices);
        const country = selectWeighted(countries);

        const daysAgo = Math.random() * HISTORY_DAYS;
        let currentTime = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
        const sessionId = `sess_${crypto.randomBytes(4).toString('hex')}`;
        // Pick a visitor_id from the pool — earlier indices get picked more often → returning visitors
        currentVisitorId = visitorPool[Math.floor(Math.random() * visitorPool.length)]!;

        // Send context event at session start
        const referrer = randomReferrer();
        bufferEvent(projectId, sessionId, 'context', {
            referrer: referrer || null,
            language: 'en-US',
            screenWidth: device.w,
            screenHeight: device.h,
            timezone: 'America/New_York',
            utmSource: Math.random() > 0.6 ? pickOne(['google', 'google', 'facebook', 'twitter', 'linkedin', 'newsletter']) : null,
            utmMedium: Math.random() > 0.6 ? pickOne(['cpc', 'cpc', 'organic', 'social', 'email', 'referral']) : null,
            utmCampaign: Math.random() > 0.7 ? pickOne(['summer_sale', 'product_launch', 'retargeting', 'brand_awareness', 'webinar_followup']) : null
        }, '', currentTime, country.code);

        let formStarted = false;

        for (const page of persona.flow) {
            if (page === 'exit') break;

            const url = `http://localhost:9000${page}`;
            bufferEvent(projectId, sessionId, 'pageview', { url }, '', currentTime, country.code);
            currentTime = addSeconds(currentTime, 1);

            // Performance event on every pageview with realistic baselines and temporal drift
            const perfBase = pagePerformanceBaseline[page] || { loadTime: 1200, fcp: 500, lcp: 1000, cls: 0.05, inp: 150 };
            const driftMult = performanceDriftMultiplier(daysAgo);
            bufferEvent(projectId, sessionId, 'performance', {
                url,
                loadTime: Math.round(jitter(perfBase.loadTime * driftMult, 0.15)),
                fcp: Math.round(jitter(perfBase.fcp * driftMult, 0.15)),
                lcp: Math.round(jitter(perfBase.lcp * driftMult, 0.15)),
                cls: Math.round(jitter(perfBase.cls * driftMult, 0.2) * 1000) / 1000,
                inp: Math.round(jitter(perfBase.inp * driftMult, 0.2)),
            }, '', currentTime, country.code);

            currentTime = addSeconds(currentTime, 2 + Math.random() * 8);

            // Scroll event (70% of non-bounce sessions)
            if (!persona.name.includes('Bouncer') && Math.random() < 0.7) {
                const depth = 25 + Math.floor(Math.random() * 4) * 25; // 25, 50, 75, or 100
                bufferEvent(projectId, sessionId, 'scroll', {
                    url,
                    depth,
                    maxDepth: depth,
                    viewportHeight: device.h,
                    contentHeight: device.h * (1.5 + Math.random() * 1.5)
                }, '', currentTime, country.code);
                currentTime = addSeconds(currentTime, 2);
            }

            // Form tracking on signup/login pages
            if ((page === '/signup' || page === '/login') && !formStarted && Math.random() < 0.8) {
                formStarted = true;
                const formStartTime = currentTime;
                bufferEvent(projectId, sessionId, 'form', {
                    formId: page === '/signup' ? 'signup-form' : 'login-form',
                    formName: page === '/signup' ? 'signup' : 'login',
                    action: 'start',
                    url,
                    fieldCount: page === '/signup' ? 4 : 2,
                    timeToComplete: null
                }, '', currentTime, country.code);
                currentTime = addSeconds(currentTime, 5 + Math.random() * 15);

                // 70% submit the form
                if (Math.random() < 0.7) {
                    bufferEvent(projectId, sessionId, 'form', {
                        formId: page === '/signup' ? 'signup-form' : 'login-form',
                        formName: page === '/signup' ? 'signup' : 'login',
                        action: 'submit',
                        url,
                        fieldCount: page === '/signup' ? 4 : 2,
                        timeToComplete: currentTime.getTime() - formStartTime.getTime()
                    }, '', currentTime, country.code);
                }
            }

            // Interaction (more likely for non-bounce sessions)
            const config = pageConfig[page];
            const interactionChance = persona.name.includes('Bouncer') ? 0.1 : 0.7;

            if (config && Math.random() < interactionChance) {
                const btn = config[Math.floor(Math.random() * config.length)]!;
                const type = page.includes('login') && Math.random() > 0.5 ? 'input' : 'click';

                bufferEvent(projectId, sessionId, type, {
                    text: btn.label,
                    name: btn.label.toLowerCase().replaceAll(/\s+/g, '_'),
                    url,
                    w: device.w,
                }, `button.${btn.label.replaceAll(/\s+/g, '-')}`, currentTime, country.code);

                currentTime = addSeconds(currentTime, 2);
            }

            // Rage clicks (~8% of sessions): rapid repeated clicks on the same button
            if (config && Math.random() < 0.08) {
                const rageBtn = config[Math.floor(Math.random() * config.length)]!;
                const rageSelector = `button.${rageBtn.label.replaceAll(/\s+/g, '-')}`;
                const rageClicks = 3 + Math.floor(Math.random() * 3); // 3-5 clicks
                for (let rc = 0; rc < rageClicks; rc++) {
                    bufferEvent(projectId, sessionId, 'click', {
                        text: rageBtn.label,
                        tagName: 'BUTTON',
                        url,
                        w: device.w,
                    }, rageSelector, currentTime, country.code);
                    currentTime = addSeconds(currentTime, 0.3 + Math.random() * 0.5); // 0.3-0.8s apart
                }
            }

            // Dead clicks (~15% of sessions): clicks on non-interactive elements
            if (Math.random() < 0.15) {
                const deadClickTargets: Record<string, Array<{selector: string, tagName: string}>> = {
                    '/': [
                        {selector: 'h1.hero-title', tagName: 'H1'},
                        {selector: 'div.feature-card', tagName: 'DIV'},
                        {selector: 'p.hero-subtitle', tagName: 'P'}
                    ],
                    '/features': [
                        {selector: 'h2.section-title', tagName: 'H2'},
                        {selector: 'div.feature-detail', tagName: 'DIV'},
                        {selector: 'span.feature-icon', tagName: 'SPAN'}
                    ],
                    '/pricing': [
                        {selector: 'h2.pricing-header', tagName: 'H2'},
                        {selector: 'div.plan-card', tagName: 'DIV'},
                        {selector: 'span.price-amount', tagName: 'SPAN'}
                    ],
                    '/blog': [
                        {selector: 'h2.post-title', tagName: 'H2'},
                        {selector: 'img.post-thumbnail', tagName: 'IMG'},
                        {selector: 'p.post-excerpt', tagName: 'P'}
                    ],
                    '/blog/1': [
                        {selector: 'h1.article-title', tagName: 'H1'},
                        {selector: 'img.article-hero', tagName: 'IMG'}
                    ],
                    '/blog/2': [
                        {selector: 'h1.article-title', tagName: 'H1'},
                        {selector: 'p.article-body', tagName: 'P'}
                    ],
                    '/dashboard': [
                        {selector: 'div.stats-card', tagName: 'DIV'},
                        {selector: 'h3.chart-title', tagName: 'H3'}
                    ],
                    '/projects': [
                        {selector: 'h2.page-title', tagName: 'H2'},
                        {selector: 'div.project-card', tagName: 'DIV'}
                    ],
                    '/signup': [
                        {selector: 'h1.form-title', tagName: 'H1'},
                        {selector: 'div.form-container', tagName: 'DIV'}
                    ],
                    '/login': [
                        {selector: 'h1.form-title', tagName: 'H1'},
                        {selector: 'div.form-container', tagName: 'DIV'}
                    ]
                };
                const targets = deadClickTargets[page];
                if (targets && targets.length > 0) {
                    const deadCount = 1 + Math.floor(Math.random() * 2); // 1-2 clicks
                    for (let dc = 0; dc < deadCount; dc++) {
                        const target = targets[Math.floor(Math.random() * targets.length)]!;
                        bufferEvent(projectId, sessionId, 'click', {
                            text: '',
                            tagName: target.tagName,
                            url,
                            w: device.w,
                        }, target.selector, currentTime, country.code);
                        currentTime = addSeconds(currentTime, 1 + Math.random() * 2);
                    }
                }
            }

            // Custom events (based on page + persona match)
            for (const ce of customEventConfigs) {
                if (ce.pages.includes(page) && ce.personaNames.includes(persona.name) && Math.random() < ce.probability) {
                    bufferEvent(projectId, sessionId, 'custom', {
                        name: ce.name,
                        ...ce.attributes(),
                    }, '', currentTime, country.code);
                    currentTime = addSeconds(currentTime, 1);
                }
            }

            // Outbound link clicks (~20% chance per page, matching available links)
            const pageOutbound = outboundLinks.filter(l => l.pages.includes(page));
            if (pageOutbound.length > 0 && Math.random() < 0.2) {
                const link = pickOne(pageOutbound);
                bufferEvent(projectId, sessionId, 'outbound', {
                    url: link.url,
                    text: link.text,
                    page: url,
                }, '', currentTime, country.code);
                currentTime = addSeconds(currentTime, 1);
            }

            currentTime = addSeconds(currentTime, 10 + Math.random() * 30);
        }

        // Occasional client error (5% of sessions)
        if (Math.random() < 0.05) {
            const errorPage = persona.flow.find(p => p !== 'exit') || '/';
            const ce = randomClientError();
            const errorUrl = `http://localhost:9000${errorPage}`;
            bufferEvent(projectId, sessionId, 'error', {
                source: 'client',
                message: ce.message,
                filename: ce.filename,
                lineno: ce.lineno,
                colno: ce.colno,
                stack: `${ce.message}\n    at render (${ce.filename}:${ce.lineno}:${ce.colno})\n    at updateComponent (vendor/framework.js:1842:16)\n    at callHook (vendor/framework.js:2901:7)\n    at ${errorUrl}`,
                url: errorUrl
            }, '', currentTime, country.code);
        }

        // Occasional server error (4% of sessions)
        if (Math.random() < 0.04) {
            const se = pickOne(serverErrors);
            bufferEvent(projectId, sessionId, 'error', {
                source: 'server',
                message: se.message,
                error_class: se.error_class,
                runtime: se.runtime,
                endpoint: se.endpoint,
                http_status: se.http_status,
                severity: se.severity,
                filename: `src/${se.endpoint.split(' ')[1]?.replace(/^\/api\//, '')}.ts`,
                lineno: Math.floor(Math.random() * 300) + 1,
                stack: `${se.error_class}: ${se.message}\n    at handler (src/${se.endpoint.split(' ')[1]?.replace(/^\/api\//, '')}.ts:${Math.floor(Math.random() * 300) + 1}:10)`,
                url: se.endpoint,
                request_id: `req-${Math.random().toString(36).slice(2, 10)}`,
            }, '', currentTime, country.code);
        }

        // Flush batch periodically
        if (eventBatch.length >= BATCH_SIZE) {
            await flushBatch();
        }

        if ((i + 1) % 100 === 0) {
            console.log(`  Progress: ${i + 1}/${totalSessions} sessions`);
        }
    }

    // Flush remaining events
    await flushBatch();

    console.log(`Generated ${totalSessions} sessions (~${HISTORY_DAYS} days) with:`);
    console.log('- Various device types (Desktop, Tablet, Mobile)');
    console.log('- Bounce sessions for bounce rate metrics');
    console.log(`- ${HISTORY_DAYS} days of data for weekly/monthly patterns`);
    console.log('- Click events with text for Top Clicked analytics');
    console.log('- Performance events on every pageview with temporal drift');
    console.log('- Custom events (signup, feature_used, search, export, etc.)');
    console.log('- Country codes on all events (15 countries, weighted distribution)');
    console.log('- Outbound link click events across pages');
    console.log('- Server-side errors (PHP, Node.js, Python) with endpoint/runtime metadata');

    // ===== Annotations =====
    const annotationData = [
      { daysAgo: 55, content: 'Initial product launch', category: 'deploy' },
      { daysAgo: 45, content: 'First 100 users milestone', category: 'other' },
      { daysAgo: 35, content: 'Deployed v2.0 (performance regression)', category: 'deploy' },
      { daysAgo: 28, content: 'Hotfix: reverted slow query', category: 'incident' },
      { daysAgo: 21, content: 'Launched new pricing page redesign', category: 'feature' },
      { daysAgo: 14, content: 'Google Ads campaign started', category: 'campaign' },
      { daysAgo: 7, content: 'Blog post went viral on Hacker News', category: 'campaign' },
      { daysAgo: 3, content: 'Fixed checkout bug causing drop-offs', category: 'incident' },
      { daysAgo: 1, content: 'Deployed performance optimizations', category: 'deploy' },
    ];
    for (const ann of annotationData) {
      const ts = new Date(now.getTime() - ann.daysAgo * 86400000);
      await query(
        `INSERT INTO annotations (project_id, user_id, timestamp, content, category)
         VALUES ($1, $2, $3, $4, $5)`,
        [projectId, userId, ts, ann.content, ann.category]
      );
    }
    console.log(`  Created ${annotationData.length} annotations`);

    // ===== Goals =====
    const goalData = [
      { name: 'Signup completed', goal_type: 'custom_event', match_pattern: 'signup_complete', match_mode: 'exact' },
      { name: 'Visited pricing', goal_type: 'pageview', match_pattern: '/pricing', match_mode: 'contains' },
      { name: 'CTA click', goal_type: 'click', match_pattern: '.cta-btn', match_mode: 'contains' },
      { name: 'Feature used', goal_type: 'custom_event', match_pattern: 'feature_used', match_mode: 'exact' },
    ];
    for (const g of goalData) {
      await query(
        `INSERT INTO goals (project_id, name, goal_type, match_pattern, match_mode)
         VALUES ($1, $2, $3, $4, $5)`,
        [projectId, g.name, g.goal_type, g.match_pattern, g.match_mode]
      );
    }
    console.log(`  Created ${goalData.length} goals`);

    // ===== Funnels =====
    const funnelData = [
      {
        name: 'Signup Funnel',
        description: 'Tracks visitor journey from homepage to successful signup',
        steps: [
          { type: 'pageview', match: 'http://localhost:9000/', label: 'Visit Homepage', matchMode: 'exact' },
          { type: 'pageview', match: '/signup', label: 'View Signup Page', matchMode: 'contains' },
          { type: 'form', match: 'signup', label: 'Submit Signup Form', matchMode: 'contains' },
          { type: 'custom', match: 'signup_complete', label: 'Signup Complete' },
        ],
        time_window_seconds: 3600,
      },
      {
        name: 'Purchase Journey',
        description: 'Tracks pricing page visits through to purchase',
        steps: [
          { type: 'pageview', match: '/pricing', label: 'Visit Pricing', matchMode: 'contains' },
          { type: 'click', match: 'Subscribe Now', label: 'Click Subscribe', matchMode: 'contains' },
          { type: 'custom', match: 'purchase_complete', label: 'Purchase Complete' },
        ],
        time_window_seconds: 1800,
      },
      {
        name: 'Feature Exploration',
        description: 'Visitors who explore features from the homepage',
        steps: [
          { type: 'pageview', match: 'http://localhost:9000/', label: 'Visit Homepage', matchMode: 'exact' },
          { type: 'pageview', match: '/features', label: 'Explore Features', matchMode: 'contains' },
          { type: 'pageview', match: '/pricing', label: 'View Pricing', matchMode: 'contains' },
        ],
        time_window_seconds: 7200,
      },
    ];
    for (const f of funnelData) {
      await query(
        `INSERT INTO funnels (project_id, name, description, steps, time_window_seconds, strict_order, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [projectId, f.name, f.description, JSON.stringify(f.steps), f.time_window_seconds, true, userId]
      );
    }
    console.log(`  Created ${funnelData.length} funnels`);

    // ===== Event Definitions =====
    const eventDefinitions = [
      { name: 'signup_complete', display_name: 'Signup Complete', description: 'User completed the registration form', category: 'Conversion', color: '#22c55e', is_conversion: true },
      { name: 'purchase_complete', display_name: 'Purchase Complete', description: 'User completed a purchase on the pricing page', category: 'Conversion', color: '#10b981', is_conversion: true },
      { name: 'feature_used', display_name: 'Feature Used', description: 'User interacted with a specific product feature', category: 'Engagement', color: '#6366f1', is_conversion: false },
      { name: 'upgrade_prompt_shown', display_name: 'Upgrade Prompt Shown', description: 'Upgrade prompt was displayed to user', category: 'Growth', color: '#f59e0b', is_conversion: false },
      { name: 'search', display_name: 'Search Performed', description: 'User performed a search query', category: 'Engagement', color: '#8b5cf6', is_conversion: false },
      { name: 'export_data', display_name: 'Data Exported', description: 'User exported data to CSV or PDF', category: 'Engagement', color: '#06b6d4', is_conversion: false },
      { name: 'share_link_created', display_name: 'Share Link Created', description: 'User created a shareable link', category: 'Engagement', color: '#ec4899', is_conversion: false },
      { name: 'newsletter_subscribe', display_name: 'Newsletter Subscribe', description: 'User subscribed to the newsletter', category: 'Conversion', color: '#14b8a6', is_conversion: true },
      { name: 'video_played', display_name: 'Video Played', description: 'User played an embedded video', category: 'Engagement', color: '#f97316', is_conversion: false },
    ];
    for (const ed of eventDefinitions) {
      await query(
        `INSERT INTO event_definitions (project_id, name, display_name, description, category, color, is_conversion)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [projectId, ed.name, ed.display_name, ed.description, ed.category, ed.color, ed.is_conversion]
      );
    }
    console.log(`  Created ${eventDefinitions.length} event definitions`);

    // ===== Webhooks =====
    const webhookData = [
      { url: 'https://hooks.example.com/usage-tracker/alerts', events: ['error:spike', 'uptime:silent', 'anomaly:traffic', 'anomaly:performance', 'anomaly:conversion'], secret: 'whsec_demo_secret_123' },
      { url: 'https://hooks.example.com/usage-tracker/conversions', events: ['goal:completed'], secret: 'whsec_demo_secret_456' },
    ];
    for (const wh of webhookData) {
      await query(
        `INSERT INTO webhooks (project_id, url, secret, events, enabled)
         VALUES ($1, $2, $3, $4, $5)`,
        [projectId, wh.url, wh.secret, wh.events, true]
      );
    }
    console.log(`  Created ${webhookData.length} webhooks`);

    // ===== Project Member =====
    // Add admin as a viewer on the demo project for team collaboration demo
    const adminUser = await query('SELECT id FROM users WHERE email = $1', [process.env.ADMIN_EMAIL || 'admin@example.com']);
    if ((adminUser.rowCount ?? 0) > 0) {
      const adminId = adminUser.rows[0].id;
      await query(
        `INSERT INTO project_members (project_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (project_id, user_id) DO NOTHING`,
        [projectId, adminId, 'viewer']
      );
      console.log('  Added admin as project member (viewer)');
    }

    // ===== System Logs =====
    // Seed realistic log entries for the admin Logs tab
    const logServices = ['migrate', 'seed', 'ingest-buffer', 'retention', 'uptime-checker', 'error-spike-detector', 'partition-manager', 'webhook-recovery', 'wal', 'auth', 'settings', 'websocket'];
    const logLevels = ['debug', 'info', 'info', 'info', 'info', 'warn', 'warn', 'error'];
    const logMessages: Record<string, string[]> = {
      'migrate': ['All migrations are up to date', 'Running migration 042_system_logs', 'Migration applied', 'Migrations completed'],
      'seed': ['Admin user created', 'No ADMIN_PASSWORD set. Generated random admin password (development only)'],
      'ingest-buffer': ['Flushed batch to database', 'Buffer at 80% capacity', 'Backpressure activated', 'Batch insert complete'],
      'retention': ['Scheduler started (runs every 24h, first run in 60s)', 'Partition-based cleanup complete', 'Log cleanup complete'],
      'uptime-checker': ['Project activity detected', 'Project silent for 2h', 'Health check passed'],
      'error-spike-detector': ['Spike detected: 15 errors in 5min window', 'Error rate normalized', 'Monitoring started'],
      'partition-manager': ['Created partition events_2026_03', 'All partitions up to date', 'Partition check complete'],
      'webhook-recovery': ['Started (interval=15m)', 'Webhook probe failed', 'Webhook recovered after probe'],
      'wal': ['Recovered events from WAL', 'Skipping malformed line'],
      'auth': ['Token verification failed'],
      'settings': ['Failed to load settings from DB, using defaults'],
      'websocket': ['Client connected', 'Client disconnected', 'Subscription added'],
    };

    const logRows: string[] = [];
    const logParams: unknown[] = [];
    let logIdx = 1;
    const logNow = Date.now();

    for (let i = 0; i < 200; i++) {
      const service = logServices[Math.floor(Math.random() * logServices.length)]!;
      const level = logLevels[Math.floor(Math.random() * logLevels.length)]!;
      const messages = logMessages[service] || ['Operation completed'];
      const message = messages[Math.floor(Math.random() * messages.length)];
      const createdAt = new Date(logNow - Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString();
      const meta = level === 'error' ? JSON.stringify({ err: 'Connection timeout' }) : JSON.stringify({});

      logRows.push(`($${logIdx}, $${logIdx + 1}, $${logIdx + 2}, $${logIdx + 3}, $${logIdx + 4})`);
      logParams.push(level, service, message, meta, createdAt);
      logIdx += 5;
    }

    await query(
      `INSERT INTO system_logs (level, service, message, meta, created_at) VALUES ${logRows.join(', ')}`,
      logParams
    );
    console.log('  Seeded 200 system log entries');

    process.exit(0);

  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

function addSeconds(date: Date, seconds: number) {
    return new Date(date.getTime() + seconds * 1000);
}

seedDemo();