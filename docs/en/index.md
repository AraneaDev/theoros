---
layout: home
hero:
  name: Usage Tracker
  text: Self-hosted web analytics
  tagline: Analytics, error tracking, performance monitoring, funnels and journey maps in one tool.
  image:
    src: /favicon.svg
    alt: Usage Tracker
  actions:
    - theme: brand
      text: Get Started
      link: /en/manual/getting-started
    - theme: alt
      text: Overview
      link: /en/overview/
features:
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/></svg>'
    title: 13+ Modules
    details: Real-time dashboard, page analytics, sessions, engagement, funnels, journeys, attribution, performance, errors, custom events, and more.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>'
    title: Privacy-first
    details: No cookies, no third-party tracking, automatic PII filtering. GDPR-compliant by design.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
    title: 100% Self-hosted
    details: Your data stays on your infrastructure. Complete control, no vendor lock-in.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>'
    title: Lightweight SDK
    details: Browser SDK under 10 KB gzipped. Non-blocking, uses sendBeacon for zero performance impact.
---

<script setup>
import ScreenshotGallery from '../.vitepress/theme/components/ScreenshotGallery.vue'

const slides = [
  { label: 'Overview', caption: 'Real-time visitor stats, charts and top pages', dark: '/screenshots/overview.png', light: '/screenshots/overview-light.png' },
  { label: 'Pages', caption: 'Page performance, entry/exit stats and referrers', dark: '/screenshots/pages.png', light: '/screenshots/pages-light.png' },
  { label: 'Sessions', caption: 'Session timeline with page flow and engagement', dark: '/screenshots/sessions.png', light: '/screenshots/sessions-light.png' },
  { label: 'Engagement', caption: 'Click patterns, rage clicks and dead click detection', dark: '/screenshots/engagement.png', light: '/screenshots/engagement-light.png' },
  { label: 'Attribution', caption: 'UTM campaign tracking and traffic source attribution', dark: '/screenshots/attribution.png', light: '/screenshots/attribution-light.png' },
  { label: 'Events', caption: 'Custom event tracking with payload inspection', dark: '/screenshots/custom-events.png', light: '/screenshots/custom-events-light.png' },
  { label: 'Funnels', caption: 'Conversion funnel analysis with drop-off rates', dark: '/screenshots/funnels.png', light: '/screenshots/funnels-light.png' },
  { label: 'Cohorts', caption: 'Weekly retention cohort matrix with color-coded rates', dark: '/screenshots/cohorts.png', light: '/screenshots/cohorts-light.png' },
  { label: 'Analytics', caption: 'Trend analysis with annotations and metric comparison', dark: '/screenshots/analytics.png', light: '/screenshots/analytics-light.png' },
  { label: 'Journeys', caption: 'User journey maps with Sankey flow visualization', dark: '/screenshots/journey-map.png', light: '/screenshots/journey-map-light.png' },
  { label: 'Performance', caption: 'Core Web Vitals - LCP, FID, CLS, TTFB', dark: '/screenshots/performance.png', light: '/screenshots/performance-light.png' },
  { label: 'Errors', caption: 'JavaScript error tracking with stack traces', dark: '/screenshots/errors.png', light: '/screenshots/errors-light.png' },
  { label: 'Error Detail', caption: 'Error detail page with stack trace, session events and affected sessions', dark: '/screenshots/errors-detail.png', light: '/screenshots/errors-detail-light.png' },
  { label: 'Bug Reports', caption: 'Saved bug reports with status tracking and session context', dark: '/screenshots/bug-report-expanded.png', light: '/screenshots/bug-report-expanded-light.png' },
  { label: 'Data', caption: 'Data export in JSON and CSV formats', dark: '/screenshots/data.png', light: '/screenshots/data-light.png' },
  { label: 'Settings', caption: 'Project settings, API keys and chat alert integrations', dark: '/screenshots/settings.png', light: '/screenshots/settings-light.png' },
]
</script>

## Screenshot Gallery

Click to zoom, arrow keys to navigate.

<ScreenshotGallery :slides="slides" />
