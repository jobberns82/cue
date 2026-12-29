# Wijzigingen

Versienummers: 0.MINOR.PATCH. Een nieuwe functie verhoogt het middelste getal, een reparatie het laatste. Het nummer staat in package.json, in de zijbalk van het beheerscherm en als Docker-tag (naast latest).

## 1.16.0

- WebSocket zoals in Jellyfin: apps horen direct als iets verandert (gezien, voortgang, favoriet, nieuwe titels na een scan), in plaats van pas bij het verversen.
- Activiteit: een stopknop bij elke app die via de WebSocket verbonden is. De app krijgt de opdracht om te stoppen, zoals in het dashboard van Jellyfin. De browserspeler heeft geen stopknop.
- Het logo is 20% kleiner (zijbalk, inlogscherm en telefoon); de ruimte eromheen blijft gelijk.
- Collecties in de webapp: een filmbibliotheek heeft naast Films nu Collecties, met de filmreeksen (vanaf twee films) en per collectie de films op volgorde.

## 1.15.1

Controleronde:

- Scannen houdt de server niet meer op: mappen worden gelezen zonder het afspelen en de API te blokkeren, en afbeeldingen naast bestanden worden per map één keer opgezocht in plaats van tientallen losse controles per bestand. Een scan van een grote bibliotheek is daardoor sneller en lichter voor de schijf. Afbeeldingen worden nu ook gevonden als de bestandsnaam hoofdletters heeft (Poster.JPG), zoals in Jellyfin.
- Een bestand dat tijdens een scan verdwijnt of niet te lezen is, breekt de scan niet meer af. Het wordt overgeslagen en die keer wordt er niets verwijderd.
- Geplande taken stapelen niet meer op: een scan die elke 30 minuten komt terwijl een lange taak loopt, wacht één keer in plaats van tientallen keren.
- Zoeken met % of _ in de zoektekst zoekt nu letterlijk op die tekens.
- Direct afspelen leest grote bestanden in grotere blokken, wat soepeler is bij hoge bitrates. Posters en de webapp worden niet opnieuw verstuurd als ze niet zijn veranderd.

## 1.15.0

- Tweestapsverificatie met een code uit een authenticator-app, met 8 herstelcodes en "Onthoud dit apparaat 30 dagen".
- Inloggen met een passkey: Face ID, Touch ID of de toegangscode van je apparaat, zonder wachtwoord en code. Toevoegen en verwijderen bij Instellingen, Inlogbeveiliging. Werkt alleen via het https-adres; op een lokaal IP-adres log je in met wachtwoord en code.
- Apps zoals Zuno hebben geen veld voor de code. Staat tweestapsverificatie aan, log een nieuwe app dan in met Quick Connect, of typ de 6 cijfers direct achter het wachtwoord. Apps die al zijn ingelogd blijven ingelogd.
- Telefoon en herstelcodes kwijt: verwijder het bestand `tfa-*.json` uit de datamap en herstart CUE.

## 1.14.9

Afspelen en omzetten nagelopen op betrouwbaarheid:

- Safari en iPhone in de browser: CUE maakte de hele film vooraf aan in de tijdelijke map en ruimde niets op (bij een 4K-film tientallen GB). Nu werkt dit zoals bij de apps: ffmpeg pauzeert als hij ruim vooruit is, gaat verder als de speler bijna bij is, en oude stukken worden opgeruimd.
- Apps: terugspoelen naar een al opgeruimd stuk liep 90 seconden vast en gaf dan een fout. Nu begint het omzetten meteen opnieuw vanaf dat punt.
- Apps: meldt een app dat hij gestopt is, dan stopt het omzetten voor die afspeelsessie meteen (zoals in Jellyfin), in plaats van pas na 10 minuten. Een omzetting waar niemand meer naar vraagt (bijvoorbeeld na het wisselen van audiospoor) pauzeert vanzelf. Stoppen zonder sessie of apparaat stopt niet meer alle omzettingen.
- Browser: bij alleen verpakken (niet omzetten) begint het beeld na spoelen op een sleutelbeeld, soms seconden vóór het gekozen punt, terwijl de speler dacht dat hij op dat punt stond. Tijdbalk en ondertitels liepen dan verkeerd. De server meldt nu waar de stream echt begint.
- Browser: speelde de stream al en ging er daarna iets mis (sessie verlopen na een lange pauze, haperend netwerk), dan laadt de speler opnieuw op dezelfde manier, in plaats van over te stappen op omzetten met een lagere kwaliteit.
- Omzetten op de GPU houdt zich nu aan de maximale bitrate die een app vraagt (bijvoorbeeld onderweg).
- Een omzetting blijft bij dezelfde encoder (GPU of processor), zodat de stukken bij elkaar passen. Alleen als de GPU echt faalt, gaat de sessie over op de processor.
- Na spoelen werd één sleutelbeeld te veel gemaakt; nu precies één per stuk.
- Spoelen in de browserspeler terwijl de film op pauze staat: het laadrondje verdwijnt nu.

## 1.14.8

- Teksten nagelopen op duidelijkheid, beknoptheid en een zakelijke, algemene toon: geen aanspreekvorm meer (je, jouw), lege toestanden zonder "nog", kortere uitleg en foutmeldingen (onder meer in Instellingen, Bibliotheken, de startwizard, Quick Connect, Taken en de speler).

## 1.14.7

- Uitlijning: de bovenbalk is op alle schermen even hoog, zodat de inhoud niet meer 10 px verspringt bij het wisselen van pagina. Account (Apparaat koppelen, Uitloggen) staat vast onderaan de zijbalk en valt niet meer buiten beeld op een laag scherm. Op de telefoon staat het zoekveld op een eigen regel, met de keuzes Series en Afleveringen en de knop Filters eronder, zodat niets meer wordt afgekapt.

## 1.14.6

- Bewaker voor een vastgelopen ffmpeg: schrijft een lopende omzetting een minuut lang niets meer (bijvoorbeeld een GPU die hangt), dan wordt die gestopt en telt als GPU-mislukking (na 3 keer gaat CUE op de processor). Apps krijgen hun stuk vanzelf via een nieuwe start, de browserspeler begint opnieuw. Een gepauzeerde of net gestarte omzetting telt niet mee. Een melding in het logboek zegt wat er gebeurde.

## 1.14.5

