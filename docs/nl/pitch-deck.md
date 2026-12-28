---
layout: page
customLayout: pitch-deck
title: "Pitch Deck"
description: "Usage Tracker - Self-hosted webanalytics platform pitch deck"
slides:
  - type: title
    title: "Usage Tracker"
    subtitle: "Self-hosted webanalytics platform"
    badges: ["Self-hosted", "Privacy-first", "Real-time", "All-in-one"]

  - type: problem
    title: "Uw data hoort bij u.<br>Niet bij Google."
    items:
      - icon: "lock"
        title: "Privacy"
        description: "SaaS-analytics stuurt al uw gebruikersdata naar externe servers. U verliest de regie."
      - icon: "dollar-sign"
        title: "Kosten"
        description: "Per-seat licenties en datavolume-limieten lopen bij groei razendsnel op"
      - icon: "puzzle"
        title: "Fragmentatie"
        description: "Aparte tools voor analytics, errors en performance. Data in silo's, geen samenhangend beeld."
      - icon: "cpu"
        title: "AI-versnelling"
        description: "AI maakt het eenvoudig om nieuwe webapplicaties live te zetten. Maar elke app heeft analytics nodig, en voor elke app losse tools aan elkaar knopen schaalt niet"

  - type: solution
    title: "De oplossing"
    subtitle: "Eén platform. Uw Zwitsers zakmes voor webanalytics. Volledig in eigen beheer."
    badges: ["SDK ~10KB", "Fastify API", "PostgreSQL", "Eén container", "WebSocket", "Vue Dashboard"]

  - type: tracking
    title: "Wat wordt bijgehouden"
    subtitle: "Automatisch, zonder configuratie."
    items:
      - icon: "book-open"
        title: "Pageviews & navigatie"
      - icon: "mouse-pointer"
        title: "Click tracking & patroonanalyse"
      - icon: "bar-chart"
        title: "Scroll depth (25%, 50%, 75%, 90%, 100%)"
      - icon: "clipboard-edit"
        title: "Formulierinteracties"
      - icon: "alert-triangle"
        title: "JavaScript fouten + stack traces"
      - icon: "heart-pulse"
        title: "Core Web Vitals (LCP, FCP, CLS)"
      - icon: "star"
        title: "Custom events"
      - icon: "link"
        title: "UTM & attribution tracking"
      - icon: "external-link"
        title: "Outbound link clicks"
      - icon: "globe"
        title: "GeoIP-landherkenning"
      - icon: "users"
        title: "Terugkerende bezoekers"

  - type: screenshots
    title: "Het dashboard"
    subtitle: "Alle inzichten die uw team nodig heeft, op een plek."
    pair:
      dark: "/screenshots/overview.png"
      light: "/screenshots/overview-light.png"
      caption: "Real-time bezoekersstatistieken, grafieken en toppagina's"
    tabs: ["Overview", "Pages", "Sessions", "Engagement", "Attribution", "Custom Events", "Funnels", "Analytics", "Journey Map", "Performance", "Errors", "Cohorts", "Data", "Settings"]

  - type: screenshots
    title: "Sessies & engagement"
    subtitle: "Begrijp precies wat uw bezoekers doen en waar ze vastlopen."
    screenshots:
      - dark: "/screenshots/sessions.png"
        light: "/screenshots/sessions-light.png"
        caption: "Sessieoverzicht met tijdlijn"
      - dark: "/screenshots/engagement.png"
        light: "/screenshots/engagement-light.png"
        caption: "Clickpatronen, scroll depth en formulieranalyse"

  - type: screenshots
    title: "User journey & performance"
    subtitle: "Volg het pad van uw bezoekers en meet de snelheid van elke pagina."
    screenshots:
      - dark: "/screenshots/journey-2d-sankey.png"
        light: "/screenshots/journey-2d-sankey-light.png"
        caption: "Sankey-diagram van bezoekersstromen"
      - dark: "/screenshots/performance.png"
        light: "/screenshots/performance-light.png"
        caption: "Core Web Vitals monitoring"

  - type: screenshots
    title: "Funnels & attribution"
    subtitle: "Van eerste bezoek tot conversie: begrijp het volledige pad."
    screenshots:
      - dark: "/screenshots/funnels.png"
        light: "/screenshots/funnels-light.png"
        caption: "Multi-stap funnelanalyse"
      - dark: "/screenshots/attribution.png"
        light: "/screenshots/attribution-light.png"
        caption: "UTM & kanaal-attribution"

  - type: screenshots
    title: "Custom events & analytics"
    subtitle: "Track wat voor u belangrijk is. Analyseer trends over tijd."
    screenshots:
      - dark: "/screenshots/custom-events.png"
        light: "/screenshots/custom-events-light.png"
        caption: "Custom event tracking & attributen"
      - dark: "/screenshots/analytics.png"
        light: "/screenshots/analytics-light.png"
        caption: "Trendanalyse & data-aggregatie"

  - type: screenshots
    title: "Engagement & errors"
    subtitle: "Rage clicks, scroll depth, formuliergedrag en foutopsporing in realtime."
    screenshots:
      - dark: "/screenshots/engagement.png"
        light: "/screenshots/engagement-light.png"
        caption: "Scroll depth, rage clicks & dead clicks"
      - dark: "/screenshots/errors.png"
        light: "/screenshots/errors-light.png"
        caption: "Foutfrequentie & stack traces"

  - type: screenshots
    title: "Cohorten & foutdetails"
    subtitle: "Volg bezoekersretentie over tijd en duik diep in elke fout met volledige context."
    screenshots:
      - dark: "/screenshots/cohorts.png"
        light: "/screenshots/cohorts-light.png"
        caption: "Wekelijkse retentie-cohortmatrix"
      - dark: "/screenshots/errors-detail.png"
        light: "/screenshots/errors-detail-light.png"
        caption: "Foutdetailpagina met trend & sessies"

  - type: screenshots
    title: "Projectbeheer & webhooks"
    subtitle: "API-sleutelrotatie, uptime-monitoring, chat-alerts (Slack, Discord, Teams, Google Chat) en teamsamenwerking."
    screenshots:
      - dark: "/screenshots/settings.png"
        light: "/screenshots/settings-light.png"
        caption: "Instellingen, API-sleutels & webhooks"
      - dark: "/screenshots/overview-bottom.png"
        light: "/screenshots/overview-bottom-light.png"
        caption: "Doelen, apparaten & annotaties"

  - type: security
    title: "Beveiliging & AVG/GDPR-compliance"
    subtitle: "Volledig AVG/GDPR-compliant. Privacy by design, niet achteraf erbij geplakt."
    items:
      - icon: "check"
        title: "Volledig AVG/GDPR-compliant, geen cookiebanner nodig in standaardconfiguratie"
      - icon: "check"
        title: "DNT & Global Privacy Control standaard gerespecteerd"
      - icon: "check"
        title: "Ingebouwde rechten van betrokkenen-API (inzage en verwijdering)"
      - icon: "check"
        title: "Bezoeker-tracking alleen opt-in. Geen persistente ID's zonder toestemming."
      - icon: "check"
        title: "Automatische PII-filtering (client-side, voordat data de browser verlaat)"
      - icon: "check"
        title: "Configureerbare dataretentie met automatische opschoning"
      - icon: "check"
        title: "Geen cookies, geen externe services, data blijft op uw server"
      - icon: "check"
        title: "GeoIP: IP transiënt verwerkt, alleen landcode opgeslagen"
      - icon: "check"
        title: "TOTP 2FA + backup codes, JWT-auth & bcrypt hashing"
      - icon: "check"
        title: "Rate limiting, account-lockout & CSP-headers"
      - icon: "check"
        title: "Geen cookiebanner nodig in de standaardconfiguratie"
      - icon: "check"
        title: "Audit-gelogde verwijderingsverzoeken voor compliance-dossier"

  - type: integration
    title: "Integratie in 1 regel"
    subtitle: "Eén regel code en u bent live."
    code: '&lt;script src=&quot;https://uw-domein.com/t.js&quot; data-key=&quot;API-KEY&quot;&gt;&lt;/script&gt;'
    customEvents: "Custom events bijhouden? Gebruik tracker.track('naam', { data })"

  - type: comparison
    title: "Concurrentievoordeel"
    subtitle: "Eén platform dat uw volledige analytics-stack vervangt."
    headers: ["", "Usage Tracker", "Google Analytics", "Plausible", "Sentry"]
    rows:
      - feature: "Self-hosted"
        values: ["check", "cross", "check", "Optioneel"]
      - feature: "Geen cookies"
        values: ["check", "cross", "check", "n.v.t."]
      - feature: "AVG/GDPR-compliant"
        values: ["check", "Gedeeltelijk", "check", "Gedeeltelijk"]
      - feature: "Error tracking"
        values: ["check", "cross", "cross", "check"]
      - feature: "Performance (Web Vitals)"
        values: ["check", "Beperkt", "cross", "check"]
      - feature: "Funnel analyse"
        values: ["check", "check", "cross", "cross"]
      - feature: "Attribution / UTM"
        values: ["check", "check", "Beperkt", "cross"]
      - feature: "Journey maps"
        values: ["check", "cross", "cross", "cross"]
      - feature: "Custom events"
        values: ["check", "check", "check", "check"]
      - feature: "GeoIP-landherkenning"
        values: ["check", "cross", "check", "check"]
      - feature: "Outbound link tracking"
        values: ["check", "cross", "check", "check"]
      - feature: "Terugkerende bezoekers"
        values: ["check", "cross", "check", "check"]
      - feature: "Dark/light thema"
        values: ["check", "cross", "check", "cross"]
      - feature: "Onbeperkte data"
        values: ["check", "Limiet", "check", "Limiet"]
      - feature: "Kosten"
        values: ["Server only", "\"Gratis\" + data", "€€/maand", "€€€/maand"]

  - type: start
    title: "Aan de slag"
    subtitle: "Binnen 5 minuten operationeel. Zonder gedoe."
    steps:
      - title: "1. Clone & configureer"
        description: "Download de repository en pas de omgevingsvariabelen aan."
        code: "git clone && cp .env.example .env"
      - title: "2. Start de applicatie"
        description: "Bouw en start alle services met Docker Compose."
        code: "npm run dev"
      - title: "3. Voeg snippet toe"
        description: "Plak het tracking-script in de head van uw website. Dat is alles."
        code: '&lt;script src=&quot;...t.js&quot;&gt;&lt;/script&gt;'

  - type: closing
    title: "Usage Tracker"
    subtitle: "Het Zwitsers zakmes voor webanalytics in het AI-tijdperk. Uw data. Uw infrastructuur. Zonder compromissen."
---
