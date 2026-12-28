---
title: Beveiliging & Beheer
description: Authenticatie, twee-factor beveiliging, beheerpaneel, gebruikersbeheer en teamsamenwerking
---

# Beveiliging & Beheer

## Authenticatie & Toegangscontrole

<ScreenshotPair dark="/screenshots/login.png" light="/screenshots/login-light.png" caption="Login pagina met e-mail/wachtwoord authenticatie en demo-account ondersteuning" />

### Authenticatiesysteem

- **JWT-tokens** - 8 uur geldig, opgeslagen in `localStorage` zodat ze behouden blijven tussen tabbladen en browsersessies
- **Stille tokenvernieuwing** - Tokens worden automatisch op de achtergrond vernieuwd voor de verloopdatum, zodat actieve gebruikers niet worden uitgelogd
- **Sessieverloopadhandeling** - Bij onherstelbare tokenexpiratie wordt de gebruiker netjes doorgestuurd naar de loginpagina met een statusmelding
- **Bcrypt wachtwoordhashing** - 12 rounds salt
- **Wachtwoordvereisten** - Minimaal 12 tekens, maximaal 128 tekens, hoofdletter, kleine letter, cijfer

### Beveiligingsmaatregelen

| Maatregel | Details |
| --- | --- |
| **CSRF-bescherming** | Origin/Referer-validatie op state-changing requests |
| **Rate limiting - Login** | 10 pogingen per minuut |
| **Rate limiting - Globaal** | 100 requests per minuut |
| **Rate limiting - Ingest** | 1.000 events per minuut per API-key |
| **Rate limiting - WebSocket** | 10 berichten per seconde per verbinding |
| **MIME-sniffing preventie** | `X-Content-Type-Options: nosniff` |
| **Clickjacking-bescherming** | `X-Frame-Options: SAMEORIGIN` |
| **Content Security Policy** | Strikte CSP-headers |
| **HSTS** | Strict Transport Security in productie |
| **Cache-controle** | `no-store, no-cache, must-revalidate` |
| **Referrer-beleid** | `strict-origin-when-cross-origin` |
| **Max wachtwoordlengte** | 128 tekens (voorkomt bcrypt DoS) |
| **Invoervalidatie** | Type-, lengte- en formaatcontrole op alle API-endpoints |
| **TOTP-codevalidatie** | Strikte formaatvalidatie op 2FA-codes (6 cijfers / alfanumeriek) |

### API-key beveiliging

- **Generatie** - 32-karakter willekeurige hex-strings (16 bytes entropie)
- **Key-rotatie** - API-keys kun je roteren met een optionele vervaldatum
- **Per-project isolatie** - Elk project heeft een eigen API-key
- **Grace period** - Optionele `gracePeriodHours` parameter bij rotatie. Opties zijn: Direct (0), 1 uur, 24 uur, 7 dagen (168 uur). Het dashboard waarschuwt wanneer de grace period bijna verloopt
- **Automatische weigering** - Verlopen keys worden bij ingest geweigerd met een duidelijke foutmelding

<ScreenshotPair dark="/screenshots/api-key-management.png" light="/screenshots/api-key-management-light.png" caption="API-sleutelbeheer met sleutelleeftijd, rotatiegeschiedenis en vervaldatuminstellingen" />

### Twee-Factor Authenticatie (2FA)

Usage Tracker gebruikt twee-factor authenticatie (2FA) op basis van TOTP (Time-based One-Time Password). Standaard is 2FA verplicht voor alle accounts (instelbaar door administrators via de systeeminstellingen), behalve het demo-account.

- **TOTP-gebaseerd** - Werkt met elke authenticator-app (Google Authenticator, Authy, 1Password, etc.)
- **Standaard verplicht** - Na de eerste login wordt 2FA-setup afgedwongen (instelbaar via admin-instellingen, behalve het demo-account)
- **QR-code & handmatige invoer** - Scan de QR-code of voer de geheime sleutel handmatig in
- **Backup-codes** - Eenmalig te gebruiken noodcodes die na setup getoond worden voor account-herstel
- **Admin-reset** - Administrators kunnen 2FA resetten voor gebruikers die hun apparaat kwijt zijn

<ScreenshotPair dark="/screenshots/2fa-setup.png" light="/screenshots/2fa-setup-light.png" caption="2FA-setup met QR-code en geheime sleutel voor handmatige invoer in een authenticator-app" />

### Wachtwoord wijzigen

Gebruikers kunnen hun eigen wachtwoord wijzigen via het gebruikersmenu in het dashboard. Je moet eerst je huidige wachtwoord invoeren ter verificatie, en daarna het nieuwe wachtwoord.

