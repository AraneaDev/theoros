---
title: Overzicht
description: Ontdek het overzichtsdashboard met real-time statistieken, doelen en alle beschikbare tabbladen.
---

# Overzicht

Het overzichtsdashboard geeft je in een oogopslag inzicht in het gebruik van je website. Alle data wordt real-time bijgewerkt via een WebSocket-verbinding.

<HighlightBox type="security" title="Donker en licht thema">
Het dashboard ondersteunt zowel een donker als een licht thema. Schakel tussen de twee via de toggle in de header. Bij het eerste bezoek wordt automatisch de systeemvoorkeur van je besturingssysteem gedetecteerd.
</HighlightBox>

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="Beide thema's - automatische detectie van systeemvoorkeur met handmatige toggle in de header." />

## Statistiekkaarten

Bovenaan het dashboard staan twee rijen met samenvattingskaarten:

### Eerste rij: kernstatistieken

- **Totaal events** - Het totale aantal geregistreerde events in de geselecteerde periode.
- **Events vandaag** - Het aantal events dat vandaag is binnengekomen.
- **Bezoekers / Sessies** - De derde kaart toont dynamisch "Bezoekers" met een uitsplitsing van nieuwe en terugkerende bezoekers wanneer bezoekersdata beschikbaar is, of "Sessies" met het aantal afzonderlijke bezoeksessies wanneer dat niet het geval is.
- **Bouncepercentage** - Het percentage sessies met slechts een pageview.
- **Gem. events per sessie** - Het gemiddelde aantal events dat een bezoeker per sessie genereert.
- **Gem. sessieduur** - De gemiddelde tijdsduur van een sessie.

### Tweede rij: aanvullende statistieken

- **Scroll depth** - De gemiddelde scroll depth over alle pageviews.
- **Laadtijd** - De gemiddelde laadtijd van pagina's (op basis van performance-metingen).
- **Fouten** - Het aantal JavaScript-fouten in de geselecteerde periode.
- **Unieke pagina's** - Het aantal verschillende pagina's dat is bezocht.

### Vergelijking met vorige periode

Elke statistiekkaart bevat een vergelijking met de vorige periode. Het dashboard berekent automatisch de equivalente metriek voor de vorige periode van dezelfde lengte en toont het wijzigingspercentage naast de huidige waarde. Een opwaartse of neerwaartse indicator laat zien of de metriek is verbeterd of verslechterd, zodat u direct context heeft over trends zonder van datumbereik te wisselen.

## Activiteitstrend

De grafiek toont het aantal events per dag over het geselecteerde datumbereik. **Annotaties** verschijnen als markeringen op de grafiek en helpen je om belangrijke momenten te markeren, zoals een deployment of het starten van een campagne.

## Recente activiteit

Een live feed van de meest recente events, bijgewerkt via WebSocket. Je ziet in real-time wat er op je website gebeurt.

## Paginaoverzichten

- **Entry pages** - De pagina's waar bezoekers je website binnenkomen.
- **Top pagina's** - De meest bezochte pagina's.
- **Exit pages** - De pagina's waar bezoekers je website verlaten.

## Doelen en conversies

Een compact doelenpaneel op het overzicht laat u conversiedoelen definiëren en volgen. Doelen worden geëvalueerd op basis van binnenkomende events en tonen real-time voortgang richting uw targets. U kunt nieuwe doelen toevoegen en bestaande verwijderen direct inline, zonder het overzicht te verlaten, via de toevoeg- en verwijderknoppen in het paneel.

## Geografische en bezoekersinzichten

- **Landenverdeling** - Geografische verdeling van bezoekers met vlaggetjes-emoji's. IP-adressen worden alleen tijdelijk verwerkt om het land te bepalen en daarna direct weggegooid. Alleen de 2-letter ISO-landcode wordt opgeslagen.
- **Nieuw vs. terugkerend** - Verhouding tussen nieuwe en terugkerende bezoekers. Gebaseerd op een willekeurige UUID opgeslagen in `localStorage`, niet afgeleid van persoonsgegevens. Geen cookies, geen fingerprinting.

## Overige panelen

- **Top referrers** - Externe websites die verkeer naar je site sturen.
- **Meest aangeklikte elementen** - De elementen waar het vaakst op wordt geklikt.
- **Event types** - Verdeling van events over de verschillende typen.
- **Piekuren** - Het uuroverzicht met de meeste activiteit.
- **Dag van de week** - Welke dagen het drukst zijn.
- **Apparaten breakdown** - Verdeling van bezoeken over desktop, tablet en mobiel.

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="Het hoofddashboard met overzicht van alle statistieken." />

<ScreenshotPair dark="/screenshots/overview-bottom.png" light="/screenshots/overview-bottom-light.png" caption="De onderste helft van het overzichtsdashboard met doelen, apparaten, piekuren en dag-van-de-week-analyse." />

## Opgeslagen weergaven

Met opgeslagen weergaven kun je complete dashboardconfiguraties bewaren en herstellen, zodat je snel kunt schakelen tussen verschillende analytische perspectieven zonder telkens opnieuw filters in te stellen.

### Wat wordt opgeslagen

Elke opgeslagen weergave bevat de volgende dashboardstatus:

- **Actief tabblad** - Welk dashboardtabblad momenteel is geselecteerd (Overzicht, Pages, Sessions, etc.).
- **Datumbereik** - De geselecteerde datumperiode of aangepaste begin- en einddatums.
- **Filters** - Alle actieve filters die op de huidige weergave zijn toegepast (URL-filters, event-type filters, etc.).

### Weergaven aanmaken en beheren

Om een weergave op te slaan, configureer je het dashboard naar de gewenste status en klik je op het **bladwijzericoon** naast de datumkiezer in de werkbalk. Voer een naam in en klik op opslaan. Je kunt maximaal **20 opgeslagen weergaven per project per gebruiker** aanmaken.

Om een opgeslagen weergave te herstellen, klik je op het bladwijzericoon en selecteer je de weergave uit de lijst. Het dashboard wordt direct bijgewerkt naar de opgeslagen configuratie.

### Standaardweergave

Je kunt een opgeslagen weergave als **standaard** markeren door op het stericoon ernaast te klikken. Wanneer je het projectdashboard opent, wordt je standaardweergave automatisch toegepast. Om de standaard te verwijderen, klik je nogmaals op het stericoon.

<HighlightBox type="security" title="Per-gebruiker weergaven">
Opgeslagen weergaven zijn persoonlijk voor elke gebruiker. Andere teamleden in hetzelfde project zien jouw opgeslagen weergaven niet, en jouw standaardweergave heeft geen invloed op hun ervaring.
</HighlightBox>