- Reparatie: een afspeelsessie die gestopt of opgeruimd werd terwijl ffmpeg nog startte (bijvoorbeeld door nieuwe sessies of een speler die opnieuw begint), telde als een mislukking van de GPU, gaf de melding "Interne fout" en schakelde na 3 keer de GPU uit. Gestopte of verbroken sessies tellen nu niet meer mee en geven geen serverfout. De speler krijgt dan een gewoon antwoord (409) en begint zelf opnieuw. Dit geldt voor het afspelen in de browser en voor de losse stream.

## 1.14.4

- Reparatie: HDR omrekenen op de GPU (1.11.0) viel steeds terug op de processor. Na het omrekenen mist `hwupload` de GPU ("A hardware device reference is required"). De GPU krijgt nu een naam en gaat naar de decoder én de filters (`-init_hw_device`, `-filter_hw_device`), zoals Jellyfin dat doet. Dit geldt ook voor HDR omrekenen met de processor in combinatie met uitlezen op de GPU.
- De test bij het opstarten probeert nu de hele keten (omrekenen, terugzetten naar de GPU en coderen), zodat de GPU voor HDR niet gekozen wordt als die keten niet werkt.

## 1.14.3

- Is er een voorkeurstaal voor ondertitels ingesteld, dan kiest CUE nooit meer vanzelf een ondertitel in een andere taal (zoals een als standaard gemarkeerd Russisch spoor). Alleen een geforceerd spoor in de gesproken taal blijft mogelijk. Zonder voorkeurstaal verandert er niets.

## 1.14.2

- Bij het automatisch kiezen van een ondertitel gaat een tekstondertitel (SRT en dergelijke) voor een beeldondertitel (PGS). Tekst toont de speler zelf; beeld moet in het beeld gebrand worden en kost veel van de processor.

## 1.14.1

- De lichte modus is weg: CUE is altijd donker, ook op het inlogscherm (de Auto/zon/maan-schakelaar is verwijderd).
- Het profielbolletje en het menuknopje met de drie streepjes zijn weg. Apparaat koppelen en Uitloggen staan nu onderaan de zijbalk onder Account; op de telefoon open je die via Menu.

## 1.14.0

- Quick Connect, zoals in Jellyfin: een app toont een code van 6 cijfers, jij voert die in via je account (Apparaat koppelen) op een apparaat waar je al ingelogd bent, en de app logt dan vanzelf in als jij. Een code werkt 10 minuten en één keer, en wordt alleen in het geheugen bewaard. Er is geen instelling voor.
- Reparatie: antwoorden die alleen true of false zijn gaven een serverfout. Dat trof het oude antwoord op `/QuickConnect/Enabled`.

## 1.13.0

- Bolletje met het aantal lopende afspeelsessies bij Activiteit in de zijbalk en bij Beheer in de onderbalk. Het verdwijnt als er niets speelt en wordt elke 10 seconden bijgewerkt.

## 1.12.0

- Nieuw scherm Activiteit in het beheer: wie wat afspeelt, op welk apparaat en in welke app, met poster, voortgang en of het bestand direct wordt afgespeeld, alleen opnieuw verpakt (direct stream) of omgezet. Bij omzetten staat wat er gebeurt: video op de GPU of processor, HDR naar SDR, ondertitel inbranden, audio naar AAC. Het scherm ververst zelf en toont alleen apps die hun afspelen doorgeven; een sessie verdwijnt na 3 minuten zonder bericht. De webspeler geeft nu ook pauze en afspeelmethode door.

## 1.11.0

- HDR en Dolby Vision omrekenen naar SDR op de GPU (Vulkan met libplacebo, zoals Jellyfin dat bij AMD doet) in plaats van op de processor. Bij het starten test CUE dit met een proefopname. Lukt het niet, of faalt het later, dan rekent CUE op de processor, zoals voorheen. Er zijn geen nieuwe instellingen. Beelden worden eerst verkleind naar 1080p en daarna omgerekend. Inbranden van beeldondertitels blijft op de processor. In het logboek staat bij het starten waar HDR wordt omgerekend.

## 1.10.5

- Voorbereiding op HDR omzetten op de GPU: de image bevat nu het Vulkan-stuurprogramma voor AMD (`mesa-vulkan-ati`). CUE gebruikt het nog niet; eerst wordt getest of het op de GPU werkt.

## 1.10.4

- Loginscherm: venster even breed als bij de andere apps, met onder het venster het versienummer en een Auto/licht/donker-schakelaar. Nieuw: `GET /cue/api/versie` (zonder inloggen) voor dat versienummer.

## 1.10.3

- Webspeler op iPhone: de schermvullend-knop opent nu de videospeler van iOS. Op iPhone kan alleen het videoelement schermvullend, en die speler draait mee naar landscape. Op andere apparaten verandert er niets.

## 1.10.2

- Startpagina: een aflevering die al bij Verder kijken staat, staat niet meer ook bij Volgende aflevering. In de Jellyfin-API doet `/Shows/NextUp?enableResumable=false` hetzelfde, zoals bij Jellyfin.

## 1.10.1

- Wizard: de slottekst is korter en algemener. Bij API-sleutels staat geen voorbeeldnaam van een bepaalde app meer.

## 1.10.0

- API-sleutels voor andere apps, zoals bij Jellyfin: bij Instellingen maak je een sleutel aan, zie je wanneer hij is gebruikt en trek je hem in. Een sleutel werkt als de beheerder die hem aanmaakte, via `X-Emby-Token` of `api_key`. CUE bewaart alleen een hash; de sleutel is één keer zichtbaar. Zo kan een andere app met een Jellyfin-sleutel aan CUE vragen welke films en series je hebt (gekoppeld op TMDB-id).

## 1.9.0

