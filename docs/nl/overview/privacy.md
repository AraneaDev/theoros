---
title: Privacy & Compliance
description: Privacy-by-design architectuur met automatische PII-filtering, AVG/GDPR-compliance en volledige datacontrole
---

# Privacy & Compliance

<HighlightBox type="privacy" title="Privacy-by-Design - Ingebouwd, niet achteraf toegevoegd">
Usage Tracker is vanaf de basis ontworpen met privacy als kernprincipe. Het systeem filtert automatisch alle persoonsgevoelige informatie (PII) <strong>voordat</strong> data de browser van de gebruiker verlaat. Je hoeft niks in te stellen, de bescherming staat standaard aan.
</HighlightBox>

### Automatische PII-filtering

Het SDK herkent en blokkeert automatisch gevoelige gegevens op basis van veldnamen, labelteksten en invoertypen. Dit gebeurt **client-side**, dus gevoelige data bereikt nooit het netwerk.

#### Financiele Gegevens
- Creditcardnummers
- CVV/CVC-codes
- Rekeningnummers
- Routeringsnummers

#### Authenticatie
- Wachtwoorden
- Geheime sleutels
- PIN-codes
- Tokens & API-keys

#### Identiteit
- BSN / Sofinummer
- Paspoortnummers
- Rijbewijsnummers
- Belastingnummers

#### Contactgegevens
- E-mailadressen
- Telefoonnummers
- Postadres / Postcode
- Mobiele nummers

#### Persoonlijke Data
- Geboortedatum
- Leeftijd / Geslacht
- Salaris / Inkomen

### Wat wordt er wel en niet vastgelegd?

#### Wel vastgelegd (anoniem)
- Pagina-URL's en referrers
- Klikposities en elementinfo
- Veldnamen en -typen (niet de waarden)
- Scrolldiepte per pagina
- Foutmeldingen en stacktraces
- Apparaat- en browserinfo (user agent)
- Schermafmetingen en tijdzone
- Land van de bezoeker (2-letter ISO-landcode via GeoIP)
- Nieuw/terugkerend-status (anonieme UUID)
- Uitgaande linkclicks (bestemmings-URL, linktekst, bronpagina)

#### Nooit vastgelegd
- Formulierinvoer of -waarden
- Wachtwoorden of creditcarddata
- Cookies of apparaat-ID's
- Screenshots of sessie-opnames
- IP-adressen (alleen tijdelijk verwerkt voor landdetectie, nooit opgeslagen)
- Persoonlijke identificatiegegevens

### Aanvullende privacymaatregelen

- **Knoppen & labels** - Tekst op knoppen en labels die matchen met PII-patronen wordt automatisch weggelaten
- **Gevoelige formulieren** - Formulieren met velden die gevoelige namen hebben worden volledig overgeslagen
- **Referrer-filtering** - Gevoelige queryparameters worden uit referrer-URL's gestript
- **HTTPS-afdwinging** - Het SDK weigert data te versturen over onversleutelde HTTP-verbindingen (behalve localhost)
- **Sessie-ID's** - Cryptografisch veilige willekeurige ID's (128-bit entropie), opgeslagen in `sessionStorage` (verdwijnt zodra de tab dichtgaat)
- **Geen third-party cookies** - Geen cookies, tracking pixels of fingerprinting-technieken
- **GeoIP-verwerking** - IP-adressen worden alleen tijdelijk verwerkt om het land van de bezoeker te bepalen en daarna direct weggegooid. Alleen de 2-letter ISO-landcode wordt opgeslagen. Gebruikt de MaxMind GeoLite2-Country database
- **Terugkerende bezoekers** - Een willekeurige UUID in `localStorage`, niet afgeleid van persoonsgegevens. Geen cookies, geen fingerprinting
- **Uitgaande linktracking** - Registreert welke externe links bezoekers aanklikken: bestemmings-URL, linktekst en bronpagina. Geen PII betrokken

<HighlightBox type="security" title="Self-hosted = Volledige Datacontrole">
Doordat Usage Tracker volledig self-hosted is, verlaat er geen enkele byte aan analytics-data je eigen infrastructuur. Geen externe API-calls, geen cloud-afhankelijkheden en geen risico op datalekken bij derden. Je voldoet hiermee automatisch aan datalokaliteitsvereisten.
</HighlightBox>

## GDPR / AVG Compliance

Usage Tracker is ontworpen om te voldoen aan de Europese Algemene Verordening Gegevensbescherming (AVG/GDPR).

### Rechtsgrondslag

Er zijn twee rechtsgronden van toepassing, afhankelijk van je configuratie:

