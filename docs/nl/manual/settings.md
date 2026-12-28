---
title: Instellingen (Settings)
description: Beheer projectinstellingen, uptime monitoring, API-keys, webhooks, anomaliedetectie en geplande rapporten.
---

# Instellingen (Settings)

Op het tabblad **Settings** kunnen projecteigenaren en beheerders de projectinstellingen beheren. Het is het laatste tabblad in de dashboard-zijbalk en is opgebouwd uit zes subcomponenten, elk voor een specifiek configuratiegebied: General, API Key, Anomaly Detection, Uptime, Scheduled Reports en Danger Zone.

## Algemeen (GeneralSettings)

Bekijk en bewerk de basisinformatie van het project:

- **Projectnaam** – Klik op het bewerkicoon om het project te hernoemen. De naam wordt onmiddellijk overal in het dashboard bijgewerkt.
- **Beschrijving** – Een optionele projectbeschrijving voor eigen referentie.
- **Tijdzone** – Configureer de projecttijdzone die wordt gebruikt voor datumweergave en rapportplanning.
- **Project-ID** – De unieke identificator voor het project, nuttig voor API-integraties. Kan naar het klembord worden gekopieerd.
- **Aanmaakdatum** – De datum waarop het project is aangemaakt.

## Uptime monitoring (UptimeSettings)

Stel de **silence threshold** in: het aantal minuten zonder events waarna het project als "stil" wordt gemarkeerd, wat een webhook-notificatie kan activeren. Kies uit vooraf ingestelde waarden (15 minuten, 1 uur, 6 uur, 12 uur, 24 uur) of stel een aangepaste waarde in met de schuifregelaar of numerieke invoer (bereik: 5 tot 1440 minuten).

## API-key beheer (ApiKeySettings)

Beheer de API-key die de tracking-SDK gebruikt om events te versturen:

- **Key bekijken en kopieren** – De huidige API-key wordt weergegeven en kan naar het klembord worden gekopieerd.
- **Key roteren** – Genereer een nieuwe API-key met een instelbare grace period. Tijdens de grace period worden zowel de oude als de nieuwe key geaccepteerd, zodat u tijd heeft om uw trackingcode bij te werken. Beschikbare grace periods zijn direct, 1 uur, 24 uur of 7 dagen.
- **Vorige key intrekken** – Als er nog een vorige key actief is tijdens de grace period, kunt u deze direct intrekken. Een banner toont de resterende tijd van de grace period.

## Webhooks & Chat-alerts

Stel webhooks in om notificaties te krijgen bij belangrijke gebeurtenissen. Ondersteunde eventtypen zijn foutpieken, uptime-stilte en doelvoltooiing. Er zijn ingebouwde integraties voor **Slack**, **Discord**, **Microsoft Teams** en **Google Chat**. Het platform wordt automatisch herkend aan de webhook-URL en de payloads worden platform-specifiek geformateerd (Block Kit, Embeds, Adaptive Cards, Cards V2). Generieke webhooks zijn er ook voor eigen integraties. Alle payloads worden ondertekend met HMAC-SHA256. Webhooks vereisen HTTPS-URL's (of http://localhost voor ontwikkeling) en hebben SSRF-bescherming met DNS-rebinding-verdediging.

## Anomaliedetectie (AnomalySettings)

Anomaliedetectie bouwt voort op het bestaande webhook-alerteringssysteem en gaat verder dan eenvoudige foutpieknotificaties. Het monitort uw project continu op ongebruikelijke patronen en verstuurt webhook-alerts wanneer anomalieen worden gedetecteerd. Het AnomalySettings-subcomponent stelt u in staat om detectie per metriek in of uit te schakelen, het drempelpercentage in te stellen en het afkoelinterval tussen alerts te configureren.

### Detectietypen

Er zijn drie typen anomaliedetectie beschikbaar, elk gericht op een andere metriek:

| Type | Beschrijving |
|---|---|
| **Verkeersvolume** | Detecteert ongebruikelijke pieken of dalen in het totale verkeer vergeleken met de baseline. Nuttig voor het opvangen van storingen, botaanvallen of virale pieken. |
| **Conversieratio** | Bewaakt doelconversiepercentages op significante afwijkingen. Waarschuwt u wanneer conversies onverwacht stijgen of dalen, wat kan duiden op een kapot afrekenproces of een succesvolle campagne. |
| **Prestatie (LCP)** | Volgt Largest Contentful Paint-waarden en waarschuwt wanneer deze significant afwijken van de norm. Vangt prestatieregressies op veroorzaakt door deploys, CDN-problemen of scripts van derden. |

