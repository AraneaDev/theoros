---
title: Data & export
description: Bekijk, blader door en exporteer ruwe event-data in JSON- en CSV-formaat, met opslagstatistieken en databeheer.
---

# Data & export

Op het tabblad **Data** vind je een overzicht van de opgeslagen event-data.

## Data-overzicht

De samenvattingskaarten bovenaan tonen:

- **Totaal events** – Het totale aantal events in de database.
- **Laatste 7 dagen** – Het aantal events van de afgelopen week.
- **Laatste 30 dagen** – Het aantal events van de afgelopen maand.
- **Ouder dan 90 dagen** – Het aantal events dat in aanmerking komt voor opschoning (afhankelijk van de ingestelde retentieperiode).

## Opslagstatistieken

Een sectie met opslagstatistieken geeft inzicht in de omvang en samenstelling van je data:

- **Payload-grootte** – De totale opslaggrootte van eventpayloads.
- **Geschatte totale grootte** – De geschatte totale opslagvoetafdruk inclusief indexen en overhead.
- **Gem. events/dag** – Het gemiddelde aantal ontvangen events per dag.
- **Eventtypen** – Het aantal verschillende eventtypen in je data.

## Event browser

Blader door alle individuele events met handige filtermogelijkheden:

- **Event type** – Filter op specifieke eventtypen (pageview, click, scroll, error, enzovoort).
- **Datumbereik** – Beperk de weergave tot een bepaalde periode.

Klik op een event om de volledige details te bekijken, inclusief de complete payload met alle metadata.

## Exporteren

Je kunt je data exporteren in twee formaten:

- **JSON** – Gestructureerd formaat, handig voor verdere verwerking in scripts of andere tools.
- **CSV** – Tabulair formaat dat je direct kunt openen in Excel, Google Sheets of andere spreadsheetprogramma's.

De export downloadt alle data van het project, zodat je een complete kopie van je eventgeschiedenis hebt.

### Dashboard-statistieken CSV-export

Naast ruwe event-data kunt u ook de statistieken die op elk dashboardtabblad worden weergegeven exporteren als CSV-bestand. Dit omvat de geaggregeerde metrieken, tabellen en uitsplitsingen die u op het scherm ziet, geëxporteerd in een formaat dat klaar is voor spreadsheets of verdere analyse.

### Funnelresultaten CSV-export

Funnelanalyseresultaten kunnen eveneens worden geëxporteerd naar CSV. De export bevat elke funnelstap met het aantal bezoekers, conversiepercentage en uitvalpercentage, waardoor het eenvoudig is om funnelprestaties te delen met belanghebbenden.

### Grafiek exporteren als PNG

Elke grafiek op het dashboard kan worden geëxporteerd als PNG-afbeelding. Klik op het exporticoon op een grafiek om een snapshot te downloaden. Dit is handig om grafieken op te nemen in rapporten, presentaties of documentatie zonder handmatig screenshots te maken.

## Events verwijderen

Met de verwijderknop kun je events verwijderen. Na het klikken verschijnt eerst een bevestigingsdialoog. Na bevestiging moet je in een tweede stap de projectnaam intypen om door te gaan. Deze tweestapsbevestiging voorkomt onbedoeld dataverlies.

Je kunt kiezen om events op leeftijd te wissen:

- **Alle events** – Verwijder alles.
- **Ouder dan 90 dagen**
- **Ouder dan 60 dagen**
- **Ouder dan 30 dagen**
- **Ouder dan 7 dagen**

Verwijdering is permanent en kan niet ongedaan worden gemaakt.

<HighlightBox type="warning" title="Let op">
Verwijderde events kunnen niet worden hersteld. Maak bij twijfel eerst een export voordat je data verwijdert.
</HighlightBox>

<ScreenshotPair dark="/screenshots/data.png" light="/screenshots/data-light.png" caption="De data-pagina met event browser, opslagstatistieken en exportopties." />