- **Gerechtvaardigd belang (Art. 6(1)(f)).** Bij de standaardconfiguratie (sessie-only analytics, geen persistent bezoeker-ID, PII-filter actief) is de verwerking proportioneel met minimale impact op betrokkenen. Op grond van de Nederlandse Telecommunicatiewet Art. 11.7a zijn sessie-only analytics die strikt noodzakelijk zijn voor de dienst vrijgesteld van het toestemmingsvereiste.
- **Toestemming (Art. 6(1)(a)).** Als je persistent bezoeker-tracking inschakelt (`visitorTracking: true`), moet je expliciete toestemming verkrijgen voordat je de tracker initialiseert. Gebruik consent-modus (`enabled: false`) en roep `tracker.enable()` aan nadat de gebruiker toestemming geeft.

### Do Not Track / Global Privacy Control

De SDK respecteert standaard privacysignalen op browserniveau:

- **DNT (Do Not Track).** Als `navigator.doNotTrack === '1'`, wordt tracking automatisch uitgeschakeld.
- **GPC (Global Privacy Control).** Als `navigator.globalPrivacyControl === true`, wordt tracking automatisch uitgeschakeld.

Deze signalen hebben voorrang op opgeslagen toestemming. Dit gedrag kun je overschrijven met `respectDnt: false` als je rechtsgrondslag dit niet vereist.

### Rechten van betrokkenen

Usage Tracker biedt API-endpoints waarmee betrokkenen hun AVG-rechten kunnen uitoefenen:

- **Recht op inzage (Art. 15).** `GET /api/v1/data-subject/:projectId/access?identifier=...&type=session_id|visitor_id` retourneert alle events die gekoppeld zijn aan een bepaalde identifier.
- **Recht op verwijdering (Art. 17).** `DELETE /api/v1/data-subject/:projectId/erase?identifier=...&type=session_id|visitor_id` verwijdert alle events voor de opgegeven identifier en retourneert het aantal verwijderde records. Vereist de editor-rol. Alle verwijderingsverzoeken worden vastgelegd in het auditlog.

### Dataretentie

- De retentieperiode voor events stel je in via de `data_retention_days`-instelling. Verlopen data wordt automatisch verwijderd (partitie-drop of rij-voor-rij DELETE).
- Handmatig verwijderen kan via de Databeheer-pagina in het dashboard of via de API.

### Data-inventaris

| Datacategorie | Opslag | Retentie | Doel |
|---|---|---|---|
| Pagina-URL's, referrers | PostgreSQL | Configureerbaar | Verkeersanalyse |
| Klikposities, selectors | PostgreSQL | Configureerbaar | Interactie-heatmaps |
| Scrolldiepte | PostgreSQL | Configureerbaar | Content-engagement |
| Formulierveldnamen (geen waarden) | PostgreSQL | Configureerbaar | Formulieranalyse |
| JS-fouten, stacktraces | PostgreSQL | Configureerbaar | Foutmonitoring |
| Core Web Vitals | PostgreSQL | Configureerbaar | Prestatiemonitoring |
| Sessie-ID | PostgreSQL + sessionStorage | Sessie / configureerbaar | Sessiegroepeering |
| Bezoeker-ID (opt-in) | PostgreSQL + localStorage | Configureerbaar | Terugkerende bezoekeranalyse |
| Landcode (GeoIP) | PostgreSQL | Configureerbaar | Geografische analyse |

### Verwerkingsverantwoordelijke / Verwerker

Als je Usage Tracker zelf host, ben **jij de verwerkingsverantwoordelijke**. Usage Tracker is de softwaretool (verwerkersinfrastructuur) die je beheert. Er worden geen gegevens verzonden naar externe analyticsdiensten of andere derde partijen. Je houdt volledige controle over dataopslag, retentie en verwijdering.

## Configuratieprofielen

Usage Tracker wordt geleverd met privacy-veilige standaardinstellingen die werken voor publieke websites zonder cookiebanner. Afhankelijk van je use-case en rechtsgrondslag kun je de configuratie aanpassen om meer of minder data te verzamelen.

### Standaard: Publieke Website (geen toestemming vereist)

De standaardconfiguratie gebruikt sessie-only analytics, PII-filtering en DNT/GPC-respect. Geen persistente identifiers, geen cookiebanner nodig. Rechtsgrondslag: gerechtvaardigd belang (Art. 6(1)(f)).

```js
UsageTracker.init({
  apiKey: 'uw-api-key'
  // Alle standaardinstellingen zijn van toepassing — geen verdere configuratie nodig
})
```

### Interne Tool: IT-beveiliging & Prestatiemonitoring

**Wanneer gebruiken:** Je implementeert Usage Tracker op een interne applicatie (intranet, beheerpaneel, interne tooling) waar alle gebruikers medewerkers of contractanten zijn. Het doel is IT-beveiligingsmonitoring, prestatie-optimalisatie of interne UX-verbetering, niet het volgen van externe bezoekers.

