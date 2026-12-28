---
title: SDK integration
description: Installing the tracking snippet, configuration options, custom events, consent mode, and Subresource Integrity.
---

# SDK integration

The Usage Tracker SDK is a lightweight JavaScript library that automatically captures user interactions on your website. You only need a single script tag to get started, and there are plenty of configuration options to fine-tune its behavior.

## Adding the tracking snippet

Place the following script tag in the `<head>` or at the end of the `<body>` on every page you want to track:

```html
<script src="https://your-domain.com/t.js" data-key="YOUR-API-KEY"></script>
```

Replace `your-domain.com` with the domain where your Usage Tracker instance is hosted, and `YOUR-API-KEY` with the API key from your project settings.

## Automatically tracked events

Once installed, the SDK automatically tracks the following without any extra configuration:

- **Pageviews** - Every page load and navigation event, including SPA route changes. Both `pushState` and `replaceState` are intercepted, so frameworks like Next.js and Nuxt that use shallow routing are correctly tracked.
- **Clicks** - All click interactions with element identification.
- **Scroll depth** - Tracked at 25%, 50%, 75%, 90%, and 100% thresholds.
- **Form interactions** - Form start, change, and submission events.
- **JavaScript errors** - Uncaught exceptions and unhandled promise rejections, including message, file, line number, stack trace, error class, HTTP status (when applicable), and a deterministic fingerprint for grouping related errors.
- **Core Web Vitals** - Largest Contentful Paint (LCP), First Contentful Paint (FCP), Cumulative Layout Shift (CLS), Interaction to Next Paint (INP), and total load time.
- **Outbound link clicks** - Clicks on external links are captured as `outbound` events, recording the destination URL, link text, and source page. No PII is involved.
- **Context** - Session context sent once per session, including referrer (sanitized), UTM parameters, language, screen size, and timezone.

## Configuration options

You can customize the SDK by calling `window.UsageTracker.init()` with a configuration object after loading the script:

```html
<script src="https://your-domain.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'YOUR-API-KEY',       // Required - your project API key
    endpoint: '/ingest',          // API endpoint (auto-detected by default)
    flushInterval: 30000,         // Send events every 30 seconds (ms)
    batchSize: 50,                // Max events per batch
    scrollTracking: true,         // Track scroll depth
    errorTracking: true,          // Capture JavaScript errors
    performanceTracking: true,    // Record Core Web Vitals
    formTracking: true,           // Track form interactions
    piiFilter: true,              // Auto-filter passwords, credit cards, SSN, email, phone
    enabled: true,                // Set to false for consent mode
    persistConsent: true,         // Persist consent state in localStorage
    consentStorageKey: 'tracker_consent' // localStorage key for consent state
  });
</script>
```

| Option | Type | Default | Description |
|---|---|---|---|
| `apiKey` | string | -- | Required. Your project API key. |
| `endpoint` | string | Auto-detected | The API endpoint for sending events. |
| `flushInterval` | number | `30000` | Interval in milliseconds between event batch sends. |
| `batchSize` | number | `50` | Maximum number of events per batch. |
| `scrollTracking` | boolean | `true` | Enable scroll depth tracking. |
| `errorTracking` | boolean | `true` | Capture JavaScript errors. |
| `performanceTracking` | boolean | `true` | Record Core Web Vitals metrics. |
| `formTracking` | boolean | `true` | Track form start, change, and submit events. |
| `piiFilter` | boolean | `true` | Automatically filter personally identifiable information (passwords, credit card numbers, SSNs, email addresses, phone numbers, bank details, identity documents). Includes Dutch, French, German, and Spanish field name variants. |
| `outboundTracking` | boolean | `true` | Track outbound link clicks. |
| `visitorTracking` | boolean | `false` | Enable persistent visitor ID in localStorage. Requires user consent. |
| `respectDnt` | boolean | `true` | Respect Do Not Track (DNT) and Global Privacy Control (GPC) browser signals. When enabled, tracking is automatically disabled if the browser has DNT or GPC active. |
| `enabled` | boolean | `true` | Set to `false` to start in consent mode (no tracking until consent is granted). |
| `persistConsent` | boolean | `true` | Persist the user's consent choice in localStorage. |
| `consentStorageKey` | string | `tracker_consent` | The localStorage key used to store consent state. |

## Tracking custom events

On top of automatic tracking, you can send custom events with arbitrary metadata. Call `window.UsageTracker.init()` to get a tracker instance, then call `track()`:

```html
<script src="https://your-server.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'YOUR-API-KEY'
  });
  tracker.track('signup_complete', { plan: 'pro', source: 'referral' });
</script>
```

Custom events show up in the dedicated Custom Events tab on the dashboard (see Section 09), where you can analyze them with trend charts and breakdowns. They also appear in the overview panel and can be filtered and exported just like any other event.

## Manually reporting errors

The SDK automatically captures uncaught exceptions and unhandled promise rejections. To report a caught error manually, use `tracker.track()` with `event_type: 'error'`:

```js
try {
  await processPayment(order);
} catch (err) {
  tracker.track('error', {
    message: err.message,
    stack: err.stack,
    source: 'client',
    error_class: err.name,
    severity: 'error'
  });
}
```

These manually reported errors appear alongside auto-captured errors in the Errors tab and are grouped by the same fingerprinting logic. See [Error Tracking](/en/manual/error-tracking) for details on grouping and deduplication.

