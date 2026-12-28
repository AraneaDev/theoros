---
title: CLI-commando's
description: Overzicht van alle beschikbare npm-scripts en het manage.sh CLI-script voor het beheren van Usage Tracker.
---

# CLI-commando's

Usage Tracker heeft npm-scripts en een uniform CLI-script (`manage.sh`) voor veelvoorkomende beheer- en ontwikkeltaken. Voer deze commando's uit vanuit de projectroot.

## Unified CLI (manage.sh)

Het `manage.sh`-script is de makkelijkste manier om alle omgevingen te beheren. Het ondersteunt dev, staging en productie via de `--env` vlag:

```bash
./scripts/manage.sh <commando> [--env=dev|staging|prod] [-- extra args...]
```

| Commando | Beschrijving |
|---|---|
| `seed` | Vul de database met demodata. |
| `demo` | Start een continue stroom van demo-events. Gebruik `-- --once` voor één batch. |
| `logs` | Volg de logs van alle services. |
| `stop` | Stop alle services. |
| `ps` | Toon de status van alle containers. |
| `build` | Bouw en start services (detached). |
| `up` | Start services zonder te herbouwen (detached). |
| `health` | Controleer het health-endpoint van de API. |
| `admin:create` | Maak een admin-account aan. Gebruik: `-- email "wachtwoord"` |
| `reset-password` | Reset het wachtwoord van een gebruiker. Gebruik: `-- email "wachtwoord"` |
| `reset-2fa` | Reset de tweefactorauthenticatie van een gebruiker. Gebruik: `-- email` |
| `backup` | Schrijf nu een databaseback-up naar `backups/`. |
| `db:reset` | Leeg alle databasetabellen (vereist bevestiging). |
| `screenshots` | Maak alle dashboard-screenshots (demo + admin). |
| `screenshots:demo` | Maak alleen demo-screenshots. |
| `screenshots:admin` | Maak alleen admin-screenshots. |
| `install` | Installeer dependencies voor alle packages. |
| `setup-hooks` | Lint en typecheck bij elke commit (stelt git `core.hooksPath` in). |

### Voorbeelden

```bash
# Seed demodata in dev (standaard)
./scripts/manage.sh seed

# Seed demodata in staging
./scripts/manage.sh seed --env=staging

# Admin aanmaken in productie
./scripts/manage.sh admin:create --env=prod -- admin@example.com "MijnWacht123!"

# Productie-logs volgen
./scripts/manage.sh logs --env=prod

# Eén batch demo-events versturen
./scripts/manage.sh demo -- --once

# Staging containerstatus bekijken
./scripts/manage.sh ps --env=staging

# Wachtwoord resetten in staging
./scripts/manage.sh reset-password --env=staging -- user@example.com "NieuwWacht123!"
```

## npm-scripts

### Development

| Commando | Beschrijving |
|---|---|
| `npm run dev` | Start alle services in development-modus (docker compose met build). |
| `npm run stop` | Stop alle dev-services. |
| `npm run logs` | Volg de logs van alle dev-containers in real-time. |

### Staging

| Commando | Beschrijving |
|---|---|
| `npm run staging` | Start staging-services (detached, zonder rebuild). |
| `npm run staging:build` | Bouw en start staging-services (detached). |
| `npm run staging:stop` | Stop staging-services. |

### Productie

| Commando | Beschrijving |
|---|---|
| `npm run prod` | Start productie-services (detached, zonder rebuild). |
| `npm run prod:build` | Bouw en start productie-services (detached). |
| `npm run prod:stop` | Stop productie-services. |

### Testen

| Commando | Beschrijving |
|---|---|
| `npm test` | Draai de volledige testsuite (server, dashboard, browser SDK, Node SDK). |
| `npm run test:server` | Alleen server-unit-tests. |
| `npm run test:dashboard` | Alleen dashboard-unit-tests. |
| `npm run test:sdk` | Alleen browser SDK-unit-tests. |
| `npm run test:sdk:node` | Alleen Node SDK-unit-tests. |
| `npm run test:e2e` | Playwright end-to-end-tests. |

### Bouwen

| Commando | Beschrijving |
|---|---|
| `npm run sdk:build` | Bouw de browser tracking-SDK (`t.js`). |
| `npm run sdk:zips` | Bouw SDK-downloadbestanden (PHP, Node, Python, .NET). |
| `npm run build:all` | Bouw alle packages (SDK, server, dashboard, docs, SDK-zips). |
| `npm run install:all` | Installeer dependencies voor alle packages. |

### Documentatie

| Commando | Beschrijving |
|---|---|
| `npm run docs:dev` | Start de VitePress dev-server voor documentatie. |
| `npm run docs:build` | Bouw de VitePress-documentatie (uitvoer: `docs/.vitepress/dist`). |
| `npm run docs:preview` | Bekijk de gebouwde documentatie lokaal. |

### Codekwaliteit

Deze commando's voer je uit vanuit de betreffende package-map:

| Commando | Beschrijving |
|---|---|
| `cd server && npm run lint` | Lint servercode. |
| `cd dashboard && npm run lint` | Lint dashboardcode. |
| `cd server && npm run typecheck` | Typecheck servercode. |
| `cd dashboard && npx vue-tsc -b --noEmit` | Typecheck dashboardcode. |

<HighlightBox type="warning" title="Let op">
`./scripts/manage.sh db:reset` leegt alle 12 databasetabellen (funnel_results, funnels, goals, webhooks, event_definitions, daily_aggregates, annotations, project_members, settings, events, projects, users) en verwijdert alle data onherroepelijk. Gebruik dit commando alleen als je zeker weet dat je de database volledig wilt legen.
</HighlightBox>
