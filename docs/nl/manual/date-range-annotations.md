---
title: Datumbereik & annotaties
description: Flexibele datumbereikfiltering en grafiekannotaties voor contextuele notities op alle dashboardweergaven.
---

# Datumbereik & annotaties

## Datumbereik kiezen

Rechtsboven op elke dashboardpagina vind je de datumbereik-picker. Hiermee bepaal je de periode waarvoor data wordt getoond. Je kunt kiezen uit vooraf ingestelde perioden of zelf een bereik opgeven:

- **24h** - laatste 24 uur
- **7d** - laatste 7 dagen
- **14d** - laatste 14 dagen
- **30d** - laatste 30 dagen
- **90d** - laatste 90 dagen
- **180d** - laatste 180 dagen
- **Aangepast** - kies zelf een begin- en einddatum

De geselecteerde periode geldt voor alle grafieken en tabellen op de huidige pagina.

<ScreenshotPair dark="/screenshots/date-range-picker.png" light="/screenshots/date-range-picker-light.png" caption="De datumbereik-picker met vooraf ingestelde en aangepaste perioden." />

## Annotaties

Annotaties zijn notities die je aan een specifieke datum koppelt op de activiteitsgrafiek. Handig om belangrijke momenten te markeren, bijvoorbeeld:

- Een nieuwe release of deployment
- Het starten van een marketingcampagne
- Een technische storing
- Een wijziging in de website

Om een annotatie toe te voegen klik je op de knop "+ Add Note". Er verschijnt een formulier met een datumkiezer, een tekstveld waar je een beschrijving invoert en een categorieselector. Annotaties zijn zichtbaar voor iedereen met toegang tot het project en blijven behouden over sessies heen.

### Annotatiecategorieën

Elke annotatie kan worden voorzien van een categorie om verschillende soorten gebeurtenissen op uw grafieken te ordenen en visueel te onderscheiden. De volgende categorieën zijn beschikbaar:

| Categorie | Toepassing |
|---|---|
| **deployment** | Code-releases, versie-deployments, infrastructuurupdates. |
| **incident** | Storingen, downtime of servicedegradatie. |
| **experiment** | A/B-tests, feature flags of experimentstart/-einddatums. |
| **campaign** | Marketing-campagnelanceringen, promoties of e-mailings. |
| **other** | Alles wat niet in bovenstaande categorieën past. |

Bij het aanmaken van een annotatie via de API (`POST /annotations`) neemt u het `category`-veld op in de request body. Indien weggelaten, wordt de annotatie zonder categorie aangemaakt. Categorieën worden weergegeven als kleurgecodeerde labels op de annotatiemarkeringen in grafieken.

## Annotaties verwijderen

Annotaties worden getoond in een sectie onder de grafieken. Elke annotatie toont de datum en beschrijving met daarnaast een "x"-verwijderknop. Klikken op de verwijderknop verwijdert de annotatie na een bevestigingsdialoog, zodat je niet per ongeluk iets verwijdert. Alle annotatiekaarten in het dashboard gebruiken dezelfde kaartstijl voor een uniforme uitstraling.