## Consent mode

To comply with privacy regulations like GDPR, you can start the SDK in a disabled state and only begin tracking after the user gives consent:

```html
<script src="https://your-domain.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'YOUR-API-KEY',
    enabled: false,           // Start with tracking disabled
    persistConsent: true      // Remember the user's choice
  });

  // Call this after the user grants consent
  document.getElementById('accept-cookies').addEventListener('click', function() {
    tracker.enable();
  });
</script>
```

Once `tracker.enable()` is called, the SDK starts tracking right away. Since `persistConsent` is enabled by default, subsequent page loads will automatically resume tracking without asking for consent again.

<HighlightBox type="privacy" title="Privacy by default">
The SDK ships with PII filtering enabled by default. Sensitive data like passwords, credit card numbers, Social Security numbers, email addresses, phone numbers, bank account details, and other personally identifiable information are automatically stripped from event payloads before they leave the browser. The filter includes international variants for Dutch, French, German, and Spanish field names.
</HighlightBox>

## Privacy-first configuration

The SDK defaults are designed for GDPR/AVG compliance without requiring a cookie banner:

```html
<script src="https://your-domain.com/t.js"></script>
<script>
  // Default config — session-only analytics, no persistent storage, DNT respected
  const tracker = window.UsageTracker.init({
    apiKey: 'YOUR-API-KEY'
    // visitorTracking defaults to false — no localStorage usage
    // respectDnt defaults to true — DNT/GPC signals are honoured
    // piiFilter defaults to true — sensitive data is stripped client-side
  });
</script>
```

### Enabling persistent visitor tracking (with consent)

If you want to track returning visitors across sessions, enable `visitorTracking` **after** obtaining user consent:

```html
<script src="https://your-domain.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'YOUR-API-KEY',
    enabled: false,            // Wait for consent
    visitorTracking: true,     // Persistent visitor ID (requires consent)
    persistConsent: true
  });

  // After user grants consent:
  document.getElementById('accept-analytics').addEventListener('click', () => {
    tracker.enable();
  });
</script>
```

### DNT / GPC behaviour

When `respectDnt` is `true` (the default), the SDK checks for browser-level privacy signals before initialising:

- `navigator.doNotTrack === '1'` means Do Not Track is enabled
- `navigator.globalPrivacyControl === true` means Global Privacy Control is enabled

If either signal is active, tracking stays disabled regardless of stored consent or the `enabled` setting. This ensures the user's browser-level privacy preference is always honored.

To override this behaviour (for example, when you have a separate legal basis):

```js
const tracker = window.UsageTracker.init({
  apiKey: 'YOUR-API-KEY',
  respectDnt: false    // Ignore DNT/GPC signals
});
```

## PII scrubbing in error payloads

In addition to the general PII filter for form fields, the SDK applies a dedicated scrubbing pass to error payloads before they are sent. This ensures that sensitive information accidentally included in error messages or stack traces is removed. The following patterns are detected and redacted:

- **Email addresses** - Any string matching an email pattern is replaced with `[EMAIL]`.
- **File paths** - Unix and Windows file paths are replaced with `[PATH]`.
- **IPv4 addresses** - IP addresses are replaced with `[IP]`.
- **Credentials** - Patterns that look like API keys, tokens, or passwords in key-value pairs are replaced with `[CREDENTIALS]`.

This scrubbing runs automatically when `errorTracking` is enabled and requires no additional configuration.

## Error fingerprinting

The SDK generates a deterministic fingerprint for each error using the djb2 hash algorithm. The fingerprint is computed from the error message and source location, producing a stable identifier that groups identical errors together across sessions and time periods. The dashboard uses these fingerprints to aggregate error occurrences, calculate trends, and link to the Error Detail Page.

## Subresource Integrity (SRI)

Subresource Integrity (SRI) is an **optional** security feature that lets the browser verify the SDK file hasn't been tampered with. The tracker works perfectly fine with just the basic snippet:

```html
<script src="https://your-domain.com/t.js" data-key="YOUR-API-KEY"></script>
```

If you want the extra security of SRI verification, Usage Tracker generates a **SHA-384 hash** of the SDK bundle after every build and makes it available through a dedicated API endpoint.

### How it works

1. When the SDK is built (via `npm run sdk:build`), a SHA-384 hash of the resulting `t.js` file is computed and stored.
2. The hash is available at the `/api/v1/sdk/sri` endpoint, which returns the current integrity value.
3. The dashboard's setup wizard and snippet copy feature **automatically include** the `integrity` and `crossorigin` attributes in the generated script tag.

### SRI-enabled snippet

When SRI is active, the tracking snippet looks like this:

```html
<script src="https://your-domain.com/t.js"
        data-key="YOUR-API-KEY"
        integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8w"
        crossorigin="anonymous"></script>
```

### SRI endpoint

```
GET /api/v1/sdk/sri

Response:
{
  "integrity": "sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8w"
}
```

<HighlightBox type="security" title="When to update the hash">
The SRI hash changes every time the SDK is rebuilt. If you serve the SDK from a CDN or cache layer, make sure to update the `integrity` attribute in your script tags whenever you deploy a new SDK build. The dashboard snippet always reflects the latest hash automatically.
</HighlightBox>
