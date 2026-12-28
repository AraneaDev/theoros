---
title: Privacy & Compliance
description: Privacy-by-design architecture with automatic PII filtering, GDPR compliance, and full data control
---

# Privacy & Compliance

<HighlightBox type="privacy" title="Privacy-by-Design - Built in, not bolted on">
Usage Tracker is designed from the ground up with privacy as a core principle. The system automatically filters all personally identifiable information (PII) <strong>before</strong> data leaves the user's browser. No configuration is needed - protection is active by default.
</HighlightBox>

### Automatic PII Filtering

The SDK automatically recognizes and blocks sensitive data based on field names, label texts, and input types. This happens **client-side**, so sensitive data never reaches the network.

#### Financial Data
- Credit card numbers
- CVV/CVC codes
- Account numbers
- Routing numbers

#### Authentication
- Passwords
- Secret keys
- PIN codes
- Tokens & API-keys

#### Identity
- SSN / Social security numbers
- Passport numbers
- Driver's license numbers
- Tax identification numbers

#### Contact Information
- Email addresses
- Phone numbers
- Postal address / Zip code
- Mobile numbers

#### Personal Data
- Date of birth
- Age / Gender
- Salary / Income

### What is and isn't collected?

#### Collected (anonymous)
- Page URLs and referrers
- Click positions and element info
- Field names and types (not values)
- Scroll depth per page
- Error messages and stack traces
- Device/browser info (user agent)
- Screen dimensions and timezone
- Visitor country (2-letter ISO country code via GeoIP)
- New/returning visitor status (anonymous UUID)
- Outbound link clicks (destination URL, link text, source page)

#### Never Collected
- Form input or values
- Passwords or credit card data
- Cookies or device IDs
- Screenshots or session recordings
- IP addresses (transiently processed for country detection, never stored)
- Personal identification data

### Additional Privacy Measures

- **Buttons & labels** - Text on buttons and labels matching PII patterns is automatically redacted
- **Sensitive forms** - Forms containing fields with sensitive names are completely skipped
- **Referrer filtering** - Sensitive query parameters are removed from referrer URLs
- **HTTPS enforcement** - The SDK refuses to send data over unencrypted HTTP connections (except localhost)
- **Session IDs** - Cryptographically secure random IDs (128-bit entropy), stored in `sessionStorage` (cleared when the tab closes)
- **No third-party cookies** - No cookies, tracking pixels, or fingerprinting techniques
- **GeoIP processing** - IP addresses are transiently processed to determine the visitor's country and immediately discarded. Only the 2-letter ISO country code is stored. Uses MaxMind GeoLite2-Country database
- **Returning visitors** - A random UUID stored in `localStorage`, not derived from personal data. No cookies, no fingerprinting
- **Outbound link tracking** - Records which external links visitors click: destination URL, link text, and source page. No PII involved

<HighlightBox type="security" title="Self-hosted = Full Data Control">
Because Usage Tracker is fully self-hosted, not a single byte of analytics data leaves your own infrastructure. There are no external API calls, no cloud dependencies, and no risk of data breaches at third parties. This automatically ensures compliance with data locality requirements.
</HighlightBox>

## GDPR / AVG Compliance

Usage Tracker is designed to operate within the European General Data Protection Regulation (GDPR) and the Dutch Algemene Verordening Gegevensbescherming (AVG).

### Legal Basis

Two legal bases are applicable depending on your configuration:

- **Legitimate interest (Art. 6(1)(f))** - When using the default configuration (session-only analytics, no persistent visitor ID, PII filtering enabled), the processing is proportionate and has minimal impact on data subjects. Under Dutch Telecommunicatiewet Art. 11.7a, session-only analytics that are strictly necessary for the service are exempt from the consent requirement.
- **Consent (Art. 6(1)(a))** - When enabling persistent visitor tracking (`visitorTracking: true`), you need to get explicit consent before initializing the tracker. Use consent mode (`enabled: false`) and call `tracker.enable()` after the user grants consent.

### Do Not Track / Global Privacy Control

The SDK respects browser-level privacy signals by default:

- **DNT (Do Not Track)** - If `navigator.doNotTrack === '1'`, tracking is disabled automatically.
- **GPC (Global Privacy Control)** - If `navigator.globalPrivacyControl === true`, tracking is disabled automatically.

These signals take priority over stored consent. You can override this behavior with `respectDnt: false` if your legal basis does not require it.

### Data Subject Rights

Usage Tracker provides API endpoints for exercising GDPR data subject rights:

- **Right of access (Art. 15)** - `GET /api/v1/data-subject/:projectId/access?identifier=...&type=session_id|visitor_id` returns all events associated with a given identifier.
- **Right to erasure (Art. 17)** - `DELETE /api/v1/data-subject/:projectId/erase?identifier=...&type=session_id|visitor_id` deletes all events for the given identifier and returns the count of deleted records. Requires editor role. All erasure requests are audit-logged.

### Data Retention

- Event data retention is configurable via the `data_retention_days` setting. Expired data is automatically deleted (partition-drop or row-level DELETE).
- You can also delete data manually through the dashboard Data Management page or the API.

### Data Inventory

