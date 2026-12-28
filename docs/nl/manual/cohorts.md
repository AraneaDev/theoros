---
title: Cohortanalyse
description: Analyseer gebruikersretentie met wekelijkse cohortmatrices gesegmenteerd op acquisitieweek, verkeersbron of apparaattype.
---

# Cohortanalyse

Het tabblad Cohorts biedt een wekelijkse retentie-cohortmatrix die laat zien hoe goed u gebruikers behoudt over tijd. Het helpt u de vraag te beantwoorden: van de gebruikers die voor het eerst kwamen in een bepaalde week, hoeveel kwamen er terug in de weken daarna?

## Cohortmatrix

De hoofdweergave is een retentiematrix waarin elke rij een cohort van gebruikers vertegenwoordigt, gegroepeerd op de week waarin ze voor het eerst zijn gezien. Kolommen vertegenwoordigen daaropvolgende weken (week 1, week 2, week 3, enzovoort) en elke cel toont het percentage gebruikers uit dat cohort dat in die week terugkeerde.

Cellen zijn kleurgecodeerd op retentiepercentage, zodat u patronen in een oogopslag kunt herkennen. Hogere retentiepercentages verschijnen in donkerdere of warmere kleuren, terwijl lagere percentages vervagen naar de achtergrondkleur.

## Segmentatie

U kunt de cohortmatrix segmenteren op drie dimensies met behulp van de segmentselector:

- **Acquisitieweek** - De standaardweergave. Groepeert gebruikers op de week waarin ze voor het eerst verschenen.
- **Verkeersbron** - Groepeert gebruikers op hoe ze zijn aangekomen (bijv. organisch zoeken, direct, verwijzing, sociaal).
- **Apparaattype** - Groepeert gebruikers op apparaatcategorie (desktop, mobiel, tablet).

Het wisselen van segment herberekent de volledige matrix om retentiepatronen voor elke segmentwaarde te tonen.

## Samenvattingskaarten

Boven de matrix tonen vier samenvattingskaarten retentiepercentages voor belangrijke mijlpalen:

- **Week 1 retentie** - Percentage gebruikers dat binnen de eerste week terugkeerde.
- **Week 2 retentie** - Percentage gebruikers dat in de tweede week terugkeerde.
- **Week 3 retentie** - Percentage gebruikers dat in de derde week terugkeerde.
- **Week 4 retentie** - Percentage gebruikers dat in de vierde week terugkeerde.

Deze geven u een overzicht van uw retentiecurve zonder de volledige matrix te hoeven doorlopen.

## API-endpoint

Cohortdata wordt geleverd door `GET /stats/:projectId/cohorts/:segment`, waarbij `:segment` een van `week`, `source` of `device` is.

<ScreenshotPair dark="/screenshots/cohorts.png" light="/screenshots/cohorts-light.png" caption="Cohortanalysematrix" />
