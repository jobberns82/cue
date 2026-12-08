# iPlay

Een eigen mediaserver die de Jellyfin-API spreekt. Je gebruikt hem met een bestaande client, zoals Infuse, Swiftfin of de Jellyfin-app op je Apple TV, iPhone en iPad. iPlay heeft zelf geen kijkapp.

Hij draait zonder externe pakketten (alleen Node 22 en ffmpeg) en is bedoeld voor ZimaOS.

## Wat het doet

- Inloggen met gebruikersnaam en wachtwoord, meerdere gebruikers met eigen kijkvoortgang
- Bibliotheken met films en series, gescand uit je mappen, met seizoenen en afleveringen
- Technische gegevens via ffprobe (duur, video, audio, ondertitels, HDR en Dolby Vision)
- Informatie van TMDB in het Nederlands: titel, omschrijving, acteurs, genres, beoordeling, poster, wallpaper en logo. Per bibliotheek aan of uit, met een eigen titelvoorkeur
- Afbeeldingen: een poster of achtergrond uit de map (`poster.jpg`, `folder.jpg`, `fanart.jpg`) gaat voor TMDB, en wat je zelf kiest gaat altijd voor
- Afspelen zonder omzetten waar het kan; anders wordt de video omgezet naar H.264, met de GPU (VAAPI) als die er is en anders met de processor
- Verder kijken, volgende aflevering, gezien en niet gezien (ook per seizoen en serie) en favorieten
- Intro's overslaan, ondertitels en audiosporen kiezen
- Zoeken, filteren en sorteren
- Beheerscherm in de browser met een eigen speler, startpagina, afbeeldingen wijzigen en opnieuw identificeren

Nog niet: externe ondertitels downloaden.

## Mappen

```
Films/
  Naam van de film (2020)/Naam van de film (2020).mkv
Series/
  Naam van de serie (2019)/
    Season 01/Naam van de serie - S01E01 - Titel.mkv
```

Ook `Film.2020.1080p.BluRay.mkv` en `Serie.S01E01.mkv` worden herkend.

## Installeren op ZimaOS

1. Pas in `docker-compose.yml` het wachtwoord en de mappen aan. Zet je dezelfde bibliotheeknaam bij meerdere mappen, dan wordt het één bibliotheek.
2. Importeer het bestand als eigen app in ZimaOS, of draai `docker compose up -d`.
   De compose geeft de container toegang tot de GPU (`/dev/dri`) voor het omzetten van video in de browser. Heb je geen GPU, verwijder dan het blok `devices`.
3. Open in Infuse of Swiftfin een nieuwe server op `http://<ip van je server>:7097` en log in met je gebruikersnaam en wachtwoord.

Is er geen wachtwoord ingesteld, dan maakt iPlay er eenmalig een aan en toont dat in de log.

## Instellingen

| Variabele | Standaard | Uitleg |
| --- | --- | --- |
| `PORT` | 8096 | Poort |
| `SERVER_NAME` | iPlay | Naam die clients tonen |
| `ADMIN_USER` | admin | Eerste gebruiker |
| `ADMIN_PASSWORD` | (gegenereerd) | Wachtwoord van de eerste gebruiker |
| `LIBRARIES` | (leeg) | `Naam=pad:soort;Naam=pad:soort` met soort `movies` of `tvshows` |
| `SCAN_INTERVAL_MIN` | 30 | Hoe vaak opnieuw scannen, 0 is uit |
| `DATA_DIR` | ./data | Database en afbeeldingen |
| `TMDB_API_KEY` | (leeg) | TMDB-sleutel; ook in te vullen bij Instellingen in het beheerscherm |
| `BROWSE_ROOTS` | /media | Mappen waarbinnen de mapkiezer blijft |

## Testen

```
npm test
```

Maakt testvideo's, start de server en controleert de belangrijkste aanroepen. Hiervoor zijn Node 22 en ffmpeg nodig.

## Weten welke aanroepen een client doet

Aanroepen die iPlay nog niet kent, komen als `[404]` in de log en in `data/unhandled.log`. Zo zie je wat een client nog mist. Zet `DEBUG=1` om alle aanroepen te zien.

## Let op

Een bestand krijgt zijn id van het pad. Hernoem of verplaats je een bestand, dan telt het als nieuw en is de kijkvoortgang weg.

## Beheerscherm

Open `http://<ip van je server>:7097` in je browser en log in als beheerder. Links staat alles: overzicht, bibliotheken, gebruikers, instellingen en logboek. Bibliotheken maak je daar zelf aan door mappen te kiezen. `LIBRARIES` wordt alleen bij de allereerste start gebruikt.
