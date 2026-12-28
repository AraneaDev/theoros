---
title: Monitoring & Data
description: Prestatiemonitoring, foutopsporing, data-export, projectinstellingen en real-time WebSocket-updates
---

# Monitoring & Data

## Core Web Vitals & Prestaties

Het prestatietabblad monitort automatisch de Core Web Vitals en laadtijden van alle getrackte pagina's, uitgesplitst per pagina en apparaattype.

<ScreenshotPair dark="/screenshots/performance.png" light="/screenshots/performance-light.png" caption="Performance dashboard met Core Web Vitals, prestatietrend, traagste pagina's en prestaties per apparaat" />

### Gemeten Metrieken

| Metriek | Afkorting | Beschrijving |
| --- | --- | --- |
| **Laadtijd** | Load Time | Totale pagina-laadtijd |
| **First Contentful Paint** | FCP | Tijd tot eerste zichtbare content |
| **Largest Contentful Paint** | LCP | Tijd tot het grootste content-element geladen is |
| **Cumulative Layout Shift** | CLS | Maat voor visuele stabiliteit (onverwachte layoutverschuivingen) |

### Analyse-mogelijkheden

- **Prestatietrendgrafiek** - Laadtijd en LCP over het geselecteerde datumbereik
- **Traagste pagina's** - Ranking van pagina's op laadtijd, met deltawijzigingspercentage
- **Per-apparaat prestaties** - Desktop vs. Mobiel vs. Tablet vergelijking
- **Per-pagina details** - Tabel met samples, laadtijd, FCP, LCP en CLS per URL
- **Cross-tab vergelijking** - Prestatie-uitsplitsing per apparaattype en URL
- **Regressiedetectie** - Automatische vergelijking van basislijn vs. huidige periode om prestatieregressies te signaleren

## Anomaliedetectie

Usage Tracker monitort continu belangrijke metrieken en waarschuwt u automatisch wanneer waarden significant afwijken van verwachte basislijnen.

### Gemonitorde metrieken

- **Verkeersvolume** - Detecteert ongebruikelijke pieken of dalingen in bezoekersverkeer
- **Conversiepercentages** - Signaleert onverwachte veranderingen in doelvoltooiingspercentages
- **Paginaprestaties** - Identificeert prestatieverslechtering over pagina's heen

### Configuratie

- **Drempelpercentages** - Configureer het afwijkingspercentage dat een waarschuwing activeert per metriek
- **Afkoelintervallen** - Stel een minimale tijd in tussen herhaalde waarschuwingen om notificatiemoeheid te voorkomen
- **Per-metriek toggle** - Schakel anomaliedetectie onafhankelijk in of uit per metriek

## Service Health Monitoring

Een achtergrond-servicetracker monitort de gezondheid van interne services zoals de anomaliedetector, error spike detector en doelvoltooiingsdetector. Het `/health`-endpoint rapporteert succesvolle uitvoeringen en fouttellingen per service, zodat u zicht heeft op of de analytics-pijplijn correct functioneert.

## Geplande rapporten

Stel geautomatiseerde dagelijkse, wekelijkse of maandelijkse samenvattingsrapporten in die via webhooks worden verstuurd. Houd belanghebbenden op de hoogte met regelmatige analytics-overzichten zonder handmatig werk. Configureer rapportageschema's vanuit het Settings-tabblad.

## JavaScript Foutopsporing

Het foutentabblad vangt automatisch alle JavaScript-fouten op die op je website optreden, groepeert ze op type en toont de impact op gebruikerssessies. Omdat fouten worden vastgelegd binnen dezelfde analytics-context als alle andere gebruikersactiviteit, zie je precies waar de gebruiker was en wat ze aan het doen waren toen de fout optrad. Dit elimineert het vragen aan gebruikers om problemen te reproduceren en geeft je team direct het volledige beeld.

<ScreenshotPair dark="/screenshots/errors.png" light="/screenshots/errors-light.png" caption="Foutendashboard met totalen, foutfrequentie-trend, fouten per pagina, recente fouten met details en foutmeldingen-tabel" />

### Beschikbare informatie