| Data category | Storage | Retention | Purpose |
|---|---|---|---|
| Page URLs, referrers | PostgreSQL | Configurable | Traffic analysis |
| Click positions, selectors | PostgreSQL | Configurable | Interaction heatmaps |
| Scroll depth | PostgreSQL | Configurable | Content engagement |
| Form field names (not values) | PostgreSQL | Configurable | Form analytics |
| JS errors, stack traces | PostgreSQL | Configurable | Error monitoring |
| Core Web Vitals | PostgreSQL | Configurable | Performance monitoring |
| Session ID | PostgreSQL + sessionStorage | Session / configurable | Session grouping |
| Visitor ID (opt-in) | PostgreSQL + localStorage | Configurable | Returning visitor analysis |
| Country code (GeoIP) | PostgreSQL | Configurable | Geographic analysis |

### Controller / Processor Roles

When you self-host Usage Tracker, **you are the data controller**. Usage Tracker is the software tool (processor infrastructure) you operate. No data is sent to third-party analytics services or any external party. You maintain full control over data storage, retention, and deletion.

## Configuration Profiles

Usage Tracker ships with privacy-safe defaults that work for public-facing websites without a consent banner. Depending on your use case and legal basis, you can adjust the configuration to collect more or less data.

### Default - Public Website (no consent required)

The out-of-the-box configuration uses session-only analytics, PII filtering, and DNT/GPC respect. No persistent identifiers, no consent banner needed. Legal basis: legitimate interest (Art. 6(1)(f)).

```js
UsageTracker.init({
  apiKey: 'your-api-key'
  // All defaults apply — no further configuration needed
})
```

### Internal Tool - IT Security & Performance Monitoring

**When to use:** You are deploying Usage Tracker on an internal application (intranet, admin portal, internal tooling) where all users are employees or contractors. The purpose is IT security monitoring, performance optimization, or internal UX improvement, not tracking external visitors.

**Legal basis:** Legitimate interest (Art. 6(1)(f)). The processing is necessary for IT security and operational performance of internal infrastructure. Because users are employees accessing company-provided tools, and the data is used for system monitoring rather than individual profiling, this qualifies as a legitimate interest without requiring individual consent.

**Why GDPR/AVG still applies:** Employees are data subjects. Internal use does not exempt you from GDPR obligations. However, the legal basis, proportionality assessment, and practical requirements differ from public-facing websites.

**What you still need:**
- An **internal privacy notice** informing employees what is collected and why
- A **DPIA** (Data Protection Impact Assessment) if monitoring is systematic or large-scale
- **Works council / OR (ondernemingsraad)** notification if applicable under national labour law
- A documented **retention period** with justification (e.g., 12 months for security log analysis)

```js
UsageTracker.init({
  apiKey: 'your-api-key',
  respectDnt: false,        // Internal tool — DNT signals do not apply
  visitorTracking: true,    // Persistent visitor ID for cross-session security analysis
  // All other defaults are already set to maximum:
  // scrollTracking: true, errorTracking: true, performanceTracking: true,
  // formTracking: true, outboundTracking: true,
  // piiFilter: true (recommended to keep enabled — no reason to capture passwords)
})
```

**Key points:**
- **No cookies** - Usage Tracker never sets cookies, so the ePrivacy Directive / Telecommunicatiewet cookie consent requirement does not apply
- **`localStorage` only** - The persistent visitor ID is stored in `localStorage`, which is first-party storage on your own internal domain
- **`piiFilter: true`** - Keep PII filtering enabled even internally. There is no operational benefit to capturing passwords or credit card numbers from form fields
- **`respectDnt: false`** - Browser DNT/GPC signals are designed for cross-site tracking opt-out. For an internal monitoring tool under legitimate interest, these signals are not relevant
- **IP handling** - IP addresses are processed server-side for GeoIP and then discarded by default. For internal security monitoring, you may choose to configure server-side IP retention separately

### Consent Mode - Persistent Tracking with User Opt-in

When you need persistent visitor tracking on a public-facing website, use consent mode. The tracker starts disabled and only begins collecting data after the user grants explicit consent. Legal basis: consent (Art. 6(1)(a)).

```js
const tracker = UsageTracker.init({
  apiKey: 'your-api-key',
  enabled: false,           // Start disabled until consent
  visitorTracking: true,    // Persistent visitor ID (requires consent)
})

// After user grants consent:
tracker.enable()
```

## Why we don't do heatmaps

Heatmaps only tell a truthful story if the layout under them matches the layout a visitor actually saw. On modern responsive sites, two visitors at different screen widths see genuinely different pages — different column counts, stacked vs. side-by-side sections, collapsed navigation. A single captured wireframe cannot represent both, and a heatmap overlaid on one layout misrepresents clicks from the other.

Doing heatmaps well requires either capturing many layout variants per page or full session-replay-grade DOM snapshots. Both of those cross the privacy line we have drawn: they carry enough information to reconstruct the page a specific visitor was looking at, and by extension what they typed, selected, or hovered over.

We would rather not ship a feature than ship one that is either wrong or privacy-hostile. Page-level analytics — pageviews, unique visitors, entry/exit pages, scroll depth — answer the same questions ("which pages matter? where do people drop off?") without either drawback.
