---
title: Beheer (admin)
description: Gebruikersbeheer, uitnodigingen, systeeminstellingen, data-retentie en systeemstatus van de datapijplijn.
---

# Beheer (admin)

Het beheerpaneel is alleen toegankelijk voor gebruikers met de admin-rol. Hier beheer je gebruikers, systeeminstellingen en data-retentie.

## Dashboard

Het tabblad **Dashboard** geeft beheerders een snel overzicht van het systeem: totaal aantal gebruikers, projecten, aantal admins en openstaande uitnodigingen. Het toont ook de vijf meest recente registraties en een statusoverzicht van de database, Redis en backend.

<ScreenshotPair dark="/screenshots/admin-dashboard.png" light="/screenshots/admin-dashboard-light.png" caption="Het admin-dashboard met kernstatistieken en servicestatus." />

## Gebruikersbeheer

Op het tabblad **Gebruikers** vind je een overzicht van alle accounts. Per gebruiker kun je het volgende doen:

- **Aanmaken** – Een nieuw gebruikersaccount toevoegen met naam, e-mail en wachtwoord.
- **Bewerken** – De naam, het e-mailadres of de rol van een gebruiker aanpassen.
- **Wachtwoord resetten** – Een nieuw wachtwoord instellen voor een gebruiker.
- **2FA resetten** – De tweefactorauthenticatie van een gebruiker ontkoppelen. Bij de volgende login kan die opnieuw worden ingesteld.
- **In-/uitschakelen** – Een account tijdelijk deactiveren zonder het te verwijderen.
- **Verwijderen** – Een account permanent verwijderen.

<ScreenshotPair dark="/screenshots/admin-users.png" light="/screenshots/admin-users-light.png" caption="Het gebruikersbeheer met opties voor bewerken, resetten en verwijderen." />

## Uitnodigingen

Op het tabblad **Uitnodigingen** kunnen beheerders uitnodigingslinks aanmaken voor nieuwe gebruikers. Elke uitnodiging kan optioneel aan een specifiek e-mailadres en een rol (gebruiker of beheerder) worden gekoppeld. Uitnodigingen verlopen na een instelbaar aantal uren.

<ScreenshotPair dark="/screenshots/admin-invites.png" light="/screenshots/admin-invites-light.png" caption="Het uitnodigingenpaneel voor het aanmaken en beheren van uitnodigingstokens." />

## Instellingen

Op het tabblad **Instellingen** kun je de volgende systeeminstellingen aanpassen:

| Instelling | Beschrijving | Standaard |
|---|---|---|
| `data_retention_days` | Aantal dagen dat event-data wordt bewaard (7-365). | `90` |
| `session_timeout_hours` | Sessieduur van JWT-tokens in uren. | `8` |
| `password_min_length` | Minimale wachtwoordlengte voor gebruikers. | `12` |
| `require_2fa` | Tweefactorauthenticatie verplicht stellen voor alle gebruikers. | `false` |
| Rate limits | Beperkingen op het aantal API-verzoeken per tijdseenheid. | Systeemafhankelijk |
| Cache | Cache-instellingen voor dashboarddata en API-responses. | Ingeschakeld |

<ScreenshotPair dark="/screenshots/admin-settings.png" light="/screenshots/admin-settings-light.png" caption="De beheerinstellingen met systeemconfiguratie." />

## Data-retentie

Op het tabblad **Retentie** kun je oude data opschonen. Gebruik de preview-functie om te zien hoeveel events in aanmerking komen voor verwijdering voordat je de opschoning daadwerkelijk uitvoert.

<ScreenshotPair dark="/screenshots/admin-system.png" light="/screenshots/admin-system-light.png" caption="Het systeemtabblad met pijplijnstatus, data-retentie en cachestatistieken." />

## Logs

Het tabblad **Logs** biedt een real-time weergave van server-side loguitvoer. Beheerders kunnen filteren op logniveau, zoeken in logberichten en nieuwe entries volgen terwijl ze binnenkomen. Dit is handig voor het diagnosticeren van problemen zonder directe servertoegang.

<ScreenshotPair dark="/screenshots/admin-logs.png" light="/screenshots/admin-logs-light.png" caption="De logviewer met niveaufiltering en real-time logstreaming." />

## Systeemstatus datapijplijn {#systeemstatus}

Het beheerderspaneel bevat een **Systeemstatus**-tabblad dat real-time inzicht geeft in de gezondheid van de datapijplijn. Dit tabblad is alleen zichtbaar voor beheerders en ververst automatisch elke **10 seconden**.

### Componentstatus

Bovenaan het tabblad wordt de status van de drie kerncomponenten weergegeven:

<FeatureGrid>
  <FeatureCard icon="DB" iconColor="icon-green" title="Database (PostgreSQL)">Verbindingsstatus, responstijd en partitie-informatie van de PostgreSQL-database.</FeatureCard>
  <FeatureCard icon="RD" iconColor="icon-red" title="Redis">Verbindingsstatus, geheugengebruik en cache-hitrate van de Redis-instance.</FeatureCard>
  <FeatureCard icon="BE" iconColor="icon-blue" title="Backend">Status van de Fastify-server, uptime en actieve WebSocket-verbindingen.</FeatureCard>
  <FeatureCard icon="IB" iconColor="icon-orange" title="Ingestpijplijn">Toont het vulniveau van de event-ingestbuffer, verwerkingssnelheid en WAL-status. De kleurgecodeerde meter geeft normaal, verhoogd of kritiek niveau aan.</FeatureCard>
</FeatureGrid>

### Ingestbuffer-meter

De ingestbuffer-meter laat visueel zien hoe vol de event-ingestbuffer op dat moment is. De kleur verandert op basis van de vulgraad:

- **Groen** – De buffer zit onder normale niveaus, het systeem verwerkt events soepel.
- **Geel** – De buffer nadert de capaciteitsgrens, er is verhoogde belasting.
- **Rood** – De buffer is (bijna) vol. Er is risico op backpressure (HTTP 503-responses met Retry-After header).

### Gedetailleerde statistieken

Onder de meter vind je aanvullende statistieken:

- **Bufferstatistieken** – Huidig aantal events in de buffer, maximale buffercapaciteit en gemiddelde verwerkingstijd.
- **WAL-statistieken** – Status van de Write-Ahead Log (WAL) die als crash-recovery-fallback dient: het aantal onverwerkte WAL-entries en het laatste succesvolle flush-tijdstip.
- **Flush-fouten** – Aantal mislukte flush-pogingen en de laatste foutmelding. Zo kun je snel problemen met database-schrijfoperaties opsporen.

<HighlightBox type="security" title="Alleen voor beheerders">
Het Systeemstatus-tabblad is uitsluitend zichtbaar voor gebruikers met de admin-rol. Reguliere gebruikers zien dit tabblad niet in het beheerderspaneel.
</HighlightBox>
