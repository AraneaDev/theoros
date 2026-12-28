---
title: Trechteranalyse (funnels)
description: Analyseer hoe bezoekers door een reeks stappen navigeren richting een doel en ontdek waar ze afhaken.
---

# Trechteranalyse (funnels)

Met een trechteranalyse (funnel) zie je hoe bezoekers door een reeks stappen navigeren richting een doel, zoals een aankoop, registratie of contactformulier. Door de conversie bij elke stap te meten, wordt duidelijk waar bezoekers afhaken.

## Funnel builder

Met de funnel builder maak je een nieuwe trechter aan. Je definieert de stappen die een bezoeker moet doorlopen (minimaal 2, maximaal 10):

1. **Naam** - geef de trechter een herkenbare naam, zoals "Registratie-flow" of "Checkout-proces".
2. **Stappen toevoegen** - elke stap kan gebaseerd zijn op een van de volgende typen:
   - **Pageview** - een pageview van een specifieke URL, zoals `/producten` of `/winkelwagen`.
   - **Click** - een klik op een specifiek element, zoals `Sign Up button`.
   - **Custom** - een aangepast event, zoals `purchase_complete`.
   - **Form** - het verzenden van een formulier, zoals `signup-form`.
3. **Tijdvenster** - stel het maximale tijdvenster in waarbinnen alle stappen voltooid moeten zijn. De standaard is 30 minuten, met opties voor 30 minuten, 1 uur, 24 uur en 7 dagen.
4. **Opslaan** - de trechter wordt opgeslagen en de historische data wordt direct berekend.

## Conversievisualisatie

De trechtervisualisatie toont per stap het aantal bezoekers en het conversiepercentage. De grafiek maakt in een oogopslag duidelijk:

- **Totale conversie** - het percentage bezoekers dat alle stappen voltooit.
- **Conversie per stap** - het percentage dat van de ene stap naar de volgende gaat.
- **Uitval (drop-off)** - het percentage bezoekers dat bij elke stap afhaakt.

## Drop-off analyse

De drop-off analyse laat zien waar de grootste uitval plaatsvindt. Hiermee kun je gerichte verbeteringen doorvoeren op de pagina's of stappen waar de meeste bezoekers afhaken.

## Trechters beheren

Je kunt bestaande trechters beheren vanuit het overzicht:

- **Opgeslagen trechter laden** - Selecteer een opgeslagen trechter om de resultaten te bekijken. Het laden vult de builder met de stappen en instellingen, zodat je de trechter kunt aanpassen en opnieuw opslaan.
- **Verwijderen** - Verwijder een trechter die je niet meer nodig hebt.
- **Filteren op datum** - Bekijk trechterresultaten voor een specifieke periode om veranderingen over tijd te volgen.
- **CSV exporteren** - Exporteer de trechterresultaten als CSV-bestand voor verdere analyse in spreadsheets of andere tools.

<ScreenshotPair dark="/screenshots/funnels.png" light="/screenshots/funnels-light.png" caption="De trechteranalyse met funnel builder, conversievisualisatie en drop-off analyse." />
