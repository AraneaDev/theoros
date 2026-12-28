---
title: API & Infrastructuur
description: REST API-referentie, deployment met Docker en vergelijking met alternatieven
---

# API & Infrastructuur

## REST API-referentie

De server biedt een uitgebreide, versioned REST API (onder `/api/v1/`). Het dashboard gebruikt deze API, maar je kunt hem ook gebruiken voor integratie met externe tools.

### API-endpoints

| Categorie | Endpoint | Beschrijving |
| --- | --- | --- |
| **Auth** | `POST /auth/login` | Inloggen met e-mail/wachtwoord |
| | `GET /auth/demo-exists` | Controleer of demo-account bestaat |
| | `GET /auth/2fa/setup` | 2FA instellen (QR-code en geheime sleutel ophalen) |
| | `POST /auth/2fa/verify-setup` | 2FA-instelling verifieren met TOTP-code |
| | `POST /auth/2fa/verify` | 2FA-inlogcode verifieren |
| **Projecten** | `GET /projects` | Lijst alle projecten |
| | `POST /projects` | Nieuw project aanmaken |
| | `DELETE /projects/:id` | Project verwijderen |
| | `PUT /projects/:id/name` | Project hernoemen |
| | `POST /projects/:id/rotate-key` | API-key roteren (optioneel: `gracePeriodHours`, 0-168 uur) |
| | `GET /projects/:id/health` | Projectgezondheid (active/silent/inactive) |
| | `GET /projects/health` | Bulk gezondheid voor alle projecten |
| | `POST /projects/:id/test-event` | Synthetisch testevent versturen |
| | `PUT /projects/:id/silence-threshold` | Stiltedrempel instellen |
| **Statistieken** | `GET /stats/:id` | Compleet overzicht |
| | `GET /stats/:id/pages` | Pagina-statistieken |
| | `GET /stats/:id/sessions` | Sessielijst |
| | `GET /stats/:id/sessions/:sid` | Sessie-details en timeline |
| | `GET /stats/:id/flow` | User journey flow |
| | `GET /stats/:id/performance` | Prestatiemetrieken |
| | `GET /stats/:id/errors` | Foutenanalyse |
| | `GET /stats/:id/engagement` | Engagement-metrieken |
| | `GET /stats/:id/attribution` | Verkeersbron-attributie & UTM-analyse |
| | `GET /stats/:id/custom-events` | Custom event tellingen en attributen |
| | `GET /stats/:id/trends` | Trendanalyse met configureerbare granulariteit |
| **Data** | `GET /data/:id/export` | Export (JSON/CSV) |
| | `GET /data/:id/events` | Event browser |
| | `GET /data/:id/metrics` | Opslagmetrieken |
| | `DELETE /data/:id/events` | Events verwijderen |
| **Admin** | `GET /admin/users` | Alle gebruikers |
| | `POST /admin/users` | Gebruiker aanmaken |
| | `PUT /admin/users/:id` | Gebruiker bewerken (rol wijzigen, uitschakelen) |
| | `DELETE /admin/users/:id` | Gebruiker verwijderen |
| | `POST /admin/users/:id/reset-password` | Wachtwoord resetten |
| | `POST /admin/users/:id/reset-2fa` | 2FA resetten |
| | `GET /admin/settings` | Alle systeeminstellingen ophalen |
| | `PUT /admin/settings/:key` | Instelling wijzigen |
| | `GET /admin/cache/stats` | Cache-statistieken |
| | `POST /admin/cache/clear` | Cache wissen |
| **Account** | `GET /account/profile` | Eigen profiel ophalen |
| | `PUT /account/password` | Eigen wachtwoord wijzigen |
| **Leden** | `GET /projects/:id/members` | Projectleden ophalen |
| | `POST /projects/:id/members` | Lid toevoegen aan project |
| | `PUT /projects/:id/members/:userId` | Rol van lid wijzigen |
| | `DELETE /projects/:id/members/:userId` | Lid verwijderen uit project |
| **Doelen** | `GET /goals/:projectId` | Doelen ophalen (met statistieken) |
| | `POST /goals/:projectId` | Doel aanmaken (pageview, click, custom event) |
| | `DELETE /goals/:projectId/:goalId` | Doel verwijderen |
| **Webhooks** | `GET /webhooks/:projectId` | Webhooks ophalen |
| | `POST /webhooks/:projectId` | Webhook aanmaken |
| | `DELETE /webhooks/:projectId/:webhookId` | Webhook verwijderen |
| | `GET /stats/:id/cohorts/:segment` | Retentie-cohortdata (week/bron/apparaat) |
| | `GET /stats/:id/attribution/source-quality` | Bronkwaliteitsranking verkeer |
| | `GET /stats/:id/engagement/form-fields` | Formulierspecifieke engagementmetrieken |
| | `GET /stats/:id/page-details` | Uitgebreide paginastatistieken (scroll, perf, fouten) |
| | `GET /stats/:id/sessions/duration-distribution` | Sessieduur-histogram |
| | `GET /stats/:id/errors/spikes` | Error spike detectie |
| | `GET /stats/:id/errors/:fingerprint` | Foutdetail (trend, sessies, gerelateerd) |
| **Funnels** | `GET /stats/:id/funnels` | Opgeslagen funnels ophalen |
| | `POST /stats/:id/funnels` | Funnel opslaan |
| | `POST /stats/:id/funnels/analyze` | Funnel analyseren |
| **Ingest** | `POST /ingest` | Events ontvangen (SDK) |
| **Health** | `GET /health` | Systeemgezondheid (controleert DB en ingest buffer-stats) |

