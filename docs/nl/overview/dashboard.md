---
title: Overzicht
description: Hoofddashboard met KPI-kaarten, real-time statistieken, datumbereikfiltering en segmentfilters
---

# Overzicht

Het hoofddashboard geeft je in een oogopslag een compleet overzicht van alle websiteactiviteit. Alle statistieken worden real-time bijgewerkt via WebSocket-verbindingen.

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="Het hoofddashboard met KPI-kaarten, activiteitsgrafiek, recente events, verkeersbronnen, landenverdeling en bezoekerstypes" />

### Zichtbare statistieken

<FeatureGrid>
  <FeatureCard title="KPI-kaarten">
    Totaal events, events vandaag, unieke sessies, unieke pagina's, bouncepercentage, gemiddelde sessieduur, gemiddelde events per sessie.
  </FeatureCard>
  <FeatureCard title="Event-trendgrafiek">
    Visuele weergave van de event-trend over het geselecteerde datumbereik (standaard 7 dagen) met gradient-visualisatie.
  </FeatureCard>
  <FeatureCard title="Events per Type">
    Verdeling van pageviews, clicks, scrolls, formulierinteracties en overige event-typen.
  </FeatureCard>
  <FeatureCard title="Top Pagina's & Referrers">
    Meest bezochte pagina's, topinstappagina's, topuitstappagina's en verkeersbronnen.
  </FeatureCard>
  <FeatureCard title="Landenverdeling">
    Geografische verdeling van bezoekers per land met vlaggetjes-emoji's. Gebaseerd op privacy-veilige GeoIP-lookup (het IP-adres wordt niet opgeslagen).
  </FeatureCard>
  <FeatureCard title="Nieuw vs. Terugkerend">
    Verdeling tussen nieuwe en terugkerende bezoekers. Gebruikt een anonieme UUID in <code>localStorage</code>, geen cookies of fingerprinting.
  </FeatureCard>
</FeatureGrid>

<ScreenshotPair dark="/screenshots/overview-bottom.png" light="/screenshots/overview-bottom-light.png" caption="Onderkant van het overzichtsdashboard met doelen, apparaatverdeling, browsergrafiek en activiteitspatronen" />

- **Doelenpanel** - Configureerbare doelstellingen met voortgangsindicatie
- **Uur-activiteit** - Heatmap van activiteit per uur over de laatste 7 dagen
- **Dag-van-de-week** - Activiteitsverdeling per weekdag
- **Apparaatverdeling** - Desktop / Mobiel / Tablet breakdown
- **Top geklikte elementen** - Meest aangeklikte knoppen en links
- **Recente events** - Live stream van de laatste 100 events (WebSocket-updates)
- **Gemiddelde scrolldiepte** en **foutentelling**
- **Landenverdeling** - Top landen met vlaggetjes-emoji's, gebaseerd op GeoIP-lookup
- **Nieuw vs. terugkerend** - Verhouding nieuwe en terugkerende bezoekers

### Datumbereik, segmentfilters & annotaties

Alle statistieken kun je filteren op een gewenst tijdsbereik via de ingebouwde datepicker. Kies uit presets (24h, 7d, 14d, 30d, 90d, 180d) of definieer een aangepast bereik. Daarnaast kun je via de segmentfilterbalk data filteren op **apparaattype** (Desktop, Tablet, Mobiel) en **verkeersbron** (Direct, Zoeken, Sociaal, Referral, Campagne). Annotaties markeren belangrijke momenten (releases, campagnes, incidenten) als markeringen op tijdreeksgrafieken.

<ScreenshotPair dark="/screenshots/date-range-picker.png" light="/screenshots/date-range-picker-light.png" caption="Flexibele datumfiltering met presets en aangepast bereik voor alle dashboardweergaven" />

- **Presets** - 24h, 7d (standaard), 14d, 30d, 90d, 180d
- **Aangepast bereik** - Start- en einddatum kiezen via de kalenderkiezer
- **Segmentfilters** - Filter alle data op apparaattype (Desktop, Tablet, Mobiel) en verkeersbron (Direct, Zoeken, Sociaal, Referral, Campagne)
- **Annotaties** - Voeg notities toe via de knop "+ Add Note", zichtbaar als markeringen op grafieken. Getoond onder de grafieken met een "x"-verwijderknop en bevestigingsdialoog
- **Persistentie** - Geselecteerd bereik en filters blijven behouden bij tabwisseling via URL-queryparameters

### Cohorts-tabblad

Het Cohorts-tabblad biedt een wekelijkse retentie-cohortmatrix die laat zien hoe goed u bezoekers vasthoudt over tijd. Segmenteer cohorten op acquisitieweek, verkeersbron of apparaattype. Retentiepercentages zijn kleurgecodeerd voor snel visueel overzicht, en samenvattingskaarten tonen de retentiepercentages van week 1 tot en met week 4 in een oogopslag.

### Custom events & attributen

Het overzichttabblad toont ook een panel met aangepaste events die via `tracker.track('event_naam', { key: 'value' })` worden verstuurd. Elk event toont tellingen, trendsparklines en een uitklapbare attribuut-breakdown. Voor meer detail ga je naar het aparte [Custom Events tabblad](/nl/overview/tracking#custom-event-tracking).
