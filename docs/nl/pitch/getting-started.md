---
title: Aan de Slag
description: Snelle implementatiehandleiding, infrastructuurvereisten en teamsamenwerking
---

# Aan de Slag

## Start in Enkele Minuten

Usage Tracker is ontworpen voor snelle implementatie. In minder dan 15 minuten gaat u van nul naar een volledig draaiend analytics-platform.

### Stap 1: Server starten

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
docker compose up -d
```

### Stap 2: Tracking toevoegen aan uw website

```html
<script src="https://uw-server.nl/t.js"
        data-key="uw-api-key">
</script>
```

Na het aanmaken van een project begeleidt een interactieve **setup wizard** u stap voor stap door het integratieproces: snippet kopieren, testevent versturen en wachten op het eerste echte event van uw website. Alles wordt real-time geverifieerd via WebSocket.

Het SDK detecteert automatisch:

- **Paginaweergaven**, inclusief SPA-navigatie
- **Clicks**, met element-positie en interactiedata
- **Scrolldiepte** op 25%, 50%, 75%, 90% en 100%
- **Formulierinteracties** zoals focus, blur en submit (geen inhoud)
- **JavaScript-fouten** met stack traces
- **Core Web Vitals** (LCP, FCP, CLS)
- **Sessie-informatie** zoals duur, referrer en UTM-parameters
- **Uitgaande linkclicks** met bestemmings-URL, linktekst en bronpagina
- **Land van bezoeker** via privacy-veilige GeoIP-lookup (IP niet opgeslagen)

### Infrastructuurvereisten

<FeatureGrid>
<FeatureCard title="Minimale Vereisten" icon="check">
1 vCPU, 1GB RAM, 10GB opslag. Draait op elke VPS, dedicated server of cloudinstantie.
</FeatureCard>
<FeatureCard title="Aanbevolen" icon="check">
2 vCPU, 2GB RAM, 50GB SSD. Geschikt voor sites tot 100.000+ paginaweergaven per dag.
</FeatureCard>
</FeatureGrid>

## Team & Samenwerking

Usage Tracker ondersteunt meerdere projecten en gebruikers met fijnmazige rechten. Deel inzichten met uw team zonder extra licentiekosten.

<FeatureGrid>
<FeatureCard title="Multi-project" icon="bar-chart">
Beheer meerdere websites vanuit een installatie. Elk project heeft eigen data, instellingen en toegangsrechten.
</FeatureCard>
<FeatureCard title="Projectdeling" icon="users">
Deel projecten met teamleden via e-mailadres. Stel rechten in per gebruiker: eigenaar, redacteur of kijker (view-only).
</FeatureCard>
</FeatureGrid>

<ScreenshotPair dark="/screenshots/share-modal.png" light="/screenshots/share-modal-light.png" caption="Project delen met teamleden: voeg leden toe, beheer rechten, en werk samen aan analyses." />

## Waarom Usage Tracker

In het AI-tijdperk zetten teams sneller dan ooit webapplicaties live. Elk nieuw product, elk prototype, elke klantgerichte tool heeft vanaf dag een analytics nodig. Usage Tracker is het enige platform dat alles afdekt — voeg een script tag toe en u heeft direct error tracking, performance monitoring, funnels en attribution.

De keuze voor webanalytics hoeft geen afweging meer te zijn tussen functionaliteit en privacy, of tussen inzicht en budget. **Usage Tracker** bewijst dat een all-in-one analytics-platform zowel krachtig als privacy-respecterend kan zijn, tegen een fractie van de kosten van gefragmenteerde SaaS-oplossingen.

### Klaar om de regie te nemen over uw webanalytics?

Stop met het betalen van duizenden euro's per maand aan losse tools die uw data claimen. Start vandaag met Usage Tracker.

<FeatureGrid>
<FeatureCard title="7-in-1" icon="wrench">
Tools vervangen
</FeatureCard>
<FeatureCard title="90%+" icon="coins">
Kostenbesparing
</FeatureCard>
<FeatureCard title="0" icon="lock">
Data naar derden
</FeatureCard>
<FeatureCard title="15 min" icon="timer">
Implementatietijd
</FeatureCard>
</FeatureGrid>
