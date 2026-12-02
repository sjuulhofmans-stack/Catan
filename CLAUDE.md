# Projectinstructies: De kolonisten van Gennep (AR-bordspel met beamer)

## Concept
Een webapp die een speelbord van zeshoeken via een **beamer op een tafel projecteert**. We spelen fysiek met vrienden en leiden het spel zelf: de app dwingt geen regels af, maar ondersteunt en visualiseert. Het thema is eigen (grondstoffen, handelen, bouwen op een hexbord) met een eigen naam, stijl en tegels. Geen kopie van een bestaand spel: geen bestaande namen, art of kaarten overnemen.

## Platform
- Pure **HTML/CSS/JavaScript**, zonder build-stap, gehost als **openbare GitHub Pages-site**.
- Scripts als gewone `<script>`-tags (geen ES-modules), zodat `index.html` ook lokaal via dubbelklik werkt.
- Twee soorten pagina's:
  - `index.html`: het bord (laptop aan beamer, fullscreen).
  - `controller.html`: de telefoon (joinen via QR-code/roomcode).
- Verbinding bord en telefoons: **WebRTC via PeerJS** (geen eigen server nodig). Firebase als alternatief als dat hapert.

## Einddoel (later)
1. Animaties voor wie er aan de beurt is.
2. Virtuele dobbelstenen die over het geprojecteerde bord rollen.
3. Twee telefoons (links en rechts van de tafel) als dobbelknop.
4. Lobby: knop, bord toont roomcode + QR, telefoons joinen.
5. Eigen tegelafbeeldingen voor de hexagons.
6. Mapgenerator die een gebalanceerd bord legt.
7. Veel sfeer en animaties ("het bord moet leven").
8. Camera-detectie van post-its (dorpen/steden) op hoekpunten van het grid, met kalibratie camera ↔ projectie (homografie).

## Fasen
- **Fase 1 (klaar):** fullscreen-knop, hexgrid 3-4-5-4-3 (19 tegels), bord schaalt altijd volledig in beeld, 4 spelersvakken in de hoeken, hexcoördinaten (axiaal/cube) met geadresseerde hoekpunten en randen.
- Volgende fasen bepaalt de gebruiker stap voor stap.

## Werkwijze
- Kleine stappen (vibecoden); na elke stap test de gebruiker en geeft feedback.
- Stijl volgt later; nu functioneel en netjes.
- De gebruiker heeft redelijk wat ervaring: geen basisuitleg, wel kort wat er waarom gebouwd is.
- Communiceer in het **Nederlands**.
- **Cache-busting:** lokale CSS/JS worden geladen met `?v=N` in `index.html` en `controller.html`. Bij elke push die CSS/JS wijzigt: N overal ophogen (GitHub Pages cachet 10 min).
- Achtergrond is een geanimeerde zee (`js/sea.js`); `body` blijft zwart als terugval.
- **Knoppen zijn nooit doorzichtig**, ook niet uitgeschakeld (massief grijs i.p.v. `opacity`). Zie het blok onderaan `css/style.css` en `css/controller.css`.

