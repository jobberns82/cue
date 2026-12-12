# CUE

Een eigen mediaserver die de Jellyfin-API spreekt. Je gebruikt hem met een bestaande client, zoals Infuse, Swiftfin of de Jellyfin-app op je Apple TV, iPhone en iPad. CUE heeft zelf geen kijkapp.

Hij draait zonder externe pakketten (alleen Node 22 en ffmpeg) en is bedoeld voor ZimaOS.

## Wat het doet

- Inloggen met gebruikersnaam en wachtwoord (één beheerder), met kijkvoortgang en favorieten
- Bibliotheken met films en series, gescand uit je mappen, met seizoenen en afleveringen
- Technische gegevens via ffprobe (duur, video, audio, ondertitels, HDR en Dolby Vision)
- Informatie van TMDB in het Nederlands: titel, omschrijving, acteurs, genres, beoordeling, poster, wallpaper en logo. Per bibliotheek aan of uit, met een eigen titelvoorkeur
- Afbeeldingen: een poster of achtergrond uit de map (`poster.jpg`, `folder.jpg`, `fanart.jpg`) gaat voor TMDB, en wat je zelf kiest gaat altijd voor
- Afspelen zonder omzetten waar het kan; anders wordt de video omgezet naar H.264, met de GPU (VAAPI) als die er is en anders met de processor. HDR wordt op de GPU omgerekend naar SDR (Vulkan, AMD) als dat lukt, anders op de processor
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

1. Importeer `docker-compose.yml` als eigen app in ZimaOS, of draai `docker compose up -d`.
   De compose geeft de container toegang tot de GPU (`/dev/dri`) voor het omzetten van video in de browser. Heb je geen GPU, verwijder dan het blok `devices`.
2. Open `http://<ip van je server>:7097` in je browser. Bij het eerste gebruik start een wizard: je maakt de beheerder aan, kiest je bibliotheken en vult servernaam en TMDB-sleutel in.
3. Open in Infuse of Swiftfin een nieuwe server op hetzelfde adres en log in met je gebruikersnaam en wachtwoord.

## Instellingen

| Variabele | Standaard | Uitleg |
| --- | --- | --- |
| `PORT` | 8096 | Poort |
| `TZ` | (UTC) | Tijdzone van de server, bijvoorbeeld `Europe/Amsterdam`. Tijdstippen van taken volgen deze tijd |
| `DATA_DIR` | ./data | Database en afbeeldingen |
| `TMDB_API_KEY` | (leeg) | TMDB-sleutel; ook in te vullen bij Instellingen in het beheerscherm |
| `BROWSE_ROOTS` | /media | Mappen waarbinnen de mapkiezer blijft |

## Testen

```
npm test
```

Maakt testvideo's, start de server en controleert de belangrijkste aanroepen. Hiervoor zijn Node 22 en ffmpeg nodig.

## Weten welke aanroepen een client doet

Aanroepen die CUE nog niet kent, worden alleen gelogd als je `DEBUG=1` aanzet. Zo zie je wat een client nog mist.

## Let op

Een bestand krijgt zijn id van het pad. Hernoem of verplaats je een bestand, dan koppelt CUE het na de volgende scan aan het oude bestand (zelfde grootte en speelduur), zodat kijkstatus en keuzes blijven. Zijn er meerdere kandidaten, dan gebeurt dat niet.

## Beheerscherm

Open `http://<ip van je server>:7097` in je browser en log in als beheerder. Links staat alles: overzicht, bibliotheken, taken, instellingen en logboek. Bibliotheken maak je daar zelf aan door mappen te kiezen.

Bij Instellingen maak je API-sleutels aan voor andere apps. Zo'n app gebruikt het adres van CUE als Jellyfin-adres en de sleutel als Jellyfin-sleutel.

Bij Taken kies je voor het scannen, het ophalen van informatie en het zoeken naar intro's wanneer ze lopen: elke zoveel minuten, elke dag op een tijdstip, na elke scan, of niet automatisch. Standaard scant CUE elke 30 minuten, haalt de informatie op na elke scan en zoekt het 's nachts om 03:00 naar intro's en om 03:30 naar aftitelingen. Taken lopen één voor één.