### Configuratie

Elke anomalieregel wordt per project geconfigureerd met de volgende parameters:

| Parameter | Beschrijving |
|---|---|
| **In-/uitschakelen** | Schakel detectie in of uit voor elke individuele metriek. |
| **Detectietype** | Welke metriek te monitoren: verkeersvolume, conversieratio of prestatie (LCP). |
| **Drempel (%)** | Het percentage afwijking van de baseline dat een alert activeert (bijv. 30% betekent een stijging of daling van 30% ten opzichte van normaal). |
| **Afkoelperiode (minuten)** | Minimale tijd in minuten tussen herhaalde alerts van hetzelfde type, om meldingsmoeheid te voorkomen (15 minuten, 30 minuten, 1 uur, 2 uur, 4 uur). |

### Hoe werkt het?

De anomaliedetectie-engine draait elke **15 minuten**. Voor elke geconfigureerde regel vergelijkt het de huidige metriekwaarde met een **7-daags voortschrijdend gemiddelde**. Als de huidige waarde meer afwijkt van de baseline dan het geconfigureerde drempelpercentage, wordt een webhook-alert verstuurd naar alle actieve webhooks op het project. De afkoelperiode voorkomt dat dezelfde anomalie herhaaldelijk alerts afvuurt.

<HighlightBox type="warning" title="Baseline-vereiste">Anomaliedetectie vereist minstens 7 dagen aan historische data om een zinvolle baseline vast te stellen. Regels die zijn geconfigureerd op nieuwe projecten genereren geen alerts totdat er voldoende data is verzameld.</HighlightBox>

## Geplande rapportsamenvattingen (ScheduledReports)

Met geplande rapportsamenvattingen ontvangt u geautomatiseerde periodieke samenvattingen van de analytics van uw project, rechtstreeks op uw geconfigureerde webhook-endpoints. In plaats van het dashboard handmatig te controleren, ontvangt u een rapport met de cadans die bij uw workflow past.

### Frequentieopties

Elk schema ondersteunt een van drie frequenties:

- **Dagelijks** – Beslaat de afgelopen 24 uur, elke ochtend bezorgd.
- **Wekelijks** – Beslaat de afgelopen 7 dagen, elke maandagochtend bezorgd.
- **Maandelijks** – Beslaat de vorige kalendermaand, bezorgd op de 1e van elke maand.

### Rapportinhoud

Elke samenvatting bevat de volgende metrieken voor de rapportageperiode:

- **Totaal sessies** – Het aantal unieke bezoekersessies.
- **Unieke bezoekers** – Het aantal individuele bezoekers.
- **Toppagina's** – De meest bekeken pagina's gerangschikt op pageview-aantal.
- **Foutaantal** – Het totale aantal vastgelegde JavaScript-fouten.
- **Vergelijkingsdeltas** – Procentuele verandering voor elke metriek vergeleken met de vorige equivalente periode (bijv. deze week vs. vorige week), zodat u trends in een oogopslag kunt herkennen.

### Schema's beheren

Rapportschema's worden geconfigureerd in het **Settings-tabblad** naast webhooks. U kunt maximaal **5 schema's per project** aanmaken. Elk schema kan een ander webhook-endpoint en frequentie gebruiken. Rapporten worden bezorgd als geformatteerde payloads die compatibel zijn met Slack, Discord, Microsoft Teams, Google Chat en generieke webhook-endpoints.

## Gevarenzone (DangerZone)

De gevarenzone onderaan de instellingenpagina bevat destructieve acties:

- **Project verwijderen** – Verwijdert het project en alle bijbehorende data permanent. Er verschijnt een bevestigingsdialoog voordat de verwijdering doorgaat. Deze actie kan niet ongedaan worden gemaakt.
- **Data resetten** – Verwijdert alle event-data voor het project maar behoudt de projectconfiguratie, API-key en instellingen. Er verschijnt een bevestigingsdialoog voordat het resetten doorgaat.

<ScreenshotPair dark="/screenshots/settings.png" light="/screenshots/settings-light.png" caption="Het Settings-tabblad met uptime monitoring, API-key beheer, webhooks en gevarenzone." />
