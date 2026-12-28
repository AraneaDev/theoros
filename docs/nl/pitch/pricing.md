---
title: Prijzen & Privacy
description: Kostenvergelijking met SaaS-alternatieven en AVG/GDPR-compliance details
---

# Prijzen & Privacy

## Prijzen

Self-hosted betekent voorspelbare kosten. Geen verrassingen bij groei en geen per-seat licentiekosten die uit de hand lopen bij teamuitbreiding.

### Maandelijkse kosten: SaaS-stack vs. Usage Tracker

| Component | SaaS-alternatief | Kosten/mnd | Usage Tracker |
|---|---|---|---|
| Webanalytics | Google Analytics 360 / Plausible | &euro;9 - &euro;12.500 | **Inbegrepen** |
| Error tracking | Sentry | &euro;26 - &euro;80 | **Inbegrepen** |
| Performance monitoring | SpeedCurve / Calibre | &euro;20 - &euro;150 | **Inbegrepen** |
| Formulier-analyse | Formisimo / Zuko | &euro;25 - &euro;50 | **Inbegrepen** |
| User journey analyse | FullStory / Heap | &euro;300 - &euro;1.000+ | **Inbegrepen** |
| Funnel & attribution analyse | Mixpanel / Amplitude | &euro;25 - &euro;1.000+ | **Inbegrepen** |
| **Totaal per maand** | | **&euro;405 - &euro;14.800+** | **&euro;5 - &euro;50** (serverkosten) |

<FeatureGrid>
<FeatureCard title="90%+" icon="bar-chart">
Kostenbesparing vs. SaaS-stack
</FeatureCard>
<FeatureCard title="&euro;0" icon="badge-dollar">
Per-seat licentiekosten
</FeatureCard>
<FeatureCard title="0" icon="trending-up">
Verborgen kosten bij groei
</FeatureCard>
<FeatureCard title="100%" icon="lock-keyhole">
Data-eigenaarschap
</FeatureCard>
</FeatureGrid>

<HighlightBox type="privacy" title="Schaalvoordeel">
SaaS-tools rekenen op basis van paginaweergaven, sessies of events. Bij groei stijgen de kosten exponentieel. Usage Tracker draait op uw eigen server - de kosten stijgen lineair met serverresources en zijn een fractie van SaaS-equivalenten.
</HighlightBox>

## Privacy & AVG/GDPR-compliance

Privacy is geen bijzaak, het is het fundament van de architectuur. Usage Tracker is ontworpen om AVG/GDPR-compliant te zijn zonder concessies aan functionaliteit.

<FeatureGrid>
<FeatureCard title="Geen Cookies" icon="cookie">
Gebruikt anonieme sessie-ID's (sessionStorage) en optionele persistente bezoeker-ID's (localStorage). Geen fingerprinting of cookies.
</FeatureCard>
<FeatureCard title="Automatische PII-filtering" icon="ban">
Client-side filtering van e-mailadressen, telefoonnummers, BSN/SSN, creditcardnummers en meer - voordat data de server bereikt.
</FeatureCard>
<FeatureCard title="Data Blijft Intern" icon="home">
Alle data wordt opgeslagen op uw eigen servers. Geen data naar derden, geen Amerikaans bedrijf met toegang tot Europese data.
</FeatureCard>
<FeatureCard title="Configureerbare Retentie" icon="clock">
Configureerbare globale bewaartermijn (standaard: 90 dagen). Automatische opschoning van oude data conform uw privacybeleid.
</FeatureCard>
<FeatureCard title="Privacy-veilige GeoIP" icon="globe">
IP-adressen worden transient verwerkt om het land te bepalen en onmiddellijk weggegooid. Alleen de 2-letter ISO-landcode wordt opgeslagen.
</FeatureCard>
<FeatureCard title="Anonieme Bezoekersherkenning" icon="user">
Een willekeurige UUID in `localStorage` - niet afgeleid van persoonsgegevens. Geen cookies, geen fingerprinting. Alleen nieuw/terugkerend status.
</FeatureCard>
</FeatureGrid>

<HighlightBox type="privacy" title="AVG/GDPR zonder zorgen">
Doordat Usage Tracker cookieloos werkt, automatisch PII filtert, en alle data op uw eigen servers opslaat, voldoet u standaard aan de AVG/GDPR-vereisten. Geen verwerkersovereenkomsten met derde partijen nodig, geen data-transfers buiten de EU, geen complex consent-management.
</HighlightBox>
