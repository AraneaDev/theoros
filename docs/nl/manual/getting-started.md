---
title: Aan de slag
description: Installeer Usage Tracker, configureer de omgevingsvariabelen en maak je eerste admin-account aan.
---

# Aan de slag

## Systeemvereisten

Zorg dat je de volgende software op je server hebt staan voordat je Usage Tracker installeert:

- **Docker** versie 20.10 of hoger
- **Docker Compose** versie 2.0 of hoger (zit standaard bij Docker Desktop)
- **Node.js 22+**, alleen nodig als je lokaal wilt ontwikkelen buiten Docker om

De applicatie draait volledig in Docker-containers. Een aparte database-installatie is niet nodig, want PostgreSQL wordt automatisch meegestart.

## Installatie

Kloon de repository en maak een configuratiebestand aan:

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
cp .env.example .env
```

Pas de waarden in `.env` aan naar jouw situatie (zie de tabel hieronder). Start vervolgens alle services:

```bash
npm run dev
```

Na het opstarten is de applicatie beschikbaar op **poort 9000**. Open `http://localhost:9000` in je browser om aan de slag te gaan.

## Omgevingsvariabelen

De volgende omgevingsvariabelen kun je instellen in het `.env`-bestand:

| Variabele | Beschrijving | Standaard |
|---|---|---|
| `POSTGRES_USER` | Gebruikersnaam voor de PostgreSQL-database | `user` |
| `POSTGRES_PASSWORD` | Wachtwoord voor de PostgreSQL-database | - |
| `POSTGRES_DB` | Naam van de database | `usage_tracker` |
| `DATABASE_URL` | Volledige verbindingsstring. Docker Compose stelt deze samen uit bovenstaande waarden via variabele-interpolatie. | - |
| `JWT_SECRET` | Geheime sleutel voor JWT-tokens, minimaal 32 tekens | - |
| `TOTP_ENCRYPTION_KEY` | Encryptiesleutel voor TOTP-geheimen, een 64-teken hexadecimale string | - |
| `CORS_ORIGINS` | Toegestane origins, komma-gescheiden (bijv. `https://mijnsite.nl,https://app.mijnsite.nl`) | `*` |
| `ADMIN_EMAIL` | E-mailadres voor het eerste admin-account | - |
| `ADMIN_PASSWORD` | Wachtwoord voor het eerste admin-account | - |
| `NODE_ENV` | Omgeving: `development` of `production` | `development` |
| `DATA_RETENTION_DAYS` | Aantal dagen dat event-data wordt bewaard | `90` |

<HighlightBox type="security" title="Beveiligingstip">
Genereer sterke waarden voor `JWT_SECRET` en `TOTP_ENCRYPTION_KEY`. Gebruik bijvoorbeeld `openssl rand -hex 32` om een veilige willekeurige string te maken.
</HighlightBox>

## Eerste admin-account

Maak een beheerdersaccount aan via de CLI:

```bash
./scripts/manage.sh admin:create -- admin@voorbeeld.nl MijnVeiligWachtwoord123!
```

Je kunt hierna inloggen met deze gegevens op `http://localhost:9000`.

<ScreenshotPair dark="/screenshots/login.png" light="/screenshots/login-light.png" caption="Het inlogscherm van Usage Tracker." />
