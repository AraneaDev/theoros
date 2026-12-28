---
title: Sessies
description: Bekijk individuele gebruikerssessies om te begrijpen hoe bezoekers navigeren en interactie hebben met je website.
---

# Sessies

Het tabblad **Sessions** toont alle geregistreerde sessies.

## Sessielijst

Sessies worden weergegeven als uitklapbare kaartregels. Per rij zie je:

- **Sessie-ID** - Een afgekorte sessie-identificatie.
- **Starttijd** - Wanneer de sessie is begonnen.
- **Aantal events** - Het totale aantal events in de sessie.
- **Duurbadge** - Hoe lang de sessie heeft geduurd.
- **Apparaat / Browser** - Optionele apparaat- en browserinformatie, getoond wanneer beschikbaar.
- **Kwaliteitsscore** - Een sessiekwaliteitsscore die de algehele sessiestatus weerspiegelt op basis van fouten, engagement en prestaties.
- **Foutmetrieken** - Foutaantal, rage click-aantal, dead click-aantal, formulier-abandonaantal en langzame-laadaantal, indien van toepassing.

## Zijbalk-statistieken

Naast de sessielijst toont een zijbalk samenvattende statistieken:

- **Totaal sessies** - Het totale aantal sessies in de geselecteerde periode.
- **Gem. duur** - De gemiddelde sessieduur over alle sessies.
- **Gem. events** - Het gemiddelde aantal events per sessie.
- **Bouncepercentage** - Het percentage sessies met slechts een pageview.

## Apparaatverdeling

De zijbalk bevat ook een apparaatverdelingsgrafiek die de verdeling van sessies over apparaattypen toont (desktop, mobiel, tablet).

## Sorteeropties

De sessielijst kan worden gesorteerd op:

- **Duur** - Langste of kortste sessies eerst.
- **Foutaantal** - Sessies met de meeste fouten eerst.
- **Paginaaantal** - Sessies die de meeste pagina's hebben bezocht eerst.

## Filteren

Gebruik de filtervelden om sessies te doorzoeken op:

- **URL** - Zoek sessies die een specifieke pagina bevatten.
- **Element-selector** - Zoek sessies waarin op een specifiek element is geklikt (bijv. `#signup-btn`).
- **Sessie-ID** - Filter op een specifieke sessie op ID. Dit wordt gebruikt voor cross-module deep links, bijvoorbeeld wanneer u op een sessie-ID klikt in het tabblad Errors om direct naar die sessie te springen.

<ScreenshotPair dark="/screenshots/sessions.png" light="/screenshots/sessions-light.png" caption="De sessielijst met filtermogelijkheden." />

## Sessiedetail

Klik op een sessierij om de volledige tijdlijn te bekijken. Alle events worden chronologisch weergegeven, inclusief het type event, de URL, het element en de tijdstempel. Zo kun je precies zien welk pad een bezoeker heeft afgelegd.

<ScreenshotPair dark="/screenshots/sessions-expanded.png" light="/screenshots/sessions-expanded-light.png" caption="De uitgevouwen tijdlijn van een individuele sessie." />

## Real-time actieve sessies

Bovenaan de sessiepagina wordt het aantal actieve sessies op dit moment getoond. Dit getal wordt real-time bijgewerkt via een WebSocket-verbinding en geeft een indicatie van het huidige bezoekersaantal op je website.

## Sessieduurverdeling

Een histogram toont hoe de sessieduur is verdeeld over de volgende categorieen:

- **< 10s**
- **10-30s**
- **30s-1m**
- **1-5m**
- **5-10m**
- **> 10m**
