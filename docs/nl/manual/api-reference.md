---
title: API-referentie
description: Volledige REST API-referentie voor Usage Tracker, met authenticatie, event-ingestie, statistieken, doelen, webhooks, annotaties, funnels en administratie-endpoints.
---

# API-referentie

Usage Tracker biedt een versioned REST API onder `/api/v1/`. Alle beveiligde endpoints vereisen een geldig JWT-token in de `Authorization: Bearer <token>` header, tenzij anders vermeld. De event-ingestie-endpoints gebruiken API-key-authenticatie.

## Authenticatie

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Geen | Inloggen met e-mail en wachtwoord. Geeft een JWT-token terug, of een pending 2FA-token. |
| `POST` | `/api/v1/auth/logout` | JWT | Alle tokens voor de huidige gebruiker ongeldig maken. |
| `POST` | `/api/v1/auth/refresh` | JWT | Een nieuw JWT-token uitgeven met verlengde vervaltijd. |
| `POST` | `/api/v1/auth/register` | Geen | Een nieuw gebruikersaccount registreren. Vereist open registratie of een geldig uitnodigingstoken. |
| `GET` | `/api/v1/auth/registration-status` | Geen | Controleren of openbare registratie is ingeschakeld. |
| `GET` | `/api/v1/auth/demo-exists` | Geen | Controleren of een demo-account bestaat. |

## Tweefactorauthenticatie

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/auth/2fa/setup` | Pending 2FA | TOTP-geheim en QR-code genereren voor 2FA-setup. |
| `POST` | `/api/v1/auth/2fa/verify-setup` | Pending 2FA | Eerste TOTP-code verifieren en 2FA inschakelen. Geeft backup-codes terug. |
| `POST` | `/api/v1/auth/2fa/verify` | Pending 2FA | TOTP-code of backup-code verifieren tijdens het inloggen. |

## Account

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/account/profile` | JWT | Profiel van de huidige gebruiker ophalen (id, email, role, totp_enabled, created_at). |
| `PUT` | `/api/v1/account/password` | JWT | Wachtwoord van de huidige gebruiker wijzigen. Vereist het huidige wachtwoord ter verificatie. |

## Projecten

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/projects` | JWT | Alle projecten ophalen die toegankelijk zijn voor de huidige gebruiker. |
| `POST` | `/api/v1/projects` | JWT | Een nieuw project aanmaken met een gegenereerde API-key. |
| `DELETE` | `/api/v1/projects/:id` | JWT (eigenaar) | Een project en alle bijbehorende data verwijderen. |
| `GET` | `/api/v1/projects/:id/settings` | JWT | Projectinstellingen ophalen (naam, stiltedrempel). |
| `PUT` | `/api/v1/projects/:id/name` | JWT (eigenaar) | Een project hernoemen. |
| `PUT` | `/api/v1/projects/:id/silence-threshold` | JWT (eigenaar) | Stiltedrempel bijwerken (5-1440 minuten). |
| `GET` | `/api/v1/projects/:id/api-key` | JWT (eigenaar) | De project-API-key ophalen. |
| `POST` | `/api/v1/projects/:id/rotate-key` | JWT (eigenaar) | API-key roteren met optionele grace period (0-168 uur). |
| `DELETE` | `/api/v1/projects/:id/revoke-previous-key` | JWT (eigenaar) | De vorige API-key direct intrekken. |
| `GET` | `/api/v1/projects/:id/key-status` | JWT (eigenaar) | API-key rotatiestatus en vervalinformatie ophalen. |
| `GET` | `/api/v1/projects/:id/health` | JWT | Projectgezondheid/uptime-status ophalen (active/silent/inactive). |
| `GET` | `/api/v1/projects/health` | JWT | Gezondheidsstatus voor alle toegankelijke projecten ophalen. |
| `POST` | `/api/v1/projects/:id/test-event` | JWT | Een synthetisch testevent versturen voor onboarding-verificatie. |

## Projectleden

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/projects/:id/members` | JWT | Projecteigenaar en gedeelde leden ophalen. |
| `POST` | `/api/v1/projects/:id/members` | JWT (eigenaar) | Een lid toevoegen via e-mail met een rol (viewer of editor). |
| `PUT` | `/api/v1/projects/:id/members/:userId` | JWT (eigenaar) | De rol van een lid wijzigen. |
| `DELETE` | `/api/v1/projects/:id/members/:userId` | JWT (eigenaar) | Een lid uit het project verwijderen. |