## Structuur
- `index.html`: bordpagina
- `css/style.css`: layout en stijl
- `js/hex.js`: hexwiskunde (axiaal, **flat-top**, want de tegelafbeeldingen zijn flat-top; bord = kolommen 3-4-5-4-3)
- `js/board.js`: bordmodel (tegels, hoekpunten, randen) + SVG-rendering. Tegels als `<image>` uit `assets/tiles/land/<type>_<1-6>.webp`. `assignRandomTerrain()` is tijdelijk (mix hout4 wol4 graan4 steen3 erts3 woestijn1); mapgenerator volgt.
- `assets/tiles/land/`: 9 types × 6 varianten (hout, wol, graan, steen, erts, goud, woestijn, meer, vulkaan), 512 px WebP, bijgesneden op de zeshoek. Bron: `Hex tegels/NIeuwe tegels.zip` van de gebruiker (eigen ontwerp; zip staat in .gitignore, 817 MB). In de zip zitten ook zee-, haven- en visgrondtegels (nog niet gebruikt) en per tegel losse lagen (ondergrond/elementen).
- `Hex tegels/Tegels internet/`: plaatjes van internet (originele art van een bestaand spel). **Niet gebruiken of publiceren** (staat in .gitignore).
- `js/sea.js`: zee-achtergrond. Gebruikerswens: **zeer kalme zee**, het eiland is enorm en van grote hoogte gezien; golven rollen rustig (≈5 s periode) op de kust aan; open zee beweegt rustig maar zichtbaar (gebruiker vond ≈9 s te traag). Geen snelle bewegingen, geen caustics/flikkering. (WebGL-shader op halve resolutie, valt terug op 0.33 bij < 40 fps). Kust volgt de tegels via `Sea.setBoard(svg, model)`; `Sea.setShore(true/false)` fadet lagune + branding in/uit. Gemeten ~7,6 ms/frame op Intel Iris Xe.
- Zee iets levendiger gemaakt op verzoek (snellere deining, windvlagen die als rimpelvelden over het water trekken).
- Havens: `model.harbors` (9 stuks, gelijkmatig over de kustranden verdeeld in `board.js`, met midden + normaal naar zee), getekend als houten steiger (`#layer-harbors`) met een rond bordje op het land (`#layer-harbor-badges`: "3:1" of tegelplaatje + "2:1"; `Board.drawHarbor()`, gedeeld met de editor). Standaardbord: types willekeurig (4× 3:1 + 5 grondstoffen).
- Kaart uit de editor spelen: editor zet de kaart in localStorage `hexbord-play-map` en opent `index.html#spelen` (direct naar instellingen). `Board.createModel({map})` neemt alleen landtegels als spelbord (kust = decor), centreert het eiland op (0,0) en zet havens op hun rand. Instellingen tonen de kaart met knoppen "Aanpassen in editor" / "Standaardbord". `model` in main.js is één object dat bij `newBoard()` van inhoud wisselt; `Glow.setModel()`; bootjes berekenen hun vaarcirkel bij `start()` uit het bord.
- `js/boats.js`: canvas `#boats` tussen zee en bord. Max 5 bootjes komen van links/rechts, varen via een cirkel om het eiland (r ≥ 4,85, buiten alle steigerkoppen) naar een vrije haven, varen recht evenwijdig aan de steiger naar binnen (aan de kant waar ze vandaan komen), strijken de zeilen, laden/lossen 5–10 s, varen eerst recht achteruit tot de boeg vrij is van de steigerkop en draaien dan achteruit in; soms door naar een andere haven, anders terug naar de zijkant. Kielzog per boot. `Boats.start()`/`stop()` vanuit main.js. **Bootjes varen nooit door elkaar** (`avoid()` per frame): rompen als capsules, 2,5 s vooruit voorspeld; voorrang = bezig bij haven (aanleggen/aangemeerd/achteruit), dan oudste boot; de rest kiest snelheid 100/60/30/0 % zonder botsing, en bij blokkade schuift de boot met minder voorrang opzij (weg van het eiland, offset `ox/oy`, max 0,9) en drijft daarna terug. Spawnen alleen op een vrije plek. Stresstest met 9 boten: 0 overlaps. `Boats.debug` (boats/spawn/hullDist) voor testen in de console.
- `js/boat-types.js`: 20 bootjestypen uit de zeiltijd (geen motoren), van bovenaf getekend in bordeenheden, met lengte/breedte/snelheid/ladingplaatsen. `BoatTypes.enabled` = de keuze van de gebruiker (16 typen; langschip, jonk, vlerkprauw, galei staan uit). Catalogus om te kiezen: artifact https://claude.ai/artifact/S1Qjzs8gVsZqa64e8fqV4H (laadt dezelfde boat-types.js).
- `js/dice-roller.js`: 3D-dobbelanimatie (three.js + cannon-es via esm.sh, **ES-module**, de enige uitzondering; werkt alleen online). Kopie van de door de gebruiker aangeleverde `Dobbelstenen/code/dice.js` (origineel niet aanpassen) met `roll(force, {from, landR})`: gooien vanuit de hoek van de speler, landen binnen het bord. Aangestuurd door `throwDice()` in main.js; het bord bepaalt de uitslag, de stenen landen daarop. Zonder three.js: alleen tekstuitslag.
- Nummerfiches: `Board.assignNumbers()` (2–12 zonder 7, geen 6/8 naast elkaar; woestijn/meer/vulkaan geen fiche), getekend in een aparte `<svg id="tokens">` boven de lichtlaag.
- `js/glow.js`: lichtlaag na een worp (`<canvas id="glow">`, `mix-blend-mode: screen`, tussen tegels en fiches). Volgorde in main.js (`afterRoll`): 3D-stenen landen → 0,7 s liggen → wegvagen (`.dice-layer.vanish`) → `Glow.play(som)`: dans ≈2,3 s over het hele bord in de stijl van de gegooide tegel → finale op alle tegels met dat getal (eigen kleur, ringen, fiche springt op, rest dimt via `.tile.dimmed`). Dansen per type: wol = kudde-golf (groen/wit), hout = vuurvliegspoor (groen/amber), graan = zonnespiraal (goud), erts = bliksemader (violet/ijsblauw), steen = golf in oranje. 7 = bord dimt kort. Ontwerp-artifact: https://claude.ai/artifact/Jq22dEZhi8BrnUZBu2cGzA
- `Dobbelstenen/`: assets van de gebruiker (GLB-modellen, textures, originele dice.js).
- `js/lobby.js`: PeerJS-host op het bord; slots `links`/`rechts` (peer-id `hexbord-<CODE>`)
- `js/settings.js`: instellingen (2–4 spelers, hoeken `tl/tr/bl/br`, namen, kleuren wit/blauw/rood/oranje uniek, timer per beurt, 10–30 punten). Bij 2 spelers altijd diagonaal (tl+br of tr+bl). Bewaard in localStorage; `Settings.getConfig()` levert de spelconfig.
- `assets/logo.svg`: logo (gouden flat-top zeshoek met avondlandschap: molen, dorp met kerktoren voor de zon, graan, bos, Maas en Niers die samenvloeien; rood lint "GENNEP"). Staat als `<img class="logo">` in het startmenu.
- `js/main.js`: schermen (menu → instellingen → lobby → spel), fade-in, fullscreen, debugtoggle
- `editor.html` + `js/editor.js` + `css/editor.css`: kaarteditor (losse pagina, knop "Kaarteditor" in het menu). **Rechthoekig rooster** in offset-rijen (kolom q, rij = r + floor(q/2); oneven kolommen een halve tegel lager), 3–10 breed × 3–6 hoog (standaard 5 × 4), met +/− aan elke kant (rij boven/onder, kolom links/rechts). Vaste viewBox voor 10 × 6, gecentreerd op het rooster (schuift mee). Lege vakken zijn **lichtgrijs, niet doorzichtig**; een zeetegel (`zee`) is doorzichtig (bewegende zee zichtbaar). Tegel kiezen → klik/sleep op leeg vak legt, klik op tegel haalt weg, scroll = variant. **Havens zijn geen tegels**: haventype kiezen en klik op de rand van een landtegel die aan zee/leeg vak grenst (`harbors: [{q,r,dir,type}]`); zelfde type nog eens = weg, ander type = vervangen; ongeldige havens verdwijnen vanzelf. Kaart v2 in localStorage `hexbord-editor-map` (`{version:2, name, grid:{q0,q1,row0,row1}, tiles, harbors}`); oude v1-kaarten (bordvormen, haventegels) worden omgezet. Opslaan kan alleen als alle vakken gevuld zijn (naam-venster) → eigen scenario's in `hexbord-scenarios`. Knop "Scenario's" onderin opent links de lijst: kant-en-klaar (`js/scenarios.js`, ASCII-roosters met vaste seed: Het eiland, Groot eiland, Vuurberg, Tweelingeilanden, Archipel) en eigen (blauw label, verwijderen met bevestiging). Knop "Spelen" verschijnt als de kaart vol is (en land heeft): "Opslaan en spelen" of "Gewoon spelen". Zee volgt alleen landtegels via `Sea.setBoard(svg, model, {exactRange: 8})`. Max. 64 landtegels (shaderlimiet). `kust` (variant 1-6 = één kustzijde, 7-12 = twee) draait automatisch naar het land (`auto`), scrollen zet `auto: false`.
- `assets/tiles/zee/`: `kust1_<1-6>`, `kust2_<1-6>`, `haven_<type>_<1-6>` (512 px WebP, zelfde uitsnede 24,157–2024,1891 als land). Visgronden uit de zip zijn overlays (geen hele tegel) en nog niet gebruikt.
- `controller.html` + `js/controller.js` + `css/controller.css`: telefoonpagina
- Berichten: telefoon→bord `roll`/`endTurn`; bord→telefoon `welcome`/`full`/`state` (`phase` roll|rolled, `player`, `lockMs`). Het bord is de baas over worp en fase.
- Beurt: fase `roll` (knop "Dobbelen") → worp, timer start, 5 s slot → fase `rolled` (knop "Beurt eindigen") → volgende speler met de klok mee (tl→tr→br→bl). Spatie op het bord = de telefoonknop. Beurtwissel: `js/turn-fx.js` (canvas `#turnfx`, z-index 7): lichtkomeet met staart in de kleur van de volgende speler vliegt in een boog over het bord van vak naar vak; bij aankomst lichtring + vonken, vak pulseert (`.turn-arrive`) en pas dan `active-turn`; banier "<naam> is aan de beurt" aan de kant van de speler (boven = op z'n kop). Bij de start alleen de aankomst voor de eerste speler (`announceTurn()` in main.js).
- Rover: `js/rover.js`, eigen SVG `#rover` boven de fiches (viewBox gekopieerd van `#board`), geen wijzigingen in board.js/glow.js nodig. Start op de woestijn (`Rover.reset()` bij spelstart). Na een 7 (`Glow.play(7, {onDone})` → `moveRover()`) of toets **R**: kiesmodus, landtegels pulseren in de spelerskleur, aanwijzing `#rover-hint` links in het midden; klik = sprong in een boog + stofwolk, tegel + fiche verduisterd (`url(#rover-shade)`). Esc of beurt eindigen = annuleren. Gestalte zelf getekend (kap, gloeiende ogen, sjerp, buidel, ademen, mist). Het bord dwingt niets af (stelen/inleveren doen de spelers zelf); de lichtdans houdt nog geen rekening met de rover.
- Weer: `js/weather.js`, canvas `#weather` tussen bord en lichtlaag, halve resolutie, voorgetekende wolken-/mistplaatjes (bollen moeten binnen het plaatje blijven, anders harde rand). Weerbeelden `helder`/`bewolkt`/`bui`/`mist` wisselen elke 90–180 s met trage overgangen; wind (0,13 eenheid/s) draait langzaam. Bui = donkere wolk met zachte schuine regenstreepjes; mist = slierten boven zee, 70 % dunner boven het eiland. `Weather.start()`/`stop()` vanuit main.js; testen: `Weather.debug.set("mist")`, `Weather.debug.rainHere()`, `Weather.debug.info()`.
