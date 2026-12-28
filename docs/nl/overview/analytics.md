---
title: Analytics & Visualisatie
description: Pagina-analyse, sessie-timelines en engagement-analyse
---

# Analytics & Visualisatie

## Pagina-analyse & Verkeer

Het pagina-overzicht toont gedetailleerde statistieken per URL: weergaven, unieke bezoekers, bouncepercentage en instap/uitstap-status.

<ScreenshotPair dark="/screenshots/pages.png" light="/screenshots/pages-light.png" caption="Paginalijst met weergaven, bezoekers, bouncepercentage en instap/uitstap-labels per URL" />

### Uitklapbare pagina-details

Klik op een pagina om de details te bekijken, zoals de meest geklikte elementen en top formulier-interacties op die specifieke pagina.

<ScreenshotPair dark="/screenshots/pages-expanded.png" light="/screenshots/pages-expanded-light.png" caption="Uitgeklapte pagina-details met top clicks (Settings: 41, View Projects: 29, Notifications: 26) en top inputs" />

### Zijpaneel met samenvattingen

- **Totaal pagina's** en **totaal weergaven**
- **Gemiddelde scrolldiepte** over alle pagina's
- **Bouncepercentage** sitebreed
- **Top instappagina's** - waar bezoekers binnenkomen
- **Top uitstappagina's** - waar bezoekers afhaken
- **Top referrers** - verkeersbronnen
- **Top uitgaande links** - meest aangeklikte externe links met bestemmings-URL en aantal clicks

## Sessie-timelines

De sessie-weergave toont alle individuele bezoeksessies met gedetailleerde info per sessie: duur, aantal events, apparaattype en referrer.

<ScreenshotPair dark="/screenshots/sessions.png" light="/screenshots/sessions-light.png" caption="Sessielijst met sessie-ID, starttijd, eventaantal, duur en apparaatverdeling" />

### Sessie-details

Klik op een sessie om de volledige event-timeline te bekijken. Elke interactie van de gebruiker staat in chronologische volgorde, inclusief de volledige event-payload.

<ScreenshotPair dark="/screenshots/sessions-expanded.png" light="/screenshots/sessions-expanded-light.png" caption="Uitgeklapte sessie met volledige event-timeline: context, pageview, performance events met payload-details" />

### Functies

- **Filtering** - Filter sessies op URL of element/interactie
- **Apparaatverdeling** - Cirkeldiagram met Desktop/Mobiel/Tablet-verdeling
- **Duurdistributie** - Staafdiagram met sessieduren (<10s, 10-30s, 30s-1m, 1-5m, 5-10m, >10m)
- **Paginering** - Configureerbaar aantal items per pagina
- **KPI's** - Totaal sessies, gemiddelde duur, gemiddelde events per sessie, bouncepercentage
- **Actieve sessies** - Real-time teller van momenteel actieve sessies via WebSocket

## Scrolldiepte, Formulieren & Verkeersbronnen

Het engagement-tabblad geeft gericht inzicht in hoe gebruikers omgaan met je content. De focus ligt op scrollgedrag, click-patronen, formulier-abandonment en bouncepercentage.

<ScreenshotPair dark="/screenshots/engagement.png" light="/screenshots/engagement-light.png" caption="Engagement dashboard met scrolldiepte, click-patroondetectie, formulier-abandonment en scroll-distributie" />

### Scrolldiepte-analyse

- **Per-pagina scrolldiepte** - Gemiddeld scrollpercentage per URL
- **Scroll-distributie** - Verdeling over 4 buckets (0-25%, 26-50%, 51-75%, 76-100%)
- **Sitebreed gemiddelde** - Totale gemiddelde scrolldiepte

### Click-patroondetectie

Automatische detectie van problematische klikpatronen die wijzen op UX-problemen of frustratie.

- **Rage clicks** - Snelle, herhaalde clicks op hetzelfde element (duidt op frustratie)
- **Dead clicks** - Clicks op niet-interactieve elementen waar gebruikers verwachtten op te kunnen klikken
- **Quick clicks** - Snelle clicks op verschillende elementen binnen 1,5 seconde (duidt op ongeduldige navigatie)

### Formulier-analyse & Abandonment

- **Formulier-timing** - Gemiddelde invultijd per formulier (bijv. Login: 12.6s, Signup: 12.4s)
- **Voltooiings-funnel** - Visuele weergave van formulier-starts vs. submits met conversiepercentage
- **Per formulier** - Naam, actie, aantal interacties en voltooiingspercentage
- **Formulier-abandonment** - Analyse van welke velden het vaakst ertoe leiden dat gebruikers het formulier verlaten

## Cohortanalyse & Retentie

Het Cohorts-tabblad biedt een wekelijkse retentie-cohortmatrix waarmee u kunt begrijpen hoe goed u bezoekers vasthoudt over tijd.

### Cohortmatrix

- **Wekelijkse cohorten** - Bezoekers gegroepeerd op de week waarin ze voor het eerst kwamen
- **Retentiepercentages** - Kleurgecodeerde cellen die tonen welk percentage van elke cohort terugkeerde in daaropvolgende weken
- **Segmentatie** - Splits cohorten uit op acquisitieweek, verkeersbron of apparaattype
- **Samenvattingskaarten** - Retentiepercentages van week 1 tot en met week 4 weergegeven als kopcijfers

## Foutanalyse

Het Errors-tabblad biedt eersteklas foutenanalyse met uitgebreide drill-down mogelijkheden.

### Foutdetailpagina's

Elke unieke fout (gegroepeerd op fingerprint) heeft een speciale detailpagina toegankelijk op `errors/:fingerprint`:

- **Fouttrendgrafiek** - Foutfrequentie over tijd met vergelijking vorige periode
- **Getroffen sessies** - Lijst van sessies die getroffen zijn door de fout, met tijdlijnvoorbeeld
- **Gerelateerde fouten** - Overeenkomende fouten gegroepeerd op fingerprint
- **Stack trace-viewer** - Ruwe stack trace met kopiëren-naar-klembord
- **Bugrapport opslaan** - Genereer en sla gestructureerde Markdown-bugrapporten op met statusbeheer, sessiecontext en .md-export voor issue trackers

### Foutmetrieken

- **Foutsessiepercentage** - Verhouding van sessies met fouten tot totaal aantal sessies
- **Fouten per pagina** - Tabel met foutaantal, getroffen sessies/bezoekers, eerst/laatst gezien en foutpercentage per pagina
- **Bronfiltering** - Filter fouten op Alles, Client of Server bron
- **Cross-module navigatie** - Klik op een sessie-ID bij fouten om naar het Sessions-tabblad te springen, of klik op paginafouten om naar het Errors-tabblad te navigeren

### Tijd op pagina & Bouncepercentage

- **Gemiddelde tijd op pagina** - Per URL en sitebreed
- **Bouncepercentage** - Percentage sessies met slechts een pageview
- **Sessieduur-verdeling** - Overzicht van hoe lang gebruikers actief zijn
