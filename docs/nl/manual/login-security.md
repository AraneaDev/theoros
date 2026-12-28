---
title: Inloggen & beveiliging
description: Leer hoe je inlogt, tweefactorauthenticatie instelt, je wachtwoord wijzigt en hoe JWT-sessies werken.
---

# Inloggen & beveiliging

## Inloggen

Ga naar de startpagina van je Usage Tracker-installatie en voer je e-mailadres en wachtwoord in. Na succesvolle verificatie word je doorgestuurd naar het dashboard.

## Tweefactorauthenticatie (2FA)

Usage Tracker ondersteunt tweefactorauthenticatie via het TOTP-protocol. Dit werkt met gangbare authenticator-apps zoals Google Authenticator, Authy, 1Password en Bitwarden.

Na je eerste inlogpoging wordt het 2FA-setupscherm automatisch getoond. De stappen zijn als volgt:

1. **QR-code scannen** - Open je authenticator-app en scan de getoonde QR-code. Lukt scannen niet? Voer dan de tekstsleutel handmatig in.
2. **Bevestigingscode invoeren** - Typ de 6-cijferige code die je app toont om de koppeling te verifieren.
3. **Herstelcodes opslaan** - Er worden 8 eenmalige herstelcodes gegenereerd. Bewaar deze op een veilige plek, bijvoorbeeld in een wachtwoordmanager. Elke herstelcode is maar een keer te gebruiken.

<ScreenshotPair dark="/screenshots/2fa-setup.png" light="/screenshots/2fa-setup-light.png" caption="Het 2FA-setupscherm met QR-code en herstelcodes." />

<HighlightBox type="security" title="Herstelcodes">
Als je je authenticator-app kwijtraakt, kun je inloggen met een herstelcode in plaats van de 6-cijferige TOTP-code. Ben je ook de herstelcodes kwijt, dan kan een beheerder je 2FA resetten via het admin-paneel of met `./scripts/manage.sh reset-2fa`.
</HighlightBox>

## Accountvergrendeling

Na **10 opeenvolgende mislukte inlogpogingen** wordt het account automatisch vergrendeld voor 15 minuten. Dit beschermt tegen brute-force aanvallen. Na de vergrendelperiode kun je gewoon opnieuw proberen in te loggen.

## Wachtwoord wijzigen

Klik op je gebruikersnaam rechtsboven en kies **Wachtwoord wijzigen**. Voer je huidige wachtwoord in, gevolgd door het nieuwe wachtwoord (twee keer ter bevestiging). Het wachtwoord moet aan de volgende eisen voldoen:

- Minimale lengte wordt bepaald door de beheerder (standaard 12 tekens).
- Minstens een hoofdletter.
- Minstens een kleine letter.
- Minstens een cijfer.

<ScreenshotPair dark="/screenshots/change-password.png" light="/screenshots/change-password-light.png" caption="Het scherm voor het wijzigen van je wachtwoord." />

## JWT-sessies en tokenvernieuwing

Na het inloggen krijg je een JWT-token dat standaard **8 uur geldig** is. Het token wordt opgeslagen in `localStorage`, waardoor het beschikbaar blijft over meerdere tabbladen en browsersessies. Het dashboard vernieuwt tokens automatisch op de achtergrond via een **stille tokenvernieuwing** (silent refresh), zodat je als actieve gebruiker nooit onverwacht wordt uitgelogd. Kan het token niet meer worden vernieuwd (bijvoorbeeld na langdurige inactiviteit), dan word je netjes doorgestuurd naar het inlogscherm met een statusmelding. De sessieduur kan door een beheerder worden aangepast via de instellingen.
