---
title: Browser SDK
description: Lichtgewicht tracking script met automatische event-detectie, TypeScript types en AVG/GDPR consent management
---

# Browser SDK

Het tracking script is een lichtgewicht, dependency-vrije JavaScript-module (~10 KB gzipped) die je makkelijk op elke website integreert met een enkele script-tag.

### Integratie

```html
<script src="https://uw-server.nl/t.js" data-key="uw-api-key"></script>
```

Dat is alles. Het script initialiseert zichzelf en begint direct events vast te leggen.

### Automatisch vastgelegde events

<FeatureGrid>
  <FeatureCard icon="file-text" iconColor="purple" title="Pageviews">
    Automatische URL-tracking inclusief SPA-ondersteuning via <code>history.pushState</code> interceptie. Werkt met alle moderne frameworks (Vue, React, Angular).
  </FeatureCard>
  <FeatureCard icon="mouse-pointer" iconColor="blue" title="Clicks">
    Positie (X/Y-coordinaten), element-informatie (tag, klasse, ID, tekst) en viewport-grootte.
  </FeatureCard>
  <FeatureCard icon="arrow-down-up" iconColor="green" title="Scrolldiepte">
    5-punts tracking op 25%, 50%, 75%, 90% en 100%. Zo zie je hoe ver gebruikers daadwerkelijk scrollen op elke pagina.
  </FeatureCard>
  <FeatureCard icon="clipboard-edit" iconColor="orange" title="Formulierinteracties">
    Formulierstart, submit en veldaantallen. Formulier-voltooiingspercentages en gemiddelde invultijden. <strong>Nooit de inhoud van velden.</strong>
  </FeatureCard>
  <FeatureCard icon="alert-triangle" iconColor="red" title="JavaScript Fouten">
    Onafgevangen exceptions en unhandled promise rejections worden automatisch vastgelegd met foutmelding, bestandsnaam en regelnummer.
  </FeatureCard>
  <FeatureCard icon="timer" iconColor="teal" title="Core Web Vitals">
    Automatische meting van LCP (Largest Contentful Paint), FCP (First Contentful Paint), CLS (Cumulative Layout Shift), INP (Interaction to Next Paint) en pagina-laadtijd.
  </FeatureCard>
  <FeatureCard icon="globe" iconColor="pink" title="Context">
    Referrer, taal, tijdzone, schermresolutie en UTM-parameters worden bij de eerste pageview vastgelegd voor verkeersbron-analyse.
  </FeatureCard>
  <FeatureCard icon="link" iconColor="teal" title="Uitgaande Links">
    Automatische tracking van clicks op externe links. Legt de bestemmings-URL, linktekst en bronpagina vast als <code>outbound</code> events. <strong>Geen PII betrokken.</strong>
  </FeatureCard>
  <FeatureCard icon="rotate-cw" iconColor="orange" title="replaceState Interceptie">
    Vangt <code>history.replaceState</code> navigaties op naast <code>pushState</code>, zodat ook shallow routing in frameworks zoals Next.js en Nuxt correct wordt geregistreerd.
  </FeatureCard>
</FeatureGrid>

### Error-sanitisatie & Fingerprinting

De SDK bevat ingebouwde error-sanitisatie om te beschermen tegen onbedoelde PII-lekkage in foutmeldingen en stack traces:

- **PII-scrubbing** - Verwijdert automatisch e-mailadressen, bestandspaden (Unix en Windows), IPv4-adressen en inloggegevenspatronen uit error payloads voordat deze de browser verlaten
- **Error fingerprinting** - Gebruikt een djb2 hashfunctie om deterministische fingerprints te genereren voor elke unieke fout, waardoor nauwkeurige groepering en deduplicatie op de server mogelijk wordt

### Intelligente event-verwerking

- **Batching** - Events worden gebufferd en elke 30 seconden of bij 50 events verstuurd, zodat netwerkverkeer minimaal blijft
- **Gzip-compressie** - Automatische compressie voor payloads groter dan 1KB via de CompressionStream API
- **Offline-detectie** - Bij netwerkuitval worden events in de wachtrij gehouden en automatisch verstuurd zodra de verbinding terug is
- **Retry met backoff** - Mislukte verzendingen worden tot 5 keer herhaald met exponentiele backoff
- **Geheugenbeveiliging** - Maximaal 500 events in de wachtrij om het browsergeheugen te beschermen
- **Page unload sync** - Resterende events worden gesynchroniseerd bij het sluiten van de pagina via `navigator.sendBeacon()` met `fetch` keepalive als fallback
- **Adaptieve batching** - Standaard flush-interval van 30s, verkort naar 15s of 7,5s naarmate de wachtrij voller wordt
- **requestIdleCallback** - Taken met lage prioriteit gebruiken idle-periodes voor minimale impact op de paginaprestaties

### TypeScript SDK Types

Het SDK wordt geleverd met volledige TypeScript type-declaraties (`sdk/browser/src/types.ts`). Je krijgt autocomplete en typecontrole voor alle publieke methoden:

```ts
// Volledig getypeerd -- autocomplete in elke TypeScript IDE
const tracker = window.UsageTracker.init({ apiKey: 'key' });
tracker.track('signup', { plan: 'pro' });
tracker.enable();
const stats = tracker.getStats();
```

### Consent Management (AVG/GDPR)

Het SDK heeft ingebouwde functies voor toestemmingsbeheer zodat je voldoet aan privacywetgeving:

```js
// Tracking pas starten na toestemming
const tracker = window.UsageTracker.init({ apiKey: 'key', enabled: false });

// Gebruiker geeft toestemming
tracker.enable();

// Gebruiker trekt toestemming in
tracker.disable();

// "Vergeet mij" - verwijder alle opgeslagen toestemmingsdata
tracker.clearConsent();
```

Toestemming kan persistent worden opgeslagen in `localStorage` met een instelbare opslagsleutel en automatische timestamp-registratie.