**Rechtsgrondslag:** Gerechtvaardigd belang (Art. 6(1)(f)). De verwerking is noodzakelijk voor IT-beveiliging en operationele prestaties van interne infrastructuur. Omdat gebruikers medewerkers zijn die bedrijfstools gebruiken, en de data wordt gebruikt voor systeemmonitoring in plaats van individuele profilering, kwalificeert dit als gerechtvaardigd belang zonder individuele toestemming.

**Waarom AVG/GDPR nog steeds van toepassing is:** Medewerkers zijn betrokkenen. Intern gebruik stelt je niet vrij van AVG-verplichtingen. De rechtsgrondslag, proportionaliteitsbeoordeling en praktische vereisten verschillen wel van publieke websites.

**Wat je nog steeds nodig hebt:**
- Een **intern privacybeleid** dat medewerkers informeert over wat er wordt verzameld en waarom
- Een **DPIA** (Data Protection Impact Assessment / Gegevensbeschermingseffectbeoordeling) als de monitoring systematisch of grootschalig is
- **Ondernemingsraad (OR)** informeren indien van toepassing onder nationaal arbeidsrecht
- Een gedocumenteerde **bewaartermijn** met onderbouwing (bijv. 12 maanden voor analyse van beveiligingslogs)

```js
UsageTracker.init({
  apiKey: 'uw-api-key',
  respectDnt: false,        // Interne tool — DNT-signalen zijn niet van toepassing
  visitorTracking: true,    // Persistent bezoeker-ID voor cross-sessie beveiligingsanalyse
  // Alle overige standaarden staan al op maximum:
  // scrollTracking: true, errorTracking: true, performanceTracking: true,
  // formTracking: true, outboundTracking: true,
  // piiFilter: true (aanbevolen om ingeschakeld te houden — geen reden om wachtwoorden vast te leggen)
})
```

**Belangrijke punten:**
- **Geen cookies.** Usage Tracker plaatst nooit cookies, dus het cookietoestemmingsvereiste uit de ePrivacy-richtlijn / Telecommunicatiewet is niet van toepassing
- **Alleen `localStorage`.** Het persistente bezoeker-ID wordt opgeslagen in `localStorage`, first-party opslag op je eigen interne domein
- **`piiFilter: true`.** Houd PII-filtering ook intern ingeschakeld. Er is geen operationeel voordeel bij het vastleggen van wachtwoorden of creditcardnummers uit formuliervelden
- **`respectDnt: false`.** Browser DNT/GPC-signalen zijn bedoeld voor cross-site tracking opt-out. Voor een interne monitoringtool onder gerechtvaardigd belang zijn deze signalen niet relevant
- **IP-verwerking.** IP-adressen worden server-side verwerkt voor GeoIP en daarna standaard verwijderd. Voor interne beveiligingsmonitoring kun je server-side IP-retentie apart configureren

### Toestemmingsmodus: Persistent Tracking met Gebruikers Opt-in

Als je persistent bezoeker-tracking nodig hebt op een publieke website, gebruik dan de toestemmingsmodus. De tracker start uitgeschakeld en begint pas met verzamelen nadat de gebruiker expliciet toestemming geeft. Rechtsgrondslag: toestemming (Art. 6(1)(a)).

```js
const tracker = UsageTracker.init({
  apiKey: 'uw-api-key',
  enabled: false,           // Start uitgeschakeld tot toestemming
  visitorTracking: true,    // Persistent bezoeker-ID (vereist toestemming)
})

// Na toestemming van de gebruiker:
tracker.enable()
```

## Waarom wij geen heatmaps doen

Heatmaps geven alleen een betrouwbaar beeld als de lay-out eronder overeenkomt met wat een bezoeker daadwerkelijk heeft gezien. Op moderne responsive websites zien twee bezoekers met verschillende schermbreedtes wezenlijk verschillende pagina's — andere kolomindelingen, gestapelde versus naast elkaar geplaatste secties, ingeklapt navigatiemenu. Eén vastgelegde wireframe kan niet beide weergeven, en een heatmap die over één lay-out wordt gelegd, geeft de klikken van de ander verkeerd weer.

Heatmaps goed doen vereist ofwel het vastleggen van veel lay-outvarianten per pagina, ofwel DOM-snapshots op het niveau van sessie-opnames. Beide overschrijden de privacylijn die wij hebben getrokken: ze bevatten genoeg informatie om te reconstrueren welke pagina een specifieke bezoeker zag — en daarmee indirect wat diegene heeft ingetypt, geselecteerd of over bewogen.

Wij leveren liever geen feature dan een feature die ofwel onjuist is ofwel privacy schaadt. Paginaniveau-analytics — paginaweergaven, unieke bezoekers, instap- en uitstappagina's, scrolldiepte — beantwoorden dezelfde vragen ("welke pagina's doen ertoe? waar haken mensen af?") zonder een van beide nadelen.
