---
title: Performance
description: Volg Core Web Vitals en laadmetrieken om de snelheid en gebruikerservaring van je website te monitoren.
---

# Performance

Op de performancepagina zie je hoe je website er technisch voor staat.

## Core Web Vitals

De volgende vijf metrieken worden getoond:

| Metriek | Beschrijving | Goed | Matig | Slecht |
|---|---|---|---|---|
| **Laadtijd** | Totale tijd om de pagina te laden. | < 2,5 s | 2,5 - 4 s | > 4 s |
| **FCP** | First Contentful Paint, tijd tot de eerste zichtbare content. | < 1,8 s | 1,8 - 3 s | > 3 s |
| **LCP** | Largest Contentful Paint, tijd tot het grootste element zichtbaar is. | < 2,5 s | 2,5 - 4 s | > 4 s |
| **INP** | Interaction to Next Paint, meet de responsiviteit door de tijd tussen gebruikersinteractie en het volgende frame te meten. | < 200 ms | 200 - 500 ms | > 500 ms |
| **CLS** | Cumulative Layout Shift, de mate van visuele instabiliteit. | < 0,1 | 0,1 - 0,25 | > 0,25 |

## Kleurcodering

Elke metriek krijgt een kleur zodat je in een oogopslag ziet hoe je site presteert:

- **Groen** - goede prestatie, voldoet aan de aanbevolen drempelwaarden.
- **Geel** - matige prestatie, verbetering is aan te raden.
- **Rood** - slechte prestatie, actie nodig.

## Performancetrend

Een grafiek toont het verloop van de Core Web Vitals over het geselecteerde datumbereik. Zo kun je zien of je optimalisaties effect hebben gehad.

## Cross-tab vergelijking

Het Performance-tabblad bevat een cross-tab vergelijkingsweergave die metrieken uitsplitst per apparaattype en URL. Hiermee kunt u zien hoe dezelfde pagina presteert op desktop, mobiel en tablet, zodat u apparaatspecifieke knelpunten kunt identificeren die mogelijk niet zichtbaar zijn in de geaggregeerde cijfers.

## Regressiedetectie

Regressiedetectie vergelijkt een basisperiode met de huidige periode voor elke prestatiemetriek. Wanneer een metriek verslechtert boven een configureerbare drempel, wordt deze gemarkeerd als regressie. Dit maakt het eenvoudig om prestatieregressies te signaleren die zijn geïntroduceerd door recente deployments of contentwijzigingen, zonder handmatig datumbereiken te vergelijken.

## Traagste pagina's

Een ranglijst van de pagina's met de langzaamste laadtijden. Hier weet u meteen waar optimalisatie het meeste oplevert. Pagina's worden gerangschikt op deltawijzigingspercentage, zodat pagina's die het meest zijn verslechterd ten opzichte van de vorige periode bovenaan staan. Dit geeft prioriteit aan pagina's waarvan de prestaties recent zijn verslechterd, in plaats van pagina's die altijd al langzaam waren.

## Performance per pagina

Een tabel met per pagina de performancemetrieken, waaronder Laadtijd, FCP, LCP, INP, CLS en het aantal verzamelde samples. Dit geeft je een gedetailleerd overzicht van hoe individuele pagina's presteren.

## Performance per apparaat

Een uitsplitsing van de prestaties per apparaattype (desktop, tablet, mobiel). Mobiele apparaten hebben vaak langere laadtijden, en met deze weergave kun je daar gericht op verbeteren.

<ScreenshotPair dark="/screenshots/performance.png" light="/screenshots/performance-light.png" caption="Het performance dashboard met Core Web Vitals en trendgrafiek." />
