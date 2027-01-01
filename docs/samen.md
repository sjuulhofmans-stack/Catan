# Samenwerken: De Draak van Gennep

Gebruikerswens 2027-01-01: een scenario waarin je samen speelt. Eerst dit ene, na het proefpotje meer. De draak, het vuur en het einde zijn nu **eenvoudig getekend**; de varianten voor de draak staan klaar (zes stuks, nog geen keuze; code in `draken.js` van die pagina): https://claude.ai/artifact/Sf1LvvCX9bdRtMdEk1MAb3

## Regels (keuzes van de gebruiker)
- 3 of 4 spelers, winnen of verliezen samen. Geen punten, geen held.
- Kaart: thuiseiland (18 tegels, elke keer anders), zee, vuureiland (9 tegels, met in het midden het nest). Er liggen 3 boten tussen. De opbouw mag alleen op het thuiseiland (`isleAt` in rules.js).
- **Kamp** = eigen dorp of stad op het vuureiland (tentje in de spelershoek wordt goud, ✓ op de host).
- **Aanvallen**: 1 erts + 1 wol + 1 graan = 1 treffer, zo vaak als je kunt betalen, alleen met een kamp. De ridderkaart is ook een treffer, ook alleen met een kamp. De **laatste** treffer kan pas als iedereen een kamp heeft.
- **Spoor**: elke volle ronde een stap, elke 7 nog een. Aan het eind brandt Gennep: verloren.
- **Een 7**: geen struikrover. Meer dan 7 kaarten is de helft weg (doen de spelers zelf). De draak zet een bebouwde tegel in brand (vanaf de helft van het spoor twee); die slaat één opbrengst over. Er gaat nooit iets kapot. Eerst wordt een speler geloot, dan een van zijn tegels.
- Per beurt samen hoogstens 2 kaarten weggeven, aan of door wie aan de beurt is (spelers houden dit zelf bij).
- Uit: speciale kaarten, puntenkaarten, tsunami, tornado, supervulkaan, Kraken, Burchten en Barbaren. Schatten in zee blijven.

## Balans
Doorgerekend met een simulatie, doel ongeveer de helft gewonnen: **4 levens per speler, spoor 30 bij 3 spelers en 26 bij 4**. Makkelijk = 4 stappen langer, Moeilijk = 3 korter. Aanpassen: bovenin `js/samen.js` (`LIFE_PER_PLAYER`, `TRACK`, `LEVEL`). 5 levens en 25 stappen was te moeilijk (3 spelers wonnen 1 op de 6).

## Code
- `js/draak.js` (`Draak`): de kaart (`map()`, via `Scenarios.build`) en al het tekenwerk. `#draak` (svg boven de struikrover), `#draak-spoor` links, `#draak-levens` rechts, `#draak-einde`. In rust staat alles stil.
- `js/samen.js` (`Samen`): de regels. Laadt na main.js. `isCoop()` = `gameConfig.coop`.
- main.js: `draak` = spelstand (bewaard in autosave), `draakBusy` staat in `WAITS`. `coopMap` gaat vóór `playMap`, zonder de gekozen kaart te vergeten.
- Einde: `winner = { seat: null, coop: "won" | "lost", step }`; winner.js toont dezelfde knoppen zonder Verder spelen. De uitslag komt niet bij de profielen. Na de laatste treffer is er 2,5 s om Terug te kiezen.
- Host: knop **Aanval** (`#btn-attack`, `body.coop`), bericht `attack`; Terug haalt de treffer weg. De stand gaat mee als `draak` in het bericht `state`.

## Testen
Console op het bord: `draak.pos = draak.track - 1` en dan de ronde uitspelen (verliezen), `draak.life = 1` en aanvallen (winnen), `Samen.seven()` (vuur).
