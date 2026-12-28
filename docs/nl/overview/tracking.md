---
title: Tracking & Attributie
description: Attributie-analyse, custom events, funnelanalyse, trendgrafieken en user journey visualisatie
---

# Tracking & Attributie

## Attribution & UTM-campagnes

Het attribution-tabblad biedt uitgebreide attributie-analyse met automatische kanaalherkenning (Direct, Organisch, Sociaal, Referral, Campagne) en volledige UTM-parameter tracking. Het SDK pikt automatisch `utm_source`, `utm_medium`, `utm_campaign`, `utm_term` en `utm_content` op en bewaart deze per sessie.

<ScreenshotPair dark="/screenshots/attribution.png" light="/screenshots/attribution-light.png" caption="Attribution dashboard met kanaalgroeperingen, UTM-campagne analyse en verkeersbron-verdeling" />

### Kanaalgroepering

- **Automatische classificatie** - Verkeer wordt automatisch ingedeeld in Direct, Organisch Zoeken, Sociaal, Referral en Campagne
- **Visuele verdeling** - Cirkeldiagram met verkeersbron-breakdown
- **Top referrers** - Individuele verwijzende domeinen met bezoekersaantallen

### UTM-campagne Tracking

- **UTM-campagnetabel** - Overzicht van alle actieve campagnes met bezoekersaantallen
- **UTM-parameters** - Volledige ondersteuning voor source, medium, campaign, term en content
- **Sessie-persistentie** - UTM-parameters blijven beschikbaar gedurende de hele sessie via `sessionStorage`

### Bronkwaliteitsscore

Het attribution-tabblad bevat een bronkwaliteitsranking die elke verkeersbron evalueert op basis van engagementkwaliteitsmetrieken. Dit helpt u te identificeren welke kanalen de meest waardevolle bezoekers opleveren, niet alleen de meeste bezoekers.

## Custom Event Tracking

Het custom events-tabblad geeft een compleet overzicht van alle aangepaste events die via `tracker.track('event_naam', { key: 'value' })` worden verstuurd. Bekijk event-definities, tellingen en analyseer attribuut-breakdowns.

<ScreenshotPair dark="/screenshots/custom-events.png" light="/screenshots/custom-events-light.png" caption="Custom Events tabblad met event-definities, tellingen, trendsparklines en attribuut-analyse per event" />

### Event-definities

- **Event-namen** - Overzicht van alle unieke custom event-namen met tellingen
- **Trendsparklines** - Mini-grafiekjes die de trend per event tonen over de geselecteerde periode
- **Attribuut-breakdown** - Uitklapbare weergave van alle attributen en hun waarden per event
- **Filtering** - Filter op specifieke event-namen of attribuutwaarden

### Gebruik

```js
// Track een custom event met attributen
tracker.track('signup', { plan: 'pro', source: 'homepage' });
tracker.track('purchase', { amount: 49.99, currency: 'EUR' });
tracker.track('feature_used', { feature: 'export', format: 'csv' });
```

## Conversiefunnels

Het funnels-tabblad bevat een krachtige visuele funnel builder waarmee je multi-stap conversietrechters kunt opbouwen. Zo zie je precies waar gebruikers afhaken in kritieke processen.

<ScreenshotPair dark="/screenshots/funnels.png" light="/screenshots/funnels-light.png" caption="Funnel-visualisatie met stapsgewijze conversiepercentages, drop-off analyse en opgeslagen funnels" />

### Funnel Builder

- **Visuele funnel builder** - Definieer funnelstappen door pagina's of events te selecteren
- **Drop-off analyse** - Zie exact waar en hoeveel gebruikers afhaken per stap
- **Conversiepercentages** - Automatische berekening van conversie tussen elke stap en totale funnel-conversie
- **Flexibele stappen** - Gebruik pageviews, clicks, formulierinteracties of custom events als funnelstappen
- **Patroonherkenning** - Stel het overeenkomsttype in per stap (exact of bevat)
- **Configureerbaar tijdvenster** - Bepaal de maximale tijd waarbinnen een gebruiker alle stappen moet doorlopen

### Opslaan & beheren

- **Funnels opslaan** - Bewaar funneldefinities met een naam voor hergebruik
- **Funnels laden** - Selecteer een eerder opgeslagen funnel om snel opnieuw te analyseren
- **Funnels verwijderen** - Verwijder opgeslagen funneldefinities die je niet meer nodig hebt

## Trendanalyse

