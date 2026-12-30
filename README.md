# De kolonisten van Gennep (AR-bordspel met beamer)

Een speelbord van zeshoeken voor projectie met een beamer op tafel. Het spel wordt fysiek gespeeld met vrienden; de app dwingt weinig af, maar ondersteunt en visualiseert (dobbelstenen, opbrengst, bouwwerken, rovers, Noormannen).

## Pagina's
- `index.html`: het bord (laptop aan de beamer, fullscreen). Menu → spelregels → lobby → spel.
- `controller.html`: dobbeltelefoon (links/rechts van de tafel, of één voor iedereen).
- `host.html`: hosttelefoon (bouwen, struikrover/zeerover verzetten, kaarten, instellingen).
- `editor.html`: kaarteditor met kant-en-klare en online scenario's.

Telefoons verbinden met het bord via WebRTC (PeerJS) met roomcode of QR-code; er is geen eigen server.

## Lokaal openen
Dubbelklik op `index.html` (de telefoons hebben internet nodig). Of start een lokale server, bijv. `python -m http.server`.

Sneltoetsen op het bord: **F** = fullscreen, **D** = coördinaten en hoekpunten, **spatie** = dobbelen / beurt eindigen, **R** = struikrover verzetten, **Esc** = annuleren.

## Testen
- **Bouwregels**: dubbelklik op `tests.html`; alles hoort groen te zijn.
- **Testbord** in het menu: geen opbouw, alleen de hosttelefoon, dobbelen met de knop op het bord.
- Stresstest: `index.html?stresstest=100` of `StressTest.run(100)` in de console, daarna `StressTest.report()`.

## Uitbreiding Burchten en Barbaren
Te kiezen bij de spelregels (Uitbreiding). Drie dobbelstenen met gebeurtenissteen, Noormannenspoor en aanval, ridders, zeerover, stadsverbeteringen, stadsmuren, metropolen, handelsgoederen en voortgangskaarten (de spelers spelen met echte kaarten; het bord toont alleen wat het bord verandert).

## Online zetten (GitHub Pages)
Settings → Pages → *Deploy from a branch*, branch `main`, map `/ (root)`. Na elke wijziging aan CSS/JS het `?v=N` in de HTML-pagina's ophogen (GitHub Pages cachet 10 minuten).
