---
title: Browser SDK
description: Lightweight tracking script with automatic event capture, TypeScript types, and GDPR consent management
---

# Browser SDK

The tracking script is a lightweight, dependency-free JavaScript module (~10 KB gzipped) that you can drop into any website with a single script tag.

### Integration

```html
<script src="https://your-server.com/t.js" data-key="your-api-key"></script>
```

That's all. The script initializes automatically and immediately starts capturing events.

### Automatically Captured Events

<FeatureGrid>
  <FeatureCard icon="file-text" iconColor="purple" title="Pageviews">
    Automatic URL tracking including SPA support via <code>history.pushState</code> interception. Works with all modern frameworks (Vue, React, Angular).
  </FeatureCard>
  <FeatureCard icon="mouse-pointer" iconColor="blue" title="Clicks">
    Position (X/Y coordinates), element information (tag, class, ID, text), viewport size.
  </FeatureCard>
  <FeatureCard icon="arrow-down-up" iconColor="green" title="Scroll Depth">
    5-point tracking at 25%, 50%, 75%, 90%, and 100%. Understand how far users actually scroll on each page.
  </FeatureCard>
  <FeatureCard icon="clipboard-edit" iconColor="orange" title="Form Interactions">
    Form start, submit, and field counts. Form completion rates and average fill times. <strong>Never the content of fields.</strong>
  </FeatureCard>
  <FeatureCard icon="alert-triangle" iconColor="red" title="JavaScript Errors">
    Uncaught exceptions and unhandled promise rejections are automatically captured with error message, filename, and line number. Error payloads are enriched with session-level metrics (error count, rage clicks, dead clicks, form abandons, slow loads).
  </FeatureCard>
  <FeatureCard icon="timer" iconColor="teal" title="Core Web Vitals">
    Automatic measurement of LCP (Largest Contentful Paint), FCP (First Contentful Paint), CLS (Cumulative Layout Shift), INP (Interaction to Next Paint), and page load time.
  </FeatureCard>
  <FeatureCard icon="globe" iconColor="pink" title="Context">
    Referrer, language, timezone, screen resolution, and UTM parameters are captured on the first pageview for traffic source analysis.
  </FeatureCard>
  <FeatureCard icon="link" iconColor="teal" title="Outbound Links">
    Automatic tracking of clicks on external links. Captures the destination URL, link text, and source page as <code>outbound</code> events. <strong>No PII involved.</strong>
  </FeatureCard>
  <FeatureCard icon="rotate-cw" iconColor="orange" title="replaceState Interception">
    Intercepts <code>history.replaceState</code> navigations alongside <code>pushState</code>, so that shallow routing in frameworks like Next.js and Nuxt is also correctly recorded.
  </FeatureCard>
</FeatureGrid>

### Error Sanitization & Fingerprinting

The SDK includes built-in error sanitization to protect against accidental PII leakage in error messages and stack traces:

- **PII scrubbing** - Automatically removes email addresses, file paths (Unix and Windows), IPv4 addresses, and credential patterns from error payloads before they leave the browser
- **Error fingerprinting** - Uses a djb2 hash function to generate deterministic fingerprints for each unique error, enabling accurate grouping and deduplication on the server

### Intelligent Event Processing

- **Batching** - Events are buffered and sent every 30 seconds or at 50 events, minimizing network traffic
- **Gzip compression** - Automatic compression for payloads larger than 1KB via the CompressionStream API
- **Offline detection** - Events are queued during network outages and automatically sent when the connection is restored
- **Retry with backoff** - Failed transmissions are retried up to 5 times with exponential backoff
- **Memory protection** - Maximum 500 events in the queue to protect browser memory
- **Page unload sync** - Remaining events are sent when the page closes via `navigator.sendBeacon()` with `fetch` keepalive as fallback
- **Adaptive batching** - Default flush interval of 30s, shortened to 15s or 7.5s as the queue fills up
- **requestIdleCallback** - Low-priority tasks use idle periods for minimal impact on page performance

### TypeScript SDK Types

The SDK ships with full TypeScript type declarations (`sdk/browser/src/types.ts`). You get autocomplete and type checking for all public methods:

```ts
// Fully typed -- autocomplete in any TypeScript IDE
const tracker = window.UsageTracker.init({ apiKey: 'key' });
tracker.track('signup', { plan: 'pro' });
tracker.enable();
const stats = tracker.getStats();
```

### Consent Management (GDPR)

The SDK has built-in consent management functions for privacy legislation compliance:

```js
// Only start tracking after consent
const tracker = window.UsageTracker.init({ apiKey: 'key', enabled: false });

// User grants consent
tracker.enable();

// User revokes consent
tracker.disable();

// "Forget me" - remove all stored consent data
tracker.clearConsent();
```

Consent can be persistently stored in `localStorage` with a configurable storage key and automatic timestamp recording.
