---
title: Wat U Krijgt
description: Compleet analytics-ecosysteem met 13+ geintegreerde modules die 7 verschillende tools vervangen
---

# Wat U Krijgt

Usage Tracker biedt een compleet analytics-ecosysteem met 13+ geintegreerde modules. In het AI-tijdperk, waarin nieuwe webapplicaties binnen dagen van idee naar productie gaan, is een enkele tool voor analytics, error tracking, performance monitoring, funnels, attribution en meer geen luxe — het is een noodzaak. Inclusief privacy-veilige GeoIP-landtracking, uitgaande linkanalyse en terugkerende bezoekerherkenning, ter vervanging van functionaliteit waarvoor u normaal 7 afzonderlijke tools nodig heeft.

### Real-time Dashboard & Statistieken

Live bezoekers, paginaweergaven, bounce rate, sessieduur en meer, allemaal real-time via WebSocket-verbindingen. Geen vertraging, geen sampling, exacte cijfers.

### User Journey Maps

Visualiseer hoe bezoekers door uw website navigeren met interactieve 2D- en 3D-grafieken. Ontdek veelgebruikte paden, afhaakmomenten en conversietrajecten.

<FeatureGrid>

<Screenshot src="/screenshots/journey-2d-sankey.png" caption="2D flow met Sankey-diagram" />

<Screenshot src="/screenshots/journey-3d-none.png" caption="3D interactieve grafiek" />

</FeatureGrid>

### Sessie-analyse & Timelines

Bekijk individuele sessies met gedetailleerde timelines: welke pagina's werden bezocht, hoe lang, welke interacties plaatsvonden en waar fouten optraden.

<ScreenshotPair dark="/screenshots/sessions-expanded.png" light="/screenshots/sessions-expanded-light.png" caption="Gedetailleerde sessie-timeline met events, navigatie en tijdsverloop." />

### Performance Monitoring & Core Web Vitals

Volg de prestaties van uw website met Core Web Vitals (LCP, FCP, CLS), laadtijden en andere technische metrieken. Spoor langzame pagina's op voordat ze uw conversie raken.

<ScreenshotPair dark="/screenshots/performance.png" light="/screenshots/performance-light.png" caption="Core Web Vitals en prestatiemetrieken per pagina." />

### Error Tracking

