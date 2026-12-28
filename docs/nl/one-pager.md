---
layout: page
customLayout: one-pager
title: "Managementsamenvatting"
description: "Usage Tracker - Self-hosted webanalytics platform managementsamenvatting"
headerLabel: "Managementsamenvatting"
tagline: "Het self-hosted analytics Zwitsers zakmes voor het AI-tijdperk. Analytics, error tracking, performance monitoring, funnels en journey maps in een enkele tool."
whatTitle: "Wat is Usage Tracker?"
whatText: "<p>Usage Tracker is een self-hosted webanalytics platform dat Google&nbsp;Analytics en Sentry samenbrengt in &eacute;&eacute;n applicatie. Volledige controle over je data, zonder externe afhankelijkheden. AVG/GDPR-compliant out of the box: automatische PII-filtering, DNT/GPC-ondersteuning, opt-in tracking, rechten van betrokkenen-API, geen cookiebanner nodig. Privacy-first: geen session replay. De lichtgewicht SDK (~10&nbsp;KB gzipped) integreert met &eacute;&eacute;n regel code.</p>"
featuresTitle: "Kernfunctionaliteit (16+ modules)"
features:
  - "Real-time dashboard"
  - "Clickpatroonanalyse & engagement"
  - "Sessie-analyse"
  - "Journey maps & Sankey"
  - "Core Web Vitals"
  - "JS error tracking"
  - "Funnel- & cohortanalyse"
  - "Custom event tracking"
  - "Attribution & UTM"
  - "Trends, annotaties & anomaliedetectie"
  - "Geplande rapporten & export"
  - "Chat-alerts & uptime monitoring"
  - "Teambeheer & rollen"
  - "GeoIP & terugkerende bezoekers"
archTitle: "Architectuur"
archLabels:
  sdk: "SDK (~10KB)"
  api: "Fastify API"
  db: "PostgreSQL"
  ws: "WebSocket"
  dash: "Vue 3 Dashboard"
archNote: "Eén Docker-container op één poort, inclusief PostgreSQL. Maandelijks gepartitioneerde events-tabel."
integrationTitle: "Integratie"
integrationText: "Een regel code volstaat:"
integrationCode: '<span class="tag">&lt;script</span> <span class="attr">src</span>=<span class="val">"https://domain/t.js"</span> <span class="attr">data-key</span>=<span class="val">"KEY"</span><span class="tag">&gt;&lt;/script&gt;</span>'
screenshotTitle: "Dashboard Preview"
screenshots:
  - src: "/screenshots/overview.png"
    alt: "Dashboard donker thema"
    caption: "Donker"
  - src: "/screenshots/overview-light.png"
    alt: "Dashboard licht thema"
    caption: "Licht"
benefitsTitle: "Voordelen"
benefits:
  - title: "100% self-hosted"
    description: "Data blijft op uw eigen server"
    icon: "check"
  - title: "Volledig AVG/GDPR-compliant"
    description: "DNT/GPC-ondersteuning, rechten van betrokkenen-API, opt-in bezoeker-tracking, geen cookiebanner nodig"
    icon: "check"
  - title: "Alles-in-een, vervangt 7 tools"
    description: "Onbeperkt gebruik, geen per-seat of volumekosten"
    icon: "check"
  - title: "GeoIP & terugkerende bezoekers"
    description: "Landtracking zonder IP-opslag of fingerprinting"
    icon: "check"
securityTitle: "Beveiliging"
security:
  - "AVG/GDPR-compliant: PII-filtering, DNT/GPC, opt-in tracking, rechten van betrokkenen-API"
  - "TOTP 2FA + backup codes, JWT met stille refresh & account lockout"
  - "Rate limiting, CSP-headers, bcrypt hashing, versleutelde TOTP-secrets"
comparisonTitle: "Vergelijking"
comparisonHeaders: ["", "UT", "GA", "Plausible", "Sentry"]
comparisonRows:
  - ["Self-hosted", "check", "cross", "check", "partial"]
  - ["Error tracking", "check", "cross", "cross", "check"]
  - ["Funnels & journeys", "check", "cross", "cross", "cross"]
  - ["Geen cookies", "check", "cross", "check", "check"]
  - ["AVG/GDPR-compliant", "check", "partial", "check", "partial"]
  - ["GeoIP & attributie", "check", "partial", "check", "cross"]
quickstartTitle: "Aan de slag"
quickstartSteps:
  - "<code>git clone</code> + configureer <code>.env</code>"
  - "<code>npm run dev</code>"
  - "Snippet toevoegen aan uw site"
footerText: "Usage Tracker - Self-hosted webanalytics"
footerVersion: "Versie 1.0.0"
---