### Ingest-specificaties

- **Maximaal 100 events** per request
- **Maximaal 100KB** requestgrootte
- **Maximaal 10KB** per event-payload
- **Gzip-ondersteuning** - Automatische decompressie van `Content-Encoding: gzip`
- **Timestamp-validatie** - Events moeten binnen +/-1 jaar liggen
- **15 event-typen** - pageview, click, scroll, form, input, change, focus, blur, submit, error, custom, context, performance, outbound, unknown

### Endpoint-highlights

Belangrijke mogelijkheden van de stats-endpoints:

| Endpoint | Mogelijkheden |
| --- | --- |
| `GET /stats/:id/sessions` | Ondersteunt `sort`, `session_id`, `url` queryparameters |
| `GET /stats/:id/errors` | Bevat `priorTotal`, foutpercentage, `byPage` met pageviews/error_rate |
| `GET /stats/:id/overview` | Vergelijking vorige periode in een enkel response |
| `GET /stats/:id/performance` | Bevat `crossTab`, `slowestDelta`, `regressions` |
| `GET /stats/:id/visitors` | Bevat vorige-periode delta's |
| `GET /stats/:id/attribution` | Bevat bronkwaliteitsscore |
| `GET /stats/:id/engagement` | Bevat formulierveldmetrieken |
| `GET /stats/:id/funnels` | Per-stap analyse |
| `GET /stats/:id/custom-events` | Vergelijking vorige periode |
| `GET /stats/:id/trends` | Configureerbare uitsplitsingen |
| `POST /annotations` | Ondersteunt `category`-veld |

## Deployment & Docker

Usage Tracker wordt geleverd als één Docker-container met PostgreSQL erin, op één poort. Je hebt het draaien met een enkel commando.

Zie de [Deployment Handleiding](/nl/manual/deployment) voor volledige installatie-instructies, omgevingsvariabelen en voorbeelden voor je reverse proxy. Zie [CLI-commando's](/nl/manual/cli-commands) voor beschikbare commando's.

## Vergelijking met Alternatieven

Zie de [Functievergelijking](/nl/pitch/comparison) voor een gedetailleerde vergelijking met Google Analytics, Plausible en andere alternatieven.
