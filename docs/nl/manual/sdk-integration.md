---
title: SDK integratie
description: Voeg de tracking-SDK toe aan je website, configureer opties, gebruik custom events en stel consent-modus in.
---

# SDK integratie

## Tracking snippet toevoegen

Voeg het volgende script-fragment toe aan je website, het liefst in de `<head>`-sectie:

```html
<script src="https://jouw-domein.com/t.js" data-key="JOUW-API-KEY"></script>
```

Vervang `jouw-domein.com` door het domein van je Usage Tracker-installatie en `JOUW-API-KEY` door de API-key van je project.

## Subresource Integrity (SRI) {#sri-sdk}

SRI is een **optionele** beveiligingslaag. De tracker werkt prima met alleen het basis-snippet:

```html
<script src="https://jouw-domein.com/t.js" data-key="JOUW-API-KEY"></script>
```

Wil je de extra beveiliging van SRI-verificatie, dan ondersteunt Usage Tracker **Subresource Integrity**. Bij elke SDK-build wordt automatisch een SHA-384 hash gegenereerd. Het dashboard-snippet bevat automatisch de `integrity`- en `crossorigin`-attributen:

```html
<script
  src="https://jouw-domein.com/t.js"
  data-key="JOUW-API-KEY"
  integrity="sha384-xxxxxxxxx..."
  crossorigin="anonymous"
></script>
```

### SRI-hash opvragen

Je kunt de actuele SRI-hash ophalen via het API-endpoint:

```
GET /api/v1/sdk/sri

# Voorbeeld response:
{
  "integrity": "sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC"
}
```

Dit endpoint is publiek toegankelijk (geen authenticatie vereist) en geeft altijd de hash terug die hoort bij de huidige versie van de SDK. Als je de SDK-snippet handmatig samenstelt, gebruik je deze hash als waarde voor het `integrity`-attribuut.

<HighlightBox type="security" title="Waarom SRI?">
SRI voorkomt dat een gecompromitteerde CDN of tussenliggende server een aangepaste versie van de SDK levert. De browser controleert de hash voordat het script wordt uitgevoerd. Komt de hash niet overeen, dan wordt het script geblokkeerd.
</HighlightBox>

## Wat wordt er automatisch bijgehouden?

De SDK houdt standaard de volgende interacties bij, zonder dat je extra code hoeft te schrijven:

<FeatureGrid>
  <FeatureCard icon="P" iconColor="icon-blue" title="Pageviews">Elke pagina die een bezoeker opent wordt geregistreerd, inclusief URL, titel en referrer.</FeatureCard>
  <FeatureCard icon="K" iconColor="icon-purple" title="Klikken">Klikken op elementen worden vastgelegd met de CSS-selector, tekst en positie van het element.</FeatureCard>
  <FeatureCard icon="S" iconColor="icon-green" title="Scroll depth">Hoe ver bezoekers scrollen: 25%, 50%, 75%, 90% en 100% worden als drempelwaarden bijgehouden.</FeatureCard>
  <FeatureCard icon="F" iconColor="icon-orange" title="Formulierinteracties">Start en verzending van formulieren worden gedetecteerd, inclusief welke velden zijn ingevuld.</FeatureCard>
  <FeatureCard icon="E" iconColor="icon-red" title="JavaScript-fouten">Onafgevangen fouten en promise-rejecties worden automatisch vastgelegd met stack trace.</FeatureCard>
  <FeatureCard icon="V" iconColor="icon-teal" title="Core Web Vitals">LCP (Largest Contentful Paint), FCP (First Contentful Paint), CLS (Cumulative Layout Shift), INP (Interaction to Next Paint) en pagina-laadtijd.</FeatureCard>
  <FeatureCard icon="U" iconColor="icon-teal" title="Uitgaande links">Clicks op externe links worden automatisch vastgelegd als `outbound` events met bestemmings-URL, linktekst en bronpagina. Geen PII betrokken.</FeatureCard>
  <FeatureCard icon="C" iconColor="icon-indigo" title="Context">Sessiecontext wordt eenmalig per sessie verstuurd, inclusief referrer (gesanitiseerd), UTM-parameters, taal, schermgrootte en tijdzone.</FeatureCard>
  <FeatureCard icon="R" iconColor="icon-orange" title="replaceState-interceptie">Naast `pushState` wordt ook `replaceState` onderschept, zodat shallow routing in frameworks zoals Next.js en Nuxt correct wordt geregistreerd.</FeatureCard>
