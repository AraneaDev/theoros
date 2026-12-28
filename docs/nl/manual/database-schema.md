---
title: Databaseschema
description: Volledige databaseschemareferentie voor Usage Tracker met alle tabellen, kolommen, typen en relaties.
---

# Databaseschema

Usage Tracker gebruikt PostgreSQL met migraties die automatisch draaien bij het opstarten van de server. De `events`-tabel gebruikt maandelijkse range-partitionering op `created_at` voor efficiente dataretentie. Oude partities worden in hun geheel verwijderd in plaats van rij voor rij.

## Tabellen

### users

Gebruikersaccounts voor dashboardtoegang.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primaire sleutel |
| `email` | VARCHAR(255) | - | Uniek e-mailadres |
| `password_hash` | VARCHAR(255) | - | Bcrypt-hash (12 rounds) |
| `role` | VARCHAR(50) | `'user'` | `admin` of `user` |
| `disabled` | BOOLEAN | `false` | Account uitgeschakeld door admin |
| `totp_secret` | VARCHAR(255) | `NULL` | Versleuteld TOTP-geheim voor 2FA |
| `totp_enabled` | BOOLEAN | `false` | Of 2FA actief is |
| `backup_codes` | TEXT | `NULL` | JSON-array van gehashte backup-codes |
| `token_valid_after` | TIMESTAMPTZ | `NULL` | Tokens uitgegeven voor dit tijdstip zijn ongeldig |
| `failed_login_attempts` | INT | `0` | Opeenvolgende mislukte inlogpogingen |
| `locked_until` | TIMESTAMPTZ | `NULL` | Account vergrendeld tot dit tijdstip (na 10 mislukte pogingen) |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Aanmaaktijdstip account |

### projects

Gevolgde websites/applicaties.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primaire sleutel |
| `name` | VARCHAR(255) | - | Projectnaam |
| `api_key` | VARCHAR(255) | - | Unieke API-key voor SDK/ingestie |
| `owner_id` | UUID | - | FK naar `users.id` |
| `previous_api_key` | VARCHAR(255) | `NULL` | Vorige key tijdens rotatie grace period |
| `previous_key_expires_at` | TIMESTAMPTZ | `NULL` | Wanneer de vorige key verloopt |
| `key_rotated_at` | TIMESTAMPTZ | `NULL` | Laatste key-rotatietijdstip |
| `silence_threshold_minutes` | INT | `360` | Minuten zonder events voordat als "stil" gemarkeerd (5-1440) |
| `is_demo` | BOOLEAN | `false` | Demoproject-vlag |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Aanmaaktijdstip project |

### events (gepartitioneerd)

Alle gevolgde events. Range-gepartitioneerd op `created_at` in maandelijkse partities (bijv. `events_2026_01`, `events_2026_02`). Nieuwe partities worden automatisch aangemaakt door de partition manager service.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` |
| `session_id` | VARCHAR(255) | - | Sessie-identificator |
| `event_type` | VARCHAR(50) | - | Event-type (pageview, click, scroll, form, error, custom, etc.) |
| `element_selector` | TEXT | `NULL` | CSS-selector van het interactie-element |
| `payload` | JSONB | `NULL` | Event-specifieke data (URL, coordinaten, metrieken, etc.) |
| `country_code` | VARCHAR(2) | `NULL` | ISO-landcode uit GeoIP-lookup |
| `visitor_id` | VARCHAR(64) | `NULL` | Persistente bezoeker-identificator |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Event-tijdstip (partitiesleutel) |

15 event-typen: `pageview`, `click`, `scroll`, `form`, `input`, `change`, `focus`, `blur`, `submit`, `error`, `custom`, `context`, `performance`, `outbound`, `unknown`.

### project_members

Gedeelde projecttoegang (rolgebaseerd).

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `user_id` | UUID | - | FK naar `users.id` (CASCADE) |
| `role` | VARCHAR(50) | `'viewer'` | `viewer` of `editor` |
| `invited_by` | UUID | `NULL` | FK naar `users.id` |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Aanmaaktijdstip lidmaatschap |

Unieke constraint op `(project_id, user_id)`.

### goals

Conversiedoelen.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `name` | VARCHAR(255) | - | Doelnaam |
| `goal_type` | VARCHAR(50) | - | `pageview`, `click` of `custom_event` |
| `match_pattern` | TEXT | - | Patroon om tegen te matchen |
| `match_mode` | VARCHAR(20) | `'contains'` | `exact`, `contains` of `regex` |
| `target` | INT | `NULL` | Doeltelling voor voltooiing |
| `completed_at` | TIMESTAMPTZ | `NULL` | Wanneer het doeltarget is bereikt |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |

### funnels

Opgeslagen conversietrechters.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `name` | VARCHAR(255) | - | Funnelnaam |
| `description` | TEXT | `NULL` | Optionele beschrijving |
| `steps` | JSONB | - | Array van funnelstapdefinities |
| `time_window_seconds` | INT | `1800` | Max tijd tussen eerste en laatste stap (standaard 30 min) |
| `strict_order` | BOOLEAN | `true` | Of stappen in exacte volgorde moeten plaatsvinden |
| `created_by` | UUID | `NULL` | FK naar `users.id` |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Aanmaaktijdstip |
| `updated_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Laatste wijzigingstijdstip |

