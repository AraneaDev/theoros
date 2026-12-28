---
title: Wat is Usage Tracker?
description: Usage Tracker - Self-hosted webanalytics platform met real-time inzichten, privacy-by-design en volledige controle over je data
---

# Wat is Usage Tracker?

## Overzicht

**Usage Tracker** is een volledig self-hosted webanalytics platform waarmee je gebruikersgedrag op je websites en webapplicaties kunt begrijpen — zonder afhankelijkheid van externe diensten en met volledige controle over alle verzamelde gegevens.

Doordat fouten samen met alle analytics-data worden vastgelegd, zie je precies waar de gebruiker was en wat ze aan het doen waren. Geen "kun je het probleem reproduceren?" meer — alle context staat al klaar.

Het platform is gebouwd op vier bouwstenen die samen een compleet analytics-ecosysteem vormen:

<FeatureGrid>
  <FeatureCard icon="code" iconColor="purple" title="Browser SDK">
    Lichtgewicht tracking script (~10 KB gzipped) dat automatisch pageviews, clicks, scrollgedrag, formulierinteracties, fouten en prestaties vastlegt. Geen enkele dependency.
  </FeatureCard>
  <FeatureCard icon="server" iconColor="blue" title="Server & API">
    Snelle Fastify-server met PostgreSQL database. Verwerkt events, biedt een uitgebreide REST API, real-time WebSocket-updates en krachtige analytische queries.
  </FeatureCard>
  <FeatureCard icon="layout-dashboard" iconColor="green" title="Dashboard">
    Moderne Vue 3 SPA met gespecialiseerde tabs: real-time statistieken, sessie-analyse, engagement, attribution, custom events, funnel-analyse, trendgrafieken, journey maps, prestatiemonitoring, foutenanalyse, cohortanalyse, databeheer en projectinstellingen.
  </FeatureCard>
  <FeatureCard icon="container" iconColor="orange" title="Docker-infrastructuur">
    Eén Docker-container met PostgreSQL erin. Een commando start het volledige platform op je eigen servers.
  </FeatureCard>
</FeatureGrid>

Het dashboard heeft zowel een **donker als licht thema**, te wisselen via een toggle in de header. Bij het eerste bezoek wordt automatisch de systeemvoorkeur van je besturingssysteem overgenomen.

<ScreenshotPair dark="/screenshots/overview.png" light="/screenshots/overview-light.png" caption="Beide thema's - automatische detectie van systeemvoorkeur met handmatige toggle in de header" />

### Kernwaarden

<FeatureGrid>
  <FeatureCard icon="lock" iconColor="green" title="Volledig AVG/GDPR-compliant">
    Automatische PII-filtering, DNT/GPC-ondersteuning, ingebouwde rechten van betrokkenen-API, opt-in bezoeker-tracking, automatische dataretentie en geen cookiebanner nodig. Volledige AVG/GDPR-compliance out of the box.
  </FeatureCard>
  <FeatureCard icon="home" iconColor="blue" title="100% Self-hosted">
    Alle data blijft op je eigen servers. Geen externe afhankelijkheden, geen SaaS-risico's, geen vendor lock-in. Jij bent eigenaar van je data.
  </FeatureCard>
  <FeatureCard icon="zap" iconColor="orange" title="Real-time Inzichten">
    Live updates via WebSocket. Nieuwe events, sessies en fouten verschijnen direct in het dashboard zonder de pagina te verversen.
  </FeatureCard>
  <FeatureCard icon="bar-chart" iconColor="purple" title="Diepgaande Analyse">
    Van high-level overzichten tot individuele sessie-timelines, user journey flows, funnel-analyse, click-patroondetectie en Core Web Vitals. Alles in een platform.
  </FeatureCard>
</FeatureGrid>

### Meer ingebouwde mogelijkheden

Naast de kernbouwstenen bevat het platform een breed scala aan analytics-, automatiserings- en operationele tools:

<FeatureGrid>
  <FeatureCard icon="save" iconColor="indigo" title="Opgeslagen Weergaven">
    Sla complete dashboardconfiguraties op en herstel ze, inclusief het actieve tabblad, datumbereik en filterinstellingen. Wissel snel tussen verschillende analyseperspectieven zonder telkens opnieuw in te stellen.
  </FeatureCard>
  <FeatureCard icon="users" iconColor="teal" title="Bezoekersanalyse">
    Krijg inzicht in nieuwe versus terugkerende bezoekers met trendgrafieken en gedragsvergelijkingen. Publieksloyaliteit en acquisitiepatronen zie je in een oogopslag.
  </FeatureCard>
  <FeatureCard icon="bell-ring" iconColor="orange" title="Anomaliedetectie">
    Detecteert automatisch ongebruikelijke patronen in verkeersvolume, conversiepercentages en paginaprestaties, niet alleen foutpieken. Je krijgt meldingen wanneer metrieken significant afwijken van verwachte basislijnen.
  </FeatureCard>
  <FeatureCard icon="calendar" iconColor="blue" title="Geplande Rapportsamenvattingen">
    Stel geautomatiseerde dagelijkse, wekelijkse of maandelijkse samenvattingsrapporten in die via webhooks worden verstuurd. Houd belanghebbenden op de hoogte met regelmatige analytics-overzichten zonder handmatig werk.
  </FeatureCard>
  <FeatureCard icon="monitor" iconColor="purple" title="Server-Side Event API">
    Verzamel events rechtstreeks vanuit je backendsystemen via een speciaal server-side endpoint met batchondersteuning. Volg server-gerenderde pagina's, API-gebruik en backend-workflows naast client-side data.
  </FeatureCard>
  <FeatureCard icon="activity" iconColor="green" title="Datapijplijn Gezondheidsdashboard">
    Monitor de real-time gezondheid van de data-ingestiepijplijn vanuit het beheerpaneel. Bekijk wachtrijdieptes, verwerkingssnelheden en systeemstatus om betrouwbare gegevensverzameling te waarborgen.
  </FeatureCard>
  <FeatureCard icon="shield" iconColor="red" title="SRI voor SDK">
    De SDK-scripttag ondersteunt een Subresource Integrity (SRI) hash, waardoor gegarandeerd is dat het geladen script niet is gemanipuleerd. Dit versterkt de supply-chain beveiliging voor alle getrackte sites.
  </FeatureCard>
  <FeatureCard icon="mouse-pointer-click" iconColor="pink" title="Klikpatroondetectie">
    Detecteert automatisch rage clicks (gefrustreerde herhaalde klikken), dead clicks (klikken op niet-interactieve elementen) en quick clicks. Deze patronen leggen UX-problemen bloot voordat ze conversies beinvloeden.
  </FeatureCard>
  <FeatureCard icon="users" iconColor="cyan" title="Cohortanalyse & Retentie">
    Wekelijkse retentie-cohortmatrix met segmentatie op acquisitieweek, verkeersbron en apparaattype. Kleurgecodeerde retentiepercentages en samenvattingskaarten voor week 1-4 retentiepercentages.
  </FeatureCard>
  <FeatureCard icon="alert-triangle" iconColor="red" title="Error Spike Detectie">
    Automatische detectie van foutpercentagepieken met speciale foutdetailpagina's per fingerprint. Bekijk fouttrends, getroffen sessies, gerelateerde fouten, stack traces en sla gestructureerde bugrapporten op met statusbeheer en Markdown-export, rechtstreeks vanuit het dashboard.
  </FeatureCard>
</FeatureGrid>
