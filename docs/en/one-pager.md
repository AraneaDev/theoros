---
layout: page
customLayout: one-pager
title: "Executive Summary"
description: "Usage Tracker - Self-hosted web analytics platform executive summary"
headerLabel: "Executive Summary"
tagline: "The self-hosted analytics swiss army knife for the age of AI. Analytics, error tracking, performance monitoring, funnels, and journey maps in a single tool."
whatTitle: "What is Usage Tracker?"
whatText: "<p>Usage Tracker is a self-hosted web analytics platform that combines Google&nbsp;Analytics and Sentry into one application. Full data ownership, no external dependencies. GDPR/AVG compliant out of the box: automatic PII filtering, DNT/GPC support, opt-in tracking, data subject rights API, no cookie banner needed. Privacy-first: no session replay. The lightweight SDK (~10&nbsp;KB gzipped) integrates with a single line of code.</p>"
featuresTitle: "Core Functionality (16+ modules)"
features:
  - "Real-time dashboard"
  - "Click pattern analysis & engagement"
  - "Session analysis"
  - "Journey maps & Sankey"
  - "Core Web Vitals"
  - "JS error tracking"
  - "Funnel & cohort analysis"
  - "Custom event tracking"
  - "Attribution & UTM"
  - "Trends, annotations & anomalies"
  - "Scheduled reports & export"
  - "Chat alerts & uptime monitoring"
  - "Team management & roles"
  - "GeoIP & returning visitors"
archTitle: "Architecture"
archLabels:
  sdk: "SDK (~10KB)"
  api: "Fastify API"
  db: "PostgreSQL"
  ws: "WebSocket"
  dash: "Vue 3 Dashboard"
archNote: "One Docker container on one port, PostgreSQL included. Monthly partitioned events table."
integrationTitle: "Integration"
integrationText: "Get up and running with a single line of code:"
integrationCode: '<span class="tag">&lt;script</span> <span class="attr">src</span>=<span class="val">"https://domain/t.js"</span> <span class="attr">data-key</span>=<span class="val">"KEY"</span><span class="tag">&gt;&lt;/script&gt;</span>'
screenshotTitle: "Dashboard Preview"
screenshots:
  - src: "/screenshots/overview.png"
    alt: "Dashboard dark theme"
    caption: "Dark"
  - src: "/screenshots/overview-light.png"
    alt: "Dashboard light theme"
    caption: "Light"
benefitsTitle: "Key Benefits"
benefits:
  - title: "100% self-hosted"
    description: "Data never leaves your infrastructure"
    icon: "check"
  - title: "Fully GDPR/AVG compliant"
    description: "DNT/GPC support, data subject rights API, opt-in visitor tracking, no cookie banner needed"
    icon: "check"
  - title: "All-in-one, replaces 7 tools"
    description: "Unlimited usage, no per-seat or volume charges"
    icon: "check"
  - title: "GeoIP & returning visitors"
    description: "Country tracking without IP storage or fingerprinting"
    icon: "check"
securityTitle: "Security"
security:
  - "GDPR/AVG compliant: PII filtering, DNT/GPC, opt-in tracking, data subject rights API"
  - "TOTP 2FA + backup codes, JWT with silent refresh & account lockout"
  - "Rate limiting, CSP headers, bcrypt hashing, encrypted TOTP secrets"
comparisonTitle: "Comparison"
comparisonHeaders: ["", "UT", "GA", "Plausible", "Sentry"]
comparisonRows:
  - ["Self-hosted", "check", "cross", "check", "partial"]
  - ["Error tracking", "check", "cross", "cross", "check"]
  - ["Funnels & journeys", "check", "cross", "cross", "cross"]
  - ["No cookies", "check", "cross", "check", "check"]
  - ["GDPR/AVG compliant", "check", "partial", "check", "partial"]
  - ["GeoIP & attribution", "check", "partial", "check", "cross"]
quickstartTitle: "Getting Started"
quickstartSteps:
  - "<code>git clone</code> + configure <code>.env</code>"
  - "<code>npm run dev</code>"
  - "Add the snippet to your site"
footerText: "Usage Tracker - Self-hosted web analytics"
footerVersion: "Version 1.0.0"
---
