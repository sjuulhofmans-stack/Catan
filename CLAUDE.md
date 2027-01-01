# Projectinstructies: De kolonisten van Gennep (AR-bordspel met beamer)

## Concept
Een webapp die een speelbord van zeshoeken via een **beamer op een tafel projecteert**. We spelen fysiek met vrienden en leiden het spel zelf: de app dwingt geen regels af, maar ondersteunt en visualiseert. Het thema is eigen (grondstoffen, handelen, bouwen op een hexbord) met een eigen naam, stijl en tegels. Geen kopie van een bestaand spel: geen bestaande namen, art of kaarten overnemen.

## Platform
- Pure **HTML/CSS/JavaScript**, zonder build-stap, gehost als **openbare GitHub Pages-site**.
- Scripts als gewone `<script>`-tags (geen ES-modules), zodat `index.html` ook lokaal via dubbelklik werkt.
- Pagina's: `index.html` (het bord: laptop aan beamer, fullscreen), `controller.html` (dobbeltelefoon), `host.html` (hosttelefoon of computer waarop gebouwd wordt), `editor.html` (kaarteditor), `uitleg.html` (bordje in het uitlegvenster van een tegel) en `tests.html` (tests van de bouwregels). Joinen via QR-code of roomcode.
- Verbinding bord en telefoons: **WebRTC via PeerJS** (geen eigen server nodig). Firebase als alternatief als dat hapert.

## Werkwijze
- Kleine stappen (vibecoden); na elke stap test de gebruiker en geeft feedback.
- De gebruiker heeft redelijk wat ervaring: geen basisuitleg, wel kort wat er waarom gebouwd is.
- Communiceer in het **Nederlands**.
- **Cache-busting:** lokale CSS/JS worden geladen met `?v=N` in `index.html`, `controller.html`, `host.html`, `editor.html` en `uitleg.html`. Bij elke push die CSS/JS wijzigt: N ophogen bij de gewijzigde bestanden, op elke pagina die ze laadt (GitHub Pages cachet 10 min).
- **Updatemenu bijhouden, maar rustig** (gebruikerswens 2026-12-27, aangescherpt 2026-12-28: "niet iedere poep en scheet", meer bundelen): **hoogstens één blok per dag** in `js/updates-data.js` (`d` datum, `t` titel, `w` kort wat er gebeurd is, `p` hoogstens 6 punten). Alleen nieuwe tegels, regels, monsters, schermen of iets anders wat vrienden echt merken; kleine verbeteringen, uiterlijk en opgeloste fouten **niet** noemen. Is er vandaag al een blok, werk dat dan bij (samenvoegen, het minst belangrijke eruit) in plaats van een nieuw blok. Bij twijfel: niet opnemen. Gewone taal, geen techniek. Alleen als het bestand wijzigt `?v=N` ervan ophogen. Het versienummer telt vanzelf (onderste blok = versie 1; staat los van de cacheversie).
- **Geen tekstmeldingen op het bord** (gebruikerswens 2026-12-15: dubbelop met de animaties): `showToast()` in main.js doet niets en `#toast` is weg uit index.html. Geen nieuwe meldingen toevoegen; wat gebeurt laat het bord zien met animaties (de editor houdt zijn eigen meldingen).
- **Knoppen zijn nooit doorzichtig**, ook niet uitgeschakeld (massief grijs i.p.v. `opacity`). Zie het blok onderaan `css/style.css` en `css/controller.css`.
- **Tekst is nergens te selecteren**, behalve in invulvelden (regel bovenaan `css/style.css`, `css/controller.css` en `css/host.css`). Moet iemand iets kunnen overnemen, geef het dan een kopieerknop.
- **Alles past altijd op één scherm, nooit scrollen** (gebruikerswens; enige uitzonderingen: de scenariolijst links in de editor en de lijst in het updatemenu). `js/fit.js` (in index.html en editor.html) krimpt elk menuscherm via `--fit` (zit in `--m`) en de kinderen van `.ed-view-main` met CSS `zoom` als ze niet passen (vanzelf bij resize/nieuwe inhoud). 2 px speling (afgeronde clientWidth gaf anders bij 1920×1080 onterecht 85 % in de editor) en `scrollWidth` wordt onder zoom omgerekend. Telefoonpagina's: compacte `@media (max-height: …)`-regels. Getest van 1920×1080 t/m 500×400 (bord) en 568×320 (telefoon liggend).
- `Hex tegels/Tegels internet/`: plaatjes van internet (originele art van een bestaand spel). **Niet gebruiken of publiceren** (staat in .gitignore; stond tot 2026-12-23 per ongeluk nog in git, toen met `git rm --cached` eruit gehaald en met `git filter-branch` uit de hele geschiedenis verwijderd + force-push; reservekopie van daarvoor: bundle in de scratchpad van die sessie).

## Waar staat wat (docs/)
De uitleg per onderdeel (keuzes van de gebruiker, maten, hoe te testen, links naar ontwerpen) staat in `docs/`. **Lees vóór je aan een onderdeel werkt het bestand dat erbij hoort**, en alleen dat. Zoek je iets en weet je niet waar: zoek in `docs/`.

