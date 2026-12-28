---
title: Gebouwd om te Blijven
description: Technologiestack, prestatie-architectuur en beveiligingsfuncties van Usage Tracker
---

# Gebouwd om te Blijven

Of u nu uw volgende webapplicatie bouwt met AI-ondersteuning of een portfolio van bestaande producten beheert, Usage Tracker is gebouwd met bewezen, moderne technologieen. Het resultaat: een platform dat betrouwbaar is, snel presteert en eenvoudig te onderhouden valt.

<FeatureGrid>
<FeatureCard title="Browser SDK (~10 KB gzipped)" icon="code">
Lichtgewicht tracking script zonder afhankelijkheden. Automatische event-detectie, intelligente batching en minimale impact op paginaprestaties.
</FeatureCard>
<FeatureCard title="Fastify Server" icon="server">
Snelle Node.js server met TypeScript, PostgreSQL database, WebSocket real-time updates en een uitgebreide REST API.
</FeatureCard>
<FeatureCard title="Vue 3 Dashboard" icon="layout-dashboard">
Moderne SPA met reactieve componenten, Chart.js visualisaties, 3D force-directed grafieken en responsive design voor alle schermformaten.
</FeatureCard>
<FeatureCard title="Docker Deployment" icon="container">
Volledige containerisatie met Docker Compose. Een enkel commando en het complete platform draait.
</FeatureCard>
</FeatureGrid>

### Prestatie & Schaalbaarheid

<FeatureGrid>
<FeatureCard title="Query-cache" icon="zap">
Dure queries worden in het geheugen bewaard, zodat herhaalde dashboardweergaven direct laden.
</FeatureCard>
<FeatureCard title="Geoptimaliseerde Queries" icon="search">
Partiele indexen en maandelijkse tabelpartitionering zorgen voor snelle responstijden, zelfs bij miljoenen events.
</FeatureCard>
<FeatureCard title="TypeScript SDK Types" icon="file-code">
Volledige type-declaraties voor de SDK. Autocomplete en typecontrole voor `tracker.track()` en alle configuratieopties.
</FeatureCard>
<FeatureCard title="sendBeacon & Batching" icon="radio">
SDK gebruikt `navigator.sendBeacon()` bij paginasluiting. Adaptieve batchverwerking minimaliseert netwerkverzoeken.
</FeatureCard>
</FeatureGrid>

### Beveiliging

<FeatureGrid>
<FeatureCard title="Twee-Factor Authenticatie" icon="lock-keyhole">
TOTP-gebaseerde 2FA met backup codes. Configureerbaar voor alle gebruikers (standaard ingeschakeld).
</FeatureCard>
<FeatureCard title="JWT & bcrypt" icon="key">
Veilige authenticatie met JWT tokens in `localStorage`, stille tokenvernieuwing, bcrypt wachtwoord-hashing (12 rounds), en automatische sessie-invalidatie.
</FeatureCard>
<FeatureCard title="Rolgebaseerde Toegang" icon="users">
Admin, eigenaar, redacteur, kijker - fijnmazige rechten per project en per gebruiker. Veilig delen met teamleden.
</FeatureCard>
<FeatureCard title="Rate Limiting & CORS" icon="shield">
Ingebouwde bescherming tegen brute-force aanvallen, rate limiting per endpoint, en configureerbare CORS-regels.
</FeatureCard>
<FeatureCard title="API Key Rotatie" icon="rotate-cw">
Roteer API-sleutels met optionele vervaldatum. Dashboard toont sleutelleeftijd en waarschuwt bij naderende expiratie.
</FeatureCard>
<FeatureCard title="Contract Testing" icon="test-tube">
Gedeeld TypeScript contract valideert de SDK&#x2194;Server interface. Automatische tests voorkomen incompatibele wijzigingen.
</FeatureCard>
</FeatureGrid>

<ScreenshotPair dark="/screenshots/admin-users.png" light="/screenshots/admin-users-light.png" caption="Admin panel met gebruikersbeheer, uitnodigingen, instellingen en dataretentie-configuratie." />