### event_definitions

Custom event-typedefinities.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `name` | VARCHAR(255) | - | Eventnaam (uniek per project) |
| `display_name` | VARCHAR(255) | `NULL` | Leesbare weergavenaam |
| `description` | TEXT | `NULL` | Beschrijving van het event |
| `category` | VARCHAR(100) | `NULL` | Eventcategorie |
| `color` | VARCHAR(7) | `NULL` | Hex-kleurcode voor grafieken |
| `expected_attributes` | JSONB | `NULL` | Array van `{key, type}` die verwachte payload-attributen definiëren |
| `is_conversion` | BOOLEAN | `false` | Of dit event als conversie telt |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Aanmaaktijdstip |
| `updated_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Laatste wijzigingstijdstip |

Unieke constraint op `(project_id, name)`.

### webhooks

Webhookconfiguraties voor notificaties.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `url` | TEXT | - | Webhook-bezorgings-URL |
| `secret` | VARCHAR(255) | `NULL` | HMAC-SHA256 ondertekeningsgeheim |
| `events` | TEXT[] | - | Array van event-triggers (bijv. `error_spike`, `uptime_silent`) |
| `enabled` | BOOLEAN | `true` | Of de webhook actief is |
| `consecutive_failures` | INT | `0` | Foutentelling (circuit breaker bij 10) |
| `last_failure_at` | TIMESTAMPTZ | `NULL` | Laatste fouttijdstip |
| `disabled_at` | TIMESTAMPTZ | `NULL` | Wanneer automatisch uitgeschakeld vanwege fouten |
| `recovery_attempts` | INT | `0` | Recovery-probe pogingen |
| `type` | VARCHAR(20) | `'generic'` | Platformtype: `slack`, `discord`, `teams`, `google_chat`, `generic` |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |

### annotations

Grafiekannotaties voor het markeren van events op trendgrafieken.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `user_id` | UUID | - | FK naar `users.id` (CASCADE) |
| `timestamp` | TIMESTAMPTZ | - | Annotatiedatum/-tijd |
| `content` | TEXT | - | Annotatietekst (max 500 tekens) |
| `category` | TEXT | `NULL` | Annotatiecategorie (bijv. deployment, incident, experiment). Toegevoegd in migratie 035. |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |

### saved_views

Opgeslagen dashboardweergaven (filters, datumbereik, tab).

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `user_id` | UUID | - | FK naar `users.id` (CASCADE) |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `name` | VARCHAR(100) | - | Weergavenaam |
| `config` | JSONB | - | Opgeslagen filters, datumbereik, actieve tab |
| `is_default` | BOOLEAN | `false` | Of dit de standaardweergave is voor deze gebruiker bij dit project |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |
| `updated_at` | TIMESTAMPTZ | `NOW()` | Laatste wijzigingstijdstip |

### anomaly_config

Anomaliedetectiedrempels per project.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `metric` | VARCHAR(50) | - | Metriektype: `traffic`, `conversion` of `performance` |
| `enabled` | BOOLEAN | `true` | Of detectie actief is voor deze metriek |
| `threshold_pct` | INT | `50` | Procentuele veranderingsdrempel voor alertactivering |
| `cooldown_minutes` | INT | `60` | Minimale minuten tussen alerts |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |

Unieke constraint op `(project_id, metric)`.

### report_schedules

Geplande rapportbezorging via webhooks.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `webhook_id` | UUID | - | FK naar `webhooks.id` (CASCADE) |
| `frequency` | VARCHAR(20) | - | `daily`, `weekly` of `monthly` |
| `day_of_week` | INT | `NULL` | Dag van de week voor wekelijkse rapporten (0=zondag) |
| `day_of_month` | INT | `NULL` | Dag van de maand voor maandelijkse rapporten |
| `hour_utc` | INT | `9` | Uur in UTC om het rapport te verzenden |
| `enabled` | BOOLEAN | `true` | Of het schema actief is |
| `last_sent_at` | TIMESTAMPTZ | `NULL` | Laatste bezorgingstijdstip |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |

### invite_tokens

Uitnodigingstokens voor het onboarden van nieuwe gebruikers.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `uuid_generate_v4()` | Primaire sleutel |
| `token` | VARCHAR(64) | - | Uniek token (32 willekeurige hex bytes) |
| `email` | VARCHAR(255) | `NULL` | Optioneel: uitnodiging vergrendelen op specifiek e-mailadres |
| `role` | VARCHAR(50) | `'user'` | Rol toegewezen aan de uitgenodigde gebruiker |
| `created_by` | UUID | `NULL` | FK naar `users.id` |
| `expires_at` | TIMESTAMPTZ | - | Verloopdatum token |
| `used_at` | TIMESTAMPTZ | `NULL` | Wanneer het token is gebruikt |
| `used_by` | UUID | `NULL` | FK naar `users.id` |
| `created_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Aanmaaktijdstip |