| Bestand | Lezen als je werkt aan |
|---|---|
| [docs/bord.md](docs/bord.md) | hexgrid, bordmodel, tegelplaatjes, havens, mapgenerator, weer, leven op de tegels (`hex` `board` `mapgen` `weather` `tile-life`) |
| [docs/zee.md](docs/zee.md) | zee-achtergrond, bootjes, zeedieren, zee achter het menu, Kraken die bootjes grijpt (`sea` `boats` `boat-types` `sea-life` `menu-sea` `ambush`) |
| [docs/prestaties.md](docs/prestaties.md) | haperingen, canvassen, GPU, stresstest (`calm-clock` `stress-test`) |
| [docs/dobbelen.md](docs/dobbelen.md) | dobbelstenen, lichtdans, gegooide tegels (`dice` `glow`) |
| [docs/monsters.md](docs/monsters.md) | struikrover, mist, vulkaan, Dwaalbos, Slapende Reus, Kraken, Piratenburcht, roulettetegel, Honingboom, tsunami, tornado, supervulkaan, koopmansschip, dorpsfeest (`rover` `mist` `volcano` `dwaalbos` `reus` `kraken` `burcht` `roulette` `honing` `tsunami` `tornado` `supervulkaan` `koopschip` `feest` `teken`) |
| [docs/burchten.md](docs/burchten.md) | alles van Burchten en Barbaren: ridders, zeerover, Noormannen, voortgangskaarten, muren, metropolen, handelsgoederen (`barbarians` `barbarian-attack` `ship-leap` `pirate` `progress`) |
| [docs/potje.md](docs/potje.md) | begin, beurten, winnen, bouwregels, boten, autosave, spelershoeken, statistieken, de laars, testbord, testconsole (`main` `rules` `autosave` `stats` `titles` `profiles` `group` `winner` `win-fx` `start-fx` `turn-fx` `boot` `test-console`) |
| [docs/kaarten.md](docs/kaarten.md) | grondstofkaarten, vis, visgronden, ontwikkelingskaarten, speciale kaarten, schatten (`cards` `fishgrounds` `devcards` `treasures`) |
| [docs/telefoons.md](docs/telefoons.md) | verbinding, berichten, dobbeltelefoon, host op telefoon en computer, spookstuk (`lobby` `phone-link` `keep-awake` `controller` `host` `host-ghost`) |
| [docs/samen.md](docs/samen.md) | samenwerken: De Draak van Gennep (`draak` `draak-art` `draak-einde` `samen`) |
| [docs/menu.md](docs/menu.md) | menuschermen, menu op de telefoon, instellingen, muziek, updatemenu, logo (`settings` `music` `updates` `fit`) |
| [docs/editor.md](docs/editor.md) | kaarteditor, scenario's, online kaarten (`editor` `scenarios` `online-maps`), uitleg van tegels (`tile-info` `uitleg-demo`) |

**Bijhouden:** nieuwe uitleg komt in het bestand in `docs/`, niet hier. Verandert iets, pas dan de bestaande tekst aan in plaats van er een stuk onder te zetten. In CLAUDE.md alleen wat bij élk onderdeel geldt.

## Vergeet dit niet als je iets toevoegt
Deze dingen gingen eerder mis of raken bestanden waar je niet aan denkt. Uitleg in het genoemde bestand.
- **Bouwregel** erbij of anders: alleen in `js/rules.js`, met een test in `js/rules-test.js`; `tests.html` moet groen zijn vóór de push. Nieuwe gegevens voor een regel in `rulesView()` van main.js én host.js (potje.md).
- **Iets legt het spel even stil:** één regel in `WAITS` in main.js, nergens anders (potje.md).
- **Nieuwe regel, ramp of punten:** denk ook aan samenwerken (`isCoop()`): geen punten, struikrover of rampen (samen.md).
- **Nieuwe spelstand** (tegel, kaart, stuk, monster): in `snapshot()` én `restore()` van autosave.js (potje.md).
- **Nieuwe bijzondere tegel of ramp (tsunami, tornado, supervulkaan, Kraken, koopmansschip, dorpsfeest), of een regel ervan anders:** uitleg in js/tile-info.js én demo in js/uitleg-demo.js (editor.md).
- **Nieuwe punten:** in `pointsOf` én in `pointsList()` van winner.js. Puntendoel altijd via `goalOf(seat)` (potje.md).
- **Nieuw stuk op het bord:** moet verdwijnen bij `body.hide-pieces`; op de host met donkere rand en `turnHalo()` (telefoons.md).
- **Nieuwe hostknop:** een plek in `css/host-phone.css` én `css/host-desk.css` (telefoons.md).
- **Nieuwe knop of regel in een menu:** ook in `css/phone.css` (menu.md).
- **Nieuwe animatie:** canvas op 0×0 in rust, nooit een tweede tekenlus erbij starten, sfeerlagen via `CalmClock.next`, opkomst met `forwards` ook in de regel `body.board-settled` (prestaties.md).
- **Nieuwe variabele in main.js:** `newBoard()` draait al bij het laden, dus wat het gebruikt moet bovenin staan (bord.md).

## Stand van zaken
- Af: basisspel, alle elf stappen van Burchten en Barbaren, eigen tegels en monsters, editor met scenario's, online kaarten, autosave, statistieken. Volgende stappen bepaalt de gebruiker.
- Nog te doen door de gebruiker: proefpotje Samenwerken (docs/samen.md), stresstest op de beamerlaptop (`?stresstest=100` met Burchten en Barbaren in de instellingen), een heel potje met vier spelers, en de acht keuzes onderaan https://claude.ai/artifact/SRQckqdhc1ngdaabAyNeQT (voorstellen staan erbij).

## Einddoel (later)
1. Animaties voor wie er aan de beurt is.
2. Virtuele dobbelstenen die over het geprojecteerde bord rollen.
3. Twee telefoons (links en rechts van de tafel) als dobbelknop.
4. Lobby: knop, bord toont roomcode + QR, telefoons joinen.
5. Eigen tegelafbeeldingen voor de hexagons.
6. Mapgenerator die een gebalanceerd bord legt.
7. Veel sfeer en animaties ("het bord moet leven").
8. Camera-detectie van post-its (dorpen/steden) op hoekpunten van het grid, met kalibratie camera ↔ projectie (homografie).
