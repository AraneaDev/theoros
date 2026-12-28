---
title: Pricing & Privacy
description: Cost comparison with SaaS alternatives and GDPR compliance details
---

# Pricing & Privacy

## Pricing

Self-hosted means predictable costs. Your bill does not spike when traffic doubles, and there are no per-seat license fees that grow alongside your team.

### Monthly costs: SaaS stack vs. Usage Tracker

| Component | SaaS Alternative | Cost/mo | Usage Tracker |
|---|---|---|---|
| Web analytics | Google Analytics 360 / Plausible | &#x20ac;9 - &#x20ac;12,500 | **Included** |
| Error tracking | Sentry | &#x20ac;26 - &#x20ac;80 | **Included** |
| Performance monitoring | SpeedCurve / Calibre | &#x20ac;20 - &#x20ac;150 | **Included** |
| Form analysis | Formisimo / Zuko | &#x20ac;25 - &#x20ac;50 | **Included** |
| User journey analysis | FullStory / Heap | &#x20ac;300 - &#x20ac;1,000+ | **Included** |
| Funnel & attribution analysis | Mixpanel / Amplitude | &#x20ac;25 - &#x20ac;1,000+ | **Included** |
| **Total per month** | | **&#x20ac;405 - &#x20ac;14,800+** | **&#x20ac;5 - &#x20ac;50** (server costs) |

<FeatureGrid>
<FeatureCard title="90%+" icon="bar-chart">
Cost savings vs. SaaS stack
</FeatureCard>
<FeatureCard title="&#x20ac;0" icon="badge-dollar">
Per-seat license fees
</FeatureCard>
<FeatureCard title="0" icon="trending-up">
Hidden costs at scale
</FeatureCard>
<FeatureCard title="100%" icon="lock-keyhole">
Data ownership
</FeatureCard>
</FeatureGrid>

<HighlightBox type="privacy" title="Economies of scale">
SaaS tools charge based on page views, sessions, or events. As you grow, their costs grow exponentially. Usage Tracker runs on your own server, so costs scale linearly with server resources and stay a fraction of what SaaS vendors charge.
</HighlightBox>

## Privacy & GDPR Compliance

Privacy is not an afterthought. It is the foundation of the architecture. Usage Tracker is designed to be fully GDPR-compliant without compromising on the analytics capabilities your team actually needs.

<FeatureGrid>
<FeatureCard title="No Cookies" icon="cookie">
Uses anonymous session IDs (sessionStorage) and optional persistent visitor IDs (localStorage). No fingerprinting, no cookies, and no consent pop-ups cluttering your site.
</FeatureCard>
<FeatureCard title="Automatic PII Filtering" icon="ban">
Client-side filtering strips email addresses, phone numbers, SSN/BSN, credit card numbers, and more before data ever reaches the server.
</FeatureCard>
<FeatureCard title="Data Stays Internal" icon="home">
All data is stored on your own servers. Nothing is sent to third parties, and no US company gets access to your European visitor data.
</FeatureCard>
<FeatureCard title="Configurable Retention" icon="clock">
Set a global data retention period (default: 90 days) and let automatic cleanup handle the rest, keeping you compliant with your privacy policy.
</FeatureCard>
<FeatureCard title="Privacy-safe GeoIP" icon="globe">
IP addresses are processed in memory just long enough to determine the country and then immediately discarded. Only the 2-letter ISO country code is stored.
</FeatureCard>
<FeatureCard title="Anonymous Visitor Recognition" icon="user">
A random UUID in `localStorage`, not derived from personal data. No cookies, no fingerprinting. Just a simple new/returning distinction.
</FeatureCard>
</FeatureGrid>

<HighlightBox type="privacy" title="GDPR without the worry">
Because Usage Tracker operates without cookies, automatically filters PII, and stores all data on your own servers, you meet GDPR requirements out of the box. No data processing agreements with third parties, no data transfers outside the EU, no complex consent management. Compliance becomes the default, not a project.
</HighlightBox>