- **Verificatie** - Huidig wachtwoord is vereist om de wijziging te bevestigen
- **Wachtwoordvereisten** - Het nieuwe wachtwoord moet voldoen aan dezelfde eisen (min. 12 tekens, hoofdletter, kleine letter, cijfer)

<ScreenshotPair dark="/screenshots/change-password.png" light="/screenshots/change-password-light.png" caption="Wachtwoord wijzigen via het gebruikersmenu in het dashboard" />

## Beheerpaneel

Het beheerpaneel is toegankelijk voor administrators en geeft volledige controle over gebruikers, systeeminstellingen en dataretentie. Het paneel is opgebouwd als een tabbed interface met vier tabs: Gebruikers, Uitnodigingen, Instellingen en Dataretentie.

<ScreenshotPair dark="/screenshots/admin-users.png" light="/screenshots/admin-users-light.png" caption="Beheerpaneel - Gebruikers-tab met zoekbalk, rolfilter, paginering en gebruikersacties" />

- **Gebruikersbeheer** - Aanmaken, bewerken, uitschakelen, verwijderen van gebruikers. Wachtwoorden en 2FA resetten.
- **Uitnodigingstokens** - Genereer uitnodigingslinks met optioneel een e-mailadres, rol en verloopdatum.
- **Systeeminstellingen** - Stel beveiliging, dataretentie en rate limits in, gegroepeerd per categorie.
- **Dataretentie** - Bekijk opslagstatistieken en voer handmatige opschoning uit met dry-run optie.
- **Server-side caching** - LRU-cache in het geheugen. Admin API voor cache-statistieken en het wissen van de cache.

Zie [Beheer](/nl/manual/administration) voor volledige details over alle beheerfuncties.

### Multi-project ondersteuning

Usage Tracker ondersteunt meerdere projecten (websites) binnen een installatie. Elk project heeft zijn eigen API-key, gescheiden data-opslag en onafhankelijke statistieken. Administrators zien alle projecten, reguliere gebruikers zien alleen hun eigen projecten.

### Project Health & Uptime Awareness

Elk project toont een live statuslampje op basis van recente event-activiteit:

- **Groen (actief)** - Events ontvangen binnen de drempelwaarde
- **Geel (stil)** - Geen events binnen de drempelwaarde, maar wel vandaag actief geweest
- **Grijs (inactief)** - Geen events in 24+ uur

De stiltedrempel is configureerbaar per project (standaard 6 uur, bereik 5 minuten - 24 uur). Statusovergangen worden via WebSocket naar verbonden dashboards gepusht.

### Onboarding Setup Wizard

Na het aanmaken van een nieuw project verschijnt een interactieve setup wizard die je in drie stappen door de integratie begeleidt:

1. **Snippet kopieren** - Integratiecode met framework-specifieke hints (HTML, Vue, React)
2. **Testevent versturen** - Verifieer de volledige pipeline met een synthetisch event
3. **Eerste event ontvangen** - Real-time bevestiging via WebSocket zodra het eerste echte event binnenkomt

Lege tabs in het dashboard tonen behulpzame berichten met links naar de setup-instructies in plaats van lege grafieken.

## Teamsamenwerking

Projecten kun je delen met andere gebruikers via een rolgebaseerd toegangssysteem. Zo kunnen meerdere teamleden samenwerken en dezelfde projectstatistieken bekijken.

<ScreenshotPair dark="/screenshots/share-modal.png" light="/screenshots/share-modal-light.png" caption="Projectdeling-modal met ledenoverzicht, roltoewijzing en uitnodigingsmogelijkheid" />

### Projectrollen

| Rol | Statistieken | Export | Data verwijderen | Project verwijderen |
| --- | --- | --- | --- | --- |
| **Viewer** | Ja | Nee | Nee | Nee |
| **Editor** | Ja | Ja | Ja | Nee |
| **Eigenaar** | Ja | Ja | Ja | Ja |

### Projectlijst

- **Gegroepeerde weergave** - Projecten worden getoond in twee groepen: "Mijn Projecten" en "Gedeeld met mij"
- **Rolweergave** - Bij gedeelde projecten wordt de toegewezen rol getoond

### Leden beheren

- **Leden toevoegen** - Voeg gebruikers toe via e-mailadres met een gekozen rol (viewer, editor)
- **Rol wijzigen** - Pas de rol van een bestaand lid aan
- **Lid verwijderen** - Trek de toegang van een lid tot het project in
- **Eigenaar** - De eigenaar staat altijd bovenaan en kan niet verwijderd worden
- **Toegangscontrole** - Alleen de eigenaar en administrators kunnen leden beheren
