---
title: Attributie & campagne-tracking
description: Overzicht van verkeersbronnen, UTM-tracking, attributiemodellen, campagneprestaties en channel grouping.
---

# Attributie & campagne-tracking

Op het tabblad **Attribution** zie je waar je bezoekers vandaan komen en welke campagnes het meeste verkeer en conversies opleveren.

## Samenvattingskaarten

Vier samenvattingskaarten bovenaan geven je een snel overzicht:

- **Totaal sessies** - Het totale aantal sessies in de geselecteerde periode.
- **Topkanaal** - Het kanaal dat het meeste verkeer genereert.
- **Topreferrer** - Het verwijzende domein dat de meeste bezoekers stuurt.
- **Campagnesessies** - Het aantal sessies dat aan UTM-campagnes is toegeschreven.

## Attributiemodel-toggle

Een toggle bovenaan laat je schakelen tussen twee attributiemodellen:

- **First Touch** - De credits gaan naar de eerste bron die de bezoeker naar je site heeft gebracht.
- **Last Touch** - De credits gaan naar de meest recente bron voor de conversie of sessie.

Het wisselen van model werkt alle tabellen en grafieken op de pagina bij.

## UTM-tracking

Usage Tracker herkent automatisch UTM-parameters in binnenkomende URL's. Deze parameters worden ondersteund:

| Parameter | Beschrijving | Voorbeeld |
|---|---|---|
| `utm_source` | De bron van het verkeer, zoals een zoekmachine of nieuwsbrief. | `google`, `newsletter` |
| `utm_medium` | Het medium waarmee het verkeer is gegenereerd. | `cpc`, `email`, `social` |
| `utm_campaign` | De naam van de campagne. | `zomer_actie`, `black_friday` |
| `utm_term` | Het zoekwoord bij betaalde zoekadvertenties. | `analytics+tool` |
| `utm_content` | Onderscheid tussen verschillende advertentievarianten. | `banner_a`, `link_footer` |

## Verkeersbronnen

Een sectie Verkeersbronnen toont de verdeling van verkeer over kanalen met voortgangsbalken. Per kanaal zie je het aantal sessies en het aandeel in het totale verkeer, zodat je kanalen in een oogopslag kunt vergelijken.

## Campagneprestatie-tabel

De campagneprestatie-tabel toont per campagne de volgende kolommen:

- **Campagne** - De campagnenaam uit `utm_campaign`.
- **Bron** - De verkeersbron uit `utm_source`.
- **Medium** - Het marketingmedium uit `utm_medium`.
- **Sessies** - Het aantal sessies dat aan deze campagne is toegeschreven.
- **Conversies** - Het aantal doelconversies van campagnebezoekers.
- **Conversiepercentage** - Het percentage campagnesessies dat tot een conversie heeft geleid.

## Bron/medium-analyse

Hier zie je de combinaties van bron en medium die verkeer naar je website sturen. Per combinatie worden het aantal sessies en de verdeling over mediums getoond.

## Bronkwaliteitsscore

Het Attribution-tabblad bevat een bronkwaliteitsscores-tabel die elke verkeersbron rangschikt op een totale kwaliteitsscore. De score wordt berekend op basis van engagementsignalen zoals sessieduur, pagina's per sessie, bouncepercentage en conversiepercentage. Dit helpt u onderscheid te maken tussen bronnen die veel verkeer genereren en bronnen die kwalitatief verkeer genereren.

| Kolom | Beschrijving |
|---|---|
| **Bron** | De verkeersbron of het verwijzende domein. |
| **Sessies** | Totaal aantal sessies vanuit deze bron. |
| **Kwaliteitsscore** | Samengestelde score op basis van engagement- en conversiesignalen. |
| **Gem. duur** | Gemiddelde sessieduur voor bezoekers vanuit deze bron. |
| **Bouncepercentage** | Percentage sessies met slechts een pagina vanuit deze bron. |
| **Conversiepercentage** | Percentage sessies dat een doel heeft voltooid. |

## Engagementkwaliteit per bron

Elke verkeersbron toont ook een engagementkwaliteitsmetriek die samenvat hoe actief bezoekers vanuit die bron omgaan met uw content. Deze metriek houdt rekening met scroll depth, klikactiviteit en tijd op de site, waardoor u een enkele indicator heeft voor bezoekersengagement die verder gaat dan alleen conversiepercentages.

## Referrer-analyse

Naast UTM-parameters volgt het attributie-tabblad ook verwijzende domeinen en URL's:

- **Referrer-analyse** - Een gedetailleerd overzicht van welke domeinen en URL's bezoekers naar je site sturen.
- **Channel grouping** - Verkeer wordt automatisch ingedeeld in kanalen:

| Kanaal | Beschrijving |
|---|---|
| **Campaign** | Verkeer met UTM-parameters, zoals betaalde campagnes en nieuwsbrieven. |
| **Direct** | Bezoekers die de URL rechtstreeks invoeren of via een bladwijzer komen. |
| **Organic Search** | Verkeer vanuit zoekmachines zoals Google, Bing en DuckDuckGo. |
| **Social** | Verkeer vanuit sociale media zoals Facebook, X (Twitter), LinkedIn en Instagram. |
| **Referral** | Verkeer vanuit andere websites die naar jouw site linken. |

<ScreenshotPair dark="/screenshots/attribution.png" light="/screenshots/attribution-light.png" caption="Het attributie-tabblad met UTM-tracking, attributiemodellen, bron/medium-analyse en channel grouping." />