- **Overzichtkaarten** - Totaal fouten, unieke fouten, getroffen pagina's, getroffen sessies
- **Fouttrend** - Trendgrafiek van foutfrequentie over het geselecteerde datumbereik, met annotatie-ondersteuning
- **Fouten per pagina** - Welke pagina's de meeste fouten genereren
- **Recente fouten** - Uitklapbare lijst met foutmelding, bestandsnaam, regelnummer en timestamp
- **Foutmeldingen-tabel** - Gegroepeerd op foutmelding met bestand, aantal en getroffen sessies
- **Real-time meldingen** - Nieuwe fouten verschijnen direct via WebSocket

## Data-export & Retentie

Het datatabblad geeft je volledige controle over alle verzamelde data. Doorblader individuele events, bekijk opslagstatistieken, exporteer data en beheer de dataretentie.

<ScreenshotPair dark="/screenshots/data.png" light="/screenshots/data-light.png" caption="Data management met eventoverzicht per leeftijd, opslagmetrieken, event browser met type- en datumfilters" />

### Data-overzicht

- **Events per leeftijd** - Verdeling over 7 dagen, 30 dagen, 90 dagen en ouder
- **Opslagmetrieken** - Payload-grootte, geschatte totale grootte, gemiddelde events per dag, aantal event-types
- **Event-type verdeling** - Visuele weergave van pageview, scroll, click, performance, context, form, input en error events

### Event browser

- **Type-filtering** - Filter op specifieke event-types via toggleknoppen
- **Datumbereik** - Filter op start- en einddatum
- **Uitklapbare details** - Bekijk de volledige JSON-payload van elk event
- **Paginering** - Navigeer door grote datasets (25 items per pagina)

### Export & verwijdering

- **JSON-export** - Gestructureerde data met metadata
- **CSV-export** - Tabelformaat voor spreadsheet-analyse
- **Datawissen** - Verwijder alle events of events ouder dan N dagen
- **Bestandsnaamconventie** - `{projectnaam}_events_{datum}.{extensie}`

## Projectinstellingen & Webhooks

Het instellingen-tabblad geeft projecteigenaren en editors volledige controle over de configuratie van hun project: uptime monitoring, API-sleutelbeheer, webhook-integraties, teamdeling en meer.

<ScreenshotPair dark="/screenshots/settings.png" light="/screenshots/settings-light.png" caption="Instellingen-tabblad met projectnaam, uptime-monitoring, API-sleutelbeheer, webhooks en gevaarlijke zone" />

- **Uptime monitoring** - Configureerbare stiltedrempel met groen/geel/grijs statusindicatoren
- **API-sleutelbeheer** - Sleutelrotatie met grace periods, intrekking en vervaltracking
- **Webhooks** - Slack, Discord, Teams en Google Chat met HMAC-SHA256 ondertekening, retry-logica en SSRF-bescherming
- **Teamdeling** - Rolgebaseerde toegang (eigenaar, editor, viewer) met ledenbeheer
- **Gevarenzone** - Projectverwijdering met bevestiging

Zie [Instellingen](/nl/manual/settings) voor volledige details.

## Real-time WebSocket-updates

Usage Tracker heeft volledige real-time functionaliteit via WebSocket-verbindingen. Alle dashboardonderdelen worden automatisch bijgewerkt zodra er nieuwe data binnenkomt.

### Real-time event-typen

| Event | Beschrijving | Debounce |
| --- | --- | --- |
| `event:new` | Nieuw event ontvangen | Direct |
| `session:active` | Sessie actief geworden | Direct |
| `error:new` | Nieuwe JavaScript-fout | Direct |
| `stats:quick` | Basisstatistieken (totaal, vandaag, sessies) | 2 seconden |
| `stats:metrics` | Bouncepercentage, duur, gemiddelden | 5 seconden |
| `stats:breakdown` | Apparaten, top pagina's, referrers | 10 seconden |

### Betrouwbaarheid

- **Automatische herverbinding** - WebSocket herstelt automatisch bij connectieverlies
- **Polling fallback** - 30-seconden polling wanneer WebSocket niet beschikbaar is
- **Keep-alive** - Ping/pong elke 30 seconden om de verbinding actief te houden
- **Verbindingsstatus** - Visuele indicator ("Live") in het dashboard