- Aftiteling overslaan: CUE zoekt de aftiteling van films en afleveringen, zoals de Jellyfin-plug-ins. Een hoofdstuk met de naam van een aftiteling (credits, outro, ending, aftiteling) gaat voor. Anders kijkt CUE in het laatste kwartier (nooit meer dan 40% van het bestand) naar het eerste zwarte stuk vanaf waar het beeld tot het eind bijna steeds zwart is. Alleen sleutelbeelden worden bekeken, dat is snel en nauwkeurig tot ongeveer een seconde. Een donkere scène met daarna gewoon beeld telt niet mee, en een aftiteling over beeld heen (zonder zwarte achtergrond) wordt niet gevonden.
- De aftiteling gaat als `Outro` mee in `/MediaSegments`, naast `Intro`. In de webspeler staat een knop Aftiteling overslaan; bij een volgende aflevering komt de knop Volgende aflevering vanaf het begin van de aftiteling.
- Nieuwe taak Aftiteling zoeken bij Taken, standaard 's nachts om 03:30 (na het zoeken naar intro's). Is een bestand niet te lezen, dan wordt het de volgende keer opnieuw geprobeerd.
- Intro's en aftitelingen delen nu één opslag voor segmenten en voor wat al is onderzocht (`segments.js`). De oude lijst van onderzochte afleveringen wordt bij de eerste start overgenomen. Een onbekende taak in de planner geeft een nette melding.

## 1.8.0

