---
title: Foutopsporing
description: Registreer en organiseer client-side en server-side fouten, zodat je problemen die de gebruikerservaring raken snel kunt opsporen en verhelpen.
---

# Foutopsporing

Op het tabblad **Errors** vind je een centraal overzicht van zowel client-side JavaScript-fouten als server-side fouten uit je backend-services. Omdat fouten samen met alle andere analytics-data worden vastgelegd, zie je niet alleen de fout zelf — je ziet precies waar de gebruiker was en wat ze aan het doen waren in de aanloop naar het probleem. Deze context elimineert het heen-en-weer vragen aan gebruikers om problemen te reproduceren en versnelt het debuggen aanzienlijk.

## Snel aan de slag

Foutopsporing werkt direct na installatie van de SDK — uncaught exceptions en unhandled promise rejections worden automatisch vastgelegd. Om een afgevangen fout handmatig te rapporteren, gebruik `tracker.track()`:

```js
try {
  await riskyOperation();
} catch (err) {
  tracker.track('error', {
    message: err.message,
    stack: err.stack,
    source: 'client',
    error_class: err.name,
    severity: 'error'
  });
}
```

[Server-SDK's](/nl/manual/server-sdks) (PHP, Node.js, Python, .NET) bieden eigen `captureException()`-methoden — zie het [Server SDK's overzicht](/nl/manual/server-sdks) voor details.

## Hoe foutgroepering werkt

Fouten worden gegroepeerd aan de hand van een deterministische fingerprint, opgebouwd uit de error class, bronbestand, regelnummer en foutbron (client of server). De fingerprint is een `djb2`-hash van deze velden:

```
fingerprint = djb2(errorClass + '|' + filename + '|' + line + '|' + source)
```

Identieke fouten genereren dezelfde fingerprint, zodat je per foutlocatie een groep ziet in plaats van duizenden duplicaten.

Om het dashboard niet te overbelasten, dedupliceert de browser-SDK identieke foutmeldingen binnen een venster van 5 seconden — alleen de eerste melding wordt verstuurd.

## Bronfilter

Met de segmented toggle bovenaan filter je fouten op bron:

