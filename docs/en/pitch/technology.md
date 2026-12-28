---
title: Built to Last
description: Technology stack, performance architecture, and security features of Usage Tracker
---

# Built to Last

Whether you are building your next web app with AI assistance or maintaining a portfolio of established products, Usage Tracker is built on proven, modern technologies chosen for reliability, performance, and long-term maintainability. No exotic stacks, no bleeding-edge experiments. Just solid engineering that your team can trust and extend.

<FeatureGrid>
<FeatureCard title="Browser SDK (~10 KB gzipped)" icon="code">
A lightweight tracking script with zero dependencies. It handles automatic event detection and intelligent batching while keeping its impact on page performance near zero.
</FeatureCard>
<FeatureCard title="Fastify Server" icon="server">
A fast Node.js server built with TypeScript, backed by PostgreSQL, with WebSocket real-time updates and a comprehensive REST API.
</FeatureCard>
<FeatureCard title="Vue 3 Dashboard" icon="layout-dashboard">
A modern SPA with reactive components, Chart.js visualizations, 3D force-directed graphs, and responsive design that works on every screen size.
</FeatureCard>
<FeatureCard title="Docker Deployment" icon="container">
Fully containerized with Docker Compose. One command starts the complete platform.
</FeatureCard>
</FeatureGrid>

### Performance & Scalability

<FeatureGrid>
<FeatureCard title="Query cache" icon="zap">
Expensive queries are cached in memory, so repeated dashboard views load instantly.
</FeatureCard>
<FeatureCard title="Optimized Queries" icon="search">
Partial indexes and monthly table partitioning keep response times fast, even when you are working with millions of events.
</FeatureCard>
<FeatureCard title="TypeScript SDK Types" icon="file-code">
Full type declarations for the SDK give your developers autocomplete and type checking for `tracker.track()` and all configuration options.
</FeatureCard>
<FeatureCard title="sendBeacon & Batching" icon="radio">
The SDK uses `navigator.sendBeacon()` on page unload and adaptive batch processing to minimize network requests without losing data.
</FeatureCard>
</FeatureGrid>

### Security

<FeatureGrid>
<FeatureCard title="Two-Factor Authentication" icon="lock-keyhole">
TOTP-based 2FA with backup codes, configurable for all users and enabled by default. Your accounts are protected from day one.
</FeatureCard>
<FeatureCard title="JWT & bcrypt" icon="key">
Secure authentication with JWT tokens, silent token refresh, bcrypt password hashing (12 rounds), and automatic session invalidation.
</FeatureCard>
<FeatureCard title="Role-based Access" icon="users">
Admin, owner, editor, viewer. Fine-grained permissions per project and per user make it easy to share access without giving away the keys.
</FeatureCard>
<FeatureCard title="Rate Limiting & CORS" icon="shield">
Built-in protection against brute-force attacks with rate limiting per endpoint and configurable CORS rules.
</FeatureCard>
<FeatureCard title="API Key Rotation" icon="rotate-cw">
Rotate API keys with optional expiration dates. The dashboard tracks key age and warns you when expiration is approaching.
</FeatureCard>
<FeatureCard title="Contract Testing" icon="test-tube">
A shared TypeScript contract validates the SDK&#x2194;Server interface. Automated tests prevent incompatible changes from reaching production.
</FeatureCard>
</FeatureGrid>

<ScreenshotPair dark="/screenshots/admin-users.png" light="/screenshots/admin-users-light.png" caption="Admin panel with user management, invitations, settings, and data retention configuration." />