Vang JavaScript-fouten automatisch op met volledige stack traces, browser-informatie en sessiecontext — ingebouwd in dezelfde tool die je al gebruikt voor analytics, zonder apart abonnement. Omdat fouten in dezelfde analytics-context leven als alle andere gebruikersactiviteit, zie je precies waar de gebruiker was en wat ze aan het doen waren toen de fout optrad, zodat je het volledige beeld hebt zonder gebruikers te hoeven vragen het probleem te reproduceren. De SDK scrubt automatisch PII (e-mailadressen, bestandspaden, IP's, inloggegevens) uit error payloads voordat deze de browser verlaten en genereert deterministische fingerprints voor nauwkeurige groepering. Error spike detectie signaleert automatisch ongebruikelijke stijgingen in foutpercentages.

<ScreenshotPair dark="/screenshots/errors.png" light="/screenshots/errors-light.png" caption="Foutenanalyse met stack traces, frequentie en browsercontext." />

### Foutdetailpagina's

Elke unieke fout heeft een speciale detailpagina toegankelijk via fingerprint. Bekijk de fouttrend over tijd, zie welke sessies getroffen zijn met tijdlijnvoorbeelden die precies laten zien wat de gebruiker deed voor, tijdens en na de fout, blader door gerelateerde fouten op fingerprintgroep en inspecteer de ruwe stack trace met kopiëren-naar-klembord. Sla gestructureerde bugrapporten op rechtstreeks vanuit de detailpagina — elk rapport bevat volledige foutcontext, stack trace en omgevingsmetadata. Beheer opgeslagen rapporten vanuit het Errors-tabblad met statusbeheer (open, in progress, resolved, won't fix), inline sessietijdlijnen en Markdown-export voor issue trackers zoals GitHub, Jira of Linear.

### Cohortanalyse & Retentie

Het Cohorts-tabblad biedt een wekelijkse retentie-cohortmatrix die laat zien hoe goed u bezoekers vasthoudt over tijd. Segmenteer cohorten op acquisitieweek, verkeersbron of apparaattype. Retentiepercentages zijn kleurgecodeerd voor snel visueel overzicht, en samenvattingskaarten tonen de retentiepercentages van week 1 tot en met week 4.

### Anomaliedetectie

Detecteert automatisch ongebruikelijke patronen in verkeersvolume, conversiepercentages en paginaprestaties. Configureer afwijkingsdrempels per metriek en stel afkoelintervallen in om notificatiemoeheid te voorkomen. Waarschuwingen worden verstuurd wanneer metrieken significant afwijken van verwachte basislijnen.

### Geplande rapporten

Stel geautomatiseerde dagelijkse, wekelijkse of maandelijkse samenvattingsrapporten in die via webhooks worden verstuurd. Houd belanghebbenden op de hoogte met regelmatige analytics-overzichten zonder handmatig werk. Configureer rapportageschema's vanuit het Settings-tabblad.

### Service Health Monitoring

Een achtergrond-servicetracker monitort de gezondheid van interne analytics-services (anomaliedetector, error spike detector, doelvoltooiingsdetector en meer). Het `/health`-endpoint rapporteert succesvolle uitvoeringen en fouttellingen, zodat u zicht heeft op of de analytics-pijplijn correct functioneert.

### Engagement & Formulier-analyse

Scrolldiepte-analyse, formulierinteracties, verkeersbronnen en UTM-campagne tracking. Alles wat u nodig heeft om conversie-optimalisatie data-driven aan te pakken.

<ScreenshotPair dark="/screenshots/engagement.png" light="/screenshots/engagement-light.png" caption="Scrolldiepte, formulier-analyse en verkeersbronnen in een overzicht." />

### Flexibel Datumbereik & Annotaties

Filter alle statistieken op elk gewenst tijdsbereik met de ingebouwde datepicker. Kies uit presets (Vandaag, 7 dagen, 30 dagen, 90 dagen) of definieer een aangepast bereik. Voeg annotaties toe aan grafieken om releases, campagnes of incidenten te markeren. Deze zijn zichtbaar als verticale markeringslijnen met hover-tooltips.

<ScreenshotPair dark="/screenshots/date-range-picker.png" light="/screenshots/date-range-picker-light.png" caption="Flexibele datumfiltering met presets en aangepast bereik voor alle dashboardweergaven." />

### Attribution & UTM-campagne Tracking

Begrijp waar uw bezoekers vandaan komen met uitgebreide attributie-analyse. Verkeerskanalen worden automatisch herkend (Direct, Organisch, Sociaal, Referral, Campagne), inclusief volledige UTM-parameter tracking (source, medium, campaign, term, content).

<ScreenshotPair dark="/screenshots/attribution.png" light="/screenshots/attribution-light.png" caption="Kanaalgroeperingen en UTM-campagne analyse met trendweergaven." />

### Custom Events & Attributen

Track aangepaste events met `tracker.track('event_naam', { key: 'value' })`. Het dashboard toont event-tellingen, trends en attribuut-verdelingen. Ideaal voor conversie-tracking, feature-gebruik monitoring en A/B-testresultaten.

<ScreenshotPair dark="/screenshots/custom-events.png" light="/screenshots/custom-events-light.png" caption="Custom event tracking met event-definities, tellingen en attribuut-verdelingen." />

### Funnel Analyse

Definieer multi-stap conversiefunnels met een visuele builder en analyseer waar bezoekers afhaken. Bekijk conversiepercentages per stap, identificeer knelpunten en optimaliseer uw conversiepad. Allemaal vanuit het dashboard, zonder externe tools.

<ScreenshotPair dark="/screenshots/funnels.png" light="/screenshots/funnels-light.png" caption="Visuele funnelanalyse met stap-voor-stap conversiepercentages en drop-off detectie." />

### Click Patroon Analyse

Usage Tracker herkent automatisch **rage clicks** (gefrustreerde snelle herhaaldelijke clicks), **dead clicks** (clicks op niet-interactieve elementen) en **quick clicks**. Zo identificeert u UX-problemen voordat ze uw conversie raken.

### Trend Analyse

Analyseer uw data over tijd met configureerbare granulariteit (dag, week, maand). Vergelijk periodes, ontdek seizoenspatronen en volg de impact van wijzigingen met interactieve trendgrafieken.

<ScreenshotPair dark="/screenshots/analytics.png" light="/screenshots/analytics-light.png" caption="Uitgebreide analytics met trendanalyse, data-aggregatie en configureerbare tijdsperiodes." />

### Project Health & Uptime Awareness

Automatische bewaking of uw websites events blijven versturen. Elk project toont een statuslampje (groen = actief, geel = stil, grijs = inactief) met real-time WebSocket-notificaties bij statusveranderingen. De drempels zijn per project configureerbaar.

### Projectinstellingen & Beheer

Beheer al uw projectinstellingen vanuit een centraal Settings-tabblad. Hernoem projecten, configureer uptime monitoring, stel webhook-alerts in naar Slack, Discord, Microsoft Teams, Google Chat of een generiek endpoint, roteer en revoke API-sleutels, deel projecten met teamleden en verwijder projecten indien nodig.

<ScreenshotPair dark="/screenshots/settings.png" light="/screenshots/settings-light.png" caption="Settings-tabblad: projectbeheer, chat-alertintegraties (Slack, Discord, Teams, Google Chat), API-sleutelbeheer en teamdeling vanuit een overzicht." />

### GeoIP-landtracking (Privacy-veilig)

Bekijk waar uw bezoekers vandaan komen met een landenverdeling op het dashboard, compleet met vlaggetjes-emoji's. IP-adressen worden transient verwerkt om het land te bepalen en direct weggegooid. Alleen de 2-letter ISO-landcode wordt opgeslagen. Gebruikt de MaxMind GeoLite2-Country database.

### Uitgaande Linkanalyse

Het SDK registreert automatisch welke externe links bezoekers aanklikken: bestemmings-URL, linktekst en bronpagina. Geen PII betrokken. Het Analytics-tabblad toont uitgaande clicks als trendgrafiek en het Pages-tabblad bevat een top uitgaande links sidebar.

### Terugkerende Bezoekers (Privacy-veilig, Opt-in)

Onderscheid nieuwe van terugkerende bezoekers via een willekeurige UUID opgeslagen in `localStorage`, niet afgeleid van persoonsgegevens. Geen cookies, geen fingerprinting. Persistente bezoeker-tracking is **standaard uitgeschakeld** (opt-in only) en vereist expliciete toestemming onder de AVG/GDPR. Het dashboard toont de verhouding nieuw vs. terugkerend per periode.

### Volledige AVG/GDPR-compliance

Usage Tracker is volledig AVG/GDPR-compliant out of the box:

- **Geen cookiebanner nodig.** De standaardconfiguratie gebruikt sessie-only analytics zonder persistente opslag. Geen cookiebanner vereist.
- **DNT & Global Privacy Control.** Browserniveau privacysignalen worden standaard gerespecteerd. Tracking wordt automatisch uitgeschakeld wanneer DNT of GPC actief is.
- **Rechten van betrokkenen-API.** Ingebouwde endpoints voor inzage en verwijdering, met auditlogging voor compliance-dossiers.
- **Opt-in bezoeker-tracking.** Persistente bezoeker-ID's zijn standaard uitgeschakeld en vereisen expliciete toestemming.
- **Automatische dataretentie.** Configureerbare retentieperiodes met automatische opschoning van oude eventdata.
- **Client-side PII-filtering.** Gevoelige data wordt gefilterd voordat het de browser verlaat.

### Donker & Licht Thema

Het dashboard ondersteunt zowel een donker als een licht thema, schakelbaar via een toggle in de header. Bij het eerste bezoek wordt automatisch de systeemvoorkeur van het besturingssysteem gedetecteerd.

### Volledig Overzicht

Het Overview-tabblad biedt naast de kernstatistieken ook device- en browserverdelingen, dag-van-de-week-patronen, uurlijkse activiteitsgrafieken, landenverdeling, nieuw/terugkerend-verdeling en doelstellingenpanelen. Alles in een scrollbaar overzicht.

<ScreenshotPair dark="/screenshots/overview-bottom.png" light="/screenshots/overview-bottom-light.png" caption="Het volledige overzicht met device-analyse, browserverdelingen en activiteitspatronen." />