- **All** – Toont client- en serverfouten samen (standaard).
- **Client** – Alleen JavaScript-fouten uit de browser, vastgelegd door de SDK.
- **Server** – Alleen backend-fouten die via [server-SDK's](/nl/manual/server-sdks) (PHP, Node.js, Python, .NET) zijn verstuurd.

## Foutoverzicht

De samenvattingskaarten bovenaan laten het volgende zien:

- **Totaal fouten** – Het totale aantal geregistreerde fouten. De ondertitel laat de client/server-verdeling zien (bijvoorbeeld "Client: 42 | Server: 8").
- **Unieke fouten** – Hoeveel verschillende foutmeldingen er zijn (gegroepeerd op bericht).
- **Getroffen pagina's** – Op hoeveel pagina's fouten voorkomen.
- **Getroffen sessies** – In hoeveel sessies er minstens een fout is opgetreden.

## Error sessions rate

De error sessions rate toont de verhouding tussen sessies met minstens een fout en het totale aantal sessies (`error_sessions / total_sessions`). Dit geeft u een gebruikersimpact-perspectief dat verder gaat dan ruwe foutaantallen.

## Fouttrend

De trendgrafiek laat het aantal fouten per dag zien. Elk datapunt bevat een uitsplitsing naar client en server. Een vergelijkingslijn van de vorige periode wordt als overlay getoond, zodat u kunt zien of het foutenpercentage stijgt of daalt ten opzichte van de vorige periode. Pieken vallen hier vaak samen met recente deploys of problemen met scripts van derden.

## Fouten per pagina

Deze kaart toont foutaantallen per pagina-URL, zodat u snel kunt zien welke pagina's de meeste problemen opleveren en mogelijk directe aandacht vereisen. Elke rij bevat:

- **Aantal** – Het totale aantal fouten op die pagina.
- **Getroffen sessies** – Hoeveel sessies fouten op deze pagina tegenkwamen.
- **Getroffen bezoekers** – Hoeveel unieke bezoekers zijn geraakt.
- **Eerste / Laatste keer** – Wanneer de fout voor het eerst verscheen en wanneer deze het meest recent optrad.
- **Foutpercentage** – Fouten ten opzichte van het totale aantal pageviews voor die pagina.

Als u op een paginarij klikt, navigeert u naar het tabblad Errors gefilterd op die pagina-URL.

## Fouten per endpoint

Als er serverfouten zijn, verschijnt er een extra kaart met foutaantallen per API-endpoint (bijvoorbeeld `POST /api/users`). Zo zie je in een oogopslag welke backend-routes de meeste problemen geven.

## Foutenlijst

Een uitgebreide, gepagineerde tabel toont alle individuele foutgebeurtenissen.

### Filterbalk

De filterbalk boven de tabel bevat:

- **Zoekveld** – Zoek vrij op tekst in foutmeldingen.
- **Pagina-URL** – Filter fouten op de pagina waar ze zijn opgetreden.
- **Sessie-ID** – Filter fouten op een specifieke gebruikerssessie. Als u op een sessie-ID klikt, navigeert u naar het tabblad Sessions gefilterd op die sessie.
- **Severity-dropdown** – Filter op ernstniveau (fatal, error, warning). Verschijnt alleen als er ernstdata beschikbaar is.
- **Bron-dropdown** – Filter op foutbron (client of server).
- **Runtime-dropdown** – Filter op server-runtime (bijvoorbeeld `php-8.2`, `node-20.11.0`). Alleen zichtbaar bij serverfouten.
- **Foutklasse-dropdown** – Filter op uitzonderingsklasse (bijvoorbeeld `TypeError`, `RuntimeException`). Alleen zichtbaar bij serverfouten.
- **HTTP-status-dropdown** – Filter op HTTP-statuscode (bijvoorbeeld 500, 404). Alleen zichtbaar bij serverfouten.
- **Wis-knop** – Zet alle actieve filters terug.

### Tabelkolommen

Elke foutrij toont:

- **Bron** – Een gekleurde badge: blauw voor client, paars voor server.
- **Bericht** – De foutmelding (ingekort als het niet past).
- **Bestand** – Het bronbestand en regelnummer waar de fout optrad.
- **Severity** – Het ernstniveau van de fout.
- **HTTP** – De HTTP-statuscode (alleen bij serverfouten).
- **Tijd** – Een relatief tijdstip (bijvoorbeeld "2 uur geleden").

De kolommen **Bericht** en **Tijd** zijn sorteerbaar. Klik op de kolomkop om de sorteervolgorde te wisselen.

### Paginering

Onder de tabel zie je de pagineringsopties: het huidige bereik (bijvoorbeeld "Showing 1-25 of 142"), een selector voor het aantal per pagina (25, 50 of 100) en First/Prev/Next/Last-knoppen.

## Cross-module navigatie

Foutopsporing is verbonden met andere onderdelen van het dashboard:

- **Sessie-ID-links**: als u ergens in de foutweergave op een sessie-ID klikt, navigeert u naar het tabblad Sessions, gefilterd op die specifieke sessie.
- **Pagina-foutlinks**: als u op het foutaantal van een pagina klikt in het tabblad Pages, navigeert u naar het tabblad Errors, gefilterd op die pagina-URL.

## Error Detail Page

Als u op een error fingerprint in de foutenlijst klikt, navigeert u naar de Error Detail Page op de route `errors/:fingerprint`. Deze pagina biedt een diepgaand overzicht van een specifieke foutgroep.

### Fouttrendgrafiek

Een tijdreeksgrafiek toont hoe vaak deze fout is opgetreden in de geselecteerde periode, met een overlay voor vergelijking met de vorige periode.

### Getroffen sessies

Een lijst van sessies die deze fout hebben ondervonden, elk met een tijdlijnvoorbeeld. Klik op een sessie om naar het tabblad Sessions te navigeren met die sessie voorgeselecteerd.

### Gerelateerde fouten

Fouten met vergelijkbare fingerprints worden gegroepeerd, zodat u variaties van hetzelfde onderliggende probleem kunt identificeren.

### Stack trace-viewer

De volledige stack trace wordt weergegeven in een monospace codeblok met syntax highlighting. Met de **Copy**-knop kopieert u de ruwe trace naar uw klembord.

### Bugrapport opslaan

De knop **Save Bug Report** rechtsboven op de foutdetailpagina genereert een gestructureerd Markdown-bugrapport en slaat dit op bij het project. Het rapport bevat:

- Foutmelding en foutklasse
- Stack trace
- Bron (client of server) en ernstniveau
- Getroffen pagina-URL en bestandslocatie
- Browser- en apparaatinformatie (bij clientfouten)
- Endpoint, runtime en request-ID (bij serverfouten)
- Aantal voorvallen en eerste/laatste keer gezien

Na het klikken toont de knop kort **Saved!** ter bevestiging. Opgeslagen rapporten zijn toegankelijk via het tabblad Errors.

<ScreenshotPair dark="/screenshots/errors-detail.png" light="/screenshots/errors-detail-light.png" caption="Foutdetailpagina met Save Bug Report-knop" />

## Opgeslagen bugrapporten

Onderaan het tabblad Errors staat de kaart **Saved Bug Reports** met alle bugrapporten die vanuit foutdetailpagina's zijn opgeslagen. Elke rij toont de titel, statusbadge en aanmaakdatum. Klik op een rij om deze uit te vouwen.

### Uitgevouwen weergave

Het uitgevouwen bugrapport gebruikt een driekolomsindeling:

1. **Gerenderde Markdown** — Het volledige bugrapport gerenderd vanuit Markdown, inclusief metadatatabellen, stack traces en omgevingsdetails.
2. **Getroffen sessies** — Sessies die deze fout tegenkwamen, elk met sessie-ID, foutaantal, instappagina en duur. Klik op een sessie om de tijdlijn met gebeurtenissen inline uit te vouwen.
3. **Metadata & Info** — Impactoverzicht (sessies, totaal fouten, fouten per sessie), foutmetadata (bron, ernstniveau, foutklasse, locatie, endpoint, request-ID), fingerprint en rapporttijdstempels.

### Statusbeheer

Elk rapport heeft een status die u kunt wijzigen via de werkbalk in de uitgevouwen weergave:

- **Open** — Nieuw, nog niet opgepakt (standaard)
- **In Progress** — Wordt momenteel onderzocht of opgelost
- **Resolved** — Het onderliggende probleem is verholpen
- **Won't Fix** — Erkend maar wordt niet opgelost

### Acties

- **Downloaden als .md** — Exporteer het bugrapport als Markdown-bestand voor gebruik in externe issue trackers (GitHub Issues, Jira, Linear, etc.)
- **Verwijderen** — Verwijder een opgeslagen bugrapport permanent (met bevestigingsdialoog)

<ScreenshotPair dark="/screenshots/bug-report-expanded.png" light="/screenshots/bug-report-expanded-light.png" caption="Opgeslagen bugrapport uitgevouwen met gerenderde Markdown, getroffen sessies en metadata" />

## Foutdetail-dialoog

Klik op een rij in de foutenlijst om een modaal dialoogvenster te openen met alle details van die fout.

### Koptekst

De koptekst van het dialoogvenster bevat:

- **Bronbadge** – Client (blauw) of Server (paars).
- **Severity-badge** – Kleurgecodeerd ernstniveau (fatal, error, warning), als dat beschikbaar is.
- **HTTP-statusbadge** – De HTTP-statuscode, als die beschikbaar is.
- **Foutmelding** – De volledige foutmelding.
- **Tijdstip** – De exacte datum en tijd van de fout.

### Metadata-raster

Een raster met twee kolommen toont de beschikbare metadata-velden:

- **Endpoint** – De HTTP-methode en het pad (bijvoorbeeld `POST /api/users`).
- **Runtime** – De server-runtime (bijvoorbeeld `php-8.2`, `node-20.11.0`, `python-3.12.1`).
- **Bestand** – Het bronbestand, regelnummer en kolom (bijvoorbeeld `app/Http/Controller.php:42:15`).
- **URL** – De pagina-URL waar de fout optrad.
- **Foutklasse** – De naam van de uitzonderingsklasse (bijvoorbeeld `TypeError`, `RuntimeException`).
- **Request ID** – Een correlatie-ID om het verzoek te traceren.
- **Session ID** – De gebruikerssessie waarin de fout optrad.

Alleen velden met beschikbare data worden getoond.

### Stack trace

Als er een stack trace beschikbaar is, wordt die weergegeven in een monospace codeblok. Met de **Copy**-knop kopieer je de volledige trace naar je klembord.

### Dialoogvenster sluiten

Je sluit het dialoogvenster door op de X-knop te klikken, buiten het dialoogvenster te klikken, of op Escape te drukken.

## Server-side fouten

Server-side foutopsporing maakt gebruik van dezelfde `event_type = 'error'` events als clientfouten, maar dan met `payload.source = 'server'` en extra metadata-velden. Events zonder `source`-veld worden standaard als clientfouten behandeld.

Gebruik een van de officiele [server-SDK's](/nl/manual/server-sdks) (PHP, Node.js, Python, .NET) om serverfouten te versturen, of stuur fouten rechtstreeks via de [Server-Side Event API](/nl/manual/server-side-api).

<ScreenshotPair dark="/screenshots/errors.png" light="/screenshots/errors-light.png" caption="Foutopsporing met gecombineerde client- en serverfouten." />

<ScreenshotPair dark="/screenshots/errors-server.png" light="/screenshots/errors-server-light.png" caption="Gefilterd op serverfouten met endpoint- en runtime-metadata." />

<ScreenshotPair dark="/screenshots/errors-detail.png" light="/screenshots/errors-detail-light.png" caption="Foutdetail-dialoog met volledige metadata, badges en stack trace." />