### settings

Systeembrede admin-instellingen (sleutel-waarde opslag).

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `key` | VARCHAR(100) | - | Primaire sleutel (instellingsnaam) |
| `value` | JSONB | - | Instellingswaarde |
| `updated_at` | TIMESTAMPTZ | `CURRENT_TIMESTAMP` | Laatste wijzigingstijdstip |
| `updated_by` | UUID | `NULL` | FK naar `users.id` |

### bug_reports

Bugrapporten gekoppeld aan fout-fingerprints.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `user_id` | UUID | - | FK naar `users.id` (CASCADE) |
| `title` | VARCHAR(255) | - | Rapporttitel |
| `markdown` | TEXT | - | Rapportinhoud in Markdown |
| `error_fingerprint` | VARCHAR(255) | `NULL` | Gekoppelde fout-fingerprint |
| `error_message` | TEXT | `NULL` | Bijbehorende foutmelding |
| `error_filename` | TEXT | `NULL` | Bronbestandsnaam van de fout |
| `status` | VARCHAR(50) | `'open'` | `open`, `in_progress`, `resolved` of `wont_fix` |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |
| `updated_at` | TIMESTAMPTZ | `NOW()` | Laatste wijzigingstijdstip |

### source_maps

Geüploade source maps voor het resolven van fout-stack traces.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `filename` | VARCHAR(500) | - | Bronbestandsnaam |
| `version` | VARCHAR(100) | `NULL` | Releaseversie-tag |
| `source_map` | JSONB | - | Source map JSON-data |
| `created_at` | TIMESTAMPTZ | `NOW()` | Uploadtijdstip |

Unieke constraint op `(project_id, filename, version)`.

### fingerprint_rules

Aangepaste foutgroeperingsregels op basis van regex-patronen.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | UUID | `gen_random_uuid()` | Primaire sleutel |
| `project_id` | UUID | - | FK naar `projects.id` (CASCADE) |
| `pattern` | VARCHAR(500) | - | Regex-patroon om foutmeldingen te matchen |
| `group_name` | VARCHAR(200) | - | Naam toegewezen aan overeenkomende fouten |
| `priority` | INT | `0` | Regels met hogere prioriteit worden eerst geëvalueerd |
| `created_at` | TIMESTAMPTZ | `NOW()` | Aanmaaktijdstip |

### system_logs

Server-side systeemlogvermeldingen.

| Kolom | Type | Standaard | Beschrijving |
|---|---|---|---|
| `id` | BIGSERIAL | - | Primaire sleutel (auto-increment) |
| `level` | TEXT | `'info'` | Logniveau: `debug`, `info`, `warn`, `error`, `fatal` |
| `service` | TEXT | `'server'` | Servicenaam |
| `message` | TEXT | `NULL` | Logbericht |
| `meta` | JSONB | `'{}'` | Gestructureerde metadata |
| `created_at` | TIMESTAMPTZ | `NOW()` | Logtijdstip |

## Data-optimalisatie

- **Maandelijkse partitionering** - de events-tabel is range-gepartitioneerd per maand. Queries voor specifieke datumbereiken scannen alleen de relevante partities. Oude partities worden in hun geheel verwijderd voor snelle dataretentie-opschoning.
- **Query-cache** - een LRU-cache in het geheugen bewaart dure queryresultaten. De cache wordt automatisch geleegd wanneer nieuwe data binnenkomt.
- **Error payload-indexes** - GIN-indexes op foutbron/severity- en fingerprint-velden versnellen het filteren, groeperen en detecteren van foutpieken (zie Migratie 036 hierboven).