## Statistieken

Alle statistiek-endpoints vereisen JWT-authenticatie en projecttoegang.

| Methode | Endpoint | Beschrijving |
|---|---|---|
| `GET` | `/api/v1/stats/:projectId` | Overzichtsstatistieken (totaal events, sessies, bouncepercentage, pagina's, enzovoort). Vergelijkingsdata met de vorige periode is nu samengevoegd in een enkele respons. |
| `GET` | `/api/v1/stats/:projectId/pages` | Pagina-analyse (views, bouncepercentage, exitpercentage, scrolldiepte). |
| `GET` | `/api/v1/stats/:projectId/page-details` | Uitgebreide per-pagina statistieken inclusief scrolldiepte, prestatiemetrieken, foutaantallen, topklikken en formulierinteracties. Query param: `url`. |
| `GET` | `/api/v1/stats/:projectId/sessions` | Sessielijst met filtering en paginering. Query params: `sort` (duration, error_count, page_count), `session_id` (filter op specifieke sessie), `url` (filter op bezochte pagina). |
| `GET` | `/api/v1/stats/:projectId/sessions/:sessionId` | Individueel sessiedetail met volledige event-tijdlijn. |
| `GET` | `/api/v1/stats/:projectId/sessions/duration-distribution` | Sessieduur-histogram opgedeeld in tijdsbereiken. |
| `GET` | `/api/v1/stats/:projectId/performance` | Prestatiemetrieken (laadtijd, FCP, LCP, CLS). Respons bevat `crossTab` (apparaat + URL-matrix), `slowestDelta` (prestatieverslechteringsranking) en `regressions` (vergelijking baseline vs. huidig). |
| `GET` | `/api/v1/stats/:projectId/errors` | Foutenanalyse (totalen, trends, per-pagina uitsplitsing, recente fouten). Respons bevat `priorTotal` voor vergelijking met de vorige periode, error session rate en `byPage`-items met pageviews en error_rate. |
| `GET` | `/api/v1/stats/:projectId/errors/spikes` | Resultaten van foutpiekdetectie op basis van anomalieanalyse. |
| `GET` | `/api/v1/stats/:projectId/errors/:fingerprint` | Foutdetail voor een specifieke fingerprint, inclusief trenddata, getroffen sessies, gerelateerde fouten en stack traces. |
| `GET` | `/api/v1/stats/:projectId/engagement` | Engagementmetrieken (scrolldiepte, klikken, formulierinteracties). Inclusief formulierveldmetrieken. |
| `GET` | `/api/v1/stats/:projectId/engagement/form-abandonment` | Formulier-abandonment data per veld. |
| `GET` | `/api/v1/stats/:projectId/engagement/form-fields` | Formulierspecifieke engagementmetrieken (formuliernaam, voltooiingspercentage, tijd-tot-verzending). |
| `GET` | `/api/v1/stats/:projectId/flow` | User journey flow-data voor Sankey-diagrammen en padanalyse. |
| `GET` | `/api/v1/stats/:projectId/attribution` | Attributiedata (UTM-parameters, referrers, kanaalgroepering). Inclusief bronkwaliteitsscoring. |
| `GET` | `/api/v1/stats/:projectId/attribution/campaigns` | Campagneprestaties met conversiemetrieken. |
| `GET` | `/api/v1/stats/:projectId/attribution/source-quality` | Verkeersbronkwaliteitsranking met engagementmetrieken per bron. |
| `GET` | `/api/v1/stats/:projectId/visitors` | Bezoekersanalyse (nieuw vs. terugkerend, bezoekfrequentie). Respons bevat delta's met de vorige periode. |
| `GET` | `/api/v1/stats/:projectId/click-patterns` | Klikpatroonanalyse (rage clicks, dead clicks, quick clicks). |
| `GET` | `/api/v1/stats/:projectId/custom-events` | Custom event-tellingen en attribuutuitsplitsingen. Inclusief vergelijking met de vorige periode. |
| `GET` | `/api/v1/stats/:projectId/custom-events/trend` | Custom event-trend over tijd. Query params: `name`, `granularity`. |
| `GET` | `/api/v1/stats/:projectId/custom-events/correlation` | Cross-event correlatieanalyse. Query param: `events`. |
| `GET` | `/api/v1/stats/:projectId/trends` | Tijdreeks-trenddata met configureerbare granulariteit (dag, week, maand). Inclusief configureerbare uitsplitsingen. |
| `GET` | `/api/v1/stats/:projectId/cohorts/:segment` | Retentie-cohortdata. De `:segment`-parameter accepteert `week`, `source` of `device` om de cohortmatrix te segmenteren. |

## Funnels

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/stats/:projectId/funnels` | JWT | Alle opgeslagen funnels voor het project ophalen. |
| `POST` | `/api/v1/stats/:projectId/funnels` | JWT (projectlid) | Een nieuwe funnel aanmaken met gedefinieerde stappen. |
| `PUT` | `/api/v1/stats/:projectId/funnels/:funnelId` | JWT (projectlid) | Naam, stappen of configuratie van een funnel bijwerken. |
| `DELETE` | `/api/v1/stats/:projectId/funnels/:funnelId` | JWT (projectlid) | Een funnel verwijderen. |
| `POST` | `/api/v1/stats/:projectId/funnels/analyze` | JWT | Een ad-hoc funnelanalyse uitvoeren zonder op te slaan. |
| `GET` | `/api/v1/stats/:projectId/funnels/:funnelId/results` | JWT | Resultaten ophalen voor een opgeslagen funnel met datum/filterparameters. Respons bevat uitgebreide stapanalyse. |

## Doelen

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/goals/:projectId` | JWT | Alle doelen ophalen met huidige statistieken. |
| `POST` | `/api/v1/goals/:projectId` | JWT (editor+) | Een conversiedoel aanmaken (type: pageview, click of custom_event). |
| `DELETE` | `/api/v1/goals/:projectId/:goalId` | JWT (editor+) | Een doel verwijderen. |

## Webhooks

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/webhooks/:projectId` | JWT | Alle webhooks voor het project ophalen. |
| `POST` | `/api/v1/webhooks/:projectId` | JWT (eigenaar) | Een webhook aanmaken. Het type wordt automatisch bepaald op basis van de URL (slack, discord, teams, google_chat, generic). |
| `DELETE` | `/api/v1/webhooks/:projectId/:webhookId` | JWT (eigenaar) | Een webhook verwijderen. |
| `POST` | `/api/v1/webhooks/:projectId/:webhookId/test` | JWT (eigenaar) | Een testpayload versturen (geformateerd per platformtype). |
| `PATCH` | `/api/v1/webhooks/:projectId/:webhookId/enable` | JWT (eigenaar) | Een uitgeschakelde webhook weer inschakelen (reset de foutenteller). |

## Annotaties

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/annotations/:projectId` | JWT | Annotaties ophalen binnen een datumbereik. |
| `POST` | `/api/v1/annotations/:projectId` | JWT (editor+) | Een grafiekannotatie aanmaken (max 500 tekens). Accepteert een optioneel `category`-veld (bijv. deployment, incident, experiment). |
| `PUT` | `/api/v1/annotations/:projectId/:annotationId` | JWT (annotatiemaker, projecteigenaar of admin) | Een annotatie bijwerken (tijdstip, inhoud en/of categorie). |
| `DELETE` | `/api/v1/annotations/:projectId/:annotationId` | JWT (annotatiemaker, projecteigenaar of admin) | Een annotatie verwijderen. |

## Eventdefinities

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/event-definitions/:projectId` | JWT | Alle eventdefinities voor het project ophalen. |
| `POST` | `/api/v1/event-definitions/:projectId` | JWT (editor+) | Een eventdefinitie aanmaken (name, display_name, category, color, expected_attributes, is_conversion). |
| `PUT` | `/api/v1/event-definitions/:projectId/:id` | JWT (editor+) | Een bestaande eventdefinitie bijwerken. |
| `DELETE` | `/api/v1/event-definitions/:projectId/:id` | JWT (editor+) | Een eventdefinitie verwijderen. |

## Opgeslagen weergaven

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/saved-views/:projectId` | JWT | Opgeslagen weergaven ophalen voor de huidige gebruiker in dit project. |
| `POST` | `/api/v1/saved-views/:projectId` | JWT | Een opgeslagen weergave aanmaken (naam, tab, datumbereik, filters). Max 20 per gebruiker per project. |
| `PUT` | `/api/v1/saved-views/:viewId` | JWT | Een opgeslagen weergave bijwerken (hernoemen, standaardstatus wijzigen). |
| `DELETE` | `/api/v1/saved-views/:viewId` | JWT | Een opgeslagen weergave verwijderen. |

## Anomaliedetectie

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/anomaly-config/:projectId` | JWT | Anomaliedetectie-configuratie ophalen (drempels voor verkeer, conversie, prestaties). |
| `PUT` | `/api/v1/anomaly-config/:projectId` | JWT (eigenaar) | Anomaliedetectie-configuraties in bulk bijwerken. Accepteert een array van `configs` met metric, enabled, threshold_pct en cooldown_minutes. |

## Geplande rapporten

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/report-schedules/:projectId` | JWT | Rapportschema's voor het project ophalen. |
| `POST` | `/api/v1/report-schedules/:projectId` | JWT (eigenaar) | Een rapportschema aanmaken (frequentie, webhook-doel, dag/uur). Max 5 per project. |
| `DELETE` | `/api/v1/report-schedules/:scheduleId` | JWT (eigenaar) | Een rapportschema verwijderen. |

## AVG / Rechten van betrokkenen

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/data-subject/:projectId/access` | JWT | Inzageverzoek (Art. 15 AVG). Query params: `identifier`, `type` (session_id of visitor_id). Geeft alle events terug die bij de identificator horen. |
| `DELETE` | `/api/v1/data-subject/:projectId/erase` | JWT | Verwijderingsverzoek (Art. 17 AVG). Query params: `identifier`, `type` (session_id of visitor_id). Verwijdert alle events die bij de identificator horen en geeft het aantal terug. |

## Databeheer

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/data/:projectId/stats` | JWT | Event-leeftijdsverdeling en opslagoverzicht. |
| `GET` | `/api/v1/data/:projectId/events` | JWT | Event browser met type- en datumfiltering, paginering. |
| `GET` | `/api/v1/data/:projectId/metrics` | JWT | Opslagmetrieken (payloadgrootte, event-type verdeling). |
| `GET` | `/api/v1/data/:projectId/export` | JWT (editor+) | Events exporteren als JSON of CSV. Query params: `format`, `startDate`, `endDate`, `eventTypes`. |
| `DELETE` | `/api/v1/data/:projectId/events` | JWT (editor+) | Events verwijderen (alles of ouder dan N dagen). |

## Administratie

Alle admin-endpoints vereisen JWT-authenticatie met admin-rol.

| Methode | Endpoint | Beschrijving |
|---|---|---|
| `GET` | `/api/v1/admin/users` | Alle gebruikers ophalen met paginering, zoeken en rolfiltering. |
| `POST` | `/api/v1/admin/users` | Een nieuwe gebruiker aanmaken (e-mail, wachtwoord, rol). |
| `PUT` | `/api/v1/admin/users/:id` | Een gebruiker bijwerken (e-mail, rol, uitgeschakelde status). |
| `DELETE` | `/api/v1/admin/users/:id` | Een gebruiker en alle bijbehorende data verwijderen (cascade). |
| `POST` | `/api/v1/admin/users/:id/reset-password` | Het wachtwoord van een gebruiker resetten. |
| `POST` | `/api/v1/admin/users/:id/reset-2fa` | TOTP-geheim en backup-codes wissen. |
| `GET` | `/api/v1/admin/settings` | Alle systeeminstellingen ophalen met waarden, standaarden en categorieen. |
| `PUT` | `/api/v1/admin/settings/:key` | Een systeeminstelling bijwerken op sleutel. |
| `DELETE` | `/api/v1/admin/settings/:key` | Een instelling resetten naar de standaardwaarde. |
| `GET` | `/api/v1/admin/retention` | Dataretentie-instellingen en event-leeftijdsstatistieken ophalen. |
| `POST` | `/api/v1/admin/retention/cleanup` | Oude events verwijderen (ondersteunt dry_run modus en partition drops). |
| `GET` | `/api/v1/admin/cache/stats` | Query cache-statistieken ophalen (hits, misses, grootte). |
| `POST` | `/api/v1/admin/cache/clear` | De volledige query cache wissen. |
| `GET` | `/api/v1/admin/buffer-stats` | Ingest buffer-statistieken ophalen (wachtende events, flush-telling). |

## Uitnodigingstokens

Alle uitnodigings-endpoints vereisen JWT-authenticatie met admin-rol.

| Methode | Endpoint | Beschrijving |
|---|---|---|
| `GET` | `/api/v1/admin/invites` | Alle uitnodigingstokens ophalen. |
| `POST` | `/api/v1/admin/invites` | Een uitnodigingstoken aanmaken (optioneel e-mail, rol, vervaltijd 1-720 uur). |
| `DELETE` | `/api/v1/admin/invites/:id` | Een uitnodigingstoken verwijderen. |

## Bugrapporten

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/bug-reports/:projectId` | JWT | Bugrapporten ophalen. Optionele query params: `status` (open, in_progress, resolved, wont_fix), `fingerprint`. |
| `POST` | `/api/v1/bug-reports/:projectId` | JWT | Een bugrapport aanmaken (title, markdown, optioneel error_fingerprint, error_message, error_filename). Max 100 per project. |
| `PATCH` | `/api/v1/bug-reports/:projectId/:id` | JWT | Status van een bugrapport bijwerken (open, in_progress, resolved, wont_fix). |
| `DELETE` | `/api/v1/bug-reports/:projectId/:id` | JWT (maker of admin) | Een bugrapport verwijderen. |

## Source Maps

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/source-maps/:projectId` | JWT | Geüploade source maps ophalen (id, filename, version, created_at). |
| `POST` | `/api/v1/source-maps/:projectId/upload` | JWT (editor+) | Een source map uploaden (filename, version, source_map JSON). Max 50MB. Upsert bij conflict. |
| `POST` | `/api/v1/source-maps/:projectId/resolve` | JWT | Stack frames resolven met geüploade source maps. Body: `{ frames: [{ file, line, column }] }`. |
| `DELETE` | `/api/v1/source-maps/:projectId/:id` | JWT (editor+) | Een source map verwijderen. |

## Fingerprint-regels

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/fingerprint-rules/:projectId` | JWT | Aangepaste foutgroeperingsregels ophalen (gesorteerd op prioriteit). |
| `POST` | `/api/v1/fingerprint-rules/:projectId` | JWT (editor+) | Een fingerprint-regel aanmaken (pattern regex, group_name, optioneel priority). Max 50 per project. |
| `DELETE` | `/api/v1/fingerprint-rules/:projectId/:ruleId` | JWT (editor+) | Een fingerprint-regel verwijderen. |

## Admin-systeemlogboeken

Alle admin-log-endpoints vereisen JWT-authenticatie met admin-rol.

| Methode | Endpoint | Beschrijving |
|---|---|---|
| `GET` | `/api/v1/admin/logs` | Systeemlogboeken opvragen met paginering. Optionele filters: `level`, `service`, `search`, `from`, `to`. |
| `GET` | `/api/v1/admin/logs/services` | Lijst van unieke servicenamen voor logfiltering. |

## Event-ingestie

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `POST` | `/ingest` | API Key | Events ontvangen van de browser-SDK. Max 100 events, max 100KB. Ondersteunt gzip. Vereist `X-API-Key` header of `key` query param. |
| `POST` | `/api/v1/events` | API Key | Server-side event-ingestie. Max 500 events. Vereist `X-API-Key` header. Zie [Server-Side API](/nl/manual/server-side-api). |

## SDK & Systeem

| Methode | Endpoint | Auth | Beschrijving |
|---|---|---|---|
| `GET` | `/api/v1/sdk/sri` | Geen | Geeft de SHA-384 integrity-hash voor de SDK-bundel terug. |
| `GET` | `/health` | Geen | Systeemgezondheidscheck. Geeft `{ status, database, redis, buffer: { size, max, flushRate }, services }` terug. Controleert DB-connectiviteit, Redis-beschikbaarheid, ingest buffer-stats en de gezondheid van achtergrondservices (anomaliedetectie, foutpiekdetectie, doelvoltooiingsdetectie). |
