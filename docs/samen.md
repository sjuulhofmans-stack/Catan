# Samenwerken: De Draak van Gennep

Gebruikerswens 2027-01-01: een scenario waarin je samen speelt. Eerst dit ene, na het proefpotje meer. De draken, het vuur en de eindes zijn echt getekend.

## Regels (keuzes van de gebruiker)
- 3 of 4 spelers, winnen of verliezen samen. Geen punten, geen held.
- Kaart: thuiseiland (18 tegels, elke keer anders), zee, vuureiland (9 tegels, met in het midden het nest). Er liggen 3 boten tussen. De opbouw mag alleen op het thuiseiland (`isleAt` in rules.js).
- **Kamp** = eigen dorp of stad op het vuureiland (tentje in de spelershoek wordt goud, ✓ op de host).
- **Aanvallen**: 1 erts + 1 wol + 1 graan = 1 treffer, zo vaak als je kunt betalen, alleen met een kamp. De ridderkaart is ook een treffer, ook alleen met een kamp. De **laatste** treffer kan pas als iedereen een kamp heeft.
- **Spoor**: elke volle ronde een stap, elke 7 nog een. Aan het eind brandt Gennep: verloren.
- **Een 7**: geen struikrover. Meer dan 7 kaarten is de helft weg (doen de spelers zelf). De draak zet een bebouwde tegel in brand (vanaf de helft van het spoor twee); die slaat één opbrengst over. Er gaat nooit iets kapot. Eerst wordt een speler geloot, dan een van zijn tegels.
- Per beurt samen hoogstens 2 kaarten weggeven, aan of door wie aan de beurt is (spelers houden dit zelf bij).
- Uit: speciale kaarten, puntenkaarten, tsunami, tornado, supervulkaan, Kraken, koopmansschip, dorpsfeest, Burchten en Barbaren. Schatten in zee blijven.

## Balans
Doorgerekend met een simulatie, doel ongeveer de helft gewonnen: **4 levens per speler, spoor 30 bij 3 spelers en 26 bij 4**. Makkelijk = 4 stappen langer, Moeilijk = 3 korter. Aanpassen: bovenin `js/samen.js` (`LIFE_PER_PLAYER`, `TRACK`, `LEVEL`). 5 levens en 25 stappen was te moeilijk (3 spelers wonnen 1 op de 6).

## Draken (gebruikerskeuze 2027-01-01)
Uit zes varianten (https://claude.ai/artifact/Sf1LvvCX9bdRtMdEk1MAb3) zijn het **nummer 1 (De Oude Rode, soort `oud`) en nummer 6 (De Driekoppige, soort `drie`)** geworden, **elk potje in een andere kleur**. De andere vier staan alleen op die pagina (`draken.js`).
- **Kiezen** (`Samen.looks(n)`): de soorten om de beurt, en een kleur die de laatste vijf keer niet geweest is (localStorage `hexbord-draken`). Acht kleuren in `DraakArt.COLORS`; een kleur erbij is één regel (`pal(tint, kracht, licht, kam, oog)`).
- **Meer draken in één scenario** (wens van de gebruiker voor later): de stand heeft een lijst `draak.nests = [{ lair, kind, color }]`. Tekenen, vuur en treffers werken al per nest; `looks(n)` geeft n verschillende kleuren. Levens en spoor zijn nog één geheel: dat moet het nieuwe scenario zelf regelen.
- **Gedrag**: tot de helft van het spoor slaapt hij, daarna ligt hij wakker. Bij een 7 draait hij zich naar de tegel en spuwt vuur over het bord. De Driekoppige verliest bij elk derde deel van zijn levens een kop (met Terug groeit die weer aan) en pakt twee tegels tegelijk als ze dezelfde kant op liggen. Verslagen = versteend.
- **Licht**: één canvas per nest (`#draak-nest`), in rust 15 beelden per seconde via `CalmClock`, versteend tekent hij niets meer. Het vuur (`#draakfx`, hoogstens 960 breed) is in rust 0×0 en zet de sfeer even stil (`CalmClock.hold`).

## Eindes (gebruikerskeuze 2027-01-01)
Uit acht varianten (https://claude.ai/artifact/PoXTipWQp42WG2YLUDtsdV) koos de gebruiker er zes: **gewonnen A, B of D** (`vuurwerk`, `goud`, `zonsopgang`), **verloren E, F of G** (`tegels`, `vlucht`, `brand`). **Elke keer een ander, geloot**: nooit hetzelfde als de vorige keer (`Samen.pickEnd`, localStorage `hexbord-draak-einde`). Vier vaandels (C) en Het oog (H) staan alleen op die pagina.
- **De echte draak speelt mee**: bij winst ligt hij al versteend (goud: hij barst, zonsopgang: zijn nest groeit dicht), bij verlies spuwt hij zelf of vliegt hij weg (`b.fade`: leeg nest). De tekst staat er twee keer, voor beide kanten van de tafel.
- **Blijft bewegen** zolang het in beeld is, maar na het hoofddeel (`len`) rustig via `CalmClock`, en dan loopt ook de sfeer weer. Bord bekijken zet het stil.
- **Licht**: geen eigen lus (`Draak.frame` roept `DraakEinde.frame` aan). Het beeld is hoogstens 960 breed (de vlucht 1280); de tekst staat scherp op een eigen canvas en wordt één keer getekend. Gemeten op 1920×1080: 44 tot 60 fps, rust 61. Meet altijd zonder andere testbrowsers ernaast en niet vlak na de start.
- **Meer draken**: elk einde werkt met alle nesten in `draak.nests` (met twee draken getest op fouten, nog niet op uiterlijk). Een einde erbij: een functie in `MAKE` die `{ text, len, style, draw(g, t) }` geeft, en de naam in `ENDS`.

## Code
- `js/draak.js` (`Draak`): de kaart (`map()`, via `Scenarios.build`), de draken op het bord, het vuur (`breathe`), treffers (`strike`), `#draak-spoor` links, `#draak-levens` rechts.
- `js/draak-einde.js` (`DraakEinde`): de zes eindes in `#draak-einde`.
- `js/draak-art.js` (`DraakArt`): alleen het tekenen van een draak, zonder spelkennis.
- `js/samen.js` (`Samen`): de regels. Laadt na main.js. `isCoop()` = `gameConfig.coop`.
- main.js: `draak` = spelstand (bewaard in autosave), `draakBusy` staat in `WAITS`. `coopMap` gaat vóór `playMap`, zonder de gekozen kaart te vergeten.
- Einde: `winner = { seat: null, coop: "won" | "lost", step }`; winner.js toont dezelfde knoppen zonder Verder spelen. De uitslag komt niet bij de profielen. Na de laatste treffer is er 2,5 s om Terug te kiezen.
- Host: knop **Aanval** (`#btn-attack`, `body.coop`), bericht `attack`; Terug haalt de treffer weg. De stand gaat mee als `draak` in het bericht `state`.

## Testen
Console op het bord: `draak.pos = draak.track - 1` en dan de ronde uitspelen (verliezen), `draak.life = 1` en aanvallen (winnen), `Samen.seven()` (vuur). In de testconsole: `draak` (vuur, alleen beeld) en `draak oud paars` of `draak drie ijs` (soort en kleur wisselen), `drakeneinde` of `drakeneinde goud` (een einde, nog eens = weg).