</FeatureGrid>

## Configuratie-opties

Je kunt de SDK configureren via `window.UsageTracker.init()`. Voeg het tracking-script toe en initialiseer met je configuratie:

```html
<script src="https://jouw-domein.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'JOUW-API-KEY',        // Verplicht
    endpoint: '/ingest',             // API-endpoint (standaard automatisch afgeleid)
    flushInterval: 30000,           // Verzendinterval in ms (standaard 30000)
    batchSize: 50,                  // Max events per batch (standaard 50)
    scrollTracking: true,           // Scroll depth bijhouden
    errorTracking: true,            // JavaScript-fouten bijhouden
    performanceTracking: true,      // Core Web Vitals bijhouden
    formTracking: true,             // Formulierinteracties bijhouden
    piiFilter: true,                // PII-filter (wachtwoorden, creditcard, BSN, e-mail, telefoon)
    enabled: true,                  // Op false zetten voor consent-modus
    persistConsent: true,           // Consent-keuze opslaan in localStorage
    consentStorageKey: 'tracker_consent'  // Key voor localStorage
  });
</script>
```

| Optie | Type | Standaard | Beschrijving |
|---|---|---|---|
| `apiKey` | string | - | Verplicht. De API-key van je project. |
| `endpoint` | string | auto | URL van het tracking-endpoint. |
| `flushInterval` | number | `30000` | Interval in milliseconden waarmee events worden verzonden. |
| `batchSize` | number | `50` | Maximum aantal events per batch. |
| `scrollTracking` | boolean | `true` | Scroll depth-tracking in- of uitschakelen. |
| `errorTracking` | boolean | `true` | JavaScript-foutregistratie in- of uitschakelen. |
| `performanceTracking` | boolean | `true` | Core Web Vitals-meting in- of uitschakelen. |
| `formTracking` | boolean | `true` | Formulierinteractie-tracking in- of uitschakelen. |
| `piiFilter` | boolean | `true` | Automatisch filteren van persoonlijk identificeerbare informatie. |
| `visitorTracking` | boolean | `false` | Persistent bezoeker-ID in localStorage opslaan. Vereist toestemming van de gebruiker. |
| `respectDnt` | boolean | `true` | Respecteer Do Not Track (DNT) en Global Privacy Control (GPC) browsersignalen. Als DNT of GPC actief is, wordt tracking automatisch uitgeschakeld. |
| `enabled` | boolean | `true` | Tracking in- of uitschakelen. Gebruik `false` voor consent-modus. |
| `persistConsent` | boolean | `true` | Consent-keuze opslaan in localStorage. |
| `consentStorageKey` | string | `tracker_consent` | Key waaronder de consent-keuze wordt opgeslagen. |

## Handmatig fouten rapporteren

De SDK vangt automatisch uncaught exceptions en unhandled promise rejections op. Om een afgevangen fout handmatig te rapporteren, gebruik `tracker.track()` met `event_type: 'error'`:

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

Deze handmatig gerapporteerde fouten verschijnen samen met automatisch vastgelegde fouten op het Errors-tabblad en worden op dezelfde manier gegroepeerd. Zie [Foutopsporing](/nl/manual/error-tracking) voor details over groepering en deduplicatie.

<HighlightBox type="privacy" title="Privacy by design">
Het PII-filter is standaard ingeschakeld en verwijdert automatisch wachtwoorden, creditcardnummers, BSN-nummers, e-mailadressen en telefoonnummers uit de event-data voordat deze naar de server worden verzonden. Zo wordt gevoelige informatie nooit opgeslagen.
</HighlightBox>

## Privacy-first configuratie

De standaardinstellingen van de SDK zijn ontworpen voor AVG/GDPR-compliance zonder cookiebanner:

```html
<script src="https://jouw-domein.com/t.js"></script>
<script>
  // Standaardconfiguratie — sessie-only analytics, geen persistente opslag, DNT gerespecteerd
  const tracker = window.UsageTracker.init({
    apiKey: 'JOUW-API-KEY'
    // visitorTracking standaard false — geen localStorage-gebruik
    // respectDnt standaard true — DNT/GPC-signalen worden gerespecteerd
    // piiFilter standaard true — gevoelige data wordt client-side gefilterd
  });
</script>
```

