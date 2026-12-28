---
layout: home
hero:
  name: Usage Tracker
  text: Self-hosted webanalytics
  tagline: "Analytics, error tracking, performance monitoring, funnels en journey maps in \xE9\xE9n tool."
  image:
    src: /favicon.svg
    alt: Usage Tracker
  actions:
    - theme: brand
      text: Aan de slag
      link: /nl/manual/getting-started
    - theme: alt
      text: Overzicht
      link: /nl/overview/
features:
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/></svg>'
    title: 13+ modules
    details: Real-time dashboard, pagina-analyse, sessies, engagement, funnels, journeys, attributie, performance, fouten, custom events en meer.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>'
    title: Privacy-first
    details: Geen cookies, geen third-party tracking, automatische PII-filtering. AVG/GDPR-compliant by design.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
    title: 100% Self-hosted
    details: Uw data blijft op uw eigen infrastructuur. Volledige controle, geen vendor lock-in.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>'
    title: Lichtgewicht SDK
    details: Browser SDK onder 10 KB gzipped. Non-blocking, gebruikt sendBeacon voor nul performance-impact.
---

<script setup>
import ScreenshotGallery from '../.vitepress/theme/components/ScreenshotGallery.vue'

const slides = [
  { label: 'Overzicht', caption: 'Real-time bezoekersstatistieken, grafieken en toppagina\'s', dark: '/screenshots/overview.png', light: '/screenshots/overview-light.png' },
  { label: 'Pagina\'s', caption: 'Paginaprestaties, entry/exit en referrers', dark: '/screenshots/pages.png', light: '/screenshots/pages-light.png' },
  { label: 'Sessies', caption: 'Sessietijdlijn met paginaflow en engagement', dark: '/screenshots/sessions.png', light: '/screenshots/sessions-light.png' },
  { label: 'Engagement', caption: 'Clickpatronen, rage clicks en dead click detectie', dark: '/screenshots/engagement.png', light: '/screenshots/engagement-light.png' },
  { label: 'Attributie', caption: 'UTM-campagnetracking en verkeersbronattributie', dark: '/screenshots/attribution.png', light: '/screenshots/attribution-light.png' },
  { label: 'Events', caption: 'Custom event tracking met payload-inspectie', dark: '/screenshots/custom-events.png', light: '/screenshots/custom-events-light.png' },
  { label: 'Funnels', caption: 'Conversie-funnelanalyse met uitvalpercentages', dark: '/screenshots/funnels.png', light: '/screenshots/funnels-light.png' },
  { label: 'Cohorten', caption: 'Wekelijkse retentie-cohortmatrix met kleurgecodeerde percentages', dark: '/screenshots/cohorts.png', light: '/screenshots/cohorts-light.png' },
  { label: 'Analytics', caption: 'Trendanalyse met annotaties en metrieken', dark: '/screenshots/analytics.png', light: '/screenshots/analytics-light.png' },
  { label: 'Journeys', caption: 'Journey maps met Sankey-flowvisualisatie', dark: '/screenshots/journey-map.png', light: '/screenshots/journey-map-light.png' },
  { label: 'Prestaties', caption: 'Core Web Vitals - LCP, FID, CLS, TTFB', dark: '/screenshots/performance.png', light: '/screenshots/performance-light.png' },
  { label: 'Fouten', caption: 'JavaScript error tracking met stacktraces', dark: '/screenshots/errors.png', light: '/screenshots/errors-light.png' },
  { label: 'Foutdetail', caption: 'Foutdetailpagina met stack trace, sessie-events en getroffen sessies', dark: '/screenshots/errors-detail.png', light: '/screenshots/errors-detail-light.png' },
  { label: 'Bugrapporten', caption: 'Opgeslagen bugrapporten met statusbeheer en sessiecontext', dark: '/screenshots/bug-report-expanded.png', light: '/screenshots/bug-report-expanded-light.png' },
  { label: 'Data', caption: 'Data-export in JSON- en CSV-formaat', dark: '/screenshots/data.png', light: '/screenshots/data-light.png' },
  { label: 'Instellingen', caption: 'Projectinstellingen, API-keys en chat-alertintegraties', dark: '/screenshots/settings.png', light: '/screenshots/settings-light.png' },
]
</script>

## Screenshot Galerij

Klik om te zoomen, pijltjestoetsen om te navigeren.

<ScreenshotGallery :slides="slides" />
