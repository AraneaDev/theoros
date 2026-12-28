---
layout: page
customLayout: pitch-deck
title: "Pitch Deck"
description: "Usage Tracker - Self-hosted web analytics platform pitch deck"
slides:
  - type: title
    title: "Usage Tracker"
    subtitle: "Self-hosted web analytics platform"
    badges: ["Self-hosted", "Privacy-first", "Real-time", "All-in-one"]

  - type: problem
    title: "Your data belongs to you.<br>Not to Google."
    items:
      - icon: "lock"
        title: "Privacy"
        description: "Every page view, every click, every session goes straight to someone else's servers when you use SaaS analytics"
      - icon: "dollar-sign"
        title: "Cost"
        description: "Per-seat licenses and data volume caps start small, but they add up fast as your team and traffic grow"
      - icon: "puzzle"
        title: "Fragmentation"
        description: "You need one tool for analytics, another for errors, and yet another for performance. None of them talk to each other"
      - icon: "cpu"
        title: "AI acceleration"
        description: "AI makes it trivial to ship new web apps. But every app needs analytics, and stitching together tools for each one does not scale"

  - type: solution
    title: "The solution"
    subtitle: "One platform. Your swiss army knife for web analytics. Fully self-managed."
    badges: ["SDK ~10KB", "Fastify API", "PostgreSQL", "One container", "WebSocket", "Vue Dashboard"]

  - type: tracking
    title: "What gets tracked"
    subtitle: "Everything that matters, automatically. No configuration required."
    items:
      - icon: "book-open"
        title: "Pageviews & navigation"
      - icon: "mouse-pointer"
        title: "Click tracking & pattern analysis"
      - icon: "bar-chart"
        title: "Scroll depth (25%, 50%, 75%, 90%, 100%)"
      - icon: "clipboard-edit"
        title: "Form interactions"
      - icon: "alert-triangle"
        title: "JavaScript errors + stack traces"
      - icon: "heart-pulse"
        title: "Core Web Vitals (LCP, FCP, CLS)"
      - icon: "star"
        title: "Custom events"
      - icon: "link"
        title: "UTM & attribution tracking"
      - icon: "external-link"
        title: "Outbound link clicks"
      - icon: "globe"
        title: "GeoIP country detection"
      - icon: "users"
        title: "Returning visitors"

  - type: screenshots
    title: "The dashboard"
    subtitle: "Every insight your team needs, in one place."
    pair:
      dark: "/screenshots/overview.png"
      light: "/screenshots/overview-light.png"
      caption: "Real-time visitor stats, charts, and top pages"
    tabs: ["Overview", "Pages", "Sessions", "Engagement", "Attribution", "Custom Events", "Funnels", "Analytics", "Journey Map", "Performance", "Errors", "Cohorts", "Data", "Settings"]

  - type: screenshots
    title: "Sessions & engagement"
    subtitle: "See exactly what your visitors are doing, and where they get stuck."
    screenshots:
      - dark: "/screenshots/sessions.png"
        light: "/screenshots/sessions-light.png"
        caption: "Session overview with timeline"
      - dark: "/screenshots/engagement.png"
        light: "/screenshots/engagement-light.png"
        caption: "Click patterns, scroll depth, and form analysis"

  - type: screenshots
    title: "User journey & performance"
    subtitle: "Follow every visitor's path through your site and pinpoint pages that need to be faster."
    screenshots:
      - dark: "/screenshots/journey-2d-sankey.png"
        light: "/screenshots/journey-2d-sankey-light.png"
        caption: "Sankey diagram of visitor flows"
      - dark: "/screenshots/performance.png"
        light: "/screenshots/performance-light.png"
        caption: "Core Web Vitals monitoring"

  - type: screenshots
    title: "Funnels & attribution"
    subtitle: "From first visit to conversion, understand every step of the path and where people drop off."
    screenshots:
      - dark: "/screenshots/funnels.png"
        light: "/screenshots/funnels-light.png"
        caption: "Multi-step funnel analysis"
      - dark: "/screenshots/attribution.png"
        light: "/screenshots/attribution-light.png"
        caption: "UTM & channel attribution"

  - type: screenshots
    title: "Custom events & analytics"
    subtitle: "Track the events that matter most to your business and spot trends as they develop."
    screenshots:
      - dark: "/screenshots/custom-events.png"
        light: "/screenshots/custom-events-light.png"
        caption: "Custom event tracking & attributes"
      - dark: "/screenshots/analytics.png"
        light: "/screenshots/analytics-light.png"
        caption: "Trend analysis & data aggregation"

  - type: screenshots
    title: "Engagement & errors"
    subtitle: "Catch rage clicks, measure scroll depth, monitor form behavior, and track errors in real time."
    screenshots:
      - dark: "/screenshots/engagement.png"
        light: "/screenshots/engagement-light.png"
        caption: "Scroll depth, rage clicks & dead clicks"
      - dark: "/screenshots/errors.png"
        light: "/screenshots/errors-light.png"
        caption: "Error frequency & stack traces"

  - type: screenshots
    title: "Cohorts & error details"
    subtitle: "Track visitor retention over time and drill into every error with full context."
    screenshots:
      - dark: "/screenshots/cohorts.png"
        light: "/screenshots/cohorts-light.png"
        caption: "Weekly retention cohort matrix"
      - dark: "/screenshots/errors-detail.png"
        light: "/screenshots/errors-detail-light.png"
        caption: "Error detail page with trend & sessions"

  - type: screenshots
    title: "Project management & webhooks"
    subtitle: "Manage API keys, monitor uptime, get instant alerts in Slack, Discord, Teams, or Google Chat, and collaborate across your team."
    screenshots:
      - dark: "/screenshots/settings.png"
        light: "/screenshots/settings-light.png"
        caption: "Settings, API keys & webhooks"
      - dark: "/screenshots/overview-bottom.png"
        light: "/screenshots/overview-bottom-light.png"
        caption: "Goals, devices & annotations"

  - type: security
    title: "Security & GDPR/AVG compliance"
    subtitle: "Fully GDPR/AVG compliant. Privacy by design, not by promise."
    items:
      - icon: "check"
        title: "Fully GDPR/AVG compliant, no cookie banner needed in default config"
      - icon: "check"
        title: "DNT & Global Privacy Control respected by default"
      - icon: "check"
        title: "Built-in data subject rights API (access and erasure)"
      - icon: "check"
        title: "Visitor tracking opt-in only, no persistent IDs without consent"
      - icon: "check"
        title: "Automatic PII filtering (client-side, before data leaves the browser)"
      - icon: "check"
        title: "Configurable data retention with automatic cleanup"
      - icon: "check"
        title: "No cookies, no external services, data stays on your server"
      - icon: "check"
        title: "GeoIP: IP processed transiently, only country code stored"
      - icon: "check"
        title: "TOTP 2FA + backup codes, JWT auth & bcrypt hashing"
      - icon: "check"
        title: "Rate limiting, account lockout & CSP headers"
      - icon: "check"
        title: "No cookie banner needed in the default configuration"
      - icon: "check"
        title: "Audit-logged erasure requests for compliance records"

  - type: integration
    title: "Integration in 1 line"
    subtitle: "One line of code. Done."
    code: '&lt;script src=&quot;https://your-domain.com/t.js&quot; data-key=&quot;API-KEY&quot;&gt;&lt;/script&gt;'
    customEvents: "Want to track custom events? Use tracker.track('name', { data })"

  - type: comparison
    title: "Competitive advantage"
    subtitle: "See how one platform stacks up against your entire analytics toolkit."
    headers: ["", "Usage Tracker", "Google Analytics", "Plausible", "Sentry"]
    rows:
      - feature: "Self-hosted"
        values: ["check", "cross", "check", "Optional"]
      - feature: "No cookies"
        values: ["check", "cross", "check", "N/A"]
      - feature: "GDPR/AVG compliant"
        values: ["check", "Partial", "check", "Partial"]
      - feature: "Error tracking"
        values: ["check", "cross", "cross", "check"]
      - feature: "Performance (Web Vitals)"
        values: ["check", "Limited", "cross", "check"]
      - feature: "Funnel analysis"
        values: ["check", "check", "cross", "cross"]
      - feature: "Attribution / UTM"
        values: ["check", "check", "Limited", "cross"]
      - feature: "Journey maps"
        values: ["check", "cross", "cross", "cross"]
      - feature: "Custom events"
        values: ["check", "check", "check", "check"]
      - feature: "GeoIP country detection"
        values: ["check", "cross", "check", "check"]
      - feature: "Outbound link tracking"
        values: ["check", "cross", "check", "check"]
      - feature: "Returning visitors"
        values: ["check", "cross", "check", "check"]
      - feature: "Dark/light theme"
        values: ["check", "cross", "check", "cross"]
      - feature: "Unlimited data"
        values: ["check", "Capped", "check", "Capped"]
      - feature: "Cost"
        values: ["Server only", "\"Free\" + data", "$$/mo", "$$$/mo"]

  - type: start
    title: "Get started"
    subtitle: "Up and running in under 5 minutes. Seriously."
    steps:
      - title: "1. Clone & configure"
        description: "Grab the repository and set your environment variables."
        code: "git clone && cp .env.example .env"
      - title: "2. Launch the application"
        description: "One command spins up the entire platform with Docker Compose."
        code: "npm run dev"
      - title: "3. Add the snippet"
        description: "Drop the tracking script into the head of your website and you're live."
        code: '&lt;script src=&quot;...t.js&quot;&gt;&lt;/script&gt;'

  - type: closing
    title: "Usage Tracker"
    subtitle: "The swiss army knife for web analytics in the age of AI. Your data. Your infrastructure. No compromises."
---