### Persistent bezoeker-tracking inschakelen (met toestemming)

Als je terugkerende bezoekers over sessies heen wilt volgen, schakel dan `visitorTracking` in **nadat** je toestemming hebt verkregen:

```html
<script src="https://jouw-domein.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'JOUW-API-KEY',
    enabled: false,            // Wacht op toestemming
    visitorTracking: true,     // Persistent bezoeker-ID (vereist toestemming)
    persistConsent: true
  });

  // Nadat de gebruiker toestemming geeft:
  document.getElementById('accept-analytics').addEventListener('click', () => {
    tracker.enable();
  });
</script>
```

### DNT / GPC gedrag

Wanneer `respectDnt` op `true` staat (de standaard), controleert de SDK de privacysignalen van de browser voordat tracking wordt gestart:

- `navigator.doNotTrack === '1'` : Do Not Track is ingeschakeld
- `navigator.globalPrivacyControl === true` : Global Privacy Control is ingeschakeld

Als een van beide signalen actief is, wordt tracking uitgeschakeld, ongeacht opgeslagen toestemming of de `enabled`-instelling. Dit waarborgt dat de privacyvoorkeur van de gebruiker op browserniveau wordt gerespecteerd.

Om dit gedrag te overschrijven (bijvoorbeeld wanneer je een andere rechtsgrondslag hebt):

```js
const tracker = window.UsageTracker.init({
  apiKey: 'JOUW-API-KEY',
  respectDnt: false    // Negeer DNT/GPC-signalen
});
```

## PII-scrubbing in error payloads

Naast het algemene PII-filter voor formuliervelden past de SDK een speciale scrubbingpass toe op error payloads voordat deze worden verzonden. Dit waarborgt dat gevoelige informatie die per ongeluk in foutmeldingen of stack traces terechtkomt, wordt verwijderd. De volgende patronen worden gedetecteerd en verwijderd:

- **E-mailadressen** - Elke string die overeenkomt met een e-mailpatroon wordt vervangen door `[EMAIL]`.
- **Bestandspaden** - Unix- en Windows-bestandspaden worden vervangen door `[PATH]`.
- **IPv4-adressen** - IP-adressen worden vervangen door `[IP]`.
- **Inloggegevens** - Patronen die lijken op API-keys, tokens of wachtwoorden in sleutel-waardeparen worden vervangen door `[CREDENTIALS]`.

Deze scrubbing wordt automatisch uitgevoerd wanneer `errorTracking` is ingeschakeld en vereist geen aanvullende configuratie.

## Error fingerprinting

De SDK genereert een deterministische fingerprint voor elke fout met behulp van het djb2 hash-algoritme. De fingerprint wordt berekend op basis van de foutmelding en bronlocatie, wat een stabiele identifier oplevert die identieke fouten groepeert over sessies en tijdsperiodes heen. Het dashboard gebruikt deze fingerprints om foutvoorkomens te aggregeren, trends te berekenen en te linken naar de Error Detail Page.

## Custom events volgen

Naast de automatisch bijgehouden interacties kun je ook eigen events versturen. Gebruik daarvoor de `track()`-methode:

```html
<script src="https://jouw-domein.com/t.js"></script>
<script>
  const tracker = window.UsageTracker.init({
    apiKey: 'JOUW-API-KEY'
  });
  tracker.track('signup_complete', {
    plan: 'pro',
    source: 'referral'
  });
</script>
```

De eerste parameter is de eventnaam (string), de tweede een optioneel object met metadata. Custom events verschijnen in het dashboard onder het tabblad **Custom Events**.

## Consent-modus

Wil je pas beginnen met tracken nadat de bezoeker toestemming heeft gegeven? Stel dan `enabled: false` in bij de configuratie. Zodra de bezoeker akkoord gaat, roep je de volgende methode aan:

```js
// Bezoeker geeft toestemming
tracker.enable();

// Bezoeker trekt toestemming in
tracker.disable();

// Consent-gegevens wissen
tracker.clearConsent();

// Controleer of tracking is ingeschakeld
tracker.isEnabled();

// Tijdstip van consent opvragen
tracker.getConsentTimestamp();
```

In combinatie met `persistConsent: true` wordt de keuze van de bezoeker onthouden voor volgende bezoeken.