- Eerste gebruik: op een nieuwe server start een wizard waarin je de beheerder aanmaakt, je bibliotheken kiest en de servernaam en TMDB-sleutel invult. Zolang er geen gebruiker is kan alleen de eerste beheerder worden aangemaakt, daarna is dat adres dicht. Een server met gebruikers wordt als ingericht gezien en toont de wizard niet.
- De compose heeft geen `ADMIN_USER`, `ADMIN_PASSWORD`, `LIBRARIES`, `SERVER_NAME` en `SCAN_INTERVAL_MIN` meer. Wat daar stond staat nu in de database en in de instellingen. Variabelen die nog in een bestaande compose staan worden genegeerd.
- Taken plannen: bij Taken kies je per taak (scannen, informatie ophalen, intro's zoeken) wanneer hij loopt: elke zoveel minuten, elke dag op een tijdstip, na elke scan of niet. Taken lopen één voor één. Intro's zoeken staat standaard 's nachts om 03:00 in plaats van na elke scan. Het oude scaninterval en de schakelaar voor intro's zijn hierin opgegaan en worden bij de eerste start omgezet; back-ups met die oude instellingen blijven herstelbaar.
- Instellingen opgeruimd: de servernaam staat op één plek en de algemene titelvoorkeur voor nieuwe bibliotheken is vervallen (een nieuwe bibliotheek begint op Nederlands en dat kies je per bibliotheek). Het tijdstip van een taak volgt de tijd van de server, die bij Taken staat.
- Het mapbereik van de mapkiezer blijft `BROWSE_ROOTS`.

## 1.7.1

- Opruiming zonder verandering van gedrag: ongebruikte functies verwijderd, één gedeelde opzoeking van een item in plaats van drie eigen query's, de opties voor stream en HLS komen uit één functie, en getallen uit een aanvraag gaan overal door dezelfde controle.

## 1.7.0

- Een hernoemd of verplaatst bestand (of een hernoemde serie-map, bijvoorbeeld door Medit) houdt zijn kijkstatus, afspeelpositie, favoriet, eigen afbeeldingen, gekozen TMDB-match en intro. Daarvoor kreeg zo'n bestand een nieuw id en verdween alles. CUE koppelt na een scan een verdwenen bestand aan een nieuw bestand met dezelfde grootte en speelduur, ook tussen bibliotheken, en alleen als die koppeling eenduidig is. Een serie en seizoen volgen hun afleveringen.

## 1.6.13

- Lijsten met series en seizoenen zijn veel sneller: de aantallen afleveringen (gezien en totaal) en de opzoekingen van serie en seizoen worden per lijst één keer opgehaald in plaats van per item. Bij 200 series ging een lijst van 0,43 naar 0,02 seconden, bij 600 seizoenen van 0,9 naar 0,02. De uitvoer is byte voor byte gelijk gebleven.
- Opzoekingen van kijkgegevens en items gebruiken vaste, eenmaal voorbereide query's.

## 1.6.12

- Ongeldige getallen in een aanvraag (bijvoorbeeld Limit=abc) en een kapot adres (een losse %) geven geen serverfout meer: getallen vallen terug op de standaardwaarde, een kapot adres geeft 400.
- De lijst van een collectie bouwt zijn query met parameters in plaats van id's als tekst.
- Het herhalen na een TMDB-melding "te druk" (429) is begrensd tot drie keer.

## 1.6.11

- Uitloggen (web en apps) trekt het token ook op de server in. Daarvoor bleef het token geldig.
- Het "laatst gezien" van een apparaat wordt hoogstens eens per minuut bijgewerkt in plaats van bij elk verzoek, zodat een pagina met veel posters niet honderden schrijfacties geeft.
- Tokens die een jaar niet zijn gebruikt, worden bij het opstarten opgeruimd.

## 1.6.10

- Een HLS-segment dat verdwijnt terwijl een app het ophaalt (speler gesloten, oud segment opgeruimd) gaf een onopgevangen fout waardoor de server stopte. Nu volgt een gewone 404.
- Eén mislukte omzetting met de GPU schakelt de GPU niet meer uit voor de hele looptijd. Die ene poging gebruikt de processor; pas na drie mislukkingen achter elkaar zonder geslaagde poging ertussen volgt de processor voortaan. Een geslaagde poging zet de teller terug.
- Ook de gewone browserstream telt mee voor het maximum aan gelijktijdige omzettingen (4), zonder wachttijd voor gepauzeerde films.

## 1.6.9

- Speler: de knop "Terug" is een kruisje geworden. Esc sluit de speler nog steeds.

## 1.6.8

- Webspeler: de controle of het apparaat HEVC kan afspelen kijkt nu naar het profiel en niveau van het bestand zelf (bijvoorbeeld Main 10 op 4K) in plaats van één vast profiel. Kan het apparaat dat niet, dan zet de server meteen om, zonder eerst een mislukte poging.

## 1.6.7

- Webspeler: lukt het afspelen niet met de verpakte stream (remux), dan schakelt hij automatisch over op omzetten, zoals hij al van direct naar remux deed. De foutmelding verdwijnt zodra de video wel speelt.

## 1.6.6

- De aflevering-pagina, de afbeelding daarop, het sporenkaartje en de info-knop zijn teruggedraaid: een aflevering aanklikken start weer direct. Het Logboek bij elke start blijft.

## 1.6.5

- De aflevering-pagina toont de afbeelding van de aflevering zelf naast de titel en omschrijving, bovenop de wallpaper van de serie.

## 1.6.4

- Het Logboek meldt elke start van een video: titel, of het direct, omgezet of met ingebrande ondertitel gaat, het apparaat, de gekozen ondertitel en bij beeldondertitels de formaten die de app meldt.
- Een aflevering aanklikken opent een eigen pagina zoals bij een film: wallpaper, logo en acteurs van de serie, met de titel, omschrijving, kijkstatus en bestandsgegevens van de aflevering en daaronder de lijst met afleveringen. Het kleine paneel uit 1.6.3 is hiermee vervangen.

## 1.6.3

- Een aflevering aanklikken opent eerst het infopaneel met bestandsgegevens, sporen en een Afspelen-knop. De speelknop op de thumbnail start direct. De aparte info-knop is vervallen; het kaartje met sporen verschijnt bij muis erboven op de hele regel.

- Het Logboek meldt wanneer een ondertitel wordt ingebrand: titel, codec, apparaat en de ondertitelformaten die de app meldt.

## 1.6.2

- Per aflevering een info-knop op de seriepagina. Met de muis erboven zie je direct de sporen van het bestand (video, audio, ondertitel met codec en of het tekst of beeld is). Klikken opent het volledige paneel met bestandsgegevens.

## 1.6.1

- Een beeldondertitel (PGS, VobSub) wordt niet meer ingebrand als de app hem zelf kan tonen. CUE leest nu de SubtitleProfiles uit het apparaatprofiel van de app, zoals Jellyfin. Apps die het niet aankunnen krijgen hem nog steeds ingebrand

## 1.6.0

- Voorkeur voor audio en ondertitels in Instellingen, zoals Jellyfin: audiotaal, ondertiteltaal en ondertitelmodus (standaard, slim, alleen geforceerd, altijd, uit). Is er geen passend spoor, dan geldt het standaardspoor van het bestand. De voorkeur geldt in de webspeler en wordt ook aan apps doorgegeven (standaardspoor en gebruikersinstellingen)
- Mobiel: het CUE-logo staat iets lager en groter, en op Start is de titel weggelaten

## 1.5.3

- Op de mobiele weergave staat het CUE-logo bovenin elke pagina (tikken brengt je naar Start)

## 1.5.2

- Overbodige uitleg weggehaald: haakjes in het kwaliteitsmenu en bij ondertitels, tekstregels onder paginatitels en hints onder velden in Instellingen en bij bibliotheken. Alleen hints die iets doen blijven staan

## 1.5.1

- Beeldondertitels (PGS, VobSub) inbranden werkte niet: ffmpeg weigerde het commando. Dat gold ook voor apps sinds 1.3.2. Nu gerepareerd en getest met een echt bestand met beeldondertitel
- De webspeler kan beeldondertitels nu ook kiezen en start de film dan opnieuw met de ondertitel in het beeld

## 1.5.0

- Knoppen "Bibliotheek wijzigen" en "Selecteren" hebben dezelfde neutrale vorm als de Filters-knop (geen roze rand meer, zelfde hoogte)
- Overal iets rondere hoeken (knoppen en velden 12 px, kaarten en vensters 18 px)
- Inlogvenster staat optisch gecentreerd, met ronde hoeken en een zachte schaduw
- Pijltjes links en rechts bij rijen die zijdelings scrollen (Start, acteurs, reeks)
- Titels zonder poster tonen een rustig filmicoon in plaats van een lege tegel
- Collecties zoals in Jellyfin: films uit dezelfde TMDB-reeks (minimaal twee) vormen een BoxSet in een eigen weergave "Collecties" voor apps. Er wordt niets extra opgeslagen; de groepen volgen uit de films zelf
- Wachtwoord wijzigen in Instellingen (huidig wachtwoord vereist, minimaal 8 tekens, andere apparaten worden afgemeld)

## 1.4.0

- Voorvertoningen (tijdbalkbeeldjes) zijn uit CUE gehaald: ze lazen alle bestanden volledig door en hielden de schijf dagenlang bezig. Spoelen werkt gewoon, zonder beeldje. Bestaande voorvertoningen worden bij de eerste start opgeruimd

## 1.3.5

- Voorvertoningen (tijdbalkbeeldjes) worden niet meer automatisch gemaakt na een scan, zoals bij Jellyfin; je start ze zelf via Taken. Ze lezen alle bestanden door en belasten de schijf zwaar

## 1.3.4

- Taken na een scan (info, intro's, voorvertoningen) lopen ook na meerdere scans vlak na elkaar om de beurt, niet naast elkaar

## 1.3.3

- Rijen met posters tonen geen scrollbalk meer onder de titels; scrollen werkt nog gewoon

## 1.3.2

- Beeldondertitels (PGS, VobSub) worden zoals bij Jellyfin in de video gebrand als je ze kiest; de film wordt dan omgezet op de processor

## 1.3.1

- Ondertitels in het videobestand worden weer getoond en meegegeven. Ze worden alleen uitgepakt op het moment dat je een ondertitel kiest, niet meer bij het starten van een film

## 1.3.0

- Gebruikersbeheer verwijderd: CUE heeft één beheerder (de database blijft ongewijzigd)
- Omzetten houdt rekening met CodecProfiles van de app: bitdiepte, HDR-bereik, afmeting en profiel
- Playback/BitrateTest toegevoegd (bandbreedtetest van apps)
- Een scan verwijdert niets meer als een map tijdelijk niet leesbaar was
- Ongeldige JSON in een verzoek geeft 400 in plaats van stil een leeg verzoek
- Code opgesplitst: server.js in router en routebestanden, admin.js in bestanden per onderdeel

## 1.2.7

- Opruimen: een ongebruikte import verwijderd

## 1.2.6

- Taken na een scan draaien in een vaste volgorde: eerst info en posters ophalen, dan intro's, dan voorvertoningen. Eerder konden de posters achter de zware voorvertoningen blijven wachten

## 1.2.5

- Scannen: omslagplaatjes die in het videobestand zijn ingesloten worden niet meer uitgepakt. ffmpeg leest daarvoor het hele bestand, bij een film van tientallen GB minuten lang. De poster komt van TMDB of uit een afbeelding naast de film (poster.jpg, folder.jpg of dezelfde naam als de film)

## 1.2.4

- Scannen: een bestand dat niet antwoordt houdt de scan niet meer op. Na 60 seconden gaat de scan door en wordt dat bestand bij de volgende scan opnieuw geprobeerd
- Het logboek meldt bestanden die langer dan 10 seconden duren of niet uitgelezen konden worden, met het pad

## 1.2.3

- Een film zonder poster krijgt geen beeld meer uit de film zelf, zoals bij Jellyfin: een lege tegel tot de poster er is. Eerder startte elke tegel een eigen ffmpeg, waardoor de schijf vol zat en het scannen stilviel
- Na een scan lopen info ophalen, voorvertoningen en intro's één voor één in plaats van tegelijk

## 1.2.2

- Scannen: bestanden worden vier tegelijk uitgelezen in plaats van één voor één, zodat de schijf minder stilstaat. Het eerste scannen van een grote bibliotheek gaat daardoor een stuk sneller

## 1.2.1

- Scannen: per film wordt het bestand één keer uitgelezen in plaats van twee keer als er geen poster in de map staat
- Het woordmerk linksboven is groter (46 px)

## 1.2.0

Nieuwe naam: iPlay heet nu CUE.

- Nieuw logo: het woordmerk linksboven en op het inlogscherm, de C met play-knop als app-icoon, favicon en icoon voor het beginscherm
- Server, beheer, README, Docker-image (`ghcr.io/jobberns82/cue`) en containernaam gebruiken de nieuwe naam
- Aanroepen van het beheer staan nu onder `/cue/api/` en `/cue/play/`; de Jellyfin-aanroepen voor clients veranderen niet
- Een bestaande database `iplay.db` wordt bij de eerste start één keer hernoemd naar `cue.db`; back-ups van vóór de naamswijziging blijven terug te zetten
- In de browser moet je eenmalig opnieuw inloggen en de weergavekeuze (posters of tabel) opnieuw kiezen

## 1.1.0

- Selecteren: in een bibliotheek (posters en tabel) en bij de afleveringen van een serie kun je meerdere titels aanklikken en samen als gezien of niet gezien markeren, met Alles en Klaar in een balk onderin

## 1.0.2

- Het image bevat nu het standaardlabel met het versienummer, zodat updaters zoals Cockpit de versie tonen

## 1.0.1

- Bibliotheeklijst in het beheer toont alle titels op één pagina (scrollen in plaats van Vorige/Volgende); sorteren blijft werken

## 1.0.0

Controle voor 1.0: geen nieuwe functies, wel stabieler.

- Netjes afsluiten bij `docker stop`: lopende ffmpeg-sessies stoppen, verbindingen sluiten, database bijwerken
- Inloggen: na vijf foute pogingen voor dezelfde naam steeds langer wachten (maximaal 5 minuten)
- Een te grote aanvraag geeft nu een 413 in plaats van een algemene fout
- Onbekende aanvragen worden alleen nog in debugmodus gelogd (het bestand unhandled.log is vervallen)
- De ongebruikte kolom `featured` wordt uit bestaande databases verwijderd

## 0.18.7

- De Uitgelicht-balk op de startpagina is weggehaald, samen met de keuze "Tonen in Uitgelicht" per bibliotheek, de bijbehorende opmaak en de gegevens die de server daarvoor klaarzette. Een bestaande database houdt een ongebruikt veld `featured`; dat doet niets en wordt bij een nieuwe database niet meer aangemaakt.
- Drie ongebruikte restjes opgeruimd (een voorbereide opdracht in `meta.js`, een import in `dto.js` en twee in `home.js`).

## 0.18.6

- Verder kijken en Volgende aflevering op de startpagina hebben weer liggende kaarten (16:9) met een eigen beeld per aflevering, voor alle apparaten. De server levert daarvoor het Jellyfin-beeldtype `Thumb`: bij een aflevering het eigen beeld, de TMDB-still of het beeld van de serie, bij een film of serie de achtergrond (anders de poster). De browser hoeft zelf niets meer te kiezen of terug te vallen.

## 0.18.4

- De lijst met afleveringen in de webbeheer gebruikt nu hetzelfde beeld als Verder kijken en de apps (eigen beeld, TMDB-still, achtergrond of poster van de serie, anders een momentopname). De keuze gebeurt op één plek in de server, dus het beeld van een aflevering is overal gelijk.

## 0.18.3

- Op de startpagina tonen Verder kijken en Volgende aflevering weer een eigen liggend beeld (16:9) per aflevering: het beeld van de aflevering zelf, anders de achtergrond van de serie. Een film toont zijn achtergrond. Alle kaarten in die rijen hebben dezelfde vorm. De andere rijen blijven posters.

## 0.18.2

- Afleveringen geven nu ook de standaardvelden van Jellyfin mee voor de afbeeldingen van hun serie (`SeriesPrimaryImageTag`, `ParentBackdropItemId`, `ParentBackdropImageTags`), zodat apps zelf op de serie kunnen terugvallen. De server levert voor een aflevering zonder eigen beeld nog steeds zelf de afbeelding van de serie.

## 0.18.1

- Beeld van afleveringen in apps (bijvoorbeeld bij Verder kijken): eerst een eigen beeld naast het bestand, dan het beeld van de aflevering zelf van TMDB, dan de achtergrond of poster van de serie. Een momentopname uit de film is alleen nog de laatste noodoplossing, omdat die vaak donker of onhandig is of ontbreekt. De afbeeldingstag verandert mee, zodat apps het nieuwe beeld ophalen.

## 0.18.0

- De webbeheer (`src/web/app.js`, 1740 regels) is opgesplitst in veertien ES-modules per onderdeel: `core` (hulpjes, API, dialogen), `nav`, `router`, en een bestand per pagina (`home`, `library`, `title`, `player`, `settings` enzovoort). Gedrag en uiterlijk zijn gelijk gebleven. Gedeelde waarden zoals de afbeelding-vernieuwing zitten nu in `state` in plaats van in losse variabelen. De test controleert dat elk onderdeel geladen kan worden.

## 0.17.2

Opruimronde voor stabiliteit en netheid, zonder nieuwe functies.

- Er draaien nooit meer dan 4 ffmpeg-sessies tegelijk (browserspeler en apps samen). Start je een nieuwe, dan wordt de langst ongebruikte gestopt. Voorheen bleven oude sessies tot 10 minuten staan en liep de belasting op. Opruimen na 10 minuten zonder gebruik gebeurt nu op één plek.
- Wachten op het eerste stuk gaat nu op een melding van het bestandssysteem in plaats van elke 100 ms kijken, en stukken worden asynchroon gelezen, zodat de server tijdens het lezen niet even stilstaat.
- Eén hulpfunctie (`itemById`) in plaats van twaalf keer dezelfde opdracht, en een stoppende ffmpeg wordt op één manier afgesloten.
- Alle lege `catch`-blokken hebben nu een korte uitleg waarom de fout bewust wordt genegeerd.

## 0.17.1

- Bibliotheekkaarten op de startpagina tonen alleen nog de naam, zonder aantal. De posters blijven binnen hun vak en lopen niet meer over de titel.

## 0.17.0

- Bibliotheken krijgen een eigen afbeelding in de apps en in Jellyfin-clients, zoals bij Jellyfin: een collage van de nieuwste posters met de naam van de bibliotheek erdoorheen. Zonder posters is het een effen vlak met de naam. De afbeelding wordt één keer gemaakt en bewaard, en vanzelf vernieuwd als de naam of de posters veranderen.
- De image heeft het lettertype `font-dejavu` nodig voor de titel (toegevoegd aan de Dockerfile).

## 0.16.0

- Omzetten voor apps is eenvoudiger en stabieler gemaakt. Stukken na spoelen krijgen nu direct de echte tijd van de film (`-copyts` met de standaardschakelaar `frag_discont`), dus het achteraf aanpassen van tijdstempels en het bewaarde init-bestand zijn niet meer nodig. Het init-bestand is bij elke start hetzelfde en wordt één keer in het geheugen bewaard.
- Vaste stukken van 6 seconden. In de browserspeler is alleen het eerste stuk 2 seconden, zodat afspelen snel begint (omzetten ongeveer 0,7 s, zonder omzetten 0,3 s).
- De lijst voegt een restje van minder dan een halve seconde aan het einde samen met het vorige stuk.

## 0.15.5

- Afspelen start sneller: de eerste 30 seconden worden meteen ingelezen en het eerste stukje is korter. Bij omzetten is er elke 2 seconden een keyframe.
- Ondertitels in mkv: alle tekstondertitels worden in één keer uit het bestand gehaald (op lage prioriteit, bij het starten van afspelen) en bewaard. Voorheen moest elke ondertitel het hele bestand lezen en brak dat af na een minuut, vooral bij grote films.

## 0.15.4

- Telefoon: de pagina zoomt niet meer vanzelf in. Invoervelden zijn 16 px (iOS zoomt anders in bij het zoeken), dubbeltikken zoomt niet en de breedte blijft vast.

## 0.15.3

- Telefoon: de titelpagina vult het scherm niet meer op met lege ruimte en een grote poster; Afspelen staat nu hoog op de pagina, niet meer onder de onderbalk.

## 0.15.2

- Iconen: favicon alleen met het play-driehoekje (transparant), Apple-touch-icon (180 px), app-iconen van 192, 512 en 1024 px en een manifest, zodat de site op het beginscherm van een iPhone een nette app wordt.

## 0.15.1

- Bibliotheek: de filters (niet gekeken, genres, jaartallen) zitten achter één knop Filters naast het zoekveld; de knop toont hoeveel er actief zijn.
- Telefoon: rustiger. Geen knop Posters/Tabel, geen extra knop onder de titel op Start en in een bibliotheek.

## 0.15.0

- Telefoon als een app: onderbalk met Start, Zoeken, Beheer en Menu (het menu schuift in vanaf links), en geen hamburgerknop meer bovenin.
- Telefoon: drie posters naast elkaar met kleinere tekst, kleinere bibliotheekkaarten en posterrijen op Start.

## 0.14.4

- Start: afleveringen bij Verder kijken tonen de poster van de serie, dus alle kaarten hebben dezelfde vorm.

## 0.14.3

- Start: de aflevering bij Verder kijken kreeg per ongeluk de stijl van een aflevering-rij (kader en gecentreerde tekst); nu net als de posters.

## 0.14.2

- Bibliotheken en gebruikers: Wijzig en Verwijder zijn nu alleen een potlood en een rood prullenbakje.

## 0.14.1

- Start: alle kaarten in de rijen hebben dezelfde hoogte; een aflevering is breder dan een poster.

## 0.14.0

Compatibiliteit met apps zoals Plezy, Infuse en Swiftfin, volgens de Jellyfin-standaard.

- Acteurs, regisseur, leeftijdskeuring, tagline, studio en trailer worden nu doorgegeven. Eenmalig worden de TMDB-gegevens opnieuw opgehaald voor de studio's.
- Genres, acteurs en studio's zijn te bladeren in apps, met filters op genre, studio, persoon, keuring en waardering. Ook de filterschermen (Items/Filters) werken.
- Zoeken via Search/Hints.
- Hoofdstukken uit het bestand (hoofdstukkeuze in apps). Bestaande bestanden worden bij de volgende scan eenmalig opnieuw uitgelezen.
- Ondertitels naast de film (Film.nl.srt, Film.en.forced.srt, ook in een map Subs) worden getoond in apps en in de browserspeler.
- Omzetten voor apps die een bestand niet aankunnen: meldt de app via zijn profiel dat het formaat niet past, dan krijgt hij een HLS-stroom met spoelen. Anders blijft het direct afspelen.
- Bekende onderdelen die iPlay niet heeft (Live TV, sessies, enzovoort) geven een nette lege melding in plaats van een fout.
- Bibliotheekkaarten op Start: één rij, zonder icoon en met grotere tekst.

## 0.13.0

- Zoeken over alles: knop in de zijbalk of Ctrl+K (of /) zoekt in titels, afleveringen en acteurs.
- Voorvertoning bij spoelen (trickplay): nieuwe taak die beeldjes voor de tijdbalk maakt, in het formaat van Jellyfin 10.9 en hoger. Loopt na elke scan automatisch mee met de instelling voor intro's.
- Back-up en herstellen bij Instellingen: kijkstatus, favorieten, eigen afbeeldingen, handmatige koppelingen en instellingen.
- Titelpagina krijgt een zachte kleurtint uit de poster, en bij een serie staat de volgende aflevering gemarkeerd.
- De zijbalk blijft nu op elke pagina staan, ook op de titelpagina waar de hele pagina meescrolde.
- Telefoon: kleinere posters, en de knoppen bovenaan staan onder de titel in plaats van ernaast.
- Instellingen: de keuze voor titelvoorkeur heeft weer gelijke knoppen.

## 0.12.1

- Een aflevering in Verder kijken opent nu de serie zelf, waar de knop Verder kijken met het afleveringsnummer staat, en niet meer het zijpaneel.

## 0.12.0

- De zijbalk is altijd even hoog als het scherm, ook op lange pagina's.
- Gebruiker, dag of nacht en uitloggen zitten nu achter het bolletje met je initiaal rechtsboven in de zijbalk.

## 0.11.9

- De roze rand van knoppen is iets dunner (1,25 pixel).

## 0.11.8

- De roze rand van knoppen is weer 1,5 pixel dik.

## 0.11.7

- De rand van knoppen is roze (uit het logo) en 2 pixel dik.

## 0.11.6

- Knoppen hebben een effen blauwe rand van 1,5 pixel, in het blauw uit het logo, en rondere hoeken.

## 0.11.5

- Knoppen met tekst hebben weer een rustige dunne rand zonder kleurverloop. Icoonknoppen (menu, dag en nacht, uitloggen, oog, hartje, potlood en info) hebben geen kader en tonen alleen bij hover een lichte achtergrond.

## 0.11.4

- De iconen naast Afspelen op de titelpagina hebben geen kader meer.

## 0.11.3

- De verloop-rand van gelijnde knoppen is dikker (2 pixel) en sluit nu strak aan, zonder grijze rand of streep. Dat gold ook voor de knoppen in Uitgelicht.
- Gevulde knoppen hebben geen streep meer aan de rand.

## 0.11.2

- De verloop-rand van gelijnde knoppen is iets dikker.

## 0.11.1

- Gelijnde knoppen hebben een dunne rand in het kleurverloop van de gevulde knoppen. De bibliotheekicoontjes zijn alleen nog gelijnd, in dezelfde kleuren.

## 0.11.0

- Uitgelicht toont nu twaalf titels met pijlen en bolletjes en wisselt vanzelf. Per bibliotheek stel je in of die meedoet.
- Posters tonen een oog voor gezien, een hartje voor favoriet en een voortgangsbalkje.
- Bibliotheken hebben filters op gezien, favoriet, genre en decennium.
- Favorieten via het hartje op de titelpagina, met een rij op de startpagina.
- Films uit dezelfde collectie staan als rij op de titelpagina. Een acteur aanklikken toont zijn of haar titels in je bibliotheek. Titels krijgen daarvoor eenmalig opnieuw hun TMDB-gegevens.
- Nieuwe pagina Opruimen: dubbele titels en lang niet bekeken titels op grootte. Er wordt niets verwijderd.
- Gebruikers: aantal gezien en een knop om de kijkgeschiedenis te wissen.
- Opnieuw ophalen van TMDB-gegevens laat bestaande gegevens staan als de aanvraag mislukt.

## 0.10.3

- Titelpagina: Bestand en sporen opent in een venster. Gezien en niet gezien zijn een oog. Afbeeldingen wijzigen en Opnieuw identificeren zitten onder één potlood. De trailer is een knop met alleen een lijn.
- Het potlood op posters gebruikt hetzelfde menu en klapt naar boven open als er onderaan geen ruimte is.
- De fade over de wallpaper en de achtergrond van de titelpagina hebben dezelfde donkerblauwe kleur als de zijbalk.

## 0.10.2

- Opfrisbeurt: README bijgewerkt (wat het nu doet, instellingen), verouderde opmerkingen en een ongebruikt veld en een ongebruikte import weggehaald, posters in het overzicht gebruiken dezelfde afbeeldingsfunctie als de rest.
- Tekst bij Informatie in de bibliotheekinstellingen klopt nu met de volgorde: eigen keuze, dan map, dan TMDB.

## 0.10.1

- Titelpagina compacter: naast Afspelen staan nu alleen iconen (gezien, trailer, opnieuw identificeren, afbeeldingen, bestand en sporen), met de naam als hint bij de muis.

## 0.10.0

- Markeren als gezien of niet gezien: voor een film of serie op de titelpagina (knop Gezien / Niet gezien) en in het potloodmenu op de poster, voor een heel seizoen met het vinkje rechts van de seizoenen, en per aflevering zoals al kon. Een serie telt als gezien als al haar afleveringen gezien zijn.

## 0.9.1

- Scrollbalken zijn overal dun en rustig, in de kleuren van het thema (voorheen een witte balk onder de rijen in de donkere modus).

## 0.9.0

- Startpagina uitgebreid: een uitgelichte titel bovenaan (wisselt per dag), en rijen Verder kijken, Volgende aflevering, Nieuwe films, Nieuwe series, Hoog beoordeeld, Nog niet gekeken en de drie grootste genres. Lege rijen verdwijnen vanzelf.

## 0.8.1

- Potloodje op film- en serieposters (bij de muis erover, op touchschermen altijd zichtbaar) met een menu: Afbeeldingen wijzigen en Opnieuw identificeren.

## 0.8.0

- Nieuw venster "Afbeeldingen wijzigen" met tabs Poster, Wallpaper en Logo. Per soort kies je van TMDB (ook van een andere titel), een eigen bestand of terug naar de standaard.
- Een eigen logo wordt ook op de titelpagina getoond en is via de API beschikbaar als Logo.

## 0.7.5

- Seizoenen worden ruimer herkend: mapnamen zoals "Baantjer - Seizoen 3 (1997)", "Seizoen.2", "Saison 1" of alleen "4", en bestandsnamen zoals "Seizoen 3 Aflevering 7" of "Aflevering 12" in een seizoenmap.

## 0.7.4

- Titelpagina: de informatie staat onderaan het eerste scherm, zodat er ruimte blijft voor de achtergrond. De acteursrij sluit daar direct op aan; gerelateerd en overige blokken komen pas na scrollen.
- De regel "Met: ..." is weggehaald, omdat de acteursrij dezelfde namen toont.
- Gezien-knop bij afleveringen is een rustig icoon (cirkel, met vinkje als gezien).

## 0.7.3

- Seizoenknoppen bij series zijn rustiger: platte tabs met een streepje onder het gekozen seizoen.

## 0.7.2
- Serie: afleveringen veel compacter (kleinere afbeelding, titel op één regel, omschrijving maximaal twee regels) en de seizoenen staan als compacte nummers naast elkaar.

## 0.7.1
- Lukt het omzetten met de GPU niet, dan schakelt de server vanzelf over op de processor en meldt de reden in het Logboek. De film speelt dan gewoon.

## 0.7.0
- GPU-versnelling (VAAPI, AMD en Intel) voor het omzetten van video in de browser: decoderen, verkleinen en coderen op de GPU. Is er geen GPU in de container, dan werkt alles op de processor zoals voorheen. Het Logboek meldt bij het starten of de GPU wordt gebruikt.
- Docker-image bevat de GPU-stuurprogramma's; in de compose staat `/dev/dri`.

## 0.6.7
- Speler vereenvoudigd: de browser meldt of hij HEVC aankan en de server kiest zelf of de video wordt gekopieerd of omgezet. Geen proefrondes en omwegen meer in de speler. Lukt direct afspelen niet, dan zet de server het om.

## 0.6.6
- Speler: bestanden met een video die de browser niet kan decoderen (zoals oudere MPEG-4) worden meteen omgezet, in plaats van eerst een mislukte poging.
- Speler: Chrome en Edge gebruiken de gewone stream. HLS blijft alleen voor Safari en iOS.

## 0.6.5
- Speler: kan de browser een bestand niet direct lezen, dan wordt het eerst alleen opnieuw verpakt (snel, zonder kwaliteitsverlies) en pas daarna omgezet naar H.264.
- Meldingen bij mislukt afspelen blijven 20 seconden staan en sluiten met een klik.

## 0.6.4
- Speler: het instellingen-icoon is nu een echt tandwiel.
- Speler: de melding bij mislukt afspelen noemt de reden die de browser geeft.

## 0.6.3
- Meldingen verschenen achter de speler en waren onzichtbaar. Nu staan ze er bovenop.

## 0.6.2
- De browser bewaart het scherm (app.js en app.css) niet meer in de cache, zodat een update meteen zichtbaar is. Daarvoor bleef een oude versie soms uren in beeld.

## 0.6.1
- Speler: als afspelen mislukt, toont hij de echte reden van de server (bijvoorbeeld dat het bestand ontbreekt) in plaats van stil te blijven staan. Het logboek meldt een ontbrekend bestand.
- Klikken op de speler zonder bron geeft geen foutmelding meer in de console.

## 0.6.0
- NFO-bestanden worden niet meer gelezen. Titel, omschrijving, genres, beoordeling, acteurs en logo komen rechtstreeks van TMDB, in het Nederlands.
- Per bibliotheek kies je: informatie ophalen bij TMDB, of uit. Bestaande bibliotheken zijn automatisch omgezet.
- Wat je zelf kiest met Opnieuw identificeren blijft altijd staan.
- Oude NFO-kolommen worden uit de database verwijderd.

## 0.5.10
- Workarounds uit 0.5.6 en 0.5.7 teruggedraaid (aparte bewaartabel voor posters, herstel na scan, beveiliging tegen massaal verwijderen). De scan werkt weer zoals voorheen.

## 0.5.9
- Opgeruimd: overbodige timer in de speler verwijderd.

## 0.5.8
- Geen geknipper meer tijdens een scan: het scherm wordt pas opnieuw getekend als de scan klaar is, en de Taken-pagina werkt alleen de voortgang bij.

## 0.5.7 (teruggedraaid in 0.5.10)
- Een scan verwijdert geen titels meer als meer dan de helft ineens niet gevonden wordt (schijf half bereikbaar). Dit voorkomt dat posters en achtergronden verdwijnen.
- Het logboek meldt welke bibliotheek titels kwijt was.

## 0.5.6 (deels teruggedraaid in 0.5.10)
- Eigen posters en vastgezette TMDB-koppelingen worden apart bewaard en na elke scan teruggezet, ook als een titel tijdelijk uit de bibliotheek verdwijnt.
- Een bestand dat tijdelijk niet leesbaar is wordt overgeslagen in plaats van de titel te verwijderen.
- Taken: scanvoortgang toont "x van y bestanden" met een echte balk.
- Titelvoorkeur (Nederlands, origineel, zoals in de map) is nu per bibliotheek in te stellen.

## 0.5.5
- Gewijzigde poster blijft zichtbaar na verversen: afbeeldingen worden altijd gecontroleerd in plaats van 24 uur onthouden

## 0.5.4
- Poster die in het videobestand zelf zit (ingebed beeld) wordt als lokale poster gebruikt, en gaat voor TMDB

## 0.5.3
- Safari en iOS: omgezette video loopt nu via HLS (Safari kan de doorlopende MP4-stroom niet afspelen); HEVC-MP4 speelt direct waar de browser dat kan

## 0.5.2
- Poster wijzigen: kies uit alle posters van TMDB (ook van een andere titel), of een eigen bestand

## 0.5.1
- Titels met een NFO-bestand gaan bij de keuze Beide niet meer online; de NFO is dan leidend (handmatig gekoppelde titels blijven online)

## 0.5.0
- Speler in de browser: afspelen, hervatten, ondertitels, audio kiezen, intro overslaan en automatisch volgende aflevering; video wordt zo nodig omgezet naar H.264
- Afleveringenscherm met seizoenen, stills, omschrijvingen en kijkvoortgang
- Titel opnieuw identificeren bij TMDB (vastgezet) en eigen poster kiezen
- Bibliotheekoverzicht toont alleen mapnamen

## 0.4.3
- Reparatie van de bouwstap voor het Docker-image (versietag)

## 0.4.2
- Kwaliteit (bijvoorbeeld 4K Dolby Vision) als gewone tekst op de regel naast duur en leeftijd

## 0.4.1
- Titels die al eerder bij TMDB zijn gevonden krijgen alsnog omschrijving, acteurs en logo (eenmalig, na de volgende scan of bij Nu uitvoeren)
- Geen Nederlandse omschrijving? Dan de Engelse
- Resolutie en HDR minder opvallend

## 0.4.0
- Start-pagina met bibliotheken, verder kijken, volgende aflevering en recent toegevoegd
- Titelpagina met logo, resolutie en HDR, acteurs en gerelateerde titels; technische info ingeklapt
- Posters in de lijstweergave en eigen poster per titel
- Taken-pagina; intro's zoeken met audio-vergelijking en MediaSegments voor Infuse en Swiftfin

## 0.3.0
- Informatie van TMDB, lokale NFO-gegevens per bibliotheek en titelvoorkeur

## 0.2.0
- Beheerscherm met handmatige bibliotheken, thema en posterweergave

## 0.1.0
- Eerste Jellyfin-compatibele server
