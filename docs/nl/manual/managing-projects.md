---
title: Projecten beheren
description: Maak projecten aan, beheer API-keys, deel projecten met teamleden en configureer uptime-bewaking.
---

# Projecten beheren

## Nieuw project aanmaken

Klik op **Nieuw project** in de navigatie. Voer een projectnaam in en klik op **Aanmaken**. Er wordt automatisch een unieke API-key gegenereerd waarmee je de tracking-SDK aan je website koppelt.

## Setup Wizard

Bij het aanmaken van een project word je door de Setup Wizard geleid in drie overzichtelijke stappen:

1. **Snippet kopieren** - Kopieer het script-fragment en plak het in de `<head>` of vlak voor `</body>` van je website.
2. **Verbinding verifieren** - Open je website in een browser. De wizard detecteert automatisch of de eerste events binnenkomen.
3. **Klaar** - Je project is geconfigureerd en data stroomt binnen. Je wordt doorgestuurd naar het dashboard.

## API-key beheer

Ga naar de projectinstellingen om je API-key te beheren:

- **Key bekijken** - De volledige key wordt getoond (standaard gemaskeerd).
- **Key roteren** - Er wordt een nieuwe key aangemaakt. De oude key blijft nog korte tijd geldig (grace period), zodat je de nieuwe key kunt uitrollen zonder dataverlies.
- **Key intrekken** - De key wordt direct ongeldig. Alle tracking stopt onmiddellijk.

<ScreenshotPair dark="/screenshots/api-key-management.png" light="/screenshots/api-key-management-light.png" caption="Het API-key beheerscherm met opties voor bekijken, roteren en intrekken." />

## Projecten delen

Deel een project met andere gebruikers door op het deel-icoon te klikken. Je kunt kiezen uit twee rollen:

- **Viewer** - Kan het dashboard en alle rapportages bekijken, maar niets wijzigen.
- **Editor** - Kan alles wat een viewer kan, plus annotaties toevoegen en instellingen aanpassen.

<ScreenshotPair dark="/screenshots/share-modal.png" light="/screenshots/share-modal-light.png" caption="Het deelvenster voor het uitnodigen van gebruikers met roltoewijzing." />

## Silence threshold

Stel een **silence threshold** in voor uptime-bewaking. Als er langer dan het ingestelde aantal minuten geen events binnenkomen, wordt het project als "stil" gemarkeerd. De standaardwaarde is **360 minuten** (6 uur).

## Project verwijderen

Alleen de eigenaar van een project of een beheerder kan het project verwijderen. Bij verwijdering worden alle bijbehorende events, sessies en configuratie permanent gewist. Dit kan niet ongedaan worden gemaakt.