Het analytics-tabblad toont vijf trendgrafieken met de belangrijkste metrieken over tijd: pageviews, sessies, fouten, gemiddelde laadtijd en uitgaande clicks. Bij elke metriek zit een samenvattingspanel met gemiddelde, minimum, maximum en totaal.

<ScreenshotPair dark="/screenshots/analytics.png" light="/screenshots/analytics-light.png" caption="Analytics dashboard met vijf trendgrafieken: pageviews, sessies, fouten, laadtijd en uitgaande clicks" />

### Trendgrafieken

- **Pageviews** - Aantal paginaweergaven per dag over het geselecteerde datumbereik
- **Sessies** - Aantal unieke sessies per dag
- **Fouten** - Aantal JavaScript-fouten per dag
- **Gemiddelde laadtijd** - Pagina-laadtijd in milliseconden per dag
- **Uitgaande clicks** - Aantal clicks op externe links per dag, met top uitgaande links tabel

### Annotaties

Elke grafiek ondersteunt annotaties. Markeer belangrijke momenten (releases, campagnes, incidenten) als verticale lijnen op de tijdreeksgrafieken. Annotaties verschijnen als stippellijnen met hover-tooltips.

- **Periodefiltering** - Analyseer trends over een aangepast datumbereik
- **Samenvattingspanelen** - Gemiddelde, minimum, maximum en totaal per metriek
- **Annotaties toevoegen** - Voeg notities toe aan elke grafiek met label en beschrijving
- **Annotaties verwijderen** - Verwijder annotaties met een bevestigingsdialoog om onbedoeld verwijderen te voorkomen

## Cohortanalyse & Retentie

Het Cohorts-tabblad biedt een wekelijkse retentie-cohortmatrix die laat zien hoe goed u bezoekers vasthoudt over tijd.

- **Wekelijkse cohorten** - Bezoekers gegroepeerd op de week waarin ze voor het eerst kwamen
- **Retentiepercentages** - Kleurgecodeerde cellen die tonen welk percentage van elke cohort terugkeerde in daaropvolgende weken
- **Segmentatie** - Splits cohorten uit op acquisitieweek, verkeersbron of apparaattype
- **Samenvattingskaarten** - Retentiepercentages van week 1 tot en met week 4 weergegeven als kopcijfers

## Foutdetailanalyse

Elke unieke fout (gegroepeerd op fingerprint) heeft een speciale detailpagina met uitgebreide diagnostiek:

- **Error fingerprint-pagina** - Toegankelijk op `errors/:fingerprint`, met de volledige geschiedenis en context van een specifieke fout
- **Fouttrendgrafiek** - Frequentie over tijd met vergelijking vorige periode
- **Getroffen sessies** - Lijst van sessies die getroffen zijn door de fout, met tijdlijnvoorbeeld
- **Stack trace-viewer** - Ruwe stack trace met kopiëren-naar-klembord
- **Bugrapport opslaan** - Genereer en sla gestructureerde Markdown-bugrapporten op met statusbeheer, sessiecontext en .md-export voor issue trackers

## User Journey Visualisatie

De Journey Map laat zien hoe gebruikers door je website navigeren: welke pagina's ze bezoeken, in welke volgorde, en waar ze instappen en vertrekken. Beschikbaar in zowel 2D- als 3D-modus.

### 2D Flow Visualisatie met Sankey-diagram

<ScreenshotPair dark="/screenshots/journey-2d-sankey.png" light="/screenshots/journey-2d-sankey-light.png" caption="2D user flow grafiek met paginanodes en het Sankey-diagram dat verkeersstromen tussen pagina's toont" />

De bovenzijde toont een **grafiekweergave** met nodes (pagina's) en verbindingen (navigatiepaden). De grootte van elke node weerspiegelt het verkeersvolume. Daaronder toont het **Sankey-diagram** de exacte aantallen overgangen tussen pagina's.

### 3D Interactieve Grafiek

<ScreenshotPair dark="/screenshots/journey-3d-none.png" light="/screenshots/journey-3d-none-light.png" caption="3D user flow visualisatie met draaibare, zoombare grafiek (3d-force-graph) - nodegrootte gebaseerd op verkeersvolume" />

### Weergavemodi

| Modus | Beschrijving |
| --- | --- |
| **2D Grafiek** | Platte flowgrafiek met nodes en verbindingen |
| **3D Grafiek** | Interactieve 3D-weergave (draaien, zoomen, pannen) via 3d-force-graph |
| **Sankey-paneel** | Stroomdiagram met exacte transitieaantallen per paginapaar |
| **Tabelpaneel** | Tabelweergave van alle paginatransities met aantallen |
