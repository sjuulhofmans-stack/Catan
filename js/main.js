// Opstart van de bordpagina: menu -> instellingen -> lobby -> spel.
const $ = (id) => document.getElementById(id);

// ---------- Kaart: standaardbord of een kaart uit de kaarteditor ----------
// De editor zet bij "Spelen" de kaart in localStorage (PLAY_MAP_KEY) en opent index.html#spelen.
const PLAY_MAP_KEY = "hexbord-play-map";
let playMap = null;
let coopMap = null; // samenwerken: de kaart van het scenario (js/draak.js); gaat vóór playMap, zonder de gekozen kaart te vergeten
const chosenMap = () => coopMap ?? playMap;
let boardMap = null; // de kaart waarmee het huidige bord gelegd is (voor het bewaren, js/autosave.js)
try {
  const m = JSON.parse(localStorage.getItem(PLAY_MAP_KEY));
  if (m && Array.isArray(m.tiles) && m.tiles.some((t) => Board.LAND.has(t.terrain))) playMap = m;
} catch { /* geen kaart */ }

function useStandardBoard() {
  playMap = null;
  try { localStorage.removeItem(PLAY_MAP_KEY); } catch { /* opslag geblokkeerd */ }
  renderMapChoice();
}

function renderMapChoice() {
  $("map-name").textContent = coopMap ? coopMap.name : playMap ? playMap.name || "Eigen kaart" : "Standaardbord";
  $("map-name").title = coopMap ? "Het thuiseiland wordt elke keer anders gelegd" : playMap ? "Eigen kaart uit de editor" : "Standaardbord, elke keer willekeurig gelegd";
  $("btn-map-standard").hidden = !playMap || Boolean(coopMap);
  $("btn-map-edit").hidden = Boolean(coopMap);
  renderMapThumb();
  $("btn-map-edit").textContent = playMap ? "Editor" : "Kiezen";
}

// De gekozen kaart in het klein, in de instellingen: groot tussen de spelers (#map-board) en op de telefoon ook naast het label
// (#map-thumb). Eigen kaart = echte tegels + havens, standaardbord = alleen de vorm (3-4-5-4-3), want dat wordt elke keer willekeurig gelegd
const THUMB_COLORS = {
  hout: "#2f6b3a", wol: "#8fc25a", graan: "#e2b93b", steen: "#c4622d", erts: "#7d7f8c",
  goud: "#f2c94c", woestijn: "#d9c08c", meer: "#4aa3c9", vulkaan: "#6b2a22", roulette: "#c98a3c", honing: "#f0a81e", dwaalbos: "#8a5a22", reus: "#b75a2f", burcht: "#4a4f58", mist: "#dfe6ea",
};
const THUMB_SEA = "#1f5577"; // donkerder dan een meer, zodat zee en meer niet door elkaar lopen
function renderMapThumb() {
  const svg = $("map-board"), thumb = $("map-thumb");
  const NS = "http://www.w3.org/2000/svg";
  const add = (name, attrs) => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
  };
  svg.replaceChildren();
  thumb.replaceChildren();
  const playMap = chosenMap();
  const isSea = (t) => t.terrain === "zee" || t.terrain === "kust";
  const tiles = playMap
    ? playMap.tiles.filter((t) => !isSea(t))
    : Hex.generateHexagon(2).map((h) => ({ ...h, terrain: null }));
  if (!tiles.length) return;
  // Zeevakken donkerblauw eronder (standaardbord: een ring zee eromheen), zodat de vorm van de kaart leesbaar is
  const sea = playMap
    ? playMap.tiles.filter(isSea)
    : Hex.generateHexagon(3).filter((h) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(-h.q - h.r)) === 3);
  for (const t of sea) {
    add("polygon", { points: Hex.corners(Hex.toPixel(t, 1), 0.94).map((c) => `${c.x},${c.y}`).join(" "), fill: THUMB_SEA });
  }
  const pts = tiles.map((t) => Hex.toPixel(t, 1));
  tiles.forEach((t, i) => add("polygon", {
    points: Hex.corners(pts[i], 0.94).map((c) => `${c.x},${c.y}`).join(" "),
    fill: t.terrain ? THUMB_COLORS[t.terrain] ?? "#c9a36a" : (i % 2 ? "#b88a4a" : "#c9a36a"),
  }));
  for (const h of playMap?.harbors ?? []) {
    const d = Board.DIRS[h.dir];
    if (!d) continue;
    const a = Hex.toPixel(h, 1), b = Hex.toPixel({ q: h.q + d[0], r: h.r + d[1] }, 1);
    add("circle", { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, r: 0.28, fill: "#f3e6c4", stroke: "#5a3d1f", "stroke-width": 0.1 });
  }
  const all = [...pts, ...sea.map((t) => Hex.toPixel(t, 1))];
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const x0 = Math.min(...xs) - 1.1, y0 = Math.min(...ys) - 1.2; // ruimte voor een havenstip op de buitenrand
  svg.setAttribute("viewBox", `${x0} ${y0} ${Math.max(...xs) - x0 + 1.1} ${Math.max(...ys) - y0 + 1.2}`);
  thumb.setAttribute("viewBox", svg.getAttribute("viewBox"));
  thumb.append(...[...svg.children].map((n) => n.cloneNode()));
}

// ---------- Bord (wordt meteen getekend, maar blijft verborgen tot de start) ----------
// Eén modelobject dat bij een andere kaart van inhoud wisselt (bootjes houden er een verwijzing naar).
const model = {};

// ---------- Bouwen (hosttelefoon, host.html) ----------
// Spelers zetten fysiek een dorp, stad of straat neer; de host tikt op zijn telefoon aan waar.
// Het bord houdt bij wat waar staat (hoekpunt-id of rand-id -> { kind, seat }), telt de punten
// (dorp 1, stad 2) en laat op de projectie kort een lichtpuls zien. Het bord dwingt geen regels af.
const BUILD_POINTS = { dorp: 1, stad: 2, straat: 0, boot: 0 };
// Bouwregels, voorraad en namen staan in js/rules.js (ook voor de host)
const { EDGE_KINDS, NAMES: BUILD_NAMES, MAX: BUILD_MAX, WALL_MAX, KNIGHT_PER_LEVEL, KNIGHT_NAMES } = Rules;
let shipMoveTurn = -1; // turnSerial van de beurt waarin al een boot verzet is (max. 1 per beurt)
let lastRoll = null;   // laatste worp: { red, yellow, sum, event ("schip"|"blauw"|"groen"|"geel"|null), turn }
let gameConfig = null; // spelconfig uit de instellingen (applyConfig)
// Uitbreiding Burchten en Barbaren (instelling in stap 1): opbouw met een stad, geen ontwikkelingskaarten
const isBB = () => gameConfig?.expansion === "bb";
const isCoop = () => Boolean(gameConfig?.coop); // samenwerken: De Draak van Gennep (js/samen.js)
const superOn = () => Boolean(gameConfig?.supervulkaan); // spelregel Supervulkaan (sectie "Supervulkaan")
const krakenOn = () => gameConfig?.kraken !== false; // spelregel Kraken (een bewaard potje van voor deze keuze houdt hem)
let sleepTurn = -1;    // turnSerial van de beurt met een 7 terwijl de rovers nog slapen (Burchten en Barbaren): de host zegt waarom er niets gebeurt
let pirateTurn = -1;   // turnSerial van de beurt waarin de zeerover verzet is: host toont van wie gestolen mag worden
// Ridders (Burchten en Barbaren, sectie "Ridders"): hoekpunt-id -> { seat, l (1-3), a (actief), turn, act, prom }
const knights = new Map();
// Stadsverbeteringen (Burchten en Barbaren): stoel -> [handel, politiek, wetenschap], niveau 0-5; op de plank
// in de spelershoek als drie sporen van 5 vakjes. Wordt gevuld in de stap stadsverbeteringen.
const improvements = new Map();
// Metropolen (Burchten en Barbaren): per spoor [handel, politiek, wetenschap] het hoekpunt van de stad waar
// hij op staat (of null). Wie het eerst niveau 4 haalt krijgt hem; niveau 5 pakt hem af van een houder op 4.
const metros = [null, null, null];
let metroPending = null;      // { seat, t, options } de host kiest op welke stad de metropool komt
// Stadsmuren: veld `wall` (turnSerial van het bouwen) op het stadsrecord in `builds`, max. WALL_MAX per speler
const TRACK_LABELS = ["Handel", "Politiek", "Wetenschap"];
const TRACK_COLORS = ["#e0a91b", "#2d63c8", "#2f8f46"]; // edelstenen in de kroon van de metropool
const wallFall = new Set();   // steden waarvan de muur net door de Noormannen is neergehaald (renderPieces: instorten)
// Voortgangskaarten (Burchten en Barbaren, sectie "Voortgangskaarten"; staan hier: pointsOf/sendBuilds draaien al bij het laden)
const goldUsed = new Set();   // gouden dobbelsteen: stoelen die hem dit potje al gebruikt hebben
let goldAsk = null;           // de telefoon vraagt of hij ingezet wordt: { red, yellow, until, resolve } (sectie "Gouden dobbelsteen")
let merchant = null;          // koopman: { tile, seat } (1 punt voor wie hem heeft)
let alchemist = null;         // Goudmaker: { red, yellow, turn } de volgende worp in die beurt
let progDraw = null;          // wie na de laatste poort mag trekken: { turn, color, seats }
const progUsed = new Set();   // gespeelde puntenkaarten (Drukpers, Handvest: elk één keer)
let knightPending = null; // weggeduwde ridder die nog een nieuwe plek moet krijgen: { seat, k, from, options }
let treasureRoads = 0; // schat "2 straten": zoveel straten moet de speler aan de beurt nog bouwen (js/treasures.js)
const builds = new Map();
let buildHistory = []; // [{ id, prev }] voor "ongedaan maken"
let withPhones = true; // false = testbord (staat hier: devUsed/sendDev gebruiken hem al bij het laden)
let devTurn = -1;      // turnSerial van de beurt waarin al een ontwikkelingskaart gespeeld is (max. 1 per beurt, niet op het testbord)
const defenders = new Map(); // seat -> aantal keer "Beschermer van Gennep" (Noormannenaanval; staat hier: pointsOf draait al bij het laden)
let attackBusy = false;      // Noormannenaanval loopt: niet bouwen, geen beurt eindigen
let plunderPending = null;   // { seat, options: [stad-id], resolve } de host kiest welke stad een dorp wordt
let volcanoBusy = false;     // vulkaan barst uit (sectie "Vulkaan"): niet bouwen, geen beurt eindigen
let volcanoNow = null;       // { tile, n } welke vulkaan en welke hoek (voor de host)
let fortBusy = "";           // Piratenburcht: "herstel" = kapotte tegel wordt heel, "kanon" = kanon komt omhoog, "vuur" = het schiet
let fortSkip = null;         // tegel die bij deze worp niets geeft omdat hij kapot was
let flood = null;            // tsunami (sectie "Tsunami"): { next, step: ""|"voor"|"nat", tiles, left, silt, last }
let floodBusy = false;       // de golf komt: niet dobbelen
let storm = null;            // tornado (sectie "Tornado"): { next, step: ""|"voor", near, end, homes, last }
let stormBusy = false;       // de tornado komt: niet dobbelen
let trader = null;           // koopmansschip (sectie "Koopmansschip"): { next, step: ""|"voor"|"ligt", h: haven-id, left, used: [stoel], last, at: ligplaats }
let traderBusy = false;      // er wordt geruild met het schip
let feast = {};              // dorpsfeest (sectie "Dorpsfeest"): stoel -> worpen achter elkaar zonder kaart
let feastBusy = false;       // het feest begint zo of is bezig: niet bouwen, geen beurt eindigen
let fury = null;             // supervulkaan (sectie "Supervulkaan"): { n, last, marks, skip }
let draak = null;            // samenwerken (js/samen.js): { lair, isle, pos, track, life, max, fires, skip, nests }, null = gewoon spel
let draakBusy = false;       // de draak spuwt vuur, of is net bij Gennep aangekomen: niets doen
let wanderBusy = false;      // het Dwaalbos gaat zo op pad of loopt (sectie "Dwaalbos"): niet bouwen, geen beurt eindigen
let rouletteBusy = false;    // de roulettetegel gaat zo draaien of draait (sectie "Roulettetegel"): niet bouwen, geen beurt eindigen
let honey = null;            // Honingboom (sectie "Honingboom"): { n: { tegel-id: potten }, c: { tegel-id: beurten sinds zijn getal viel of de laatste pot } }
let honeyBusy = false;       // de honingknal komt zo of is bezig: niet bouwen, geen beurt eindigen
let giantBusy = false;       // derde 7: de Slapende Reus wordt zo wakker of is wakker (sectie "Slapende Reus"): niet bouwen, geen beurt eindigen
let rollBusy = false;        // van de worp tot en met de kaarten (of de keuze na een 7): dan wordt er niet bewaard (js/autosave.js)
let shipBusy = false;        // schip gegooid: het vaart van de steen naar het spoor en doet daar zijn stap (js/ship-leap.js)
let turnNo = 0;              // hoeveelste beurt van het gewone spel (0 = nog in de opbouw)
let hostSeen = false;        // er is in dit potje een hosttelefoon (geweest): dan wacht het spel op hem, ook als hij even wegvalt
let moveHint = null;         // aanwijzing bij het verzetten van struikrover, zeerover of Kraken: { title, phone, board: [regels] } (setMoveHint)
let krakenBusy = false;      // de Kraken wordt zo verzet, zwemt of valt aan (sectie "Kraken"): niet bouwen, geen beurt eindigen
let krakenPick = null;       // { step: "vak", keys, prey } kies een zeevak, of { step: "boot", options, resolve } kies welke boot
let stealPending = null;     // struikrover of zeerover verzet: { turn, thief, options: [stoel] } de host zegt van wie er gestolen is (js/stats.js)
let stealAsks = [];          // laatste vragen zonder antwoord { id, thief, options }: een antwoord dat pas na de beurt aankomt telt zo ook nog
let laars = null;            // stoel van wie de laars heeft (sectie "De laars"): die heeft 1 punt meer nodig om te winnen
let winner = null;           // { seat, turn, points, step: "anim" | "kroon" | "bord" | "klaar" } (js/winner.js)
const winBusy = () => Boolean(winner) && winner.step !== "klaar"; // winnaar in beeld: het spel ligt stil tot "Verder spelen"

// ---------- Waarom wacht het spel? ----------
// De enige plek waar staat wat het spel ophoudt. Bord, telefoons, host en autosave vragen het aan busyReason(wat):
//   build = bouwen via de host, roll = dobbelen, end = beurt eindigen, save = bewaren (js/autosave.js),
//   calm = rustig moment voor sfeer en de winnaar (boardCalm)
// Nieuw onderdeel dat het spel even stillegt? Zet het hier in de lijst; de knoppen gaan dan vanzelf uit en weer aan
// (watchBusy stuurt elke verandering door). Bovenaan gaat voor. text = kleine regel op de knop; host = melding op de host
// als die anders is dan "Even wachten: <text>".
const WAITS = [
  { stops: "build roll end save calm", on: () => winBusy(), text: "er is een winnaar" },
  { stops: "roll end", on: () => metroWait(), text: "host plaatst eerst de metropool" },
  { stops: "roll end", on: () => knightPending && Lobby.getSlots().host, text: "host zet eerst de ridder neer" }, // zonder host kiest het bord zelf (resolveKnightPending)
  { stops: "end", on: () => phase === "setup" && hostSeen && !Lobby.getSlots().host && !setupStatus()?.ready, text: "wacht op de hosttelefoon" },
  { stops: "build roll end save calm", on: () => attackBusy || (Barbarians.busy && Barbarians.pos >= 7), text: "de Noormannen vallen aan" },
  { stops: "build roll end save calm", on: () => goldAsk, text: "de gouden dobbelsteen?" },
  { stops: "end save calm", on: () => shipBusy, text: "de Noormannen komen dichterbij" },
  { stops: "build roll end save calm", on: () => floodBusy, text: "de tsunami komt" },
  { stops: "build roll end save calm", on: () => stormBusy, text: "de tornado komt" },
  { stops: "build roll end save calm", on: () => traderBusy, text: "er wordt geruild met het schip" },
  { stops: "build roll end save calm", on: () => volcanoBusy, text: "de vulkaan barst uit" },
  { stops: "build roll end save calm", on: () => draakBusy, text: "de draak spuwt vuur" },
  { stops: "build roll end save calm", on: () => wanderBusy, text: "het Dwaalbos gaat op pad" },
  { stops: "build roll end save calm", on: () => rouletteBusy, text: "het rad draait" },
  { stops: "build roll end save calm", on: () => honeyBusy, text: "de Honingboom knapt" },
  { stops: "build roll end save calm", on: () => giantBusy, text: "de reus is wakker" },
  { stops: "build roll end save calm", on: () => fortBusy === "herstel", text: "de tegel wordt weer heel" },
  { stops: "build roll end save calm", on: () => fortBusy, text: "het kanon van de Piratenburcht" },
  { stops: "build roll end save calm", on: () => feastBusy, text: "het is feest" },
  { stops: "build roll end save calm", on: () => krakenBusy, text: "de Kraken is in de buurt" }, // na de rest: hij wacht op alles hierboven
  { stops: "build save calm", on: () => krakenPick, text: "eerst de Kraken verzetten", host: "Eerst de Kraken verzetten" }, // beurt eindigen mag: dan blijft hij liggen
  { stops: "roll end save calm", on: () => DevCards.busy, text: "er wordt een kaart gespeeld" },
  { stops: "build roll end save calm", on: () => Treasures.busy, text: "er duikt een schat op" },
  { stops: "roll save calm", on: () => Rover.choosing || Pirate.choosing, text: "eerst de rover verzetten" },
  { stops: "end", on: () => hostSeen && (Rover.choosing || Pirate.choosing), text: "eerst de rover verzetten" }, // zonder host mag het: dan blijft hij staan (Esc op het bord ook)
  { stops: "end", on: () => treasureRoads > 0 && Lobby.getSlots().host, text: () => `host bouwt eerst ${treasureRoads === 1 ? "1 straat" : `${treasureRoads} straten`}` },
  { stops: "build end save calm", on: () => rollBusy, text: "de worp is nog bezig" }, // anders loopt iedereen de opbrengst mis, of bouwt iemand snel nog aan het gegooide getal
  { stops: "save calm", on: () => Rover.busy || Pirate.moving || Barbarians.busy || Burcht.busy || Boot.busy, text: "er beweegt nog iets" },
].map((w) => ({ ...w, stops: new Set(w.stops.split(" ")) }));

// -> { text, host } of null (niets houdt het op)
function busyReason(what) {
  const w = WAITS.find((x) => x.stops.has(what) && x.on());
  if (!w) return null;
  const text = typeof w.text === "function" ? w.text() : w.text;
  return { text, host: w.host ?? `Even wachten: ${text}` };
}

// Voor het state-bericht: waarom de knop (dobbelen of beurt eindigen) en het bouwen nu wachten
function waitState() {
  // Host weggevallen terwijl hij een stad moest kiezen (plundering): de knop moet het doen, endTurn() kiest dan de eerste
  const stuck = plunderPending && !Lobby.getSlots().host;
  const button = stuck ? null : phase === "roll" ? busyReason("roll") : phase === "rolled" || phase === "setup" ? busyReason("end") : null;
  return { button: button?.text ?? null, build: busyReason("build")?.text ?? null };
}
// Niet elk onderdeel meldt zelf dat het begint of klaar is (kaart, schat, schip bij de poort). Zonder dit bleef een
// knop grijs, of leek hij te werken terwijl het bord de tik weigerde.
let waitSent = "";
function watchBusy() {
  if (gameStarted && JSON.stringify(waitState()) !== waitSent) broadcastState();
}
setInterval(watchBusy, 250);

// ---------- Vangnet: een animatie mag het spel nooit laten hangen ----------
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Straks doen, maar alleen als dit potje dan nog loopt (anders komt het bord bijv. over het hoofdmenu heen)
function later(fn, ms) {
  const game = gameSerial;
  return setTimeout(() => { if (gameStarted && gameSerial === game) fn(); }, ms);
}

// Wacht op de animatie die start() begint (Promise). Komt hij niet klaar (fout bij het tekenen, plaatje dat niet laadt), dan
// maakt skip() hem na `ms` in een keer af en gaat het spel door. Geeft terug wat de animatie gaf, of true als hij is overgeslagen.
async function within(ms, start, skip) {
  let timer;
  const late = new Promise((res) => {
    timer = setTimeout(() => {
      console.warn(`Animatie na ${ms} ms nog niet klaar: het spel gaat door`);
      try { skip?.(); } finally { res(true); }
    }, ms);
  });
  try {
    return await Promise.race([start(), late]);
  } catch (err) {
    console.warn("Animatie mislukt: het spel gaat door", err);
    skip?.();
    return true;
  } finally { clearTimeout(timer); }
}

// Onderdeel van een beurt (worp, vulkaan, Dwaalbos, Kraken, ...): gaat er iets mis, dan zet off() zijn vlag uit en gaat het spel door
async function safely(part, off) {
  const game = gameSerial;
  try { return await part(); } catch (err) {
    console.warn("Onderdeel mislukt: het spel gaat door", err);
    if (gameSerial === game) { off(); broadcastState(); }
    return true;
  }
}

let turnSerial = 0;    // telt elke beurtwissel; ongedaan maken en weghalen alleen binnen de huidige beurt (staat hier: sendBuilds gebruikt hem al bij het laden)
// Hostinstelling "stukken tonen" (zie sendHostSettings; staat hier: sendBoardToHost draait al bij het laden)
const SHOW_PIECES_KEY = "hexbord-stukken-tonen";
let showPieces = true;
try { showPieces = localStorage.getItem(SHOW_PIECES_KEY) !== "0"; } catch { /* opslag geblokkeerd */ }
document.body.classList.toggle("hide-pieces", !showPieces);

function resetBuilds() {
  builds.clear();
  knights.clear();
  improvements.clear();
  metros.fill(null); metroPending = null; wallFall.clear();
  merchant = null; alchemist = null; progDraw = null; progUsed.clear();
  knightPending = null;
  buildHistory = [];
  // Stukkenlaag leeg en op dezelfde viewBox als het bord (newBoard roept dit na Board.render aan)
  $("pieces").replaceChildren();
  const vb = $("board").getAttribute("viewBox");
  if (vb) $("pieces").setAttribute("viewBox", vb);
  updatePoints();
}

function pointsOf(seat) {
  let n = 0;
  for (const b of builds.values()) if (b.seat === seat) n += BUILD_POINTS[b.kind];
  // + gespeelde overwinningspuntkaarten + Beschermer van Gennep (Noormannen afgeslagen, 1 punt per kaart)
  // + koopman (1 punt zolang hij van deze speler is) + metropolen (2 punten per stuk, bovenop de stad)
  const metro = metros.filter((id) => id && builds.get(id)?.seat === seat).length;
  return n + DevCards.vpOf(seat) + (defenders.get(seat) ?? 0) + (merchant?.seat === seat ? 1 : 0) + 2 * metro;
}

function buildList() {
  return [...builds].map(([id, b]) => ({ id, ...b }));
}

// Zichtbaar stuk voor de host: het bord plus de zee waar boten kunnen liggen
function hostViewBox() {
  const pts = [...model.vertices, ...(model.seaVertices ?? [])];
  if (!pts.length) return $("board").getAttribute("viewBox");
  const p = 0.35 * model.size;
  const xs = pts.map((v) => v.x), ys = pts.map((v) => v.y);
  const x0 = Math.min(...xs) - p, y0 = Math.min(...ys) - p;
  return `${x0} ${y0} ${Math.max(...xs) + p - x0} ${Math.max(...ys) + p - y0}`;
}

// Bord voor de hosttelefoon: alleen wat nodig is om het plat te tekenen en aan te tikken
function sendBoardToHost() {
  const cfg = window.gameConfig;
  Lobby.send("host", {
    type: "board",
    size: model.size,
    viewBox: $("board").getAttribute("viewBox"),
    tiles: model.tiles.map((t) => ({ id: t.id, x: t.center.x, y: t.center.y, terrain: t.terrain, variant: t.variant, number: t.number ?? null, land: Board.LAND.has(t.terrain) && t.terrain !== "burcht",
      ...(t.terrain === "vulkaan" ? { vstart: t.vstart } : {}) })), // vulkaan: hoek met de 1 (dan met de klok mee)
    // Host ziet ook de zee eromheen (boten): viewBox om alle hoekpunten, ook die in zee
    hostViewBox: hostViewBox(),
    isle: boardMap?.draak?.isle ?? [], // samenwerken: tegels van het vuureiland
    vertices: [...model.vertices.map((v) => ({ id: v.id, x: v.x, y: v.y, t: v.tileIds, // t: ridder naast de struikrover?
      ...(v.tileIds.every((id) => model.tiles.find((t) => t.id === id)?.terrain === Board.MIST) ? { sea: true } : {}) })), ...(model.seaVertices ?? []).map((v) => ({ id: v.id, x: v.x, y: v.y, sea: true }))],
    edges: [
      // Mist telt als zee: rand tussen land en mist = kust, rand zonder land = zee
      ...model.edges.map((e) => {
        const n = e.tileIds.filter((id) => model.tiles.find((t) => t.id === id)?.terrain !== Board.MIST).length;
        return { id: e.id, a: e.a, b: e.b, ...(n === 0 ? { sea: true } : n === 1 ? { coast: true } : {}) };
      }),
      ...(model.seaEdges ?? []).map((e) => ({ id: e.id, a: e.a, b: e.b, sea: true })),
    ],
    players: cfg ? cfg.players.map((p) => ({ seat: p.seat, name: p.name, color: p.color })) : [],
    host: cfg?.host ?? null,
    expansion: cfg?.expansion ?? "basis", // "bb": ridderknoppen op de host
    fishgrounds: (model.fishgrounds ?? []).map((f) => ({ id: f.id, number: f.number, band: f.band, r: f.r, token: f.token })),
    seaGrid: Board.seaGridPath(model), // subtiel randje om de zeevakken (SVG-pad)
    seaHexes: (model.seaHexes ?? []).map((h) => ({ k: `${h.q},${h.r}`, x: h.center.x, y: h.center.y })), // zeerover: waar hij kan liggen
  });
  sendBuilds();
  sendDev();
  sendHostSettings();
}

// ---------- Instellingen vanaf de hosttelefoon (het bord onthoudt ze) ----------
// Stukken tonen: uit = dorpen/steden/straten/boten niet op de projectie (er staan echte stukken op tafel).
// Alleen verborgen via CSS (body.hide-pieces): bouwen, punten, kaarten en speciale kaarten lopen gewoon door.
function sendHostSettings() {
  Lobby.send("host", { type: "settings", showPieces });
}

function applyHostSettings(msg) {
  if (typeof msg.showPieces === "boolean") {
    showPieces = msg.showPieces;
    try { localStorage.setItem(SHOW_PIECES_KEY, showPieces ? "1" : "0"); } catch { /* opslag geblokkeerd */ }
    document.body.classList.toggle("hide-pieces", !showPieces);
  }
  sendHostSettings();
}

// Getal van een tegel aanpassen (host, instellingen): vanaf de lobby tot het eind, niet tijdens een worp of animatie.
// Regels (6 en 8 nooit naast elkaar): Rules.number. Bewaren gaat vanzelf: de autosave bewaart het getal van elke tegel.
let hostTuning = false;  // de host is getallen aan het aanpassen: de lobby start dan niet vanzelf
let swapUntil = 0;       // Uitvinder: zolang de twee fiches vliegen liggen ze nog niet op hun nieuwe tegel
function changeNumber(msg) {
  const wait = !gameStarted ? null : phase === "busy" || performance.now() < swapUntil ? "Even wachten: er beweegt nog iets" : busyReason("build")?.host;
  const err = wait ?? Rules.number(rulesView(), { id: msg.id, n: Number(msg.n) });
  if (err) { rejectHost(err); return; }
  const t = model.tiles.find((o) => o.id === msg.id);
  if (t.number === Number(msg.n)) return;
  t.number = Number(msg.n);
  Board.refreshTile($("board"), $("tokens"), t);
  Glow.setModel(model);
  sendBoardToHost();
}

// Ontwikkelingskaarten voor de host: welke doen mee en hoeveel zijn er nog
function sendDev() {
  Lobby.send("host", { type: "dev", cards: DevCards.info(), busy: DevCards.busy, used: devUsed() });
}

// De host speelt een ontwikkelingskaart voor de speler aan de beurt (ook vóór het dobbelen).
// Ridder: als de kaart naast het spelersvak ligt, wordt de struikrover verzet (host kiest de tegel).
// Max. één kaart per beurt (ook een ridder vóór het dobbelen telt); op het testbord onbeperkt om te testen.
function devUsed() {
  return withPhones && devTurn === turnSerial;
}

function playDevCard(id) {
  const cur = currentPlayer();
  if (phase !== "roll" && phase !== "rolled") { rejectHost("Ontwikkelingskaarten pas na de opbouw"); return; }
  if (devUsed()) { rejectHost("Er is deze beurt al een ontwikkelingskaart gespeeld"); return; }
  if (Rover.choosing) { rejectHost("Eerst de struikrover verzetten"); return; }
  const noHit = isCoop() && id === "ridder" ? Samen.mayHit(cur.seat) : null; // samenwerken: een ridder is een treffer
  if (noHit) { rejectHost(noHit); return; }
  const err = DevCards.play(cur, id, {
    onLanded: (d) => {
      updatePoints();
      sendBuilds(); // punten op de host
      sendDev();
      broadcastState();
      if (d.vp) showToast(`${cur.name}: +1 overwinningspunt (${d.name})`);
      checkSpecials(); // derde ridder: Grootste riddermacht
      if (id === "ridder" && isCoop()) Samen.hit(cur);
      else if (id === "ridder") {
        // Eerst een eventuele speciale kaart afspelen, dan pas de struikrover
        DevCards.whenIdle(() => {
          if (!gameStarted || curSeat() !== cur.seat) return;
          showToast(`${cur.name} speelt een ridder: verzet de struikrover`);
          moveRover();
        });
      }
    },
  });
  if (err) { rejectHost(err); return; }
  devTurn = turnSerial;
  sendDev();
  broadcastState();
}

function canUndo() {
  return buildHistory.length > 0 && buildHistory[buildHistory.length - 1].turn === turnSerial;
}

function sendBuilds() {
  const points = Object.fromEntries((window.gameConfig?.players ?? []).map((p) => [p.seat, pointsOf(p.seat)]));
  Lobby.send("host", { type: "builds", builds: buildList(), points, canUndo: canUndo(), turn: turnSerial, max: BUILD_MAX, shipMoved: shipMoveTurn === turnSerial, treasures: Treasures.found(),
    hiddenTreasures: Treasures.list.filter((t) => !t.found).map((t) => ({ id: t.id, x: t.x, y: t.y })),
    knights: [...knights].map(([id, k]) => ({ id, ...k })), knightPerLevel: KNIGHT_PER_LEVEL,
    knightPending: knightPending && { seat: knightPending.seat, options: knightPending.options, k: knightPending.k },
    // Burchten en Barbaren: niveaus van de stadsverbeteringen, koopman, gespeelde puntenkaarten
    boot: hasFish() ? { seat: laars } : null, // de laars; null = geen vis op deze kaart
    improvements: Object.fromEntries(improvements), merchant, progUsed: [...progUsed],
    // Stadsmuren (veld wall op de stad) en metropolen
    wallMax: WALL_MAX, metros: [...metros], metroPending: metroPending && { seat: metroPending.seat, t: metroPending.t, options: metroPending.options } });
}

// roads = gratis straten van een schat van vóór deze actie: "Terug" zet dat getal terug
function setBuild(id, value, roads = treasureRoads) {
  buildHistory.push({ id, prev: builds.get(id) ?? null, turn: turnSerial, roads });
  if (buildHistory.length > 200) buildHistory.shift();
  if (value) builds.set(id, value); else builds.delete(id);
}

// ---------- De laars ----------
// Tussen de echte viskaartjes zit één oude laars. Wie hem trekt meldt dat bij de host (het bord ziet de kaartjes niet).
// Wie hem heeft, wint pas met 1 punt boven het puntendoel. Hij mag hem in zijn eigen beurt doorgeven aan iemand met
// evenveel of meer punten. Animatie en laarsje bij de spelershoek: js/boot.js.
const hasFish = () => Boolean(model.fishgrounds?.length) || model.tiles.some((t) => t.terrain === "meer");
const goalOf = (seat) => gameConfig.targetPoints + (laars === seat ? 1 : 0);

// Host-bericht boot: { to } getrokken of doorgegeven, { back: true } vergissing: terug in de stapel
function handleBoot(msg) {
  if (phase !== "roll" && phase !== "rolled") { rejectHost("De laars doet pas mee na de opbouw"); return; }
  if (!hasFish()) { rejectHost("Op deze kaart is geen vis, dus ook geen laars"); return; }
  if (msg.back) {
    laars = null;
    Boot.stop();
  } else {
    const to = playerBySeat(msg.to), from = laars;
    if (!to || to.seat === from) return;
    if (from) {
      if (from !== currentPlayer()?.seat) { rejectHost(`${playerBySeat(from)?.name} mag de laars alleen in de eigen beurt doorgeven`); return; }
      if (pointsOf(to.seat) < pointsOf(from)) { rejectHost(`${to.name} heeft minder punten: de laars mag alleen naar iemand met evenveel of meer`); return; }
    }
    laars = to.seat;
    Boot.give(from ?? fishSpot(), to.seat);
  }
  updatePoints();
  sendBuilds();
}

// Schermpunt van een willekeurige visgrond (of een meer): daar komt de laars uit het water
function fishSpot() {
  const spots = [...(model.fishgrounds ?? []).map((f) => f.P[1]), ...model.tiles.filter((t) => t.terrain === "meer").map((t) => t.center)].filter(Boolean);
  const p = spots[Math.floor(Math.random() * spots.length)], m = $("board").getScreenCTM();
  return p && m ? { x: p.x * m.a + m.e, y: p.y * m.d + m.f } : null;
}

// Melding op de hosttelefoon als iets niet mag
function rejectHost(text) {
  Lobby.send("host", { type: "reject", text });
}

// Opbouw: stukken die deze beurt gezet zijn
function setupPieces(kind) {
  return [...builds].filter(([, b]) => b.setupTurn === setupPos && b.kind === kind).map(([id]) => id);
}
// Opbouw: straten én boten van deze beurt (een dorp aan zee mag met een boot beginnen i.p.v. een straat)
const setupWays = () => [...setupPieces("straat"), ...setupPieces("boot")];
// Alle randen (land + open zee) en hoekpunten (land + zee), voor boten
const allEdges = () => [...model.edges, ...(model.seaEdges ?? [])];
const edgeById = (id) => model.edges.find((e) => e.id === id) ?? model.seaEdges?.find((e) => e.id === id);
const vertexById = (id) => model.vertices.find((v) => v.id === id) ?? model.seaVertices?.find((v) => v.id === id);
// Mist telt als zee tot hij ontdekt is: geen land om op te bouwen, wel water voor boten
const isMistTile = (id) => model.tiles.find((t) => t.id === id)?.terrain === Board.MIST;
const landCount = (ids) => ids.filter((id) => !isMistTile(id)).length;
// Waar mag wat: straat op een rand met land (ook de kust), boot op de kust of in open zee
const isSeaEdge = (e) => Boolean(e.sea) || landCount(e.tileIds) < 2;
const isLandEdge = (e) => !e.sea && landCount(e.tileIds) > 0;
// Misttegels die tegen rand e liggen (een boot of straat daar ontdekt ze)
const mistAt = (e) => (e.sea ? [] : e.tileIds.filter(isMistTile));

// De stand zoals js/rules.js hem nodig heeft (uitleg van de velden staat daar)
function rulesView() {
  let chained = null; // hoekpunten van het vak van de zeerover, pas opzoeken als een regel erom vraagt
  return {
    bb: isBB(), phase, turn: turnSerial, setup: phase === "setup" ? setupNeed() : null,
    edges: allEdges(), edge: edgeById,
    seaEdge: isSeaEdge, landEdge: isLandEdge, land: isLandVertex,
    wetEdge: (e) => e.tileIds.length === 2 && e.tileIds.every(isWet),
    volcanoAt: (vid) => Volcano.touches(model, vertexById(vid)),
    isleAt: Samen.onIsle,
    rouletteAt: (vid) => Roulette.touches(model, vertexById(vid)),
    pirateAt: (vid) => (chained ??= Pirate.hex ? Pirate.vertexIds() : []).includes(vid),
    roverAt: (vid) => Rover.tile != null && Boolean(vertexById(vid)?.tileIds.includes(Rover.tile)),
    build: (id) => builds.get(id), builds: () => [...builds.values()],
    knight: (id) => knights.get(id), knights: () => [...knights.values()], pending: knightPending,
    roverBusy: Rover.choosing || Pirate.choosing, shipMoved: shipMoveTurn === turnSerial,
    metro: (id) => metros.includes(id), politics: (seat) => improvements.get(seat)?.[1] ?? 0,
    name: (seat) => playerBySeat(seat)?.name ?? "?",
    tiles: () => model.tiles, broken: Burcht.broken,
  };
}
const ownShipsAt = (vid, seat, except = null) => Rules.ownEdgesAt(rulesView(), vid, seat, "boot", except);
// Ridder van een ander op hoekpunt vid: onderbreekt straten en boten, net als andermans dorp of stad
const foreignKnight = (vid, seat) => { const k = knights.get(vid); return Boolean(k && k.seat !== seat); };

const edgeTouches = (edgeId, vertexId) => {
  const e = edgeById(edgeId);
  return e && (e.a === vertexId || e.b === vertexId);
};

// De host bouwt alleen voor de speler aan de beurt. Opbouw: alleen dorpen en straten, n van elk,
// elke straat aan een dorp van deze beurt (één straat per dorp). Weghalen/ongedaan maken alleen binnen de beurt.
function handleHostMessage(msg) {
  const cfg = window.gameConfig;
  if (!cfg) return;
  if (msg.type === "steal") { stealAnswer(msg); return; } // mag ook later nog binnenkomen (haperende verbinding)
  if (!gameStarted) { rejectHost("Het spel is nog niet begonnen"); return; }
  // Einde van het spel: de knoppen onder de kroon staan ook op de host
  if (msg.type === "win") { Winner.act(msg.action, msg.tab); return; }
  if (winBusy()) { rejectHost("Er is een winnaar: kies eerst Bord bekijken en Verder spelen"); return; }
  // Struikrover verzetten: de host heeft een tegel gekozen en bevestigd
  if (msg.type === "rover") {
    if (!Rover.choosing) { rejectHost("De struikrover hoeft nu niet verzet te worden"); return; }
    if (msg.id === Rover.tile) { rejectHost("De struikrover moet naar een andere tegel"); return; }
    if (!Rover.place(msg.id)) rejectHost("Kies een landtegel");
    broadcastState();
    return;
  }
  // Zeerover verzetten (Burchten en Barbaren): de host heeft een zeevak gekozen en bevestigd
  if (msg.type === "pirate") {
    if (!Pirate.choosing) { rejectHost("De zeerover hoeft nu niet verzet te worden"); return; }
    if (msg.hex === Kraken.hex) { rejectHost("Daar ligt de Kraken: kies een ander zeevak"); return; }
    if (msg.hex === Pirate.hex) { rejectHost("De zeerover moet naar een ander zeevak"); return; }
    if (!Pirate.place(msg.hex)) rejectHost("Kies een zeevak");
    broadcastState();
    return;
  }
  // Kraken: de host kiest het zeevak, en bij meer boten daar welke hij aanvalt
  if (msg.type === "kraken") {
    if (msg.hex ? !placeKraken(msg.hex) : !chooseKrakenBoat(msg.boat)) rejectHost(krakenPick?.step === "vak" ? "Kies een ander zeevak voor de Kraken" : krakenPick ? "Tik een van de gouden boten aan" : "De Kraken hoeft nu niet verzet te worden");
    broadcastState();
    return;
  }
  // Noormannen: de host kiest welke stad geplunderd wordt; tijdens de aanval verder niets bouwen
  if (msg.type === "plunder") { choosePlunder(msg.id); broadcastState(); return; }
  const wait = busyReason("build");
  if (wait) { rejectHost(wait.host); return; }
  if (phase === "startroll" || phase === "busy") { rejectHost("Eerst wordt gedobbeld wie begint"); return; }
  // Metropool verdiend: eerst de stad kiezen (anders overschrijft de volgende metropool deze keuze); Terug mag wel
  if (metroPending && msg.type !== "metro" && msg.type !== "undo") { rejectHost(`Tik eerst de stad voor de metropool ${TRACK_LABELS[metroPending.t]} aan`); return; }
  // Weggeduwde ridder: die krijgt eerst een nieuwe plek; Terug mag wel
  if (knightPending && msg.type !== "undo" && !(msg.type === "knight" && msg.action === "relocate")) { rejectHost(`Zet eerst de weggeduwde ridder van ${playerBySeat(knightPending.seat)?.name} neer`); return; }
  if (msg.type === "boot") { handleBoot(msg); return; }
  if (msg.type === "ruil") { safely(() => traderDeal(msg), () => { traderBusy = false; }); return; }
  if (msg.type === "dev") { playDevCard(msg.card); return; }
  if (msg.type === "attack") { if (isCoop()) Samen.attack(); return; }
  if (msg.type === "prog") { playProgressCard(msg); return; }
  if (msg.type === "metro") { chooseMetro(msg.id); return; }
  const cur = currentPlayer();
  const inSetup = phase === "setup";

  if (msg.type === "undo") {
    if (!canUndo()) { rejectHost("Niets meer ongedaan te maken in deze beurt"); return; }
    const last = buildHistory.pop();
    if (last.hit) Samen.undoHit(); // aanval op de draak
    else if (last.improve) {
      // Stadsverbetering terugdraaien
      const { seat, t, prev } = last.improve;
      const lv = [...(improvements.get(seat) ?? [0, 0, 0])];
      lv[t] = prev;
      improvements.set(seat, lv);
      // Metropool die met deze verbetering kwam (of overging) terug naar waar hij was
      if (last.metros) { metros.splice(0, 3, ...last.metros); metroPending = last.metroPending ?? null; }
    } else if (last.knights) {
      // Ridderactie terugdraaien (bouwen, activeren, promoveren, verplaatsen, wegduwen, neerzetten)
      for (const [id, prev] of [...last.knights].reverse()) prev ? knights.set(id, prev) : knights.delete(id);
      knightPending = last.pending ?? null;
    } else {
      if (last.prev) builds.set(last.id, last.prev); else builds.delete(last.id);
      if (last.also) { builds.set(last.also.id, last.also.prev); shipMoveTurn = -1; } // boot verzetten: terug op de oude plek
    }
    treasureRoads = last.roads ?? treasureRoads; // gratis straten van een schat: zoals vóór deze actie
    showToast("Bouwen: laatste actie ongedaan gemaakt");
  } else if (msg.type === "knight") {
    if (!handleKnight(msg, cur)) return;
  } else if (msg.type === "improve") {
    if (!improveCity(msg, cur)) return;
  } else if (msg.type === "wall") {
    if (!handleWall(msg, cur)) return;
  } else if (msg.type === "move") {
    const err = Rules.move(rulesView(), { from: msg.from, to: msg.to, seat: cur?.seat });
    if (err) { rejectHost(err); return; }
    const b = builds.get(msg.from), from = edgeById(msg.from), to = edgeById(msg.to);
    builds.delete(from.id);
    builds.set(to.id, { ...b, moved: turnSerial });
    buildHistory.push({ id: to.id, prev: null, turn: turnSerial, also: { id: from.id, prev: b } });
    shipMoveTurn = turnSerial;
    pingBuild(to.id, "boot", cur.color);
    showToast(`${cur.name} verzet een boot`);
    explore(mistAt(to), cur);
    findTreasure(to, cur);
  } else if (msg.type === "remove") {
    const b = builds.get(msg.id);
    if (!b) return;
    const err = Rules.remove(rulesView(), { id: msg.id, seat: cur?.seat });
    if (err) { rejectHost(err); return; }
    if (draak && Samen.hitThisTurn()) { rejectHost("Haal eerst de aanval op de draak weg met Terug"); return; } // anders valt je kamp weg en blijft de treffer
    const roads = treasureRoads;
    if (b.free) treasureRoads++; // gratis straat van een schat: weer open
    // Stad: weer het dorp dat er stond (is dat ook van deze beurt, dan kan het daarna nog weg)
    setBuild(msg.id, b.kind === "stad" && b.from ? b.from : null, roads);
    // Dorp of stad uit de opbouw weg: de straat die eraan vastzat ook
    if (inSetup && (b.kind === "dorp" || b.kind === "stad")) {
      for (const sid of setupWays()) {
        const stillAttached = [...setupPieces("dorp"), ...setupPieces("stad")].some((d) => edgeTouches(sid, d));
        if (edgeTouches(sid, msg.id) && !stillAttached) setBuild(sid, null);
      }
    }
    showToast(`${cur.name}: ${BUILD_NAMES[b.kind]} weggehaald`);
  } else if (msg.type === "build") {
    if (!cur || msg.seat !== cur.seat) { rejectHost(`Alleen ${cur?.name} (aan de beurt) kan bouwen`); return; }
    const isEdge = EDGE_KINDS.has(msg.kind);
    const spot = isEdge ? edgeById(msg.id) : model.vertices.find((v) => v.id === msg.id);
    if (!spot || !(msg.kind in BUILD_POINTS)) return;
    const have = builds.get(msg.id);
    const err = Rules.build(rulesView(), { kind: msg.kind, id: msg.id, seat: cur.seat });
    if (err) { rejectHost(err); return; }
    const value = { kind: msg.kind, seat: cur.seat, turn: turnSerial }; // turn: weghalen kan alleen in deze beurt
    if (msg.kind === "stad" && have) value.from = have; // bij weghalen komt eerst het dorp terug
    if (have?.second) value.second = true;
    if (inSetup) {
      value.setupTurn = setupPos;
      // Wat straks de startgrondstoffen levert: bij Burchten en Barbaren de stad, anders het tweede dorp
      // (terugweg, of het tweede van de laatste speler)
      const last = turnOrder.length - 1;
      if (isBB()) { if (msg.kind === "stad") value.second = true; }
      else if (msg.kind === "dorp" && (setupPos > last || (setupPos === last && setupPieces("dorp").length === 1))) value.second = true;
    }
    const fog = isEdge ? mistAt(spot) : [], roads = treasureRoads;
    if (fog.length) value.explored = true; // blijft liggen: wat ontdekt is, gaat niet terug onder de mist
    if (msg.kind === "straat" && treasureRoads > 0) { value.free = true; treasureRoads--; } // gratis straat van een schat
    setBuild(msg.id, value, roads);
    pingBuild(msg.id, msg.kind, cur.color);
    showToast(`${cur.name} bouwt ${BUILD_NAMES[msg.kind]}`);
    explore(fog, cur);
    if (msg.kind === "boot") findTreasure(spot, cur);
  } else return;
  checkTreasureRoads();
  updatePoints();
  renderPieces();
  sendBuilds();
  if (inSetup || treasureRoadsChanged() || msg.type === "improve" || msg.type === "undo") broadcastState(); // improve/undo: metropool kiezen aan of uit; // knop "Beurt eindigen" wordt actief zodra alles staat
  checkSpecials(); // langste handelsroute / havenmeester kunnen wisselen
}

// ---------- Ridders (uitbreiding Burchten en Barbaren) ----------
// Een ridder staat op een leeg hoekpunt aan het eigen wegennet (straat of boot). Niveau 1-3 (gewoon, sterk,
// machtig), actief of inactief. Alleen geprojecteerd (schild met sterren, gekozen uit het plan-artifact, variant A).
// Het bord controleert plaatsing en volgorde; grondstoffen betalen de spelers zelf.
//   bouwen:     inactief, niveau 1, per speler max. 2 per niveau
//   activeren:  inactief -> actief (mag in de beurt van bouwen)
//   promoveren: één niveau per beurt per ridder (machtig volgt later: dan is politiek niveau 3 nodig)
//   inzetten:   alleen een actieve ridder die niet deze beurt geactiveerd is; daarna inactief
//     verplaatsen: over eigen straten/boten naar een leeg hoekpunt
//     wegduwen:    idem naar een zwakkere ridder van een ander; die krijgt (zelfde stand) een nieuwe plek aan
//                  zijn eigen wegennet, kan dat nergens dan gaat hij terug naar de voorraad
//     verjagen:    staat de ridder aan de tegel van de struikrover, dan verzet hij de struikrover
// Ridders van anderen onderbreken je straten en boten (zoals een dorp of stad van een ander).
const knightFree = (vid) => !builds.has(vid) && !knights.has(vid);
const isLandVertex = (vid) => { const v = model.vertices.find((x) => x.id === vid); return Boolean(v && landCount(v.tileIds)); };
const ownWaysAt = (vid, seat) => Rules.ownEdgesAt(rulesView(), vid, seat);
const playerBySeat = (seat) => gameConfig?.players.find((p) => p.seat === seat);

// Ridders veranderen en onthouden voor "Terug" (changes: [[hoekpunt-id, nieuwe waarde of null]])
function setKnights(changes) {
  buildHistory.push({ knights: changes.map(([id]) => [id, knights.get(id) ?? null]), pending: knightPending, turn: turnSerial, roads: treasureRoads });
  if (buildHistory.length > 200) buildHistory.shift();
  for (const [id, v] of changes) v ? knights.set(id, v) : knights.delete(id);
}

// Plekken voor een weggeduwde ridder van `seat` (vanaf `from`)
const knightRefuge = (from, seat) => Rules.refuge(rulesView(), from, seat);

// Weggeduwde ridder zonder plek en geen host meer om te kiezen: bij dobbelen of beurt eindigen naar de dichtstbijzijnde vrije plek
function resolveKnightPending() {
  if (!knightPending) return;
  const p = knightPending, from = vertexById(p.from);
  const dist = (id) => { const v = vertexById(id); return Math.hypot(v.x - from.x, v.y - from.y); };
  const to = p.options.filter(knightFree).sort((a, b) => dist(a) - dist(b))[0];
  if (to) knights.set(to, { ...p.k });
  knightPending = null;
  renderPieces();
  updatePoints();
}

// Bericht knight { action, id, to } van de host. true = er is iets veranderd.
function handleKnight(msg, cur) {
  if (!cur) return false;
  const { action, id, to } = msg;
  const err = Rules.knight(rulesView(), { action, id, to, target: msg.target, seat: cur.seat });
  if (err) { rejectHost(err); return false; }
  const k = knights.get(id);
  switch (action) {
    case "build":
      setKnights([[id, { seat: cur.seat, l: 1, a: false, turn: turnSerial }]]);
      pingBuild(id, "ridder", cur.color);
      showToast(`${cur.name} bouwt een ridder`);
      break;
    case "remove":
      setKnights([[id, null]]);
      break;
    case "activate":
      setKnights([[id, { ...k, a: true, act: turnSerial }]]);
      pingBuild(id, "ridder", cur.color);
      break;
    case "promote":
      setKnights([[id, { ...k, l: k.l + 1, prom: turnSerial }]]);
      pingBuild(id, "ridder", cur.color);
      break;
    case "chase":
      setKnights([[id, { ...k, a: false }]]);
      buildHistory.push({ barrier: true, turn: -1 }); // de rover gaat weg: niet meer terug te draaien
      if (msg.target === "pirate") movePirate(); else moveRover();
      break;
    case "move": {
      const other = knights.get(to);
      setKnights([[id, null], [to, { ...k, a: false }]]);
      pingBuild(to, "ridder", cur.color);
      if (!other) break;
      // Weggeduwd: de eigenaar zet hem neer aan zijn eigen wegennet, of (nergens plek) terug naar de voorraad
      const options = knightRefuge(to, other.seat);
      if (options.length) knightPending = { seat: other.seat, k: other, from: to, options };
      break;
    }
    case "relocate": {
      const p = knightPending;
      setKnights([[to, { ...p.k }]]);
      knightPending = null;
      pingBuild(to, "ridder", playerBySeat(p.seat)?.color ?? "#fff");
      break;
    }
  }
  return true;
}

// ---------- Voortgangskaarten en stadsverbeteringen (Burchten en Barbaren, js/progress.js) ----------
// De spelers hebben de echte voortgangskaarten aan tafel. Het bord:
// - houdt de stadsverbeteringen bij (host: "Stad verbeteren", niveau 1-5 per kleur; grondstoffen en
//   handelskaarten betalen de spelers zelf); die bepalen wie na een poort mag trekken
// - laat na een poort op de gebeurtenissteen kaartruggen vliegen naar wie mag trekken (drawProgress)
// - speelt de kaarten die het bord veranderen (host stuurt prog { card, ... }): Goudmaker, Uitvinder, Abt,
//   Overloper, Gezant, Samenzwering, Koopman, en de puntenkaarten Drukpers en Handvest (elk één keer).
//   De kaart vliegt eerst open naar het midden (DevCards.playProgress), bij de landing gebeurt het effect.
const TRACK_NAMES = ["handel", "politiek", "wetenschap"];
const PROG_RESOURCES = new Set(["hout", "wol", "graan", "steen", "erts", "dwaalbos", "reus", "honing"]); // koopman: alleen op een grondstoftegel
const PROG_POINTS = new Set(["drukpers", "handvest"]);

// Bericht improve { track } van de host: stad van de speler aan de beurt een niveau verbeteren
function improveCity(msg, cur) {
  const no = (text) => { rejectHost(text); return false; };
  if (!isBB()) return no("Stadsverbeteringen horen bij Burchten en Barbaren");
  if (phase !== "roll" && phase !== "rolled") return no("Steden verbeteren kan pas na de opbouw");
  if (!cur) return false;
  const t = msg.track;
  if (![0, 1, 2].includes(t)) return false;
  if (![...builds.values()].some((b) => b.seat === cur.seat && b.kind === "stad")) return no(`${cur.name} heeft nog geen stad`);
  const lv = [...(improvements.get(cur.seat) ?? [0, 0, 0])];
  if (lv[t] >= 5) return no(`${cur.name} heeft ${TRACK_NAMES[t]} al op het hoogste niveau`);
  // Metropool: de eerste op niveau 4 krijgt hem; niveau 5 pakt hem af van een houder die op 4 staat
  const next = lv[t] + 1, holder = metros[t] ? builds.get(metros[t])?.seat : null;
  const gets = (next >= 4 && !metros[t]) ||
    (next === 5 && holder && holder !== cur.seat && (improvements.get(holder)?.[t] ?? 0) < 5);
  if (gets && !metroCities(cur.seat).length) return no(`${cur.name} heeft geen stad vrij voor de metropool`);
  buildHistory.push({ improve: { seat: cur.seat, t, prev: lv[t] }, metros: [...metros], metroPending, turn: turnSerial });
  if (buildHistory.length > 200) buildHistory.shift();
  lv[t]++;
  improvements.set(cur.seat, lv);
  if (gets) {
    const options = metroCities(cur.seat);
    if (options.length > 1 && Lobby.getSlots().host) metroPending = { seat: cur.seat, t, options };
    else setMetro(t, options[0]);
  }
  // Het nieuwe vakje in de spelershoek licht op (na updatePoints in handleHostMessage)
  requestAnimationFrame(() => {
    const cell = document.querySelectorAll(`.player-panel[data-seat="${cur.seat}"] .pc-track[data-t="${t}"] .pc-cell`)[lv[t] - 1];
    cell?.animate([{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(1.6)", filter: "brightness(2.2)" }, { transform: "scale(1)", filter: "brightness(1)" }],
      { duration: 900, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)" });
  });
  return true;
}

// Waterwerk (wetenschap niveau 3): wie na een productieworp (geen 7) niets krijgt, pakt 1 grondstof naar keuze.
// Het bord laat een kaart met de achterkant (zoals goud) uit het groene spoor in de spelershoek naar de hand vliegen.
// list = wat de worp al oplevert; geeft de extra kaarten terug.
function aqueductGains(list) {
  const out = [];
  const inv = $("board").getScreenCTM()?.inverse();
  if (!inv) return out;
  for (const seat of turnOrder) {
    if ((improvements.get(seat)?.[2] ?? 0) < 3 || list.some((g) => g.seat === seat)) continue;
    const cells = document.querySelectorAll(`.player-panel[data-seat="${seat}"] .pc-track[data-t="2"] .pc-cell`);
    const cell = cells[2];
    if (!cell) continue;
    const r = cell.getBoundingClientRect();
    const p = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(inv);
    // De drie groene vakjes lichten op, dan vliegt de kaart
    [...cells].slice(0, 3).forEach((c, i) => c.animate(
      [{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(1.6)", filter: "brightness(2.2)" }, { transform: "scale(1)", filter: "brightness(1)" }],
      { duration: 800, delay: i * 120, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)" }));
    out.push({ seat, type: "goud", from: { x: p.x, y: p.y }, delay: 500 });
  }
  return out;
}

// ---------- Stadsmuren en metropolen (Burchten en Barbaren) ----------
// Muur (variant A "Kantelen" uit het plan-artifact): op een eigen stad, één per stad, max. WALL_MAX per speler.
// Staat als veld `wall` op het stadsrecord, dus Terug, weghalen (stad van deze beurt) en plunderen nemen hem mee.
// De extra handkaarten bij een 7 houden de spelers zelf bij.
// Metropool (variant C "Kroon"): gouden kroon om de stad met edelstenen in de kleur van de verbetering, +2 punten,
// kan niet geplunderd worden. Heeft de speler meer vrije steden, dan tikt de host er een aan (metroPending).
// (TRACK_LABELS en TRACK_COLORS staan bovenin)
// Eigen steden zonder metropool (daar kan er een komen)
const metroCities = (seat) => [...builds].filter(([id, b]) => b.kind === "stad" && b.seat === seat && !metros.includes(id)).map(([id]) => id);

// Bericht wall { id } van de host: muur om een eigen stad, of (zelfde stad, muur van deze beurt) weer weg
function handleWall(msg, cur) {
  if (!cur) return false;
  const err = Rules.wall(rulesView(), { id: msg.id, seat: cur.seat, remove: Boolean(msg.remove) });
  if (err) { rejectHost(err); return false; }
  const b = builds.get(msg.id);
  if (b.wall != null) {
    const { wall, ...rest } = b;
    setBuild(msg.id, rest);
    showToast(`${cur.name}: muur weggehaald`);
    return true;
  }
  setBuild(msg.id, { ...b, wall: turnSerial });
  pingBuild(msg.id, "stad", cur.color);
  showToast(`${cur.name} bouwt een stadsmuur`);
  return true;
}

// Metropool van spoor t op stad id zetten (of overzetten): kroon verschijnt, bij overpakken vliegt het licht mee
function setMetro(t, id) {
  const prev = metros[t];
  metros[t] = id;
  metroPending = null;
  if (prev && prev !== id) metroDelay.set(id, 1100); // overgepakt: kroon pas als het licht aankomt
  requestAnimationFrame(() => pingMetro(prev, id, t));
  const p = playerBySeat(builds.get(id)?.seat);
  showToast(`${p?.name ?? "?"} krijgt de metropool ${TRACK_LABELS[t]}`);
}

// Host: op welke stad komt de metropool (bij meer vrije steden)
function chooseMetro(id) {
  if (!metroPending) { rejectHost("Er hoeft nu geen metropool geplaatst te worden"); return; }
  if (!metroPending.options.includes(id)) { rejectHost("Tik een van de gouden steden aan"); return; }
  setMetro(metroPending.t, id);
  renderPieces(); updatePoints(); sendBuilds(); broadcastState(); checkSpecials();
}

// Metropool verdiend en nog niet geplaatst: niets anders doen, ook niet dobbelen of de beurt eindigen
// (gebruikerswens 2026-12-28). Alleen zolang er een hosttelefoon is die kan kiezen.
const metroWait = () => Boolean(metroPending && Lobby.getSlots().host);

// Geen host meer om te kiezen: bij dobbelen of beurt eindigen de eerste vrije stad
function resolveMetroPending() {
  if (!metroPending) return;
  const opts = metroPending.options.filter((id) => builds.get(id)?.kind === "stad" && !metros.includes(id));
  if (opts.length) setMetro(metroPending.t, opts[0]); else metroPending = null;
  renderPieces(); updatePoints();
}

// Stukken veranderd buiten de host om (vulkaan, Kraken, kaart): bord, punten en host bijwerken
function piecesChanged() {
  checkTreasureRoads(); // is er nog plek voor de gratis straten?
  renderPieces();
  updatePoints();
  sendBuilds();
  checkSpecials(); // handelsroute, havenmeester
}

// Kan kaart msg.card nu gespeeld worden? -> { err } of { player, apply } (apply voert het effect uit).
// Wordt bij het versturen én bij de landing van de kaart nagelopen (er kan intussen iets veranderd zijn).
function progCheck(msg, cur) {
  const no = (err) => ({ err });
  const id = msg.card;
  const d = DevCards.PROG?.find((x) => x.id === id);
  if (!d) return no("Onbekende voortgangskaart");
  if (PROG_POINTS.has(id)) {
    const p = playerBySeat(msg.seat);
    if (!p) return no("Kies de speler die de kaart heeft");
    if (progUsed.has(id)) return no(`${d.name} is al gespeeld`);
    return { player: p, apply: () => { progUsed.add(id); } };
  }
  if (!cur) return no("Niemand aan de beurt");
  switch (id) {
    case "goudmaker": {
      if (phase !== "roll") return no("De Goudmaker speel je vóór het dobbelen");
      const red = +msg.red, yellow = +msg.yellow;
      if (!(red >= 1 && red <= 6 && yellow >= 1 && yellow <= 6)) return no("Kies de rode en de gele steen (1-6)");
      return { player: cur, apply: () => { alchemist = { red, yellow, turn: turnSerial }; } };
    }
    case "uitvinder": {
      const ta = model.tiles.find((t) => t.id === msg.a), tb = model.tiles.find((t) => t.id === msg.b);
      const ok = (t) => t && Board.LAND.has(t.terrain) && typeof t.number === "number" && ![2, 12, 6, 8].includes(t.number);
      if (!ok(ta) || !ok(tb)) return no("Kies twee getalfiches (geen 2, 12, 6 of 8)");
      if (ta.id === tb.id) return no("Kies twee verschillende tegels");
      if (!Rules.fits(ta, tb.number) || !Rules.fits(tb, ta.number)) return no(Rules.fitsText(Rules.fits(ta, tb.number) ? tb : ta));
      if ([ta.id, tb.id].includes(Burcht.broken)) return no("Die tegel is kapotgeschoten: kies een andere");
      if (isWet(ta.id) || isWet(tb.id)) return no("Die tegel staat onder water: kies een andere");
      return { player: cur, apply: () => {
        [ta.number, tb.number] = [tb.number, ta.number];
        Glow.setModel(model);
        Progress.swapTokens(model, ta.id, tb.id);
        swapUntil = performance.now() + 1700;
        sendBoardToHost();
      } };
    }
    case "abt":
      if (Rover.choosing || Pirate.choosing) return no("De struikrover of zeerover wordt al verzet");
      return { player: cur, apply: () => moveRover({ all: true }) }; // ook vóór de eerste aanval van de Noormannen
    case "overloper": {
      const k = knights.get(msg.from);
      if (!k || k.seat === cur.seat) return no("Kies een ridder van een andere speler");
      const to = msg.to;
      if (!to || !isLandVertex(to) || !knightFree(to)) return no("Kies een lege plek op het land voor de nieuwe ridder");
      if (!ownWaysAt(to, cur.seat).length) return no("De nieuwe ridder moet aan een eigen straat staan");
      if (Rules.knightCount(rulesView(), cur.seat, k.l) >= KNIGHT_PER_LEVEL) return no(`${cur.name} heeft geen ${KNIGHT_NAMES[k.l]} ridders meer`);
      return { player: cur, apply: () => {
        knights.delete(msg.from);
        knights.set(to, { seat: cur.seat, l: k.l, a: k.a, turn: turnSerial }); // zelfde sterkte en stand
        pingBuild(msg.from, "ridder", playerBySeat(k.seat)?.color ?? "#fff");
        pingBuild(to, "ridder", cur.color);
      } };
    }
    case "gezant": {
      const e = edgeById(msg.id), b = builds.get(msg.id);
      if (!e || !b || !EDGE_KINDS.has(b.kind)) return no("Kies een straat of boot");
      if (!Rules.wayOpen(rulesView(), e, b.seat)) return no("Alleen een straat of boot die aan één kant open is");
      return { player: cur, apply: () => { builds.delete(msg.id); pingBuild(msg.id, b.kind, playerBySeat(b.seat)?.color ?? "#fff"); } };
    }
    case "samenzwering": {
      const k = knights.get(msg.id);
      if (!k || k.seat === cur.seat) return no("Kies een ridder van een andere speler");
      if (!ownWaysAt(msg.id, cur.seat).length) return no("De ridder moet aan een straat of boot van " + cur.name + " staan");
      if (knightPending) return no("Er moet eerst een weggeduwde ridder neergezet worden");
      return { player: cur, apply: () => {
        knights.delete(msg.id);
        const options = knightRefuge(msg.id, k.seat);
        if (options.length) knightPending = { seat: k.seat, k, from: msg.id, options };
        pingBuild(msg.id, "ridder", playerBySeat(k.seat)?.color ?? "#fff");
      } };
    }
    case "koopman": {
      const t = model.tiles.find((x) => x.id === msg.tile);
      if (!t || !PROG_RESOURCES.has(t.terrain)) return no("De koopman komt op een grondstoftegel");
      const own = model.vertices.some((v) => v.tileIds.includes(t.id) && builds.get(v.id)?.seat === cur.seat);
      if (!own) return no(`De tegel moet aan een dorp of stad van ${cur.name} liggen`);
      return { player: cur, apply: () => {
        merchant = { tile: t.id, seat: cur.seat };
        Progress.renderMerchant(model, merchant, cur.color, { pop: true });
      } };
    }
  }
  return no("Deze kaart regelen jullie zelf aan tafel");
}

// Bericht prog { card, ... } van de host
function playProgressCard(msg) {
  if (!isBB()) { rejectHost("Voortgangskaarten horen bij Burchten en Barbaren"); return; }
  if (phase !== "roll" && phase !== "rolled") { rejectHost("Voortgangskaarten pas na de opbouw"); return; }
  if (DevCards.busy) { rejectHost("Even wachten: er wordt al een kaart gespeeld"); return; }
  if ((Rover.choosing || Pirate.choosing) && msg.card !== "goudmaker" && !PROG_POINTS.has(msg.card)) { rejectHost("Eerst de struikrover of zeerover verzetten"); return; }
  const first = progCheck(msg, currentPlayer());
  if (first.err) { rejectHost(first.err); return; }
  const serial = turnSerial, game = gameSerial;
  const err = DevCards.playProgress(first.player, msg.card, {
    onLanded: () => {
      if (!gameStarted || gameSerial !== game) return;
      // Niet meer dezelfde beurt (puntenkaarten mogen altijd): niets doen
      if (turnSerial !== serial && !PROG_POINTS.has(msg.card)) return;
      const now = progCheck(msg, currentPlayer());
      if (now.err) { rejectHost(now.err); sendDev(); broadcastState(); return; }
      now.apply();
      buildHistory.push({ barrier: true, turn: -1 }); // een gespeelde kaart draai je niet terug
      piecesChanged();
      sendDev();
      broadcastState();
    },
  });
  if (err) { rejectHost(err); return; }
  sendDev();
  broadcastState();
}

// Na een poort (geel/blauw/groen) op de gebeurtenissteen: kaartruggen naar wie mag trekken
async function drawProgress() {
  const color = isBB() && lastRoll?.turn === turnSerial ? lastRoll.event : null;
  if (!["geel", "blauw", "groen"].includes(color) || !gameConfig) return;
  const players = Progress.winners(gameConfig.players, improvements, color, lastRoll.red);
  progDraw = { turn: turnSerial, color, red: lastRoll.red, seats: players.map((p) => p.seat) };
  broadcastState();
  if (players.length) await within(12000, () => new Promise((res) => Progress.draw({ model, color, players, onDone: res })), Progress.stop);
}

// ---------- Schatten (js/treasures.js) ----------
// Een boot die tegen een verborgen schat (kruising in zee) komt te liggen, laat hem opduiken. Daarna geen
// "Terug" meer voorbij de vondst en de boot blijft liggen. Beloning (Treasures kiest):
//   straten: meteen 2 straten bouwen (van de eigen voorraad; 1 over = die ene; 0 = helaas); de beurt kan pas
//            eindigen als ze staan (tenzij er geen plek meer is of er geen hosttelefoon is); nooit in de opbouw
//   ontwikkeling: de speler pakt zelf een ontwikkelingskaart van de stapel (Burchten en Barbaren: een
//                 voortgangskaart van een stapel naar keuze)
//   grondstoffen: 3 kaarten naar keuze (achterkant) in de hand, net als na een worp
function findTreasure(edge, player) {
  const found = Treasures.at([edge.a, edge.b]);
  if (!found.length) return;
  const b = builds.get(edge.id);
  if (b) b.found = true; // boot blijft liggen
  buildHistory.push({ barrier: true, turn: -1 }); // niets meer terugdraaien voorbij de vondst
  // Gratis straten die er nog bij kunnen (naast die van een vorige schat)
  const roadsLeft = () => BUILD_MAX.straat - treasureRoads - [...builds.values()].filter((x) => x.seat === player.seat && x.kind === "straat").length;
  showToast(`${player.name} vindt een schat!`);
  Treasures.reveal(model, found[0], player, {
    info: { roads: roadsLeft(), bb: isBB(), setup: phase === "setup" },
    onReward: (reward, from) => {
      if (!gameStarted) return;
      if (reward === "straten") {
        treasureRoads += Math.max(0, Math.min(2, roadsLeft()));
        showToast(treasureRoads ? `${player.name} bouwt meteen ${treasureRoads === 2 ? "2 straten" : "zijn laatste straat"}` : `${player.name} heeft geen straten meer: helaas!`);
        checkTreasureRoads();
      } else if (reward === "ontwikkeling") {
        showToast(isBB() ? `${player.name} pakt 1 voortgangskaart naar keuze` : `${player.name} pakt 1 ontwikkelingskaart van de stapel`);
      } else {
        Cards.add(model, [0, 1, 2].map(() => ({ seat: player.seat, type: "goud" })), from);
        showToast(`${player.name} kiest 3 grondstoffen`);
      }
      broadcastState();
      sendBuilds();
    },
    onDone: () => {
      if (!gameStarted) return;
      if (found.length > 1) findTreasure(edge, player); // de boot raakt er twee: de volgende meteen erachteraan
      sendBuilds();
      broadcastState();
    },
  });
  sendBuilds();
}

// Kan de speler aan de beurt nog ergens een straat bouwen? Zo niet, dan vervalt de schatbeloning.
function checkTreasureRoads() {
  if (!treasureRoads) return;
  const cur = currentPlayer();
  const view = rulesView();
  const spot = cur && model.edges.some((e) => !Rules.build(view, { kind: "straat", id: e.id, seat: cur.seat }));
  if (!spot) {
    treasureRoads = 0;
    showToast("Geen plek meer voor een straat: de schatbeloning vervalt");
  }
}
let lastTreasureRoads = 0;
function treasureRoadsChanged() {
  const changed = lastTreasureRoads !== treasureRoads;
  lastTreasureRoads = treasureRoads;
  return changed;
}

// ---------- Speciale kaarten (+2 punten, js/devcards.js) ----------
// Het bord rekent zelf uit wie ze heeft. Wie hem heeft houdt hem bij gelijkspel; een ander moet er
// echt meer hebben. Zakt de houder onder de rest (bijv. weg onderbroken), dan gaat hij naar de enige
// beste speler (als die het minimum haalt), anders naar niemand.
const SPECIAL_RULES = [
  { id: "riddermacht", min: 3, score: (s) => DevCards.knightsOf(s), unit: "ridders" },
  { id: "handelsroute", min: 5, score: (s) => longestRoad(s), unit: "straten en boten op een rij" },
  { id: "havenmeester", min: 3, score: (s) => harborPoints(s), unit: "dorpen/steden op een haven" },
];

function checkSpecials() {
  if (!gameStarted || !gameConfig || isCoop()) return; // samenwerken: geen speciale kaarten
  const seats = gameConfig.players.map((p) => p.seat);
  for (const rule of SPECIAL_RULES) {
    if (rule.id === "riddermacht" && isBB()) continue; // geen ontwikkelingskaarten, dus geen riddermacht
    const cur = DevCards.holderOf(rule.id);
    const sc = Object.fromEntries(seats.map((s) => [s, rule.score(s)]));
    const best = Math.max(...seats.map((s) => sc[s]));
    const top = seats.filter((s) => sc[s] === best);
    let next;
    if (cur && sc[cur] >= rule.min && sc[cur] === best) next = cur;
    else next = best >= rule.min && top.length === 1 ? top[0] : null;
    if (next === cur) continue;
    const player = gameConfig.players.find((p) => p.seat === next) ?? null;
    DevCards.award(rule.id, player, {
      onLanded: () => {
        updatePoints();
        sendBuilds(); // punten op de host
        broadcastState();
        if (player) showToast(`${player.name}: +2 punten (${sc[next]} ${rule.unit})`);
      },
    });
  }
}

// Langste aaneengesloten handelsroute van `seat`: straten en boten samen. Een dorp/stad van een ander
// onderbreekt de route; van straat naar boot (of andersom) alleen via een eigen dorp of stad.
function longestRoad(seat) {
  const own = allEdges().filter((e) => { const b = builds.get(e.id); return b && EDGE_KINDS.has(b.kind) && b.seat === seat; });
  if (own.length < 2) return own.length;
  const kindOf = (e) => builds.get(e.id).kind;
  const adj = new Map();
  for (const e of own) for (const v of [e.a, e.b]) (adj.get(v) || adj.set(v, []).get(v)).push(e);
  const blocked = (v) => { const b = builds.get(v); return (b && b.seat !== seat) || foreignKnight(v, seat); };
  const ownTown = (v) => { const b = builds.get(v); return b && b.seat === seat; };
  const used = new Set();
  const walk = (v, prevKind) => {
    if (used.size && blocked(v)) return 0; // de route mag hier eindigen, maar niet doorlopen
    let best = 0;
    for (const e of adj.get(v) || []) {
      if (used.has(e.id)) continue;
      if (prevKind && kindOf(e) !== prevKind && !ownTown(v)) continue; // straat ↔ boot alleen via eigen dorp/stad
      used.add(e.id);
      best = Math.max(best, 1 + walk(e.a === v ? e.b : e.a, kindOf(e)));
      used.delete(e.id);
    }
    return best;
  };
  let max = 0;
  for (const v of adj.keys()) max = Math.max(max, walk(v, null));
  return max;
}

// Havens van `seat`: aantal dorpen en steden op een haven (elk 1; beide hoekpunten van de havenrand tellen)
let harborVertexCache = { harbors: null, ids: [] };
function harborVertices() {
  if (harborVertexCache.harbors === model.harbors) return harborVertexCache.ids;
  const ids = [];
  for (const h of model.harbors || []) {
    // De twee hoekpunten het dichtst bij het midden van de havenrand
    const near = [...model.vertices].sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y)).slice(0, 2);
    ids.push(...near.map((v) => v.id));
  }
  harborVertexCache = { harbors: model.harbors, ids };
  return ids;
}
function harborPoints(seat) {
  let n = 0;
  for (const vid of harborVertices()) {
    const b = builds.get(vid);
    if (b && b.seat === seat && (b.kind === "dorp" || b.kind === "stad")) n += 1; // dorp en stad tellen allebei 1
  }
  return n;
}

// ---------- Gebouwde stukken op de projectie ----------
// In de fiche-SVG (boven tegels, mist, weer en lichtlaag), boven de fiches: straten onder, dorpen/steden erboven.
// Nieuwe stukken ploppen op; bestaande blijven staan; weggehaalde vervagen.
const SVG_NS = "http://www.w3.org/2000/svg";
// PIECE_DEFS (hoe de stukken eruitzien): js/pieces.js

function svgEl(name, attrs) {
  const n = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function pieceLayers() {
  const svg = $("pieces");
  let roads = svg.querySelector("#layer-roads"), towns = svg.querySelector("#layer-towns");
  if (!svg.querySelector("#pc-defs")) {
    const defs = svgEl("defs", { id: "pc-defs" });
    defs.innerHTML = PIECE_DEFS;
    svg.prepend(defs);
  }
  if (!roads) {
    roads = svgEl("g", { id: "layer-roads" });
    towns = svgEl("g", { id: "layer-towns" });
    const pings = svg.querySelector("#layer-builds");
    if (pings) pings.before(roads, towns); else svg.append(roads, towns);
  }
  // Burchten en Barbaren: muren (en de gloed van een metropool) onder de steden, kronen erover
  let walls = svg.querySelector("#layer-walls"), metro = svg.querySelector("#layer-metro");
  if (!walls) { walls = svgEl("g", { id: "layer-walls" }); towns.before(walls); }
  if (!metro) { metro = svgEl("g", { id: "layer-metro" }); towns.after(metro); }
  return { roads, towns, walls, metro };
}

// Stadsmuur, variant A "Kantelen" (plan-artifact): ronde muur van 12 stenen stukken (r 0,42) met kantelen
// aan de buitenkant. Elk stuk een eigen groep: bij bouwen komen ze een voor een op hun plek, bij plunderen
// vliegen ze uit elkaar (CSS .wall-seg in style.css).
const WALL_R = 0.42;
function wallMarkup() {
  const f = (v) => +v.toFixed(4), rad = (a) => (a * Math.PI) / 180;
  const pol = (r, a) => [f(r * Math.cos(rad(a))), f(r * Math.sin(rad(a)))];
  const arc = (r, a0, a1) => { const [x0, y0] = pol(r, a0), [x1, y1] = pol(r, a1); return `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`; };
  const merlon = (b) => { const [x, y] = pol(WALL_R + 0.052, b); return `<rect x="-0.024" y="-0.019" width="0.048" height="0.038" rx="0.006" transform="translate(${x} ${y}) rotate(${f(b + 90)})" fill="#cfc6b8" stroke="#3a342e" stroke-width="0.007"/>`; };
  let o = `<circle class="wall-sh" r="${WALL_R}" fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="0.1" filter="url(#pc-sh)" transform="translate(0.03 0.045)"/>`;
  for (let i = 0; i < 12; i++) {
    const a = i * 30, p = arc(WALL_R, a - 15.5, a + 15.5), [fx, fy] = pol(0.26, a);
    o += `<g class="wall-seg" style="--d:${f(i * 0.05)}s;--fx:${fx}px;--fy:${fy}px;--fr:${i % 2 ? 32 : -28}deg">` +
      `<path d="${p}" fill="none" stroke="#2b1d12" stroke-width="0.1"/><path d="${p}" fill="none" stroke="#b3aa9c" stroke-width="0.082"/>` +
      `<path d="${p}" fill="none" stroke="#857d71" stroke-width="0.082" stroke-dasharray="0.008 0.055"/>` +
      `<path d="${arc(WALL_R - 0.026, a - 15.5, a + 15.5)}" fill="none" stroke="#e4ddd1" stroke-width="0.012"/>` +
      merlon(a - 7.5) + merlon(a + 7.5) + `</g>`;
  }
  return o;
}
// Stof en puin als de Noormannen de muur neerhalen
function wallDust() {
  let o = "";
  for (let i = 0; i < 10; i++) {
    const a = ((i * 36 + 10) * Math.PI) / 180;
    o += `<circle class="wall-dust" cx="${(0.44 * Math.cos(a)).toFixed(3)}" cy="${(0.44 * Math.sin(a)).toFixed(3)}" r="0.07" fill="#d9d0c0" style="--d:${(0.15 + i * 0.04).toFixed(2)}s;--fx:${(0.18 * Math.cos(a)).toFixed(3)}px;--fy:${(0.18 * Math.sin(a)).toFixed(3)}px"/>`;
  }
  return o;
}

// Metropool, variant C "Kroon" (plan-artifact): gouden kroon met zes punten om de stad (ring r 0,35),
// edelstenen in de kleur van de verbetering; daaronder een zachte gouden gloed (in de murenlaag)
function crownMarkup(t) {
  const f = (v) => +v.toFixed(4), pol = (r, a) => [f(r * Math.cos((a * Math.PI) / 180)), f(r * Math.sin((a * Math.PI) / 180))];
  const O = "#2b1d12", c = TRACK_COLORS[t];
  let pts = "", jw = "";
  for (let i = 0; i < 6; i++) {
    const a = i * 60 + 30, A = pol(0.35, a - 15), B = pol(0.5, a), C = pol(0.35, a + 15), [jx, jy] = pol(0.35, a);
    pts += `<polygon points="${A} ${B} ${C}" fill="#f2c14e" stroke="${O}" stroke-width="0.01" stroke-linejoin="round"/><circle cx="${B[0]}" cy="${B[1]}" r="0.02" fill="#fff1b8" stroke="${O}" stroke-width="0.006"/>`;
    jw += `<circle cx="${jx}" cy="${jy}" r="0.034" fill="${c}" stroke="${O}" stroke-width="0.008"/><circle cx="${f(jx - 0.01)}" cy="${f(jy - 0.01)}" r="0.01" fill="#fff" opacity="0.8"/>`;
  }
  return pts + `<circle r="0.35" fill="none" stroke="${O}" stroke-width="0.062"/><circle r="0.35" fill="none" stroke="#f2c14e" stroke-width="0.046"/>` +
    `<circle r="0.35" fill="none" stroke="#fff3c4" stroke-opacity="0.8" stroke-width="0.008" stroke-dasharray="0.02 0.03"/>` + jw;
}

// Gelaagd tekenen met sleutels: wat er al staat blijft staan, wat weg is vervaagt (of stort in), nieuw ploft op
function syncLayer(layer, want, draw, leave) {
  for (const g of [...layer.children]) {
    if (g.classList.contains("out") || g.classList.contains("wall-fall")) continue;
    if (want.has(g.dataset.key)) want.delete(g.dataset.key);
    else leave(g);
  }
  for (const [key, item] of want) {
    const g = draw(item);
    if (!g) continue;
    g.dataset.key = key;
    layer.append(g);
  }
}

const metroDelay = new Map(); // stad-id -> ms: de kroon verschijnt pas als het licht van de vorige houder er is
function renderCityExtras(walls, metro, players) {
  const at = (id) => model.vertices.find((x) => x.id === id);
  const fade = (g) => { g.classList.add("out"); setTimeout(() => g.remove(), 600); };
  // Muren + gloed onder de metropool (zelfde laag, onder de steden)
  const want = new Map();
  for (const [id, b] of builds) if (b.kind === "stad" && b.wall != null) want.set(`w|${id}|${b.seat}`, { id, wall: true });
  metros.forEach((id, t) => { if (id && builds.get(id)?.kind === "stad") want.set(`h|${id}|${t}`, { id, halo: true }); });
  syncLayer(walls, want, (it) => {
    const v = at(it.id);
    if (!v) return null;
    const g = svgEl("g", { class: `piece ${it.wall ? "piece-wall wall-build" : "metro-halo"}`, transform: `translate(${v.x} ${v.y})` });
    g.innerHTML = it.wall ? wallMarkup() : `<circle r="0.55" fill="url(#pc-halo)"/>`;
    if (it.wall) setTimeout(() => g.classList.remove("wall-build"), 1400);
    return g;
  }, (g) => {
    const id = g.dataset.key.split("|")[1];
    if (g.dataset.key.startsWith("w|") && wallFall.has(id)) {
      // Geplunderd: de stenen vliegen uit elkaar, stof wolkt op
      wallFall.delete(id);
      g.classList.add("wall-fall");
      g.insertAdjacentHTML("beforeend", wallDust());
      g.dataset.key = "";
      setTimeout(() => g.remove(), 2000);
    } else fade(g);
  });
  // Kronen boven de steden
  const crowns = new Map();
  metros.forEach((id, t) => { if (id && builds.get(id)?.kind === "stad") crowns.set(`m|${id}|${t}`, { id, t }); });
  syncLayer(metro, crowns, (it) => {
    const v = at(it.id);
    if (!v) return null;
    const g = svgEl("g", { class: "piece piece-metro", transform: `translate(${v.x} ${v.y})` });
    const pop = svgEl("g", { class: "piece-pop metro-pop" });
    pop.innerHTML = crownMarkup(it.t);
    const d = metroDelay.get(it.id);
    if (d) { pop.style.animationDelay = `${d}ms`; metroDelay.delete(it.id); }
    g.append(pop);
    return g;
  }, fade);
}

// Metropool erbij: gouden ringen om de stad; overgepakt: een gouden licht vliegt van de oude naar de nieuwe stad
function pingMetro(fromId, toId, t) {
  const svg = $("pieces");
  let layer = svg.querySelector("#layer-builds");
  if (!layer) { layer = svgEl("g", { id: "layer-builds" }); svg.append(layer); }
  const to = model.vertices.find((x) => x.id === toId);
  if (!to) return;
  const from = fromId && fromId !== toId ? model.vertices.find((x) => x.id === fromId) : null;
  const delay = from ? 1.1 : 0;
  const g = svgEl("g", { class: "metro-ping" });
  if (from) {
    const midY = Math.min(from.y, to.y) - 1.2;
    g.innerHTML = `<g opacity="0"><circle r="0.2" fill="url(#pc-halo)"/><circle r="0.06" fill="#fff"/>` +
      `<animateMotion dur="1.1s" fill="freeze" path="M${from.x} ${from.y}Q${(from.x + to.x) / 2} ${midY} ${to.x} ${to.y}"/>` +
      `<animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.85;1" dur="1.1s" fill="freeze"/></g>`;
  }
  const rings = svgEl("g", { transform: `translate(${to.x} ${to.y})` });
  for (const x of [0, 0.22, 0.44]) rings.append(svgEl("circle", { class: "metro-ring", r: 0.22, style: `--d:${delay + x}s;--c:${TRACK_COLORS[t]}` }));
  g.append(rings);
  layer.append(g);
  setTimeout(() => g.remove(), 3200);
}

function renderPieces() {
  const { roads, towns, walls, metro } = pieceLayers();
  const players = window.gameConfig?.players ?? [];
  const want = new Map([...builds].map(([id, b]) => [`${id}|${b.kind}|${b.seat}`, { id, ...b }]));
  // Weg of veranderd (bijv. dorp -> stad): vervagen
  for (const g of [...roads.children, ...towns.children]) {
    if (g.classList.contains("out")) continue;
    if (want.has(g.dataset.key)) want.delete(g.dataset.key);
    else { g.classList.add("out"); setTimeout(() => g.remove(), 600); }
  }
  // Nieuw: tekenen
  for (const [key, b] of want) {
    const color = players.find((p) => p.seat === b.seat)?.color ?? "#888";
    const g = svgEl("g", { class: `piece piece-${b.kind}`, "data-key": key });
    if (EDGE_KINDS.has(b.kind)) {
      const e = edgeById(b.id);
      if (!e) continue;
      const a = vertexById(e.a), z = vertexById(e.b);
      // Symbool ligt langs de x-as (−0,28..0,28 = 22–78 % van een rand met lengte 1)
      const ang = (Math.atan2(z.y - a.y, z.x - a.x) * 180) / Math.PI;
      g.setAttribute("transform", `translate(${(a.x + z.x) / 2} ${(a.y + z.y) / 2}) rotate(${ang})`);
      if (b.kind === "boot") {
        const pop = svgEl("g", { class: "piece-pop" });
        // Klein: er komt een fysieke boot op te staan (gebruikerswens)
        pop.append(svgEl("use", { href: "#pc-boot", color, transform: "scale(0.6)" }));
        g.append(pop);
      } else g.append(svgEl("use", { href: "#pc-straat", color }));
      roads.append(g);
    } else {
      const v = model.vertices.find((x) => x.id === b.id);
      if (!v) continue;
      g.setAttribute("transform", `translate(${v.x} ${v.y})`);
      // pop (CSS-animatie) op een eigen groep: een CSS-transform zou het transform-attribuut overschrijven
      const pop = svgEl("g", { class: "piece-pop" });
      pop.append(svgEl("use", { href: `#pc-${b.kind}`, color }));
      g.append(pop);
      towns.append(g);
    }
  }
  renderCityExtras(walls, metro, players);
  renderKnights(players);
}

// Ridder op de projectie: schild in de spelerskleur met 1-3 sterren (gekozen variant A uit het plan-artifact),
// sterren met een zwarte omlijning (gebruikerswens). Actief = gouden rand + sterren + zachte gloed,
// inactief = grijze rand en sterren, flets. Bovenste spelers: schild op z'n kop. Eigen laag #layer-knights.
// Fysieke ridders (gebruikerskeuze 2026-12-23): bij "Stukken op het bord tonen" uit (body.hide-pieces) verdwijnt
// het schild en blijft een ring om het echte riddertje: spelerskleur, actief = doorgetrokken + gouden buitenrand en
// ademende gloed, inactief = gestippeld en flets; 1-3 sterren op de ring aan de kant van de speler = niveau.
const KNIGHT_SHIELD = "M-.17 -.19H.17V0C.17 .11 .08 .18 0 .22C-.08 .18 -.17 .11 -.17 0Z";
const KNIGHT_STARS = [[[0, -0.01]], [[-0.075, -0.03], [0.075, -0.03]], [[-0.08, -0.07], [0.08, -0.07], [0, 0.07]]];
function knightStar(x, y, r) {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r, an = -Math.PI / 2 + (i * Math.PI) / 5;
    d += (i ? "L" : "M") + (x + rr * Math.cos(an)).toFixed(3) + " " + (y + rr * Math.sin(an)).toFixed(3);
  }
  return d + "Z";
}
function knightMarkup(k) {
  const rot = k.seat === "tl" || k.seat === "tr" ? 180 : 0;
  const rim = k.a ? "#f2c14e" : "#a39d92", star = k.a ? "#f2c14e" : "#d6d0c4";
  const stars = KNIGHT_STARS[k.l - 1].map(([x, y]) => `<path d="${knightStar(x, y, 0.065)}" fill="${star}" stroke="#111" stroke-width="0.014" stroke-linejoin="round"/>`).join("");
  const shield = `<g class="kn-shield">` + (k.a ? `<circle class="kn-halo" r="0.34" fill="url(#pc-halo)"/>` : "") +
    `<path d="${KNIGHT_SHIELD}" transform="translate(.03 .045) rotate(${rot})" fill="#000" opacity="0.5" filter="url(#pc-sh)"/>` +
    `<g transform="rotate(${rot})"${k.a ? "" : ' class="kn-off"'}>` +
    `<path d="${KNIGHT_SHIELD}" fill="currentColor"/>` +
    `<path d="${KNIGHT_SHIELD}" fill="url(#pc-cone)" opacity="0.55"/>` +
    `<path d="${KNIGHT_SHIELD}" fill="none" stroke="${rim}" stroke-width="0.032"/>` +
    `<path d="${KNIGHT_SHIELD}" transform="scale(1.1)" fill="none" stroke="#2b1d12" stroke-width="0.008"/>` +
    stars + `</g></g>`;
  return shield + knightRing(k, rot, star);
}
// Ring om een fysiek riddertje (zichtbaar bij body.hide-pieces). Sterren onderaan de ring (bovenste spelers: bovenaan).
const KNIGHT_RING_R = 0.27;
const KNIGHT_RING_STARS = [[90], [74, 106], [60, 90, 120]];
function knightRing(k, rot, star) {
  const R = KNIGHT_RING_R;
  const dash = k.a ? "" : ` stroke-dasharray="0.07 0.05"`;
  const stars = KNIGHT_RING_STARS[k.l - 1].map((deg) => {
    const a = ((deg + rot) * Math.PI) / 180;
    return `<path d="${knightStar(R * Math.cos(a), R * Math.sin(a), 0.072)}" fill="${star}" stroke="#111" stroke-width="0.016" stroke-linejoin="round"/>`;
  }).join("");
  return `<g class="kn-ring">` +
    (k.a ? `<circle class="kn-halo" r="0.42" fill="url(#pc-halo)"/>` : "") +
    `<circle r="${R}" fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="0.075"/>` +
    `<g${k.a ? "" : ' class="kn-off"'}>` +
    `<circle r="${R}" fill="none" stroke="currentColor" stroke-width="0.048"${dash}/>` +
    (k.a ? `<circle r="${R + 0.04}" fill="none" stroke="#f2c14e" stroke-width="0.016"/><circle r="${R - 0.034}" fill="none" stroke="#f2c14e" stroke-opacity="0.7" stroke-width="0.01"/>` : "") +
    stars + `</g></g>`;
}
function renderKnights(players) {
  const svg = $("pieces");
  let layer = svg.querySelector("#layer-knights");
  if (!layer) {
    layer = svgEl("g", { id: "layer-knights" });
    const pings = svg.querySelector("#layer-builds");
    if (pings) pings.before(layer); else svg.append(layer);
  }
  const want = new Map([...knights].map(([id, k]) => [`${id}|${k.seat}|${k.l}|${k.a ? 1 : 0}`, { id, ...k }]));
  for (const g of [...layer.children]) {
    if (g.classList.contains("out")) continue;
    if (want.has(g.dataset.key)) want.delete(g.dataset.key);
    else { g.classList.add("out"); setTimeout(() => g.remove(), 600); }
  }
  for (const [key, k] of want) {
    const v = model.vertices.find((x) => x.id === k.id);
    if (!v) continue;
    const color = players.find((p) => p.seat === k.seat)?.color ?? "#888";
    const g = svgEl("g", { class: "piece piece-ridder", "data-key": key, transform: `translate(${v.x} ${v.y})` });
    const pop = svgEl("g", { class: "piece-pop", color });
    pop.innerHTML = knightMarkup(k);
    g.append(pop);
    layer.append(g);
  }
}

function updatePoints() {
  const cfg = window.gameConfig;
  document.querySelectorAll(".player-panel").forEach((panel) => {
    const el = panel.querySelector(".player-points");
    if (el && cfg) el.textContent = String(pointsOf(panel.dataset.seat));
    // Plank: hoeveel dorpen, steden, straten en boten deze speler nog over heeft (voorraad uit rules.js)
    const seat = panel.dataset.seat;
    const n = { ...BUILD_MAX };
    for (const b of builds.values()) if (b.seat === seat && b.kind in n) n[b.kind] = Math.max(0, n[b.kind] - 1);
    // Ridders (Burchten en Barbaren): sterren van de actieve ridders / van alle ridders op het bord
    let ka = 0, kt = 0;
    for (const k of knights.values()) if (k.seat === seat) { kt += k.l; if (k.a) ka += k.l; }
    n.ridder = `${ka}/${kt}`;
    panel.querySelectorAll(".pc-n").forEach((s) => { s.textContent = String(n[s.dataset.k]); });
    // Voortgangssporen: niveau 0-5 per spoor (stadsverbeteringen volgen in een latere stap)
    const lv = improvements.get(seat) || [0, 0, 0];
    panel.querySelectorAll(".pc-track").forEach((t) => {
      // Metropool van dit spoor: kroontje op het vierde vakje
      const metro = metros[+t.dataset.t] && builds.get(metros[+t.dataset.t])?.seat === seat;
      t.querySelectorAll(".pc-cell").forEach((c, j) => { c.classList.toggle("on", j < (lv[+t.dataset.t] || 0)); c.classList.toggle("metro", metro && j === 3); });
    });
    if (cfg) panel.querySelector(".pc-hex")?.setAttribute("title", `${playerBySeat(seat)?.name ?? ""}: doel ${goalOf(seat)} punten`);
  });
  if (isCoop()) document.querySelectorAll(".player-panel").forEach((p) => p.classList.toggle("has-camp", Samen.hasCamp(p.dataset.seat)));
  Boot.mark(laars);
  updateOverview();
}

// ---------- Overzicht links tussen de spelers (Burchten en Barbaren) ----------
// Steden op het bord, de sterkte (sterren) van de inactieve en van de actieve ridders, en of het eiland veilig is tegen de Noormannen:
// veilig = actieve riddersterkte (som van de niveaus) >= aantal steden. Anders "niet veilig voor" de spelers
// met minstens één stad die de minste actieve riddersterkte hebben (wie geen stad heeft, loopt geen gevaar).
// Ontwerp: twee planken, even diep als die van de spelers (icoon boven getal, oordeel rechts; past het oordeel niet, dan krimpt het: fitOverview).
const OV_ICON = {
  stad: '<svg viewBox="0 0 28 24" aria-hidden="true"><path d="M2 22V13L8 8L14 13V22ZM14 22V7h2.5V4h2v3h2V4h2v3h2.5V22Z" fill="#e8d6b3" stroke="#1a0d06" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  shield: (fill, rim, star) => `<svg viewBox="0 0 28 24" aria-hidden="true"><path d="M7 2H21V12C21 17 17.5 20.5 14 22.5C10.5 20.5 7 17 7 12Z" fill="${fill}" stroke="${rim}" stroke-width="1.4" stroke-linejoin="round"/><path transform="translate(14 11) scale(.6)" d="M0-7 2-2 7-2 3 1 5 7 0 3-5 7-3 1-7-2-2-2Z" fill="${star}" stroke="#111" stroke-width="1.1"/></svg>`,
  seal: '<svg class="ov-seal" viewBox="-20 -20 40 40" aria-hidden="true"><defs><radialGradient id="ov-seal-g" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fbeaa8"/><stop offset="1" stop-color="#c9962f"/></radialGradient></defs><circle r="18" fill="url(#ov-seal-g)" stroke="#6b4512" stroke-width="1.5"/><circle r="14" fill="none" stroke="#8a6224" stroke-width="0.8"/><path d="M-8 0l5.5 5.5L8.5-6.5" fill="none" stroke="#2f6a22" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
let ovShown = { verdict: null };

function buildOverview() {
  const el = $("bb-overview");
  el.hidden = !isBB();
  ovShown = { verdict: null };
  if (el.hidden) { el.innerHTML = ""; Barbarians.mount(null); return; }
  const col = (k, icon, label) => `<div class="ov-col" title="${label}">${icon}<b class="ov-n" data-k="${k}">0</b></div>`;
  // Twee latten: eerst (= op het scherm onderaan) het Noormannenspoor (js/barbarians.js), dan de getallen + oordeel
  el.innerHTML = `<div class="ov-track"></div><div class="ov-cols">` +
    col("steden", OV_ICON.stad, "Steden") +
    col("inact", OV_ICON.shield("#77716a", "#2a2522", "#cfc8bb"), "Sterkte inactieve ridders") +
    col("act", OV_ICON.shield("#d9a93f", "#4a2a08", "#fff3c4"), "Sterkte actieve ridders") +
    `<i class="ov-sep"></i><div class="ov-verdict"></div></div>`;
  Barbarians.mount(el.querySelector(".ov-track"));
  updateOverview();
  document.fonts?.ready.then(fitOverview); // Cinzel kan later binnenkomen: dan opnieuw passen
}

function updateOverview() {
  const el = $("bb-overview");
  if (!el || el.hidden || !el.firstChild || !gameConfig) return;
  const per = new Map(gameConfig.players.map((p) => [p.seat, { p, steden: 0, kracht: 0 }]));
  const n = { steden: 0, inact: 0, act: 0 };
  // r.steden = steden die geplunderd kunnen worden (een metropool niet); de Noormannen tellen alle steden
  for (const [id, b] of builds) if (b.kind === "stad") { n.steden++; const r = per.get(b.seat); if (r && !metros.includes(id)) r.steden++; }
  for (const k of knights.values()) {
    if (!k.a) { n.inact += k.l; continue; } // een ridder met 2 sterren telt als 2 (gebruikerswens)
    n.act += k.l;
    const r = per.get(k.seat); if (r) r.kracht += k.l;
  }
  for (const s of el.querySelectorAll(".ov-n")) {
    const v = String(n[s.dataset.k]);
    if (s.textContent === v) continue;
    s.textContent = v;
    s.classList.remove("ov-pop"); void s.offsetWidth; s.classList.add("ov-pop");
  }
  const safe = n.act >= n.steden;
  const atRisk = [...per.values()].filter((r) => r.steden > 0);
  const min = Math.min(...atRisk.map((r) => r.kracht));
  const risk = safe ? [] : atRisk.filter((r) => r.kracht === min).map((r) => r.p);
  const key = safe ? "veilig" : risk.map((p) => p.seat).join(",");
  if (key !== ovShown.verdict) {
    ovShown.verdict = key;
    el.querySelector(".ov-verdict").innerHTML = `<span class="ov-vin ov-fit">` + (safe
      ? `${OV_ICON.seal}<span class="ov-ok">Veilig</span>`
      : `<span class="ov-bad">Niet veilig</span><span class="ov-dots">` +
        risk.map((p) => `<i class="ov-dot" style="--c:${p.color}"></i>`).join("") + `</span>`) + `</span>`;
    el.querySelectorAll(".ov-dot").forEach((d, i) => { d.title = risk[i].name; });
  }
  fitOverview();
}

// Het oordeel moet in de rest van de lat passen: past het niet (bijv. vier bolletjes), dan krimpt het
function fitOverview() {
  const el = $("bb-overview");
  if (!el || el.hidden) return;
  for (const t of el.querySelectorAll(".ov-fit")) {
    const room = t.parentElement.clientWidth;
    if (!room) continue; // scherm nog verborgen: de ResizeObserver hieronder past het later
    t.style.scale = "";
    if (t.offsetWidth > room) t.style.scale = String(room / t.offsetWidth);
  }
}
new ResizeObserver(fitOverview).observe($("bb-overview")); // ook als het spelscherm pas later zichtbaar wordt

// Korte lichtpuls op de projectie waar gebouwd is (in de stukkenlaag, boven de stukken)
function pingBuild(id, kind, color) {
  const svg = $("pieces");
  let layer = svg.querySelector("#layer-builds");
  if (!layer) {
    layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    layer.id = "layer-builds";
    svg.append(layer);
  }
  const NS = "http://www.w3.org/2000/svg";
  const g = document.createElementNS(NS, "g");
  g.setAttribute("class", `build-ping build-${kind}`);
  g.style.setProperty("--c", color);
  if (EDGE_KINDS.has(kind)) {
    const e = edgeById(id);
    const a = vertexById(e.a), b = vertexById(e.b);
    for (const cls of ["ping-glow", "ping-line"]) {
      const l = document.createElementNS(NS, "line");
      l.setAttribute("class", cls);
      Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }).forEach(([k, v]) => l.setAttribute(k, v));
      g.append(l);
    }
  } else {
    const v = model.vertices.find((x) => x.id === id);
    g.setAttribute("transform", `translate(${v.x} ${v.y})`);
    for (const cls of ["ping-ring", "ping-ring late", "ping-dot"]) {
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("class", cls);
      c.setAttribute("r", kind === "stad" ? 0.2 : 0.14);
      g.append(c);
    }
  }
  layer.append(g);
  setTimeout(() => g.remove(), 3200);
}

// Nieuw bord: kaart uit de editor (vast terrein) of het standaardbord met willekeurig terrein
// saved = bewaard potje (js/autosave.js): zelfde kaart, met de bewaarde tegels, cijfers, havens, visgronden en schatten
function newBoard(saved = null) {
  Glow.stop();
  StartFx.stop();
  for (const k of Object.keys(model)) delete model[k];
  const playMap = chosenMap();
  boardMap = saved ? saved.map : playMap;
  Object.assign(model, Board.createModel({ radius: 2, size: 1, map: boardMap }));
  // Gebalanceerd bord (js/mapgen.js); een kaart uit de editor houdt zijn terrein en krijgt alleen eerlijke fiches
  if (saved) Autosave.layTiles(model, saved);
  else if (playMap) MapGen.numbers(model, { bb: isBB(), mild: superOn() });
  else MapGen.generate(model, { bb: isBB() }); // Burchten en Barbaren: hout/wol/erts (handelsgoederen) wegen zwaarder
  if (!saved) FishGrounds.build(model, playMap); // visgronden (js/fishgrounds.js): na de havens en de mapgenerator
  Volcano.setup(model); // vulkaan: hoeknummers 1-6 vanaf een willekeurige hoek (js/volcano.js)
  Board.render($("board"), model, { tokenSvg: $("tokens") });
  applyTileScale();
  phoneView(boardView()); // telefoon staand: ruimte voor de dobbelknop onder het eiland
  freeCorners(); // brede kaart: niets onder de spelersvakken
  FishGrounds.render($("tokens"), model, $("board"));
  Volcano.render($("tokens"), model);
  // Verborgen schatten in zee (js/treasures.js), alleen in het zichtbare stuk zee: het bord (viewBox) past
  // precies in het scherm, op een breed scherm is links en rechts nog zee te zien
  const [vx, vy, vw, vh] = boardView();
  let view = null;
  if (Number.isFinite(vw)) {
    // Wat het venster laat zien én wat het hele scherm laat zien: wie pas na het leggen fullscreen gaat, moet ze ook nog zien
    const sees = (W, H) => { const k = Math.min(W / vw, H / vh); return [W / k, H / k]; }; // k = px per bordeenheid
    const [w1, h1] = sees(innerWidth, innerHeight), [w2, h2] = sees(screen.width || innerWidth, screen.height || innerHeight);
    const w = Math.min(w1, w2), h = Math.min(h1, h2);
    view = { x: vx + vw / 2 - w / 2, y: vy + vh / 2 - h / 2, w, h };
  }
  if (saved) Treasures.restore(saved.treasures);
  else Treasures.build(model, view, playMap, underCorner); // editorkaart met gelegde schatten: precies die plekken
  Treasures.renderSunk(); // verzonken kisten zichtbaar onder water (fonkelen zachtjes)
  updateSeaShore();
  placeControls(); // dobbelknop en aanwijzing: niet over een getal
  Glow.setModel(model);
  resetBuilds();
  sendBoardToHost();
}

// Tegelmaat "9 cm" (Settings.tileScale()): een tegel is 2 bordeenheden breed (flat-top, size 1), dus
// 1 eenheid = 4,5 cm en het beeld (fullscreen, cm hoog op tafel) is cm / 4,5 eenheden hoog. De viewBox
// is smaller dan het scherm (meet = min(breedte, hoogte)), zodat de schermhoogte altijd de schaal bepaalt,
// ook na fullscreen/resize; wat links en rechts buiten de viewBox valt, blijft gewoon zichtbaar.
// Past het eiland zo niet in beeld, dan toch passend (kleiner dan 9 cm) in plaats van afgesneden.
const TILE_UNIT_CM = 4.5;
function applyTileScale() {
  const sc = Settings.tileScale();
  if (!sc.real) return; // Board.render heeft de passende viewBox al gezet
  const { minX, maxX, minY, maxY } = model.bounds;
  const aspect = innerWidth / Math.max(1, innerHeight);
  const pad = 0.15 * model.size;
  const h = Math.max(sc.cm / TILE_UNIT_CM * model.size, maxY - minY + 2 * pad, (maxX - minX + 2 * pad) / aspect);
  const w = h * 0.5;
  setBoardView((minX + maxX) / 2, (minY + maxY) / 2, w, h);
}

const boardView = () => ($("board").getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
function setBoardView(cx, cy, w, h) {
  for (const id of ["board", "tokens"]) $(id).setAttribute("viewBox", `${cx - w / 2} ${cy - h / 2} ${w} ${h}`);
}

// ---------- Telefoon staand: het eiland boven de dobbelknop ----------
// Daar ligt de dobbelknop onderaan (css/phone.css). Het beeld schuift omhoog, en gaat iets uit als het anders niet past.
// Andere schermen: niets. Het midden van de viewBox blijft het midden van het scherm, dus de rest rekent gewoon door.
const PHONE_TALL = matchMedia("(max-aspect-ratio: 4/5) and (max-width: 600px)");
const PHONE_CTL = { top: 39, width: 49 }; // vmin: zo hoog komt de knop vanaf de onderkant, en zo breed is hij
let plainView = null; // de viewBox zonder deze verschuiving
function phoneView(view) {
  plainView = view;
  const [x, y, w, h] = view, { minY, maxY } = model.bounds;
  if (!PHONE_TALL.matches || !Number.isFinite(h)) return;
  const vm = innerWidth / 100, top = 2 * vm, room = innerHeight - (PHONE_CTL.top + 1) * vm - top, tall = maxY - minY + 0.5 * model.size;
  const k = Math.min(innerWidth / w, innerHeight / h, room / tall); // px per bordeenheid
  const f = Math.min(innerWidth / w, innerHeight / h) / k;
  setBoardView(x + w / 2, (minY + maxY) / 2 + (innerHeight / 2 - top - room / 2) / k, w * f, h * f);
}
// Balk van de browser in of uit, of de telefoon gedraaid: opnieuw, voor alle lagen met hetzelfde beeld als het bord
addEventListener("resize", () => {
  if (!plainView || !window.matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) > 600) return;
  const old = $("board").getAttribute("viewBox"), same = [...document.querySelectorAll("#table svg")].filter((n) => n.getAttribute("viewBox") === old);
  setBoardView(plainView[0] + plainView[2] / 2, plainView[1] + plainView[3] / 2, plainView[2], plainView[3]);
  phoneView(plainView);
  if (cornerZoom > 1) { const [x, y, w, h] = boardView(); setBoardView(x + w / 2, y + h / 2, w * cornerZoom, h * cornerZoom); }
  for (const n of same) n.setAttribute("viewBox", $("board").getAttribute("viewBox"));
  Sea.resize();
});

// ---------- Vrije hoeken ----------
// Op een brede kaart komt een tegel soms tot in een hoek van het scherm: dan ligt zijn getal (of een haven of
// visgrond) onder het vak van een speler, onder de kaarten ernaast of onder de planken links. Het beeld gaat dan
// net ver genoeg uit om alles vrij te krijgen, hoogstens 15 %. Lukt dat niet, dan de beste stand: wat altijd ligt
// (weight 10) telt zwaarder dan de blijvende kaarten (3) en de kaarten van deze beurt (2), en verder uitzoomen kost
// ook punten. Het standaardbord blijft ver van de hoeken en verandert dus nooit.
// Een vak is een rechthoek in vmin vanaf een vast punt van het scherm (ax, ay: 0 = links/boven, 1 = rechts/onder);
// de vakken groeien met vmin mee, dus zo klopt het ook voor het hele scherm als er nu nog een kleiner venster open is.
let cornerZoom = 1;     // zoveel verder uit dan passend
let underCorner = null; // (x, y, r) → ligt deze plek onder zo'n vak? (Treasures.build legt daar niets)

function cornerZones() {
  const W = innerWidth, H = innerHeight, vm = Math.min(W, H) / 100, out = [];
  const add = (ax, ay, weight, l, r, t, b) => out.push({ ax, ay, weight, l: (l - ax * W) / vm, r: (r - ax * W) / vm, t: (t - ay * H) / vm, b: (b - ay * H) / vm });
  for (const panel of document.querySelectorAll(".player-panel")) {
    const hex = panel.hidden ? null : panel.querySelector(".pc-hex");
    if (!hex) continue; // geen speler in deze hoek, of nog geen instellingen (het eerste bord, bij het laden)
    const left = panel.dataset.seat[1] === "l", top = panel.dataset.seat[0] === "t", ax = left ? 0 : 1, ay = top ? 0 : 1;
    const [h, bar, a] = [hex, panel.querySelector(".pc-bar"), panel.querySelector(".pc-hand-anchor")].map((n) => n.getBoundingClientRect());
    // De zeshoek als drie rechthoeken: zo blijft de zee langs de schuine kanten vrij
    for (const [x, y] of [[0.25, 0], [0.12, 0.22], [0, 0.44]]) add(ax, ay, 10, h.left + x * h.width, h.right - x * h.width, h.top + y * h.height, h.bottom - y * h.height);
    add(ax, ay, 10, bar.left, bar.right, bar.top, bar.bottom);
    // Naast de zeshoek: de eerste blijvende kaart (devcards.js) en drie kaarten van deze beurt op hun kleinst (cards.js);
    // op volle grootte (0.01) telt alleen voor de schatten: voor een tegel worden de kaarten vanzelf kleiner
    for (const [w, hgt, weight] of [[7.6, 10.6, 3], [8.4, 7.6, 2], [18.2, 9.7, 0.01]]) {
      add(ax, ay, weight, left ? a.left : a.left - w * vm, left ? a.left + w * vm : a.left, top ? a.top : a.top - hgt * vm, top ? a.top + hgt * vm : a.top);
    }
  }
  if (PHONE_TALL.matches) add(0.5, 1, 10, W / 2 - PHONE_CTL.width / 2 * vm, W / 2 + PHONE_CTL.width / 2 * vm, H - PHONE_CTL.top * vm, H); // dobbelknop
  const o = $("bb-overview").getBoundingClientRect(); // verborgen in het basisspel: dan is hij 0 breed
  if (o.width) add(0, 0.5, 10, o.left, o.right, o.top, o.bottom);
  for (const [id, ax] of [["draak-spoor", 0], ["draak-levens", 1]]) { // samenwerken: spoor links, levens rechts
    const d = $(id).getBoundingClientRect();
    if (d.width) add(ax, 0.5, 10, d.left, d.right, d.top, d.bottom);
  }
  return out;
}

// Zo'n vak op een scherm van W x H, in px; en hoe ver een punt ervandaan ligt (0 = erin)
function zoneBox(z, W, H) {
  const vm = Math.min(W, H) / 100, x = z.ax * W, y = z.ay * H;
  return { weight: z.weight, l: x + z.l * vm, r: x + z.r * vm, t: y + z.t * vm, b: y + z.b * vm };
}
const gapTo = (b, x, y) => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));

// Wat iedereen moet kunnen zien: getallen, meren en de burcht, mist (daar komt een getal), havens en visgronden
function cornerSpots() {
  const s = model.size;
  return [
    ...model.tiles.filter((t) => t.number != null || ["meer", "burcht", Board.MIST].includes(t.terrain)).map((t) => [t.center.x, t.center.y, (t.number == null && t.terrain !== Board.MIST ? 0.45 : 0.32) * s]),
    ...model.harbors.map((h) => [h.x + 0.03 * h.nx * s, h.y + 0.03 * h.ny * s, 0.19 * s]),
    ...(model.fishgrounds ?? []).map((f) => [f.token.x, f.token.y, 0.19 * s]),
  ];
}

function freeCorners() {
  cornerZoom = 1; underCorner = null;
  const zones = cornerZones(), [vx, vy, vw, vh] = boardView();
  if (!zones.length || !Number.isFinite(vh)) return;
  const cx = vx + vw / 2, cy = vy + vh / 2;
  // Het venster van nu én het hele scherm: wie pas na het leggen fullscreen gaat, moet ook alles zien
  const views = [[innerWidth, innerHeight], [screen.width, screen.height]].filter(([W, H]) => W > 0 && H > 0)
    .map(([W, H]) => ({ W, H, boxes: zones.map((z) => zoneBox(z, W, H)) }));
  const covers = ([x, y, r], f) => {
    let n = 0;
    for (const { W, H, boxes } of views) {
      const k = Math.min(W / vw, H / vh) / f, px = W / 2 + (x - cx) * k, py = H / 2 + (y - cy) * k; // k = px per bordeenheid
      n += Math.max(0, ...boxes.filter((b) => gapTo(b, px, py) < r * k).map((b) => b.weight));
    }
    return n;
  };
  const spots = cornerSpots();
  let best = Infinity;
  for (let i = 0; i <= 15; i++) {
    const f = 1 + i / 100, covered = spots.reduce((n, s) => n + covers(s, f), 0), score = covered + 30 * (f - 1);
    if (score < best - 1e-9) { best = score; cornerZoom = f; }
    if (!covered) break;
  }
  if (cornerZoom > 1) setBoardView(cx, cy, vw * cornerZoom, vh * cornerZoom);
  underCorner = (x, y, r) => covers([x, y, r], cornerZoom) > 0;
}

// De dobbelknop op het bord en de aanwijzing bij rover, zeerover en Kraken staan rechts in het midden. Op een brede
// kaart ligt daar soms een getal, haven of bouwplek: dan de vrijste plek, zo dicht mogelijk bij de gewone en liefst langs
// de rechter-, onder- of bovenrand. Op een staand scherm regelt css/phone.css de plek.
function placeControls() {
  const W = innerWidth, H = innerHeight, vm = Math.min(W, H) / 100, m = $("board").getScreenCTM(), hint = $("rover-hint"), css = $("table").style;
  for (const v of ["--ctl-right", "--ctl-top"]) css.removeProperty(v);
  if (!m?.a || !hint.offsetWidth || W < H) return;
  const w = hint.offsetWidth, h = Math.max(hint.offsetHeight, 0.68 * w), edge = 2 * vm; // 0,68: de knop is iets hoger dan de aanwijzing
  const s = model.size;
  const things = [...cornerSpots().map((q) => [q, 10]), ...model.vertices.map((v) => [[v.x, v.y, 0.2 * s], 2]), ...Treasures.list.filter((t) => !t.found).map((t) => [[t.x, t.y, 0.25 * s], 4])]
    .map(([[x, y, r], weight]) => ({ x: x * m.a + m.e, y: y * m.d + m.f, r: r * m.a, weight }));
  const boxes = cornerZones().map((z) => zoneBox(z, W, H)), home = { x: W - edge - w, y: (H - h) / 2 };
  const cost = (x, y) => {
    const me = { l: x, r: x + w, t: y, b: y + h };
    return things.reduce((n, o) => n + o.weight * Math.max(0, 1 - gapTo(me, o.x, o.y) / o.r), 0) // een randje eronder telt licht
      + boxes.reduce((n, b) => n + (me.l < b.r && me.r > b.l && me.t < b.b && me.b > b.t ? 5 + 10 * b.weight : 0), 0)
      + Math.hypot(x - home.x, y - home.y) / vm / 50;
  };
  let best = home, low = cost(home.x, home.y);
  const look = (x, y, extra = 0) => { const c = cost(x, y) + extra; if (c < low - 1e-6) { low = c; best = { x, y }; } };
  for (let y = edge; y <= H - edge - h; y += 2 * vm) look(home.x, y);
  for (let x = edge; x <= home.x; x += 2 * vm) { look(x, edge); look(x, H - edge - h); }
  if (low > 4) for (let y = edge; y <= H - edge - h; y += 3 * vm) for (let x = edge; x <= home.x; x += 3 * vm) look(x, y, 3); // ook tussen de eilanden
  if (best === home) return;
  css.setProperty("--ctl-right", `${W - best.x - w}px`);
  css.setProperty("--ctl-top", `${best.y + h / 2}px`);
}
addEventListener("resize", placeControls);

// De kust (lagune + branding) volgt alleen echt land: onder de mist ligt nog open zee
function updateSeaShore() {
  // Tegelmaat 9 cm of verder uitgezoomd voor de hoeken: er is meer zee in beeld, dus tot de schermhoeken exact
  // rekenen (anders een ronde naad)
  let opts;
  const [vx, vy, vw, vh] = boardView();
  if ((Settings.tileScale().real || cornerZoom > 1) && Number.isFinite(vh)) {
    const k = Math.min(innerWidth / vw, innerHeight / vh); // px per bordeenheid
    opts = { exactRange: Math.ceil(Math.hypot(innerWidth, innerHeight) / k / 2 + Math.hypot(vx + vw / 2, vy + vh / 2)) };
  }
  Sea.setBoard($("board"), { size: model.size, tiles: model.tiles.filter((t) => t.terrain !== Board.MIST), fishgrounds: model.fishgrounds }, opts);
}

// ---------- Mist ontdekken ----------
// Een boot (bouwen of verzetten) of straat die tegen een misttegel komt te liggen, ontdekt hem:
// de mist trekt op en er ligt een willekeurige grondstoftegel met fiche. Ontdekken is definitief:
// "Terug" kan daarna niet meer in deze beurt en het stuk dat ontdekte blijft liggen.
// Klik op een misttegel (laptop/muis) werkt nog als noodknop.
function explore(tileIds, player = null) {
  const found = [];
  for (const id of tileIds) {
    const t = Board.revealMist($("board"), $("tokens"), model, id);
    if (!t) continue;
    Mist.lift(t.id); // de mistbank boven deze tegel trekt op
    found.push(t);
  }
  if (!found.length) return;
  buildHistory.push({ barrier: true, turn: -1 }); // niets meer terugdraaien voorbij de ontdekking
  sendBuilds(); // canUndo is veranderd
  const NAMES = { hout: "Hout", wol: "Wol", graan: "Graan", steen: "Steen", erts: "Erts", goud: "Goud" };
  later(() => {
    updateSeaShore();     // nu pas kust rond de nieuwe tegel
    Glow.setModel(model); // lichtdans kent het nieuwe terrein + getal
    TileLife.refresh();   // schaapjes, vogels, glinstering op de nieuwe tegel
    sendBoardToHost();    // hosttelefoon ziet de nieuwe tegel
    const what = found.map((t) => `${NAMES[t.terrain] ?? t.terrain} (${t.number})`).join(" en ");
    showToast(player ? `${player.name} ontdekt ${what}` : `De mist trekt op: ${what}`);
  }, Board.MIST_LIFT_MS * 0.6);
}

$("board").addEventListener("click", (e) => {
  const g = e.target.closest?.(`.tile[data-terrain="${Board.MIST}"]`);
  if (!g || !gameStarted || Rover.choosing || Pirate.choosing) return;
  explore([g.dataset.tile]);
});

// Zee-achtergrond, met de kust langs de tegels
Sea.init($("sea"), { video: true }); // videozee als proef: Sea.setMode("video") of ?zee=video
newBoard();
window.board = model; // handig om in de console te bekijken
Boats.init($("boats"), $("board"), model);
SeaLife.init($("sealife"), $("board"), model);
MenuSea.start(); // bootjes en zeedieren achter de menuschermen (js/menu-sea.js)

const PHONE_MENU = matchMedia("(max-aspect-ratio: 4/5) and (max-width: 600px), (max-height: 500px) and (min-aspect-ratio: 4/5)"); // zelfde grens als css/phone.css

// Openen: eerst de zee met de eilandjes, dan pas het startmenu (body.menu-wait in index.html). Wacht op alles wat het
// menu nog laat verschuiven: de knop Verder spelen (autosave.js), het logo, het lettertype en het passend maken (fit.js).
// Hapert het internet, dan komt het menu na 4 s toch.
(async function menuIntro() {
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), frame = () => new Promise((ok) => requestAnimationFrame(ok));
  const loaded = new Promise((ok) => (document.readyState === "complete" ? ok() : addEventListener("load", ok, { once: true })));
  const ready = async () => {
    await loaded;
    await document.fonts?.ready;
    await frame(); await frame(); // fit.js meet in het volgende beeldje
    document.body.classList.add("menu-warm"); // telefoon: css/phone.css
    await MenuSea.shown();
    await wait(PHONE_MENU.matches ? 1350 : 900); // de eilandjes komen eerst op (telefoon: helemaal)
  };
  await Promise.race([ready().catch(() => {}), wait(PHONE_MENU.matches ? 7000 : 4000)]);
  document.body.classList.remove("menu-wait", "menu-warm");
})();
Dwaalbos.init($("dwaalfx"), $("board"));
Roulette.init($("roulettefx"), $("board"), $("tokens"));
Honing.init({ board: $("board"), low: $("honinglaag"), fx: $("honingfx") });
Burcht.init({ svg: $("board"), tokenSvg: $("tokens"), canvas: $("burcht"), wreck: $("burchtkapot"), fx: $("burchtfx"), canSail: fortLaneFree });
Reus.init({ svg: $("board"), tokenSvg: $("tokens"), napBox: $("reusnap"), armBox: $("reusarm"), fx: $("reusfx"), low: $("reuslaag") });
Draak.init({ svg: $("draak"), board: $("board"), model });
Glow.init($("glow"), $("board"), $("tokens"), model);
TurnFx.init($("turnfx"));
Rover.init($("rover"), $("board"), model, $("rover-hint"));
Pirate.init($("pirate"), $("board"), model);
Tsunami.init({ board: $("board"), tokens: $("tokens"), sand: $("tsuzand"), water: $("tsuwater"), fx: $("tsufx"), table: $("table"), onWet: () => Rover.float() });
Tornado.init({ board: $("board"), tokens: $("tokens"), low: $("stormlaag"), fx: $("stormfx"), table: $("table") });
Koopschip.init({ board: $("board"), low: $("kooplaag"), fx: $("koopfx"), table: $("table") });
Feest.init({ board: $("board"), fx: $("feestfx"), night: $("feestnacht"), table: $("table") });
Kraken.init({ board: $("board"), low: $("krakenlaag"), fx: $("krakenfx"), dim: $("krakendim"), pick: $("krakenkies"), table: $("table"), model });
Weather.init($("weather"), $("board"), model);
TileLife.init($("life"), $("board"), model, { skipTile: (id) => id === Rover.tile || id === draak?.lair || Dwaalbos.hides(id) || Tsunami.hides(id) || SuperVulkaan.hides(id), pots: (id) => honey?.n[id] ?? 0 });
SuperVulkaan.init({ board: $("board"), tokens: $("tokens"), layer: $("superlaag"), fx: $("superfx"), table: $("table") });
Mist.init($("mist"), $("board"), model);

// ---------- Spelinstellingen ----------
// (gameConfig en isBB staan bovenin: newBoard() draait al bij het laden en vraagt isBB())

function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// Spelersvakken vullen; hoeken zonder speler worden verborgen
function applyConfig(config) {
  gameConfig = config;
  window.gameConfig = config; // handig in de console
  document.querySelectorAll(".player-panel").forEach((panel) => {
    const player = config.players.find((p) => p.seat === panel.dataset.seat);
    panel.hidden = !player;
    if (!player) return;
    panel.style.setProperty("--player-color", player.color);
    panel.style.setProperty("--pc-text", isLightColor(player.color) ? "#2a1a0c" : "#fff");
    // bl en tr: zeshoek links in het vak; br en tl gespiegeld (zie css/style.css)
    panel.classList.toggle("pc-right", panel.dataset.seat === "br" || panel.dataset.seat === "tl");
    panel.classList.toggle("pc-bb", config.expansion === "bb");
    panel.classList.toggle("pc-coop", isCoop());
    const item = (k, d) => `<div class="pc-item" title="${k}"><svg viewBox="0 0 28 24" aria-hidden="true"><path d="${d}"></path></svg><span class="pc-n" data-k="${k}">0</span></div>`;
    // Burchten en Barbaren: ridders actief/totaal en drie sporen van 5 vakjes (handel, politiek, wetenschap)
    const track = (t) => `<div class="pc-track" data-t="${t}">${'<span class="pc-cell"></span>'.repeat(5)}</div>`;
    const bb = config.expansion === "bb" ? `
          <div class="pc-div"></div>
          ${item("ridder", "M7 2 H21 V12 C21 17 17.5 20.5 14 22.5 C10.5 20.5 7 17 7 12 Z")}
          <div class="pc-div"></div>
          <div class="pc-prog">${track(0)}${track(1)}${track(2)}</div>` : "";
    panel.innerHTML = `
      <div class="pc-bar">
        <div class="pc-stock">
          ${item("dorp", "M4 22 V11 L14 3 L24 11 V22 Z")}
          ${item("stad", "M2 22 V13 L8 8 L14 13 V22 Z M14 22 V7 h2.5 v-3 h2 v3 h2 v-3 h2 v3 h2.5 V22 Z")}
          ${item("straat", "M3 17 L21 5 L25 10 L7 22 Z")}
          ${item("boot", "M2 15 H26 L22 22 H6 Z M13 2 V13 H5 Z M15 4 V13 H22 Z")}
        </div>${bb}
      </div>
      <div class="pc-pile-anchor"></div>
      <div class="pc-hand-anchor"></div>
      <div class="pc-hex">
        <div class="pc-ring"></div>
        <div class="pc-inner">
          <div class="player-name"></div>
          <div class="pc-score">
            <svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="10,3 30,3 39,20 30,37 10,37 1,20" fill="#e8c35a" stroke="#6b4512" stroke-width="2"/><path d="M11 27 L9 14 L15 19 L20 11 L25 19 L31 14 L29 27 Z" fill="#6b4512"/><rect x="11" y="28.5" width="18" height="3" fill="#6b4512"/></svg>
            <span class="player-points">${pointsOf(player.seat)}</span>
            <svg class="pc-camp" viewBox="0 0 48 40" aria-hidden="true"><path d="M4 35 24 7 44 35Z"/><path class="in" d="M17 35 24 22 31 35Z"/><path class="vlag" d="M24 8V1h11l-3 3.5 3 3.5H24"/></svg>
          </div>
          <span class="player-start" hidden></span>
          ${config.timer.enabled ? `<span class="player-timer">${formatTime(config.timer.seconds)}</span>` : ""}
        </div>
      </div>
    `;
    panel.querySelector(".player-name").textContent = player.name;
  });
  buildOverview();
  updatePoints();
  Samen.preview();
}

// Lichte spelerskleur (wit)? Dan donkere tekst in de zeshoek
function isLightColor(c) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c || "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

// ---------- Schermen ----------
const screens = { menu: $("screen-menu"), settings: $("screen-settings"), lobby: $("screen-lobby"), devcards: $("screen-devcards") };

// Wisselen tussen menuschermen gaat direct; alleen naar het spel (name = null) fadet het uit.
function showScreen(name, fade = false) {
  for (const [key, el] of Object.entries(screens)) {
    el.classList.toggle("no-fade", !fade);
    el.classList.toggle("hidden", key !== name);
  }
}

// ---------- Spel starten ----------
let gameStarted = false;
let gameSerial = 0; // telt elk potje (een lopende Noormannenaanval stopt als er intussen een nieuw potje is)
let autoStartTimer = null;

function startGame() {
  if (gameStarted) return;
  const saved = Autosave.begin(); // bewaard potje dat verder gaat, anders null
  gameStarted = true;
  rollBusy = false; turnNo = 0;
  gameSerial++;
  clearTimeout(autoStartTimer);
  Music.stop(); // menumuziek fadet weg
  MenuSea.fade(); // bootjes en dieren achter het menu vervagen
  resetTurns();
  ShipLeap.stop(); shipBusy = false;
  Barbarians.reset(); // Noormannenschip terug naar het begin van het spoor
  stopAttack(); defenders.clear(); // Noormannenaanval: overlay weg, geen beschermers
  stopVolcano(); // geen uitbarsting meer bezig
  stopWander();  // en geen wandelend bos
  stopRoulette(); // en geen draaiend rad
  if (model.tiles.some((t) => t.terrain === "roulette")) Roulette.load(); // plaatjes klaar voor de eerste keer
  resetHoney(); // Honingbomen: nog niets gespaard
  giantBusy = false;
  stopKraken();  // de Kraken komt pas bij de eerste dubbele worp met een boot binnen bereik
  Reus.start(model); // de Slapende Reus slaapt weer diep
  fortBusy = ""; fortSkip = null;
  Burcht.start(model); // Piratenburcht: twee nieuwe getallen, kanon onder de vloer
  resetFlood(); // nog geen tsunami in aantocht
  resetStorm(); // en geen tornado
  resetTrader(); // koopmansschip: nog ver weg
  resetFeast(); // dorpsfeest: niemand heeft pech gehad
  resetFury();  // supervulkaan: alle vulkanen beginnen weer bij nul
  Progress.stop(); Progress.renderMerchant(model, null); // voortgangskaarten: geen vliegende kaarten, geen koopman
  setTimeout(Dice.warmup, 1200); // tijdens de overgang van menu naar bord
  Samen.start(); // samenwerken: draak, spoor en levens (anders null)
  DevCards.newGame(model, { enabled: !isBB(), noPoints: isCoop() }); // stapel ontwikkelingskaarten volgens het menu (niet bij Burchten en Barbaren)
  Winner.reset();
  if (saved) Autosave.restore(saved); // stukken, kaarten en beurt terug op hun plek
  Honing.sync(model, honey.n);
  Winner.mark(); // bewaard potje dat al een winnaar had: kroontje terug
  Stats.start(saved?.stats); // tellers op nul, of verder waar het potje was
  if (withPhones) Profiles.add(...gameConfig.players.map((p) => p.name)); // getypte namen staan de volgende keer in de lijst
  sendDev();
  if (!withPhones) quickStart(); // testbord: startposities staan al, meteen dobbelen
  Lobby.markStarted();
  broadcastState();
  KeepAwake.on(); // alles gaat via de telefoons: de laptop krijgt een heel potje geen muis of toets
  showScreen(null, true); // menu/lobby faden uit
  later(() => {
    $("table").classList.remove("hidden");
    document.body.classList.add("game-started"); // start de tegel-animaties
    // Alles staat: opkomst-animaties afsluiten, anders houdt elke tegel, elk fiche en elke haven een eigen GPU-laag
    later(() => document.body.classList.add("board-settled"), 7000);
    Sea.resize();
    Sea.setShore(true); // ondiep water + branding rond het eiland
    Boats.start();      // bootjes varen af en aan naar de havens
    Ambush.start({ calm: boardCalm, open: (p) => !shipNear(p, 0.6) }); // heel soms grijpt de Kraken naar een bootje
    SeaLife.start();    // walvissen, dolfijnen, vissen en vogels in de open zee links en rechts
    Weather.start();    // wolkenschaduwen, buien, mist
    TileLife.start();   // rook, kringen, glinsteringen, schapen, vogels
    Mist.start();       // mistbank boven de verborgen tegels (fadet in met de tegels mee)
    later(() => { if (isCoop()) Samen.draw(); else Rover.reset(saved?.rover); Pirate.reset(saved?.pirate); if (saved?.kraken) Kraken.reset(saved.kraken); if (saved) { Tsunami.restore(model, flood, gameConfig.players.length); Tornado.restore(model, storm); Koopschip.restore(trader.at, trader.step); traderFlags(); furyShow(true); } broadcastState(); }, 2400); // rover verschijnt op de woestijn (de zeerover vaart pas bij de eerste keer verzetten aan)
  }, 800);
  // Eerste speler aankondigen zodra de spelersvakken zichtbaar zijn
  later(() => { announceTurn(null); if (saved) Autosave.layCards(saved); }, 4200);
}

// ---------- Menu ----------

function openSettings(phones, coop = false) {
  withPhones = phones;
  coopMap = coop ? Draak.map() : null;
  document.body.classList.toggle("menu-coop", coop); // css/samen.css: andere regels op het instellingenscherm
  if (coop) Settings.needThree(); // dit scenario is voor 3 of 4 spelers
  for (const id of ["tab-events", "lobby-tab-events"]) $(id).textContent = coop ? "De draak" : "Evenementen";
  $("settings-title").textContent = coop ? "Samenwerken" : phones ? "Nieuw spel" : "Testbord";
  $("screen-settings").classList.toggle("mm-test", !phones); // testbord: dobbelen altijd met de knop op het bord
  Settings.render();
  renderMapChoice();
  renderDevShort();
  settingsPage("spelers");
  showScreen("settings");
}

// Telefoon: spelers, regels en evenementen zijn drie bladzijden na elkaar (css/phone.css; op een groot scherm staan ze
// naast elkaar en gaat de knop meteen naar de lobby). Volgende en Terug lopen de bladzijden langs, de tabbladen springen.
const SET_PAGES = ["spelers", "regels", "events"];
let setPage = "spelers";
function nextLabel() {
  $("btn-settings-next").textContent = PHONE_MENU.matches ? "Volgende" : withPhones ? "Verder naar lobby" : "Verder";
}
PHONE_MENU.addEventListener("change", nextLabel);
function settingsPage(page) {
  setPage = page;
  nextLabel();
  for (const p of SET_PAGES) $("screen-settings").classList.toggle(`page-${p}`, p === page);
  document.querySelectorAll("#settings-tabs button").forEach((b) => b.classList.toggle("selected", b.dataset.page === page));
}
$("settings-tabs").addEventListener("click", (e) => {
  const page = e.target.closest("[data-page]")?.dataset.page;
  if (page) settingsPage(page);
});
$("lobby-tabs").addEventListener("click", (e) => { // terug vanuit de lobby naar die bladzijde
  const page = e.target.closest("[data-page]")?.dataset.page;
  if (!page) return;
  $("btn-back").click();
  settingsPage(page);
});

$("btn-new").addEventListener("click", () => openSettings(true));
$("btn-coop").addEventListener("click", () => openSettings(true, true));
$("btn-solo").addEventListener("click", () => openSettings(false));
$("btn-editor").addEventListener("click", () => { location.href = "editor.html"; });

// Ontwikkelingskaarten kiezen (js/devcards.js): regel in de spelregels, "Aanpassen" opent een venster
// boven de instellingen (de instellingen blijven eronder staan)
function renderDevMenu() {
  DevCards.renderMenu($("dev-config"));
  $("dev-summary").textContent = DevCards.summary();
}
function renderDevShort() {
  const n = DevCards.DEFS.reduce((sum, d) => sum + (coopMap && d.vp ? 0 : DevCards.count(d.id)), 0); // samenwerken: geen puntenkaarten
  $("dev-short").textContent = n ? `${n} kaarten` : "Geen";
  $("dev-short").title = DevCards.summary();
}
const devDialog = $("screen-devcards");
function closeDevDialog() {
  devDialog.classList.add("hidden");
  renderDevShort();
}
$("dev-config").addEventListener("click", () => setTimeout(() => { $("dev-summary").textContent = DevCards.summary(); }));
$("btn-devcards").addEventListener("click", () => {
  renderDevMenu();
  devDialog.classList.remove("no-fade");
  devDialog.classList.remove("hidden");
});
$("btn-dev-back").addEventListener("click", closeDevDialog);
devDialog.addEventListener("click", (e) => { if (e.target === devDialog) closeDevDialog(); }); // klik naast het venster
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !devDialog.classList.contains("hidden")) closeDevDialog(); });
$("btn-dev-reset").addEventListener("click", () => { DevCards.resetConfig(); renderDevMenu(); });

// Menumuziek vanaf het begin (start pas echt bij de eerste klik/toets als de browser autoplay blokkeert)
Music.start();

// Vanuit de kaarteditor ("Spelen"): meteen naar de instellingen. Kwam je daar via de spelregels (Kiezen/Editor), dan terug
// naar hetzelfde: Testbord blijft Testbord, en op de telefoon de bladzijde Regels. Anders een nieuw spel
const FROM_KEY = "hexbord-editor-vanuit";
let cameFrom = null;
try { cameFrom = sessionStorage.getItem(FROM_KEY); sessionStorage.removeItem(FROM_KEY); } catch { /* opslag geblokkeerd */ }
if (location.hash === "#spelen") {
  history.replaceState(null, "", location.pathname + location.search);
  openSettings(cameFrom !== "testbord");
  if (cameFrom) settingsPage("regels");
}

// ---------- Instellingen ----------
Settings.mount();
$("btn-map-standard").addEventListener("click", useStandardBoard);
$("btn-map-edit").addEventListener("click", () => {
  try { sessionStorage.setItem(FROM_KEY, withPhones ? "nieuw" : "testbord"); } catch { /* opslag geblokkeerd */ }
  location.href = playMap ? "editor.html#kaart" : "editor.html"; // #kaart: met de gekozen kaart
});
$("btn-settings-back").addEventListener("click", () => {
  const i = SET_PAGES.indexOf(setPage);
  if (PHONE_MENU.matches && i > 0) settingsPage(SET_PAGES[i - 1]);
  else showScreen("menu");
});
$("btn-settings-next").addEventListener("click", () => {
  const next = SET_PAGES[SET_PAGES.indexOf(setPage) + 1];
  if (PHONE_MENU.matches && next) { settingsPage(next); return; }
  applyConfig(coopMap ? Samen.config(Settings.getConfig()) : Settings.getConfig());
  newBoard(); // nu al, zodat de tegelafbeeldingen laden terwijl de lobby open staat
  openLobby(); // ook het testbord: daar moet de hosttelefoon bij zijn
});

// Vanuit de scenario's in de editor ("Start als testbord"): testbord met deze kaart en de opgeslagen
// instellingen; meteen naar de lobby om de hosttelefoon te verbinden
// (pas als alle scripts geladen zijn: newBoard() en openLobby() gebruiken ook samen.js en autosave.js)
if (location.hash === "#testbord") {
  history.replaceState(null, "", location.pathname + location.search);
  showScreen(null); // geen hoofdmenu laten zien
  document.addEventListener("DOMContentLoaded", () => {
    withPhones = false;
    applyConfig(Settings.getConfig());
    newBoard();
    openLobby();
  }, { once: true });
}

// ---------- Lobby ----------
// Kopieerknoppen bij de roomcode en de links (elk in een eigen vak); knop toont even "Gekopieerd"
async function copyField(btn) {
  const text = $(btn.dataset.copy).textContent.trim();
  if (!text || text === "····") return;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    // Terugval (bijv. file:// of geen toestemming): via een tijdelijk tekstveld
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.append(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
    ta.remove();
  }
  const label = btn.querySelector("span");
  label.textContent = ok ? "Gekopieerd" : "Mislukt";
  btn.classList.toggle("done", ok);
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { label.textContent = "Kopiëren"; btn.classList.remove("done"); }, 1600);
}
document.querySelectorAll(".mm-copy-btn[data-copy]").forEach((b) => b.addEventListener("click", () => copyField(b)));

// resumed = bewaard potje waarmee verder gespeeld wordt (js/autosave.js): liefst dezelfde roomcode als toen
function openLobby(resumed = null) {
  // Testbord: alleen de hosttelefoon, dobbelen met de knop op het bord
  $("screen-lobby").classList.toggle("lobby-test", !withPhones);
  $("screen-lobby").classList.toggle("lobby-resume", Boolean(resumed));
  $("lobby-title").textContent = resumed ? "Verder spelen" : isCoop() ? "Samenwerken" : withPhones ? "Nieuw spel" : "Testbord";
  applyDiceMode();
  showScreen("lobby");
  $("room-code").textContent = "····";
  $("qr").replaceChildren();
  $("qr-host").replaceChildren();
  $("open-host").removeAttribute("href"); // grijs tot de room er is
  hostWasJoined = hostSeen = hostTuning = false;
  for (const s in diceWasJoined) delete diceWasJoined[s];
  const host =gameConfig?.players.find((p) => p.seat === gameConfig.host);
  $("slot-host-name").textContent = host ? `Host (${host.name})` : "Host";
  renderSlots(Lobby.getSlots());
  $("lobby-status").textContent = "Room wordt aangemaakt…";

  Lobby.open({
    code: resumed?.code,
    onRoom(code) {
      Autosave.room = code;
      const url = new URL(`controller.html?room=${code}`, location.href).href;
      const hostUrl = new URL(`host.html?room=${code}`, location.href).href;
      $("room-code").textContent = code;
      // Hele link mét roomcode: wat je ziet is wat de kopieerknop kopieert
      $("join-url").textContent = url;
      $("join-url-host").textContent = hostUrl;
      $("open-host").href = hostUrl;
      $("qr").replaceChildren();
      $("qr-host").replaceChildren();
      if (typeof QRCode !== "undefined") {
        new QRCode($("qr"), { text: url, width: 512, height: 512, correctLevel: QRCode.CorrectLevel.M });
        new QRCode($("qr-host"), { text: hostUrl, width: 512, height: 512, correctLevel: QRCode.CorrectLevel.M });
        $("qr-host-side").replaceChildren();
        new QRCode($("qr-host-side"), { text: hostUrl, width: 256, height: 256, correctLevel: QRCode.CorrectLevel.M });
        $("qr-dice-side").replaceChildren();
        new QRCode($("qr-dice-side"), { text: url, width: 256, height: 256, correctLevel: QRCode.CorrectLevel.M });
      }
      $("side-room-code").textContent = code;
      $("side-host").hidden = false;
      if (location.protocol === "file:") $("lobby-status").textContent = "Let op: lokaal geopend. Telefoons kunnen alleen joinen via de GitHub Pages-versie.";
      else renderSlots(Lobby.getSlots()); // zet de regel onder de codes
    },
    onSlots: renderSlots,
    onJoin: (side) => { if (side === "host") { hostTuning = false; sendBoardToHost(); } }, // is hij nog bezig met getallen, dan meldt hij dat zelf weer
    onMessage: handleMessage,
    onStatus: (text) => { $("lobby-status").textContent = text; },
  });
}

let hostWasJoined = false;
function renderSlots(slots) {
  for (const side of Lobby.ROLES) {
    const li = $(`slot-${side}`);
    li.classList.toggle("joined", slots[side]);
    li.querySelector(".slot-state").textContent = slots[side] ? "verbonden ✓" : "wachten…";
  }
  // Een gewoon spel kan altijd starten (geen dobbeltelefoon: dobbelknop op het bord); het testbord niet zonder host
  $("btn-start").disabled = !withPhones && !slots.host;

  // Status van de hosttelefoon in het zijmenu; tijdens het spel een melding als hij wegvalt
  const hostState = $("side-host-state");
  hostState.textContent = slots.host ? "verbonden ✓" : "niet verbonden: scan de code";
  hostState.classList.toggle("ok", slots.host);
  if (gameStarted && hostWasJoined && !slots.host) showToast("Hosttelefoon losgekoppeld: scan de QR-code in het menu links");
  if (gameStarted && !hostWasJoined && slots.host) showToast("Hosttelefoon weer verbonden");
  hostWasJoined = slots.host;
  if (slots.host) hostSeen = true;
  updateSideDice(slots);

  if (gameStarted) { renderMoveHint(); broadcastState(); return; } // telefoon die tijdens het spel wegvalt of (opnieuw) joint
  clearTimeout(autoStartTimer);
  // Vanzelf starten zodra de dobbeltelefoon(s) van deze keuze én de host er zijn.
  // Zonder dobbeltelefoons (alleen de host) niet vanzelf: dan klik je zelf op "Nu starten".
  const sides = DICE_SIDES[playDiceMode()];
  const needed = [...sides, "host"];
  if (!sides.length) {
    $("lobby-status").textContent = slots.host ? "Hosttelefoon verbonden. Klik op Nu starten."
      : withPhones ? "" : "Verbind eerst de hosttelefoon.";
  } else if (needed.every((r) => slots[r]) && hostTuning) {
    $("lobby-status").textContent = "De host past nog getallen aan…";
  } else if (needed.every((r) => slots[r])) {
    $("lobby-status").textContent = "Iedereen is er! Het spel start…";
    autoStartTimer = setTimeout(startGame, 2000);
  } else {
    $("lobby-status").textContent = dicePhoneJoined() ? "" : "Zonder dobbeltelefoon gooi je op het bord.";
  }
}

// Dobbel-QR in het zijmenu: alleen als dit potje dobbeltelefoons heeft (niet bij "none" of het testbord)
const diceWasJoined = {};
function updateSideDice(slots = Lobby.getSlots()) {
  const sides = DICE_SIDES[playDiceMode()];
  $("side-dice").hidden = !sides.length;
  $("side-menu").classList.toggle("wide", sides.length > 0);
  if (!sides.length) return;
  $("side-dice-title").textContent = sides.length === 1 ? "Dobbeltelefoon" : "Dobbeltelefoons";
  const missing = sides.filter((s) => !slots[s]);
  const state = $("side-dice-state");
  state.textContent = !missing.length ? "verbonden ✓"
    : sides.length === 1 ? "niet verbonden: scan de code"
    : missing.length === 2 ? "geen verbonden: scan de code"
    : `${missing[0]} niet verbonden`;
  state.classList.toggle("ok", !missing.length);
  for (const s of sides) {
    const name = sides.length === 1 ? "Dobbeltelefoon" : `Dobbeltelefoon ${s}`;
    if (gameStarted && diceWasJoined[s] && !slots[s]) showToast(`${name} losgekoppeld: scan de QR-code in het menu links`);
    if (gameStarted && diceWasJoined[s] === false && slots[s]) showToast(`${name} weer verbonden`);
    diceWasJoined[s] = slots[s];
  }
}

$("btn-start").addEventListener("click", startGame);

// Lobby-keuze: hoe er gedobbeld wordt (de hosttelefoon kan altijd joinen). Keuze wordt onthouden.
//   "two"  = 2 dobbeltelefoons, links (spelers tl + bl) en rechts (tr + br)
//   "one"  = 1 dobbeltelefoon voor iedereen (gaat rond; slot "links")
//   "none" = geen dobbeltelefoons: dobbelknop onderin het bord (zoals bij het testbord)
const DICE_MODE_KEY = "hexbord-dice-mode";
const DICE_SIDES = { two: ["links", "rechts"], one: ["links"], none: [] };
let diceMode = "two";
try {
  const saved = localStorage.getItem(DICE_MODE_KEY);
  if (saved in DICE_SIDES) diceMode = saved;
  else if (localStorage.getItem("hexbord-dice-on-board") === "1") diceMode = "none"; // oude instelling
} catch { /* opslag geblokkeerd */ }

function applyDiceMode() {
  document.querySelectorAll("#dice-mode button").forEach((b) => b.classList.toggle("selected", b.dataset.mode === diceMode));
  const lobby = $("screen-lobby");
  lobby.classList.toggle("dice-one", diceMode === "one");
  lobby.classList.toggle("dice-none", diceMode === "none");
  $("slot-links-name").textContent = diceMode === "one" ? "Dobbeltelefoon" : "Links";
  $("lobby-dice-title").textContent = diceMode === "one" ? "Dobbeltelefoon" : "Dobbeltelefoons";
  Lobby.setSides(DICE_SIDES[playDiceMode()]);
  if (!gameStarted) renderSlots(Lobby.getSlots());
}

// Hoe er in dit potje gedobbeld wordt: het testbord altijd met de knop op het bord (de opgeslagen keuze blijft)
function playDiceMode() {
  return withPhones ? diceMode : "none";
}

function dicePhoneJoined() {
  const slots = Lobby.getSlots();
  return DICE_SIDES[playDiceMode()].some((s) => slots[s]);
}

$("dice-mode").addEventListener("click", (e) => {
  const mode = e.target.closest("[data-mode]")?.dataset.mode;
  if (!mode || mode === diceMode) return;
  diceMode = mode;
  try { localStorage.setItem(DICE_MODE_KEY, diceMode); } catch { /* opslag geblokkeerd */ }
  applyDiceMode();
});
applyDiceMode();
$("btn-back").addEventListener("click", () => {
  $("side-host").hidden = true;
  clearTimeout(autoStartTimer);
  Lobby.close();
  showScreen(Autosave.cancel() ? "menu" : "settings"); // verder spelen: terug naar het hoofdmenu
});

// ---------- Beurten + timer ----------
// Het potje loopt in drie delen:
// 1. "startroll" (wie begint?): iedereen gooit met de klok mee met 2 stenen; de hoogste begint.
//    Gelijk hoogste? Dan gooien alleen die spelers opnieuw. Tijdens de stenen-animatie: "busy".
// 2. "setup" (opbouw): vanaf de startspeler met de klok mee zet ieder 1 dorp + 1 straat (straat aan het dorp);
//    de laatste speler zet er 2 + 2, daarna gaat het tegen de klok in terug naar de startspeler.
//    De host tikt de stukken aan (alleen voor de speler aan de beurt); "Beurt eindigen" kan pas als alles staat.
// 3. Gewoon spel vanaf de startspeler, met de klok mee:
//    "roll"   -> knop "Dobbelen"
//    "rolled" -> na 5 s knop "Beurt eindigen"
// De timer start bij het dobbelen en blijft op 0:00 staan tot de beurt eindigt.
// Het bord is de baas over de fase; telefoons volgen via "state"-berichten.
const CLOCKWISE = ["tl", "tr", "br", "bl"];
const END_TURN_LOCK_MS = 5000;
let turnOrder = [];
let turnIndex = 0;
let phase = "roll";
let lockUntil = 0;
let turnEndsAt = 0;
let timerTick = null;
// Wie begint?
let startContenders = [];  // stoelen die (nog) meegooien, met de klok mee
let startIdx = 0;
let startRolls = {};       // stoel -> laatste worp
// Opbouw
let setupQueue = [];       // [{ seat, n }]: n dorpen + n straten
let setupPos = 0;

function resetTurns() {
  turnOrder = CLOCKWISE.filter((seat) => gameConfig?.players.some((p) => p.seat === seat));
  turnIndex = 0;
  phase = "startroll";
  startContenders = [...turnOrder];
  startIdx = 0;
  startRolls = {};
  setupQueue = [];
  setupPos = 0;
  lockUntil = 0;
  stealPending = null;
  stealAsks = [];
  goldUsed.clear(); answerGold(null);
  laars = null; Boot.stop(); Boot.mark(null);
  turnSerial++;
  stopTimer();
  renderStartRolls();
  highlightTurn();
}

function curSeat() {
  if (phase === "startroll" || phase === "busy") return startContenders[startIdx];
  if (phase === "setup") return setupQueue[setupPos]?.seat;
  return turnOrder[turnIndex];
}

function currentPlayer() {
  const seat = curSeat();
  return gameConfig?.players.find((p) => p.seat === seat);
}

// Opbouw: wat staat er deze beurt al (stukken met setupTurn = deze beurt)
function setupStatus() {
  const q = setupQueue[setupPos];
  if (phase !== "setup" || !q) return null;
  const need = setupNeed();
  let dorp = 0, stad = 0, straat = 0; // straat = straten én boten
  for (const b of builds.values()) if (b.setupTurn === setupPos) b.kind === "dorp" ? dorp++ : b.kind === "stad" ? stad++ : straat++;
  // Heel klein eiland met veel spelers: is er nergens meer plek voor het dorp of de stad, dan mag de beurt ook door
  const view = rulesView(), kind = dorp < need.dorp ? "dorp" : stad < need.stad ? "stad" : null;
  const full = Boolean(kind) && !model.vertices.some((v) => !Rules.build(view, { kind, id: v.id, seat: q.seat }));
  // Potje zonder hosttelefoon: niemand kan bouwen, dus de beurt mag door
  const ready = (dorp >= need.dorp && stad >= need.stad && straat >= need.ways) || full || !hostSeen;
  return { need: need.ways, needDorp: need.dorp, needStad: need.stad, dorp, stad, straat, ready };
}

// Wat moet er in opbouwbeurt `pos` komen? Basis: n dorpen + n straten/boten. Burchten en Barbaren: heen een
// dorp, terug een stad (de laatste speler zet ze allebei in één beurt), steeds met een straat of boot eraan.
function setupNeed(pos = setupPos) {
  const q = setupQueue[pos];
  if (!q) return null;
  if (!isBB()) return { dorp: q.n, stad: 0, ways: q.n };
  const last = turnOrder.length - 1;
  if (pos < last) return { dorp: 1, stad: 0, ways: 1 };
  if (pos === last) return { dorp: 1, stad: 1, ways: 2 };
  return { dorp: 0, stad: 1, ways: 1 };
}

// "een dorp en een straat", "een dorp, een stad en twee straten", ...
function setupTodo(need) {
  const parts = [need.dorp && (need.dorp === 2 ? "twee dorpen" : "een dorp"), need.stad && "een stad", need.ways === 2 ? "twee straten" : "een straat"];
  return new Intl.ListFormat("nl").format(parts.filter(Boolean));
}

function highlightTurn() {
  const seat = gameStarted ? curSeat() : null;
  document.querySelectorAll(".player-panel").forEach((panel) => {
    panel.classList.toggle("active-turn", panel.dataset.seat === seat);
    panel.classList.remove("time-up");
  });
}

function broadcastState() {
  const wait = waitState();
  waitSent = JSON.stringify(wait);
  traderFlags();
  Stats.sync(); // beurttijd: ziet zelf wanneer een beurt begint of eindigt
  const p = currentPlayer();
  Lobby.broadcast({
    type: "state",
    phase,
    player: p ? { name: p.name, color: p.color, seat: p.seat } : null,
    lockMs: Math.max(0, lockUntil - Date.now()),
    started: gameStarted,
    setup: setupStatus(),
    gold: goldAsk && { red: goldAsk.red, yellow: goldAsk.yellow, ms: Math.max(0, goldAsk.until - Date.now()) }, // gouden dobbelsteen: de telefoon vraagt welke steen
    diceMode: playDiceMode(), // "one": de telefoon bedient iedereen
    rover: { tile: Rover.tile, choosing: Rover.choosing, // host: waar hij staat, en of hij verzet moet worden
      pirate: Pirate.hex, pirateChoosing: Pirate.choosing, asleep: sleepTurn === turnSerial, // zeerover: zeevak "q,r" en of hij (ook) gekozen kan worden
      victims: pirateVictims() }, // dorpen/steden aan zijn vak (deze beurt verzet): daar mag gestolen worden
    steal: stealNow()?.options ?? null, // stoelen: "van wie is er gestolen?"
    stealId: stealNow()?.id ?? null, // hoort bij het antwoord: de host stuurt het opnieuw tot het bord het bevestigt
    winner: Winner.state(), // einde van het spel: naam, punten en welke knoppen de host toont
    devBusy: DevCards.busy, // er wordt een ontwikkelingskaart gespeeld
    wait, // waarom de knop op de telefoon (button) en het bouwen op de host (build) nu wachten: tekst of null
    treasureRoads, // schat: zoveel straten moet de speler aan de beurt nog bouwen
    // Noormannenspoor (n / 7); attacking = krachtmeting loopt; plunder = de host kiest welke stad een dorp wordt
    barbarians: isBB() ? { pos: Barbarians.pos, attacks: Barbarians.attacks, attacking: attackBusy,
      plunder: plunderPending && { seat: plunderPending.seat, options: plunderPending.options } } : null,
    // Voortgangskaarten: wie na de poort van deze beurt mag trekken; Goudmaker gespeeld (worp ligt vast)
    progress: isBB() ? { draw: progDraw?.turn === turnSerial ? progDraw : null, alchemist: alchemist?.turn === turnSerial ? alchemist : null } : null,
    // Vulkaan barst uit: busy = niets bouwen; tile + n (hoek, zodra de lavasteen ligt) om het steentje te laten gloeien
    volcano: volcanoBusy ? { busy: true, tile: volcanoNow?.tile ?? null, n: volcanoNow?.n ?? null, big: Boolean(volcanoNow?.big) } : null,
    fury: superOn() && fury ? { n: fury.n, marks: fury.marks.map((m) => ({ tile: m.tile, kind: m.kind })) } : null, // supervulkaan
    wander: wanderBusy, // het Dwaalbos loopt: niets bouwen
    roulette: rouletteBusy, // de roulettetegel draait
    honey: honey && model.tiles.some(Honing.isTree) ? { busy: honeyBusy, n: honey.n } : null, // Honingboom: gespaarde potten
    flood: flood && (flood.step || flood.silt) ? { step: flood.step, tiles: flood.tiles, left: flood.left, silt: flood.silt, busy: floodBusy } : null, // tsunami
    draak: Samen.state(), // samenwerken: levens, spoor, brandende tegels en wie een kamp heeft
    storm: storm?.step ? { tiles: storm.near, busy: stormBusy } : null, // tornado: boven welke drie tegels de wolk hangt
    trader: traderState(), // koopmansschip: waar het ligt of komt, en wie er mag ruilen
    feast: feastBusy, // dorpsfeest: even wachten
    fort: Burcht.id ? { ...Burcht.state, busy: fortBusy } : null, // Piratenburcht: getallen, wat al viel, kapotte tegel
    giants: Reus.count ? { busy: giantBusy, n: Reus.levels() } : null, // Slapende Reus: gegooide zevens per reus
    // Kraken: waar hij ligt, of hij bezig is, en wat de host moet kiezen (zeevak of boot)
    kraken: { hex: Kraken.hex, busy: krakenBusy, step: krakenPick?.step ?? null, keys: krakenPick?.keys ?? [], prey: krakenPick?.prey ?? [], options: krakenPick?.options ?? [] },
  });
  renderTestControls();
}

// ---------- Dobbelknop op het bord: dezelfde als op de telefoon, onderin het scherm ----------
// Altijd bij "geen dobbeltelefoons" en het testbord, en verder zolang wie aan de beurt is geen verbonden telefoon heeft
let testCountdown = null;

function boardButton() {
  const slots = Lobby.getSlots(), mode = playDiceMode();
  return mode === "none" || !slots[mode === "one" ? "links" : SIDE_OF_SEAT[curSeat()]];
}

function renderTestControls() {
  clearTimeout(testCountdown);
  $("test-controls").hidden = !gameStarted || !boardButton();
  if ($("test-controls").hidden) return;
  const btn = $("btn-test-action");
  const p = currentPlayer();
  $("test-turn").firstElementChild.textContent = p ? `${p.name} is aan de beurt` : "";
  $("test-controls").style.setProperty("--c", p ? p.color : "#d6bf94");

  const left = Math.ceil((lockUntil - Date.now()) / 1000);
  const st = setupStatus();
  const wait = waitState().button;
  if (wait) {
    setButtonText(btn, phase === "roll" ? "Dobbelen" : "Beurt eindigen", wait);
    btn.disabled = true;
  } else if (phase === "roll" || phase === "startroll") {
    setButtonText(btn, "Dobbelen", phase === "startroll" ? "wie begint?" : "");
    btn.disabled = false;
  } else if (phase === "busy") {
    setButtonText(btn, "Dobbelen", "…");
    btn.disabled = true;
  } else if (st) {
    setButtonText(btn, "Beurt eindigen", st.ready ? "" : `host zet ${[st.needDorp && `${st.needDorp} dorp`, st.needStad && `${st.needStad} stad`, `${st.need} straat`].filter(Boolean).join(" + ")}`);
    btn.disabled = !st.ready;
  } else if (left > 0) {
    setButtonText(btn, "Beurt eindigen", `nog ${left} s`);
    btn.disabled = true;
    testCountdown = setTimeout(renderTestControls, 200);
  } else {
    setButtonText(btn, "Beurt eindigen", "");
    btn.disabled = false;
  }
}

// Knop met vaste maat: hoofdtekst + kleine regel eronder. Past de tekst niet, dan krimpt de letter, niet de knop.
function setButtonText(btn, label, sub) {
  const labelEl = btn.querySelector(".btn-label");
  btn.querySelector(".btn-sub").textContent = sub;
  if (labelEl.textContent === label) return;
  labelEl.textContent = label;
  labelEl.style.fontSize = "";
  let size = parseFloat(getComputedStyle(labelEl).fontSize);
  while (labelEl.scrollWidth > labelEl.clientWidth && size > 8) {
    size -= 1;
    labelEl.style.fontSize = `${size}px`;
  }
}

// Bij een andere schermmaat (bijv. fullscreen) de letter opnieuw passend maken
window.addEventListener("resize", () => {
  $("btn-test-action").querySelector(".btn-label").textContent = "";
  renderTestControls();
});

$("btn-test-action").addEventListener("click", (e) => {
  mainAction();
  e.currentTarget.blur(); // zodat spatie niet ook nog de knop indrukt
});

function endTurn() {
  if (!gameStarted) return;
  if (phase === "setup") { endSetupTurn(); return; }
  if (phase !== "rolled" || Date.now() < lockUntil) return;
  if (plunderPending && !Lobby.getSlots().host) choosePlunder(plunderPending.options[0]); // geen host meer: dan de eerste stad
  if (busyReason("end")) return;
  if (Winner.claim()) return; // genoeg punten: eerst de winnaar
  treasureRoads = 0;
  stopTimer();
  Board.setRolled($("tokens"), model, []); FishGrounds.setRolled($("tokens"), model, null); // markering van de worp vervaagt bij beurt eindigen
  Cards.clear();
  DevCards.endTurn(); // gespeelde actiekaarten weg; ridders en punten blijven liggen
  resolveKnightPending(); // weggeduwde ridder zonder nieuwe plek: naar de dichtstbijzijnde vrije plek
  resolveMetroPending();  // metropool nog niet geplaatst en geen host meer: op de eerste vrije stad
  const prevSeat = curSeat();
  rollBusy = false;
  turnNo++;
  turnIndex = (turnIndex + 1) % turnOrder.length;
  phase = "roll";
  Rover.cancel(); // niet verzet? dan blijft hij staan (zeerover ook)
  Pirate.cancel(); // ook als alleen de zeerover verzet moest worden (ridder verjaagt hem)
  cancelKraken();  // niet verzet of geen boot gekozen? dan blijft hij rustig liggen
  honeyTurn();     // Honingboom: na een volle ronde zonder zijn getal een pot erbij
  floodTurn();     // tsunami: voorteken, golf, of het water zakt
  stormTurn();     // tornado: voorteken of de tocht
  traderTurn();    // koopmansschip: belboei, aanleggen of wegvaren
  Samen.round();   // samenwerken: na een volle ronde is de draak een stap verder
  nextTurn(prevSeat);
}

// Beurt naar de volgende (curSeat is al bijgewerkt): telefoons + host bijwerken, lichtkomeet
function nextTurn(prevSeat) {
  turnSerial++;
  treasureRoads = 0;
  broadcastState();
  sendBuilds(); // "ongedaan maken" geldt alleen binnen de beurt
  sendDev(); // nieuwe beurt: weer een ontwikkelingskaart mogelijk
  // Lichtkomeet naar de volgende speler; het vak licht op als hij aankomt
  document.querySelectorAll(".player-panel.active-turn").forEach((p) => p.classList.remove("active-turn"));
  announceTurn(prevSeat === curSeat() ? null : prevSeat);
}

function announceTurn(fromSeat) {
  const p = currentPlayer();
  if (!p) { highlightTurn(); return; }
  TurnFx.play({ fromSeat, toSeat: p.seat, color: p.color, name: p.name, onArrive: highlightTurn });
}

// ---------- Wie begint? ----------
function startRoll() {
  if (!gameStarted || phase !== "startroll") return;
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const player = currentPlayer();
  phase = "busy";
  broadcastState();
  const landed = () => {
    startRolls[player.seat] = d1 + d2;
    renderStartRolls();
    showToast(`${player.name} gooit ${d1} + ${d2} = ${d1 + d2}`);
    later(() => { if (phase === "busy") afterStartRoll(); }, 1400);
  };
  if (throwDice(player, [d1, d2], () => { landed(); clearDiceSoon(); })) return;
  landed();
}

// Stenen even laten liggen en dan vervagen (zonder lichtdans)
function clearDiceSoon() {
  clearAfterRoll();
  afterRollTimers.push(setTimeout(() => Dice.fade(), DICE_HOLD_MS + 400));
}

function afterStartRoll() {
  const prevSeat = curSeat();
  if (startIdx < startContenders.length - 1) {
    startIdx++;
    phase = "startroll";
    nextTurn(prevSeat);
    return;
  }
  const best = Math.max(...startContenders.map((s) => startRolls[s]));
  const winners = startContenders.filter((s) => startRolls[s] === best);
  const name = (s) => gameConfig.players.find((p) => p.seat === s)?.name;
  if (winners.length > 1) {
    // Gelijk: alleen die spelers gooien opnieuw
    showToast(`Gelijk (${best}): ${winners.map(name).join(" en ")} gooien opnieuw`);
    startContenders = winners;
    startIdx = 0;
    // phase blijft "busy" tot de toast gelezen is
    later(() => { if (phase === "busy") { phase = "startroll"; nextTurn(prevSeat); } }, 1800);
    return;
  }
  // Startspeler gevonden: volgorde vanaf hem met de klok mee; opbouw heen en (tegen de klok in) terug
  const first = winners[0];
  renderStartRolls(first);
  showToast(`${name(first)} begint! (${best})`);
  const i = turnOrder.indexOf(first);
  turnOrder = [...turnOrder.slice(i), ...turnOrder.slice(0, i)];
  turnIndex = 0;
  setupQueue = [
    ...turnOrder.slice(0, -1).map((seat) => ({ seat, n: 1 })),
    { seat: turnOrder[turnOrder.length - 1], n: 2 },
    ...turnOrder.slice(0, -1).reverse().map((seat) => ({ seat, n: 1 })),
  ];
  setupPos = 0;
  later(() => {
    if (phase !== "busy") return;
    phase = "setup";
    nextTurn(prevSeat);
    showToast(`Opbouw: ${name(first)} zet een dorp en een straat`);
  }, 2200);
}

// Worp "wie begint" in de spelersvakken; winner = stoel van de startspeler (goud)
function renderStartRolls(winner = null) {
  document.querySelectorAll(".player-panel").forEach((panel) => {
    const el = panel.querySelector(".player-start");
    if (!el) return;
    const v = startRolls[panel.dataset.seat];
    el.hidden = v == null;
    el.textContent = v == null ? "" : `🎲 ${v}`;
    el.classList.toggle("winner", panel.dataset.seat === winner);
  });
}

// ---------- Testbord: startposities automatisch ----------
// Geen "wie begint" en geen opbouw: in dezelfde volgorde als de opbouw (heen met de klok mee, terug ertegenin)
// krijgt elke speler 2 dorpen met elk een straat, op sterke plekken (meeste stipjes, liefst verschillende
// grondstoffen), volgens de afstandsregel. Daarna kan de eerste speler (linksboven, met de klok mee) meteen dobbelen.
function quickStart() {
  const tileById = new Map(model.tiles.map((t) => [t.id, t]));
  const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
  const neighbours = (vid) => allEdges().filter((e) => e.a === vid || e.b === vid); // ook over zee: de afstandsregel geldt daar net zo goed
  const other = (e, vid) => (e.a === vid ? e.b : e.a);
  // Een meer heeft geen gewoon fiche maar vis bij 2, 3, 12 en 11 (samen 6 stipjes)
  const lakePips = Board.LAKE_NUMBERS.reduce((s, n) => s + pips(n), 0);
  const tilePips = (t) => (t.terrain === "meer" ? lakePips : pips(t.number));
  const score = (v) => {
    const ts = v.tileIds.map((id) => tileById.get(id)).filter((t) => t && tilePips(t) > 0);
    return ts.reduce((s, t) => s + tilePips(t), 0) + new Set(ts.map((t) => t.terrain)).size * 0.8;
  };
  const free = (v) => !builds.has(v.id) && !Volcano.touches(model, v) && !Roulette.touches(model, v) && !neighbours(v.id).some((e) => {
    const b = builds.get(other(e, v.id));
    return b && b.kind !== "straat";
  });

  const order = [...turnOrder, ...[...turnOrder].reverse()];
  order.forEach((seat, k) => {
    const second = k >= turnOrder.length; // terugweg = tweede dorp: levert de startgrondstoffen
    // Willekeurig een van de drie beste vrije plekken, zodat het testbord niet elke keer hetzelfde is
    let best = model.vertices.filter(free).map((v) => ({ v, s: score(v) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s).slice(0, 3);
    // Geen plek met stipjes meer vrij (bijv. een testkaart met alleen meren): dan een willekeurige vrije
    // hoek aan een tegel die geen mist is, zodat er toch altijd dorpen en straten klaarstaan
    if (!best.length) {
      best = model.vertices.filter(free)
        .filter((v) => v.tileIds.some((id) => { const t = tileById.get(id); return t && t.terrain !== "mist"; }))
        .map((v) => ({ v, s: 0 }));
    }
    if (!best.length) return;
    const { v } = best[Math.floor(Math.random() * best.length)];
    // Burchten en Barbaren: de tweede ronde is een stad
    builds.set(v.id, second ? { kind: isBB() ? "stad" : "dorp", seat, second: true } : { kind: "dorp", seat });
    // Straat naar de sterkste vrije buurhoek
    const roads = neighbours(v.id).filter((e) => isLandEdge(e) && !builds.has(e.id))
      .sort((a, b) => score(vertexById(other(b, v.id))) - score(vertexById(other(a, v.id))));
    if (roads[0]) builds.set(roads[0].id, { kind: "straat", seat });
  });

  phase = "roll";
  turnIndex = 0;
  turnSerial++;
  updatePoints();
  renderPieces();
  sendBuilds();
  broadcastState();
  // Na de aankondiging van de eerste speler (spelersvakken staan dan op hun plek)
  later(() => {
    showToast("Testbord: startposities en startgrondstoffen staan klaar, er kan gedobbeld worden");
    giveStartResources();
  }, 4200);
}

// Startgrondstoffen: 1 kaart per grondstoftegel naast het tweede dorp van elke speler (Burchten en
// Barbaren: naast de stad uit de opbouw). Ze blijven bij de spelersvakken liggen tot de eerste worp.
function giveStartResources() {
  const seconds = [...builds].filter(([, b]) => (b.kind === "dorp" || b.kind === "stad") && b.second).map(([id]) => id);
  if (!seconds.length) return;
  const list = Cards.startGains(model, builds, seconds);
  Stats.gains(list);
  Cards.show(model, list);
}

// ---------- Opbouw ----------
function endSetupTurn() {
  const st = setupStatus();
  if (!st?.ready || busyReason("end")) return;
  const prevSeat = curSeat();
  setupPos++;
  if (setupPos >= setupQueue.length) {
    // Iedereen staat: eerst de dreun "Start het spel!" (js/start-fx.js), daarna begint de startspeler.
    // Tijdens de animatie fase "busy": telefoons en host kunnen even niets.
    phase = "busy";
    broadcastState();
    document.querySelectorAll(".player-panel.active-turn").forEach((p) => p.classList.remove("active-turn"));
    const game = gameSerial;
    within(9000, () => new Promise((res) => StartFx.play({
      tiles: () => fxTiles((t) => t.terrain !== "mist"),
      colors: gameConfig.players.map((p) => p.color),
      onDone: res,
    })), StartFx.stop).then(() => {
      if (!gameStarted || gameSerial !== game || phase !== "busy") return;
      phase = "roll";
      turnIndex = 0;
      turnNo = 1;
      startRolls = {};
      renderStartRolls();
      nextTurn(prevSeat); // lichtkomeet van de laatste opbouwer naar de startspeler
      showToast(`Startgrondstoffen! Het spel begint: ${currentPlayer()?.name} dobbelt`);
      giveStartResources(); // kaarten van het tweede dorp vliegen naar de spelers
    });
    return;
  }
  nextTurn(prevSeat);
  showToast(`${currentPlayer()?.name} zet ${setupTodo(setupNeed())}`);
}

function startTimer() {
  stopTimer();
  turnEndsAt = Date.now() + gameConfig.timer.seconds * 1000;
  updateTimer();
  timerTick = setInterval(updateTimer, 200);
}

function stopTimer() {
  clearInterval(timerTick);
  timerTick = null;
  // Alle timers terug naar de ingestelde tijd
  document.querySelectorAll(".player-timer").forEach((el) => {
    el.textContent = `⏱ ${formatTime(gameConfig?.timer.seconds ?? 0)}`;
  });
}

function updateTimer() {
  const panel = document.querySelector(`.player-panel[data-seat="${curSeat()}"]`);
  const timerEl = panel?.querySelector(".player-timer");
  if (!timerEl) return;
  const left = Math.max(0, Math.ceil((turnEndsAt - Date.now()) / 1000));
  timerEl.textContent = `⏱ ${formatTime(left)}`;
  if (left === 0) {
    clearInterval(timerTick);
    timerTick = null;
    panel.classList.add("time-up");
  }
}

// ---------- Dobbelen ----------
function roll() {
  if (!gameStarted || phase !== "roll") return;
  if (busyReason("roll")) return; // metropool plaatsen, kaart die nog speelt, rover verzetten
  // Geen host meer om te kiezen: metropool op de eerste stad, weggeduwde ridder op de dichtstbijzijnde plek (vóór een aanval van de Noormannen)
  if (metroPending || knightPending) { resolveMetroPending(); resolveKnightPending(); sendBuilds(); }
  // Het bord bepaalt de uitslag; de stenen worden zo gegooid dat ze daarop landen
  // Goudmaker (voortgangskaart): de speler heeft de rode en de gele steen zelf gekozen
  const gold = alchemist?.turn === turnSerial ? alchemist : null;
  alchemist = null;
  const d1 = gold ? gold.red : 1 + Math.floor(Math.random() * 6); // bij Burchten en Barbaren de rode steen
  const d2 = gold ? gold.yellow : 1 + Math.floor(Math.random() * 6); // de gele steen
  // Burchten en Barbaren: derde steen = gebeurtenissteen (1-3 schip, 4 blauw, 5 groen, 6 geel; zie EVENT_FACES)
  const ev = !isBB() ? 0 : Barbarians.debug.ship ? 1 : 1 + Math.floor(Math.random() * 6);
  lastRoll = { red: d1, yellow: d2, sum: d1 + d2, event: ev ? EVENT_FACES[ev] : null, turn: turnSerial };
  rollBusy = true;
  const player = currentPlayer();
  phase = "rolled";
  lockUntil = Date.now() + END_TURN_LOCK_MS;
  Board.setRolled($("tokens"), model, []); FishGrounds.setRolled($("tokens"), model, null); // markering van de vorige worp vervaagt
  Cards.clear();
  if (gameConfig.timer.enabled) startTimer();
  broadcastState();
  const game = gameSerial;
  const landed = () => safely(async () => {
    if (!gold) await goldenDie(player);
    if (gameSerial !== game || !gameStarted) return;
    const { red, yellow, sum } = lastRoll; // na een gouden dobbelsteen anders dan d1 en d2
    Stats.roll(player?.seat, red, yellow, lastRoll.event);
    // Schip op de gebeurtenissteen: de Noormannen varen een plek dichterbij (js/barbarians.js)
    // Bereikt het de poort, dan eerst de aanval (krachtmeting) en pas daarna opbrengst/lichtdans/7
    return afterRoll(sum, lastRoll.event === "schip" && isBB() ? safely(shipComes, () => { shipBusy = false; }) : null);
  }, () => { rollBusy = giantBusy = false; });
  if (!throwDice(player, ev ? [d1, d2, ev] : [d1, d2], landed)) landed();
}

// ---------- Gouden dobbelsteen ----------
// Elke speler mag één keer per potje na zijn worp de rode of de gele steen opnieuw gooien. Dat kiest hij op de dobbeltelefoon,
// terwijl de stenen nog liggen: zolang hij hem heeft, wacht het bord daar na elke worp GOLD_MS op (of tot "Laten liggen").
// Niet zonder dobbeltelefoon, niet bij samenwerken (de draak is doorgerekend) en niet na de Goudmaker. De nieuwe worp telt.
const GOLD_MS = 8000;
const canGold = (player) => Boolean(player) && !isCoop() && !goldUsed.has(player.seat) && !boardButton();

async function goldenDie(player) {
  if (!canGold(player)) return;
  const game = gameSerial;
  const die = await new Promise((resolve) => {
    const ask = goldAsk = { red: lastRoll.red, yellow: lastRoll.yellow, until: Date.now() + GOLD_MS, resolve };
    setTimeout(() => { if (goldAsk === ask) answerGold(null); }, GOLD_MS + 300); // iets langer dan de telefoon aftelt
    broadcastState();
  });
  if (gameSerial !== game || !gameStarted || !die) return;
  goldUsed.add(player.seat);
  const value = 1 + Math.floor(Math.random() * 6);
  await within(6000, () => new Promise((resolve) => {
    if (!Dice.again(die === "red" ? 0 : 1, { value, onLanded: resolve, ...throwFrom(player) })) resolve();
  }));
  if (gameSerial !== game || !gameStarted) return;
  lastRoll[die] = value;
  lastRoll.sum = lastRoll.red + lastRoll.yellow;
}

// Van de dobbeltelefoon: "red" of "yellow" = die steen opnieuw, anders laten liggen
function answerGold(die) {
  if (!goldAsk) return;
  const { resolve } = goldAsk;
  goldAsk = null;
  resolve(die === "red" || die === "yellow" ? die : null);
  broadcastState();
}

// Schip gegooid: eerst aandacht voor de steen (het schip komt eruit en vaart naar het spoor), dan pas de stap.
// Klaar als de stap (en een eventuele aanval) voorbij is; daarna begint de lichtdans.
async function shipComes() {
  const game = gameSerial;
  // Vaart het schip nog terug van de vorige aanval, dan komt deze stap er vanzelf achteraan (queued)
  if (!Barbarians.busy) {
    shipBusy = true;
    broadcastState();
    await within(8000, () => ShipLeap.play(Dice.lift(2, ShipLeap.BIG)), ShipLeap.stop);
    if (gameSerial !== game || !gameStarted) return;
  }
  const attack = Barbarians.advance({ onAttack: () => safely(barbarianAttack, stopAttack) });
  broadcastState();
  await (attack ?? new Promise((res) => setTimeout(res, shipBusy ? Barbarians.SAIL_MS : 0)));
  if (gameSerial === game) shipBusy = false;
}
// Gebeurtenissteen (Burchten en Barbaren): wat elk vlak betekent. Schip = de Noormannen een boei dichterbij
// (stap Noormannenspoor), poort = voortgangskaart in die kleur voor wie ver genoeg is (stap voortgangskaarten).
const EVENT_FACES = { 1: "schip", 2: "schip", 3: "schip", 4: "blauw", 5: "groen", 6: "geel" };

// ---------- De Noormannen vallen aan (Burchten en Barbaren, stap 8; variant A "Krachtmeting") ----------
// Het schip bereikt de burchtpoort (plek 7). Noormannen = aantal steden op het bord, ridders = som van de
// niveaus van alle actieve ridders. Genoeg ridders: wie het meest bijdroeg wordt "Beschermer van Gennep"
// (1 punt, defenders); bij gelijkspel krijgt elk van hen een voortgangskaart naar keuze (pakken de spelers zelf).
// Te weinig: het bord wordt weer licht en elke speler met minstens één stad en de minste ridderkracht verliest
// een stad (wordt een dorp); heeft hij er meer, dan kiest de host welke (plunder). Daarna worden alle ridders inactief.
// Productie, lichtdans en een eventuele 7 komen pas na de aanval (roll wacht op de Promise).
// (attackBusy, plunderPending en defenders staan bovenin: broadcastState/pointsOf gebruiken ze al bij het laden)
const PLUNDER_SHOW_MS = 2000; // na de laatste stad: zien wat er over is, voor de lichtdans het bord weer dimt

function screenOf(vertexId) {
  const v = vertexById(vertexId), m = $("pieces").getScreenCTM();
  if (!v || !m) return { x: innerWidth / 2, y: innerHeight / 2 };
  const p = new DOMPoint(v.x, v.y).matrixTransform(m);
  return { x: p.x, y: p.y };
}

function scoreTarget(seat) {
  const el = document.querySelector(`.player-panel[data-seat="${seat}"] .pc-score`) ?? document.querySelector(`.player-panel[data-seat="${seat}"]`);
  const r = el?.getBoundingClientRect();
  return { target: r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }, rot: seat[0] === "t" ? 180 : 0 };
}

async function barbarianAttack() {
  if (!gameStarted) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame;
  const players = gameConfig.players;
  const cities = [...builds].filter(([, b]) => b.kind === "stad");
  const actives = [...knights].filter(([, k]) => k.a);
  const per = new Map(players.map((p) => [p.seat, { p, cities: [], k: 0 }]));
  // Een stad met een metropool kan niet geplunderd worden: wie alleen metropolen heeft, loopt geen gevaar
  for (const [id, b] of cities) if (!metros.includes(id)) per.get(b.seat)?.cities.push(id);
  for (const [, k] of actives) { const r = per.get(k.seat); if (r) r.k += k.l; }
  const strength = actives.reduce((n, [, k]) => n + k.l, 0);
  const safe = strength >= cities.length;
  attackBusy = true;
  broadcastState();
  // Penningen: een rode per stad, een gouden per niveau van elke actieve ridder (vanaf het stuk zelf)
  const reds = cities.map(([id]) => screenOf(id));
  const golds = actives.flatMap(([id, k]) => Array.from({ length: k.l }, () => screenOf(id)));
  // Hapert een animatie van de aanval, dan gaan de gevolgen toch door (within)
  await within(12000, () => BarbarianAttack.start({ reds, golds, safe }));
  if (!alive()) return;
  if (safe) {
    const best = Math.max(0, ...[...per.values()].map((r) => r.k));
    const top = best > 0 ? [...per.values()].filter((r) => r.k === best) : [];
    if (top.length === 1) {
      const seat = top[0].p.seat;
      await within(8000, () => BarbarianAttack.cards([{ kind: "beschermer", ...scoreTarget(seat) }]));
      if (!alive()) return;
      defenders.set(seat, (defenders.get(seat) ?? 0) + 1);
      showToast(`${top[0].p.name} is Beschermer van Gennep`);
    } else if (top.length > 1) {
      await within(8000, () => BarbarianAttack.cards(top.map((r) => ({ kind: "voortgang", ...scoreTarget(r.p.seat) }))));
      if (!alive()) return;
    }
  } else {
    const withCity = [...per.values()].filter((r) => r.cities.length > 0);
    const min = Math.min(...withCity.map((r) => r.k));
    await within(4000, () => BarbarianAttack.light());
    if (!alive()) return;
    for (const r of withCity.filter((r) => r.k === min)) {
      let id = r.cities[0];
      if (r.cities.length > 1 && Lobby.getSlots().host) {
        const unmark = BarbarianAttack.mark(r.cities.map(screenOf));
        id = await new Promise((resolve) => {
          plunderPending = { seat: r.p.seat, options: r.cities, resolve };
          broadcastState();
        });
        plunderPending = null;
        unmark();
        if (!alive()) return;
      }
      await within(6000, () => BarbarianAttack.burn(screenOf(id)));
      if (!alive()) return;
      const b = builds.get(id);
      // Stad wordt een dorp; een stadsmuur valt mee (stort in op de projectie)
      if (b?.kind === "stad") { const { from, wall, ...rest } = b; builds.set(id, { ...rest, kind: "dorp" }); if (wall != null) wallFall.add(id); }
      renderPieces(); updatePoints(); sendBuilds();
      showToast(`De Noormannen plunderen een stad van ${r.p.name}`);
    }
    await pause(PLUNDER_SHOW_MS);
    if (!alive()) return;
  }
  // Alle ridders gaan naar huis (inactief); niets van voor de aanval terug te draaien
  for (const [id, k] of knights) if (k.a) knights.set(id, { ...k, a: false });
  buildHistory.push({ barrier: true, turn: -1 });
  renderPieces(); updatePoints(); sendBuilds(); checkSpecials();
  BarbarianAttack.end();
  attackBusy = false;
  broadcastState();
}

// Host: welke stad wordt geplunderd (bij meer dan één stad)
function choosePlunder(id) {
  if (!plunderPending) { rejectHost("Er hoeft nu geen stad gekozen te worden"); return; }
  if (!plunderPending.options.includes(id)) { rejectHost("Tik een van de rood omcirkelde steden aan"); return; }
  const { resolve } = plunderPending;
  plunderPending = null;
  resolve(id);
}

function stopAttack() {
  if (plunderPending) { const { resolve, options } = plunderPending; plunderPending = null; resolve(options[0]); }
  attackBusy = false;
  BarbarianAttack.stop();
}

const DICE_HOLD_MS = 900; // zo lang blijven de stenen liggen voordat ze vervagen
let afterRollTimers = [];

function clearAfterRoll() {
  afterRollTimers.forEach(clearTimeout);
  afterRollTimers = [];
  Glow.stop();
}

// Na de worp, op volgorde: stenen vervagen, de Noormannen (ship = Promise van shipComes, al bij het landen begonnen), kaartruggen
// voor wie na een poort mag trekken, lichtdans op de tegels, en dan de opbrengst of (bij een 7) de reus en de struikrover.
// Tot die er is, kan er niet gebouwd worden en kan de beurt niet eindigen (rollBusy).
async function afterRoll(sum, ship) {
  clearAfterRoll();
  const game = gameSerial, turn = turnSerial;
  const alive = () => gameStarted && gameSerial === game && turnSerial === turn && phase === "rolled";
  if (sum === 7) countSeven(); // Slapende Reus: onrustiger, of (derde 7) na de lichtdans wakker
  await pause(DICE_HOLD_MS);
  if (!alive()) return;
  await within(3000, () => new Promise((res) => Dice.fade(res)), Dice.clear);
  await ship;
  if (!alive()) return;
  await drawProgress();
  if (!alive()) return;
  await within(12000, () => new Promise((res) => Glow.play(sum, { onDone: res })), Glow.stop);
  if (!alive()) return;
  if (sum !== 7) { giveResources(sum); return; }
  feastCount([]); // dorpsfeest: een 7 is ook een worp zonder kaart
  if (giantBusy) await safely(wakeGiants, () => { giantBusy = false; }); // eerst de reus, dan kiest de speler met de nieuwe cijfers
  if (!alive()) return;
  rollBusy = false;
  if (isCoop()) { await safely(Samen.seven, () => { draakBusy = false; }); return; } // geen struikrover: de draak spuwt vuur
  // Burchten en Barbaren: struikrover of zeerover, maar pas na de eerste aanval van de Noormannen (tot dan slapen ze:
  // alleen de donkere dans; kaarten afleggen doen de spelers zelf)
  if (!isBB() || Barbarians.awake) moveRover({ pirate: isBB() });
  else { sleepTurn = turnSerial; broadcastState(); }
}

// De opbrengst: de gegooide tegels blijven gemarkeerd tot het einde van de beurt en de kaarten vliegen naar de spelers.
// Daarna, als hun getal viel: vulkaan, Dwaalbos, roulettetegel, Honingboom, Piratenburcht, en bij dubbel de Kraken
function giveResources(sum) {
  rollBusy = false;
  // Piratenburcht: een kapotte tegel met dit getal geeft deze keer niets
  fortSkip = model.tiles.find((t) => t.id === Burcht.broken && t.number === sum)?.id ?? null;
  const burnt = Samen.rolled(sum); // samenwerken: een brandende tegel geeft deze keer niets
  furyRoll(sum); // supervulkaan: een verwoeste tegel met dit getal ook niet
  Board.setRolled($("tokens"), model, model.tiles.filter((t) => Board.hits(t, sum) && pays(t.id)).map((t) => t.id), sum);
  FishGrounds.setRolled($("tokens"), model, sum);
  // Tsunami: overspoelde tegels geven niets, en de tegel met slib geeft de eerste keer dubbel. Supervulkaan: gold = dorpen krijgen er 2
  const special = { broken: fortSkip, wet: [...wetTiles(), ...fury.skip, ...burnt], rich: flood?.silt ?? null, gold: fury.marks.filter((m) => m.kind === "goud").map((m) => m.tile) };
  // Grondstof-, vis- en (Burchten en Barbaren) handelskaarten vliegen naar de spelers (js/cards.js)
  const list = Cards.gains(model, builds, sum, Rover.tile, { commodities: isBB(), ...special });
  if (isBB()) list.push(...aqueductGains(list));
  Stats.gains(list);
  feastCount(list);
  if (Rover.tile) Stats.missed(Cards.gains(model, builds, sum, null, special).filter((c) => c.tileId === Rover.tile)); // wat de struikrover tegenhield
  Cards.show(model, list);
  useSilt(sum);
  useFury(sum);
  if (list.length) lockUntil = Math.max(lockUntil, Date.now() + Cards.flightMs(list.length)); // beurt eindigen haalt de kaarten weg: eerst laten landen
  // Vulkaan met dit getal (zonder struikrover): eerst vliegen de kaarten, dan de lavasteen en de uitbarsting
  if (eruptingVolcanoes(sum).length) {
    volcanoBusy = true;
    volcanoTimer = setTimeout(() => safely(() => eruptVolcanoes(sum), stopVolcano), VOLCANO_DELAY_MS);
  }
  // Vulkaan onder water met dit getal: hij sist alleen
  for (const t of model.tiles) if (t.terrain === "vulkaan" && t.number === sum && isWet(t.id)) Volcano.hiss(t, model.size);
  // Dwaalbos met dit getal: na de kaarten (en na een vulkaan) ruilt het van plek met een buurtegel
  safely(() => wanderForests(sum), stopWander);
  // Roulettetegel met dit getal: na de kaarten draait hij naar een andere stand, met een nieuw getal
  safely(() => spinRoulettes(sum), stopRoulette);
  // Honingboom met dit getal: na de kaarten knapt hij en worden de potten verdeeld
  safely(() => harvestHoney(sum), stopHoney);
  // Piratenburcht: kapotte tegel herstelt, of een van zijn getallen is geraakt
  safely(() => fortTurn(sum), () => { fortBusy = ""; });
  // Dorpsfeest: wie vijf worpen lang niets kreeg
  safely(() => feastTurn(), () => { feastBusy = false; Feest.stop(); });
  // Dubbel gegooid: als laatste mag de speler de Kraken verzetten
  if (krakenOn() && (lastRoll?.red === lastRoll?.yellow || Kraken.debug.always)) safely(krakenTurn, () => { krakenBusy = false; });
  broadcastState();
}

// ---------- Vulkaan (js/volcano.js) ----------
// Valt het getal van een vulkaan (en staat de struikrover er niet op), dan gooit het bord na de kaarten een
// lavasteen (D6). De vulkaan barst uit en de rots landt op de hoek met dat cijfer: een dorp daar gaat terug naar
// de voorraad, een stad wordt een dorp (een stadsmuur stort in), een stad met metropool is beschermd, een ridder
// gaat terug naar de voorraad. Alles automatisch; de host hoeft niets te doen. Meer vulkanen met hetzelfde getal:
// na elkaar, elk met een eigen worp. Niets hiervan is terug te draaien (barrière in buildHistory).
const VOLCANO_DELAY_MS = 1600; // kaarten zijn dan grotendeels aangekomen
let volcanoTimer = null;

const eruptingVolcanoes = (sum) => model.tiles.filter((t) => t.terrain === "vulkaan" && t.number === sum && t.id !== Rover.tile && pays(t.id));

async function eruptVolcanoes(sum) {
  volcanoTimer = null;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame;
  const player = currentPlayer();
  for (const t of eruptingVolcanoes(sum)) {
    if (!alive()) return;
    const n = Volcano.debug.corner ?? 1 + Math.floor(Math.random() * 6);
    volcanoNow = { tile: t.id, n: null };
    broadcastState();
    await throwSpecialDie(player, n, "lava");
    if (!alive()) return;
    volcanoNow = { tile: t.id, n };
    Volcano.mark(t.id, n);
    broadcastState();
    const vid = Volcano.vertexOf(t, n);
    const shield = builds.get(vid)?.kind === "stad" && metros.includes(vid);
    await within(12000, () => Volcano.erupt({ tile: { ...t, size: model.size }, vertex: vertexById(vid), shield, onImpact: () => { if (alive()) volcanoHit(vid, shield); } }), Volcano.stop);
    if (!alive()) return;
    Volcano.mark(null);
    if (superOn()) await countEruption(t, alive);
    if (!alive()) return;
  }
  volcanoNow = null;
  volcanoBusy = false;
  broadcastState();
}

// De rots landt op hoekpunt vid
function volcanoHit(vid, shield) {
  const b = builds.get(vid), k = knights.get(vid);
  let changed = false;
  if (b && (b.kind === "dorp" || b.kind === "stad") && !shield) {
    const who = playerBySeat(b.seat)?.name ?? "?";
    if (b.kind === "stad") {
      const { from, wall, ...rest } = b;
      builds.set(vid, { ...rest, kind: "dorp" });
      if (wall != null) wallFall.add(vid); // muur stort in (renderCityExtras)
      showToast(`De vulkaan treft de stad van ${who}: het wordt een dorp`);
    } else {
      builds.delete(vid);
      showToast(`De vulkaan vernietigt het dorp van ${who}`);
    }
    changed = true;
  } else if (shield) showToast("De metropool houdt stand tegen de vulkaan");
  if (k) { knights.delete(vid); changed = true; } // ridder terug naar de voorraad
  if (!changed) return;
  buildHistory.push({ barrier: true, turn: -1 });
  piecesChanged();
}

// Lavasteen of krakensteen: één losse steen vanuit de hoek van de speler; klaar als hij weer vervaagd is
function throwSpecialDie(player, value, look) {
  return within(12000, () => new Promise((resolve) => {
    const landed = () => afterRollTimers.push(setTimeout(() => Dice.fade(resolve), DICE_HOLD_MS + 300));
    if (!throwDice(player, [value], landed, { look })) setTimeout(resolve, 400);
  }), Dice.clear);
}

function stopVolcano() {
  clearTimeout(volcanoTimer);
  volcanoTimer = null;
  volcanoBusy = false;
  volcanoNow = null;
  Volcano.stop();
  SuperVulkaan.skip();
}

// ---------- Dwaalbos (js/dwaalbos.js) ----------
// Valt het getal van het Dwaalbos, dan krijgt iedereen eerst gewoon zijn hout. Daarna ruilt het bos van plek met
// een willekeurige buurtegel (alleen hout, wol, graan, steen of erts). De buurtegel neemt zijn fiche mee, het
// bos krijgt op zijn nieuwe plek een ander getal uit 4, 5, 6, 8, 9 en 10 (Dwaalbos.next). Dorpen, steden, straten en
// ridders blijven staan; struikrover en koopman liften mee met de tegel waar ze op staan. Staat de struikrover op
// het bos, dan geeft het niets maar loopt het toch. Meer Dwaalbossen met hetzelfde getal: na elkaar.
const WANDER_DELAY_MS = 2200; // de kaarten zijn dan aangekomen
const WANDER_SWAP = new Set(["hout", "wol", "graan", "steen", "erts"]);

// Buurtegels waarmee het bos mag ruilen, met de klok mee
function wanderTargets(t) {
  const ang = (o) => Math.atan2(o.center.y - t.center.y, o.center.x - t.center.x);
  return model.tiles.filter((o) => WANDER_SWAP.has(o.terrain) && o.id !== Burcht.broken && !floodMarks(o.id) && Hex.distance(o, t) === 1).sort((a, b) => ang(a) - ang(b));
}

async function wanderForests(sum, delay = WANDER_DELAY_MS) { // delay 0 = testconsole: er vliegen geen kaarten
  const list = model.tiles.filter((t) => t.terrain === "dwaalbos" && t.number === sum && !isWet(t.id) && wanderTargets(t).length);
  if (!list.length) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && wanderBusy;
  wanderBusy = true;
  broadcastState();
  await pause(delay);
  // Eerst afmaken wat nog bezig is (uitbarsting, kaart, schat, struikrover die springt)
  while (alive() && (volcanoBusy || fortBusy === "herstel" || DevCards.busy || Treasures.busy || Rover.busy || Pirate.choosing)) await pause(200);
  for (const from of list) {
    const cands = wanderTargets(from);
    if (!alive()) return;
    if (!cands.length) continue;
    const to = cands.find((t) => t.id === Dwaalbos.debug.to) ?? cands[Math.floor(Math.random() * cands.length)];
    const number = Dwaalbos.next(model.tiles, from, to);
    const pair = [from.id, to.id];
    const rider = pair.indexOf(Rover.tile); // 0 = struikrover op het bos, 1 = op de buurtegel
    const mark = (skip) => Board.setRolled($("tokens"), model, model.tiles.filter((t) => Board.hits(t, sum) && pays(t.id) && !skip.includes(t.id)).map((t) => t.id), sum);
    mark([from.id]);
    const done = await within(30000, () => Dwaalbos.wander({ from, to, cands, number,
      onStart: () => { mark(pair); if (pair.includes(merchant?.tile)) Progress.renderMerchant(model, null); },
      onPos: (p) => { if (rider >= 0) Rover.ride(rider ? p.N : p.F); } }), Dwaalbos.skip);
    if (!done || !alive()) return;
    for (const k of ["terrain", "variant", "number"]) [from[k], to[k]] = [to[k], from[k]];
    to.number = number;
    for (const t of [from, to]) Board.refreshTile($("board"), $("tokens"), t);
    if (rider >= 0) Rover.settle(pair[1 - rider]);
    if (pair.includes(merchant?.tile)) {
      merchant = { ...merchant, tile: pair[1 - pair.indexOf(merchant.tile)] };
      Progress.renderMerchant(model, merchant, playerBySeat(merchant.seat)?.color);
    }
    mark([]); // het bos heeft nu een ander getal: geen markering meer
    Glow.setModel(model);
    TileLife.refresh();
    sendBoardToHost();
  }
  wanderBusy = false;
  broadcastState();
}

function stopWander() {
  wanderBusy = false;
  Dwaalbos.stop();
}

// ---------- Roulettetegel (js/roulette.js) ----------
// Op elke hoek een andere grondstof of goud. Valt zijn getal, dan krijgt elk dorp en elke stad de grondstof van de eigen hoek
// (Cards.gains). Daarna draait het rad: altijd een andere stand en een ander getal uit 4, 5, 6, 8, 9 en 10. Dat getal is echt
// willekeurig, dus een 6 of 8 kan dan naast een andere 6 of 8 komen. Staat de struikrover erop, of geeft de tegel deze worp
// niets (water, krater, kapotgeschoten), dan draait hij ook niet. Meer roulettetegels met hetzelfde getal: na elkaar.
const ROULETTE_DELAY_MS = 2200; // de kaarten zijn dan aangekomen

async function spinRoulettes(sum, delay = ROULETTE_DELAY_MS) { // delay 0 = testconsole: er vliegen geen kaarten
  const list = model.tiles.filter((t) => t.terrain === "roulette" && t.number === sum && t.id !== Rover.tile && pays(t.id));
  if (!list.length) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && rouletteBusy;
  rouletteBusy = true;
  broadcastState();
  await pause(delay);
  // Eerst afmaken wat nog bezig is (uitbarsting, Dwaalbos, kaart, schat, struikrover die springt)
  while (alive() && (volcanoBusy || wanderBusy || fortBusy === "herstel" || DevCards.busy || Treasures.busy || Rover.busy || Pirate.choosing)) await pause(200);
  const turned = [];
  for (const t of list) {
    if (!alive()) return;
    turned.push(t.id); // de markering gaat eraf: straks heeft hij een ander getal
    Board.setRolled($("tokens"), model, model.tiles.filter((o) => Board.hits(o, sum) && pays(o.id) && !turned.includes(o.id)).map((o) => o.id), sum);
    const to = Roulette.next(t);
    const done = await within(12000, () => Roulette.spin({ tile: t, step: to.step, size: model.size }), Roulette.skip);
    if (!done || !alive()) return;
    t.variant = to.variant;
    t.number = to.number;
    Board.refreshTile($("board"), $("tokens"), t);
    Glow.setModel(model);
    sendBoardToHost();
    await pause(700); // de tegel ligt er nu onder, en iedereen ziet het nieuwe getal
    if (!alive()) return;
    Roulette.clear();
  }
  rouletteBusy = false;
  broadcastState();
}

function stopRoulette() {
  rouletteBusy = false;
  Roulette.stop();
}

// ---------- Honingboom (js/honing.js) ----------
// Geeft graan, en spaart. Elke volle ronde dat zijn getal niet valt komt er een honingpot bij, hoogstens 3. Valt het wel, dan
// krijgt iedereen eerst gewoon zijn graan. Daarna knapt de boom: elke speler met een dorp of stad eraan krijgt één pot (een
// grondstof naar keuze), te beginnen bij wie gooide en dan met de klok mee, tot ze op zijn. Wat over is blijft staan. Houdt de
// struikrover hem tegen of geeft de tegel deze worp niets (water, krater, kapot), dan blijven alle potten staan. Het tellen
// van de ronde begint bij elke keer dat zijn getal valt opnieuw.
const HONEY_DELAY_MS = 2200; // de kaarten zijn dan aangekomen

function resetHoney() {
  stopHoney();
  honey = { n: {}, c: {} };
  const t = model.tiles.find(Honing.isTree);
  if (t) Honing.load(t); // plaatjes klaar voor de eerste keer
}
function stopHoney() {
  honeyBusy = false;
  Honing.stop();
}

// Begin van elke beurt
function honeyTurn() {
  for (const t of model.tiles) {
    if (!Honing.isTree(t)) continue;
    honey.c[t.id] = (honey.c[t.id] ?? 0) + 1;
    if (honey.c[t.id] < turnOrder.length) continue;
    honey.c[t.id] = 0;
    honey.n[t.id] = Math.min(Honing.MAX, (honey.n[t.id] ?? 0) + 1);
  }
  Honing.sync(model, honey.n);
}

// Wie krijgt er een pot? [{ seat, vid }], op volgorde vanaf de speler aan de beurt; vid = zijn stad of dorp aan de boom
function honeyShare(t, pots) {
  const order = [...turnOrder.slice(turnIndex), ...turnOrder.slice(0, turnIndex)], out = [];
  for (const seat of order) {
    const own = t.vertexIds.filter((v) => ["dorp", "stad"].includes(builds.get(v)?.kind) && builds.get(v).seat === seat);
    if (own.length) out.push({ seat, vid: own.find((v) => builds.get(v).kind === "stad") ?? own[0] });
  }
  return out.slice(0, pots);
}

async function harvestHoney(sum, delay = HONEY_DELAY_MS) { // delay 0 = testconsole: er vliegen geen kaarten
  const list = [];
  for (const t of model.tiles) {
    if (!Honing.isTree(t) || t.number !== sum) continue;
    honey.c[t.id] = 0;
    const pots = honey.n[t.id] ?? 0, share = t.id !== Rover.tile && pays(t.id) ? honeyShare(t, pots) : [];
    if (share.length) list.push({ t, pots, share }); // nu al vastgelegd: een vulkaan kan zo nog een dorp raken
  }
  if (!list.length) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && honeyBusy;
  honeyBusy = true;
  broadcastState();
  await pause(delay);
  // Eerst afmaken wat nog bezig is (uitbarsting, Dwaalbos, rad, kaart, schat, struikrover die springt)
  while (alive() && (volcanoBusy || wanderBusy || rouletteBusy || fortBusy === "herstel" || DevCards.busy || Treasures.busy || Rover.busy || Pirate.choosing)) await pause(200);
  for (const { t, pots, share } of list) {
    if (!alive()) return;
    const left = pots - share.length;
    // De pot landt net naast het stuk, van de boom af
    const to = share.map(({ vid }) => { const v = vertexById(vid); return { x: v.x + (v.x - t.center.x) * 0.28, y: v.y + (v.y - t.center.y) * 0.12 }; });
    const onLand = (i) => {
      if (!alive()) return;
      const card = [{ seat: share[i].seat, type: "goud", tileId: t.id }];
      Stats.gains(card);
      Cards.add(model, card, to[i]);
    };
    const onBurst = () => { if (alive()) { honey.n[t.id] = left; Honing.sync(model, honey.n); broadcastState(); } };
    const done = await within(12000, () => Honing.harvest({ tile: t, size: model.size, pots, left, to, onBurst, onLand }), Honing.skip);
    if (!done || !alive()) return;
    honey.n[t.id] = left;
    Honing.sync(model, honey.n);
  }
  await pause(Cards.flightMs(1) - 1000); // beurt eindigen haalt de kaarten weg: eerst laten landen
  if (!alive()) return;
  honeyBusy = false;
  broadcastState();
}

// ---------- Supervulkaan (js/supervulkaan.js) ----------
// Aan of uit bij de spelregels, alleen op kaarten met een vulkaan. Elke vulkaan telt zijn eigen uitbarstingen. De eerste twee
// zijn gewoon; bij de derde volgt na de gewone rots een gigantische knal met drie enorme blokken, op tegels waar gebouwd is:
//  - twee vruchtbare tegels ("goud"): de eerste keer dat hun getal iets geeft, krijgt elk dorp 2 kaarten (een stad niets extra)
//  - één verwoeste tegel ("puin"): de eerste keer dat zijn getal valt geeft hij niets, daarna doet hij weer mee
// Stukken blijven staan. Bij de volgende superuitbarsting van dezelfde vulkaan worden zijn oude tegels weer gewoon en raakt hij
// drie andere. Daarna telt hij weer vanaf nul. Een struikrover of het water van een tsunami laat goud en krater liggen.
// fury = { n: {vulkaan: aantal}, last: {vulkaan: [tegels van de vorige keer]}, marks: [{ tile, kind, from }], skip: [tegels die deze worp niets geven] }
const FURY_LAND = new Set(["hout", "wol", "graan", "steen", "erts", "goud"]);
const furyMark = (id) => fury?.marks.find((m) => m.tile === id);
const furyShow = (now = false) => SuperVulkaan.show(model, fury, now);

function resetFury() {
  fury = { n: {}, last: {}, marks: [], skip: [] };
  SuperVulkaan.stop();
}

// Vóór de opbrengst: welke kraters geven deze worp niets?
const furyHits = (sum) => fury.marks.filter((m) => model.tiles.find((t) => t.id === m.tile)?.number === sum && m.tile !== Rover.tile && m.tile !== fortSkip && !isWet(m.tile));
function furyRoll(sum) {
  fury.skip = furyHits(sum).filter((m) => m.kind === "puin").map((m) => m.tile);
}
// Na de opbrengst: gebruikt goud en gebruikte kraters worden weer een gewone tegel
function useFury(sum) {
  const used = furyHits(sum);
  if (!used.length) return;
  fury.marks = fury.marks.filter((m) => !used.includes(m));
  later(() => furyShow(), 2500); // de kaarten zijn dan weg
}

// De drie tegels: twee met een dorp eraan, dan één met een dorp of stad. Liever niet die van de vorige keer, niet onder de
// struikrover en niet naast elkaar. Is er te weinig gebouwd, dan zijn het minder blokken.
function furyTargets(volcano) {
  const has = (t, kinds) => t.vertexIds.some((v) => kinds.includes(builds.get(v)?.kind));
  const old = fury.last[volcano.id] ?? [], picks = [];
  const pool = model.tiles.filter((t) => FURY_LAND.has(t.terrain) && t.number != null && has(t, ["dorp", "stad"]) &&
    t.id !== Burcht.broken && !flood.tiles.includes(t.id) && flood.silt !== t.id && !furyMark(t.id));
  const fresh = (t) => !old.includes(t.id) && t.id !== Rover.tile;
  for (const dead of [false, false, true]) {
    const free = pool.filter((t) => !picks.some((p) => p.tile === t));
    const want = (t) => dead || has(t, ["dorp"]), apart = (t) => picks.every((p) => Hex.distance(p.tile, t) > 1);
    const list = [(t) => fresh(t) && want(t) && apart(t), (t) => fresh(t) && want(t), fresh, want, () => true].map((f) => free.filter(f)).find((l) => l.length);
    if (list) picks.push({ tile: list[Math.floor(Math.random() * list.length)], dead });
  }
  return picks;
}

// Na elke gewone uitbarsting van vulkaan t
async function countEruption(t, alive) {
  const n = (fury.n[t.id] ?? 0) + 1;
  if (n < 3 && !SuperVulkaan.debug.always) {
    fury.n[t.id] = n;
    furyShow();
    broadcastState();
    return;
  }
  volcanoNow = { tile: t.id, n: null, big: true };
  fury.marks = fury.marks.filter((m) => m.from !== t.id); // de tegels van de vorige keer zijn weer gewoon
  furyShow();
  const hits = furyTargets(t), done = new Set();
  fury.n[t.id] = 0;
  fury.last[t.id] = hits.map((h) => h.tile.id);
  broadcastState();
  const land = (i) => {
    if (!alive() || done.has(i)) return;
    done.add(i);
    fury.marks.push({ tile: hits[i].tile.id, kind: hits[i].dead ? "puin" : "goud", from: t.id });
    furyShow(); // de telefoons horen het na de knal (eruptVolcanoes): midden in de inslag geeft dat een tik
  };
  await within(15000, () => SuperVulkaan.blast({ tile: t, hits, onBang: () => { if (alive()) furyShow(); }, onHit: land }), SuperVulkaan.skip);
  hits.forEach((_, i) => land(i)); // animatie afgebroken: de tegels zijn wel geraakt
}

// ---------- Tsunami (js/tsunami.js) ----------
// Aan of uit bij de spelregels. Eén beurt vooraf trekt de zee zich terug langs (meestal) vier kusttegels naast elkaar;
// aan het begin van de volgende beurt, vóór het dobbelen, slaat de golf eroverheen. Die tegels geven een hele ronde
// niets; er wordt niets verwoest en bouwen mag gewoon. Daarna zakt het water weg en blijft op één ervan vruchtbaar slib
// liggen: de eerste keer dat die tegel weer iets geeft, is het dubbel. Alles gaat vanzelf.
const FLOOD_FIRST = [2, 9], FLOOD_GAP = [12, 20]; // beurten: na de eerste twee rondes, en van voorteken tot voorteken
const between = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));

const wetTiles = () => (flood?.step === "nat" ? flood.tiles : []);
const isWet = (id) => wetTiles().includes(id);
const pays = (id) => id !== fortSkip && !draak?.skip.includes(id) && !isWet(id) && !fury?.skip.includes(id); // geeft deze tegel iets als zijn getal valt?
const floodMarks = (id) => isWet(id) || flood?.silt === id || Boolean(furyMark(id)); // Dwaalbos en reus blijven er af (ook van goud en krater)

function resetFlood() {
  flood = { next: 2 * gameConfig.players.length + between(FLOOD_FIRST), step: "", tiles: [], left: 0, silt: null, last: [] };
  floodBusy = false;
  Tsunami.stop();
}

// Begin van elke beurt (endTurn, turnNo is al opgehoogd)
function floodTurn() {
  if (flood.step === "voor") {
    floodBusy = true;
    safely(floodStrike, () => { floodBusy = false; });
  } else if (flood.step === "nat") {
    flood.left--;
    if (flood.left > 0) Tsunami.level(flood.left, gameConfig.players.length);
    else floodEnd();
  } else if (gameConfig.tsunami && !storm.step && !trader.step && turnNo >= flood.next) { // nooit tegelijk met de tornado of het koopmansschip
    const tiles = Tsunami.pick(model, flood.last, (id) => id === Burcht.broken);
    if (!tiles) { flood.next = turnNo + between(FLOOD_GAP); return; } // nergens open zee voor de kust
    Object.assign(flood, { step: "voor", tiles, last: tiles, next: turnNo + between(FLOOD_GAP) });
    Tsunami.omen(model, tiles);
  }
}

async function floodStrike() {
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && floodBusy;
  await pause(2000); // eerst ziet iedereen wie er aan de beurt is
  while (alive() && (Rover.busy || Pirate.moving || DevCards.busy || Treasures.busy || Barbarians.busy)) await pause(200);
  if (!alive()) return;
  await within(14000, () => Tsunami.strike(model, flood.tiles, { onHit: () => {
    for (const t of model.tiles) if (t.terrain === "vulkaan" && flood.tiles.includes(t.id)) Volcano.hiss(t, model.size); // water in de krater
    if (flood.silt && flood.tiles.includes(flood.silt)) { flood.silt = null; Tsunami.setSilt(model, null); } // oud slib spoelt weg
  } }), Tsunami.skip);
  if (!alive()) return;
  flood.step = "nat";
  flood.left = gameConfig.players.length;
  floodBusy = false;
  broadcastState();
}

// Het water is weg: slib op een van de tegels met een getal (er ligt er nooit meer dan één)
function floodEnd() {
  const list = model.tiles.filter((t) => flood.tiles.includes(t.id) && t.number != null && t.id !== Burcht.broken && !furyMark(t.id));
  Object.assign(flood, { step: "", tiles: [], left: 0 });
  storm.next = Math.min(storm.next, turnNo + between(STORM_AFTER)); // na de ramp iets leuks
  Tsunami.drain();
  if (!list.length) return;
  flood.silt = list[Math.floor(Math.random() * list.length)].id;
  Tsunami.setSilt(model, flood.silt, 1.2);
}

// Het getal van de slibtegel viel en hij gaf iets (geen struikrover, niet kapot): het slib is op
function useSilt(sum) {
  const t = model.tiles.find((o) => o.id === flood?.silt);
  if (!t || t.number !== sum || t.id === Rover.tile || !pays(t.id)) return;
  flood.silt = null;
  later(() => { if (!flood.silt) Tsunami.setSilt(model, null); }, 2500); // de kaarten zijn dan weg
}

// ---------- Tornado (js/tornado.js) ----------
// Aan of uit bij de spelregels. Eén beurt vooraf draait er een wolk boven drie tegels. Aan het begin van de volgende beurt,
// vóór het dobbelen, zuigt de tornado van drie andere tegels een grondstof op (niemand raakt iets kwijt) en laat ze vallen
// op een van de drie onder de wolk. Iedereen met een dorp of stad daar krijgt die drie kaarten, één keer per speler.
// Een tegel van wie de minste punten heeft maakt twee keer zoveel kans. De struikrover houdt niets tegen.
const STORM_FIRST = [4, 12], STORM_GAP = [12, 20], STORM_AFTER = [2, 6]; // beurten: na de eerste twee rondes, van tocht tot voorteken, en na een tsunami
const STORM_KINDS = new Set(["hout", "wol", "graan", "steen", "erts"]);
const pickOf = (list) => list[Math.floor(Math.random() * list.length)];

function resetStorm() {
  storm = { next: 2 * gameConfig.players.length + between(STORM_FIRST), step: "", near: [], end: null, homes: "", last: null };
  stormBusy = false;
  Tornado.stop();
}

const stormHomes = (t) => t.vertexIds.filter((v) => ["dorp", "stad"].includes(builds.get(v)?.kind));
// Eindpunt loten uit tegels waar iemand woont (null = nergens)
function stormDraw(tiles) {
  const least = Math.min(...gameConfig.players.map((p) => pointsOf(p.seat))), bag = [];
  for (const t of tiles) {
    const homes = stormHomes(t);
    if (homes.length) bag.push(t);
    if (homes.some((v) => pointsOf(builds.get(v).seat) === least)) bag.push(t);
  }
  return bag.length ? pickOf(bag) : null;
}
const stormLand = () => model.tiles.filter((t) => t.terrain !== "mist" && t.terrain !== "burcht");
const homesKey = (ids) => model.tiles.filter((t) => ids.includes(t.id)).map((t) => stormHomes(t).join()).join("|");

// Waar komt de wolk? Het eindpunt plus twee tegels die er en elkaar raken (minder als dat niet past)
function stormPlan() {
  const land = stormLand(), end = stormDraw(land.filter((t) => t.id !== storm.last)) ?? stormDraw(land);
  if (!end) return false;
  const by = (a, b) => Hex.distance(a, b) === 1, next = land.filter((o) => by(o, end));
  const pairs = next.flatMap((a, i) => next.slice(i + 1).filter((b) => by(a, b)).map((b) => [a, b]));
  const near = [end, ...(pairs.length ? pickOf(pairs) : next.slice(0, 1))].map((t) => t.id);
  Object.assign(storm, { step: "voor", near, end: end.id, last: end.id, homes: homesKey(near) });
  return true;
}

// De weg erheen: liefst drie verschillende grondstoffen op een rij tegels naast elkaar, vanaf zee; anders losse tegels dichtbij
function stormRoute(end) {
  const kind = (t) => { const k = Cards.kindOf(t); return STORM_KINDS.has(k) ? k : null; };
  const list = stormLand().filter((t) => t.id !== end.id && kind(t)), by = (a, b) => Hex.distance(a, b) === 1;
  if (!list.length) return null;
  const edge = (t) => t.vertexIds.some((v) => model.tiles.filter((o) => o.terrain !== "mist" && o.vertexIds.includes(v)).length < 3);
  let best = null, top = -1;
  for (const c of list) if (by(c, end)) for (const b of list) if (b !== c && by(b, c)) for (const a of list) {
    if (a === b || a === c || !by(a, b)) continue;
    const score = new Set([a, b, c].map(kind)).size * 3 + (edge(a) ? 2 : 0) + (by(a, c) ? 0 : 1) + (by(b, end) ? 0 : 1) + Math.random() * 1.5;
    if (score > top) { top = score; best = [a, b, c]; }
  }
  if (!best) { // klein of brokkelig eiland: van ver naar dichtbij
    const sorted = [...list].sort((a, b) => Hex.distance(b, end) - Hex.distance(a, end)).slice(-3);
    best = [0, 1, 2].map((i) => sorted[Math.min(i, sorted.length - 1)]);
  }
  const P = best[0].center, all = model.tiles, cx = all.reduce((s, t) => s + t.center.x, 0) / all.length, cy = all.reduce((s, t) => s + t.center.y, 0) / all.length;
  const dx = P.x - cx, dy = (P.y - cy) * 0.5, l = Math.hypot(dx, dy) || 1; // liefst van opzij: onder en boven is weinig zee
  const ids = stormHomes(end), seats = [...new Set(ids.map((v) => builds.get(v).seat))];
  const at = (v) => { const p = vertexById(v); return { x: p.x, y: p.y }; };
  return { start: { x: P.x + (l > 0.1 ? dx / l : 1) * 1.8, y: P.y + (dy / l) * 1.8 }, stops: best.map((t) => ({ id: t.id, kind: kind(t) })), end: end.id,
    homes: ids.map(at), seats, stacks: seats.map((s) => at(ids.find((v) => builds.get(v).seat === s))) };
}

// Begin van elke beurt, na floodTurn()
function stormTurn() {
  if (storm.step === "voor") {
    stormBusy = true;
    safely(stormStrike, () => { stormBusy = false; });
  } else if (gameConfig.tornado && !flood.step && trader.step !== "voor" && trader.left !== 1 && turnNo >= storm.next) { // niet samen met een schip dat aankomt of wegvaart
    if (stormPlan()) Tornado.omen(model, storm.near);
    else storm.next = turnNo + between(STORM_GAP);
  }
}

async function stormStrike() {
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && stormBusy;
  await pause(2000); // eerst ziet iedereen wie er aan de beurt is
  while (alive() && (Rover.busy || Pirate.moving || DevCards.busy || Treasures.busy || Barbarians.busy)) await pause(200);
  if (!alive()) return;
  // Is er in die beurt onder de wolk gebouwd (of iets verdwenen)? Dan opnieuw loten, zodat snel bouwen echt zin heeft
  const near = model.tiles.filter((t) => storm.near.includes(t.id));
  if (homesKey(storm.near) !== storm.homes) storm.end = stormDraw(near)?.id ?? storm.end;
  const route = stormRoute(model.tiles.find((t) => t.id === storm.end));
  let cards = 0;
  const onGift = () => {
    if (!alive()) return;
    route.seats.forEach((seat, i) => {
      const list = route.stops.map((s) => ({ seat, type: s.kind, tileId: route.end }));
      Stats.gains(list);
      Cards.add(model, list, { x: route.stacks[i].x, y: route.stacks[i].y - 0.68 });
      cards = list.length;
    });
  };
  if (route) await within(25000, () => Tornado.strike(model, route, { onGift }), Tornado.skip);
  else Tornado.stop();
  if (!alive()) return;
  if (cards) await pause(Cards.flightMs(cards) + 1000); // de worp haalt de kaarten weg: eerst even laten zien
  if (!alive()) return;
  Object.assign(storm, { step: "", near: [], end: null, homes: "", last: storm.end, next: turnNo + between(STORM_GAP) });
  stormBusy = false;
  broadcastState();
}

// ---------- Koopmansschip (js/koopschip.js) ----------
// Aan of uit bij de spelregels. Een beurt vooraf dobbert er een belboei voor een haven; bij de volgende beurtwissel legt het
// schip daar aan en blijft een volle ronde liggen. Wie een dorp of stad heeft binnen twee straten van die haven (het maakt
// niet uit of daar straten liggen) mag in de eigen beurt, na het dobbelen, een keer 1 tegen 1 ruilen. De host kiest wat.
const TRADER_FIRST = [3, 10], TRADER_GAP = [12, 20]; // beurten: na de eerste twee rondes, en van voorteken tot voorteken
const TRADE_KINDS = ["hout", "wol", "graan", "steen", "erts"];

function resetTrader() {
  trader = { next: 2 * gameConfig.players.length + between(TRADER_FIRST), step: "", h: null, left: 0, used: [], last: null, at: null };
  traderBusy = false;
  Koopschip.stop();
}

// Dorpen en steden binnen twee straten van de haven
function traderHomes(h = model.harbors.find((o) => o.id === trader.h)) {
  if (!h) return [];
  const t = model.tiles.find((o) => o.id === h.tileId), far = (v) => Math.hypot(v.x - h.x, v.y - h.y);
  const near = new Set(model.vertices.filter((v) => t.vertexIds.includes(v.id)).sort((a, b) => far(a) - far(b)).slice(0, 2).map((v) => v.id));
  for (let i = 0; i < 2; i++) for (const e of model.edges.filter((o) => isLandEdge(o) && near.has(o.a) !== near.has(o.b))) { near.add(e.a); near.add(e.b); }
  return [...near].filter((v) => ["dorp", "stad"].includes(builds.get(v)?.kind)).map((id) => { const v = vertexById(id); return { id, seat: builds.get(id).seat, x: v.x, y: v.y, left: model.tiles.some((o) => Math.hypot(o.center.x - v.x - 0.5, o.center.y - v.y + 0.87) < 0.2) }; });
}
const mayTrade = (seat) => trader?.step === "ligt" && !trader.used.includes(seat) && traderHomes().some((v) => v.seat === seat);
// Vlag bij iedereen die nog mag; ook als er net gebouwd is
function traderFlags() {
  if (trader?.step === "ligt" && Koopschip.mode === "ligt") Koopschip.flags(traderHomes().filter((v) => !trader.used.includes(v.seat)));
}

// Een haven waar iemand woont en plek is voor het schip, liefst niet weer dezelfde
function traderPlan() {
  const hexes = (model.seaHexes ?? []).filter((h) => [Pirate.hex, Kraken.hex].includes(`${h.q},${h.r}`));
  const blocked = (p, r) => shipNear(p, r) || hexes.some((h) => Math.hypot(h.center.x - p.x, h.center.y - p.y) < 0.8 + r);
  const list = model.harbors.filter((h) => traderHomes(h).length).map((h) => ({ h, at: Koopschip.berth(model, h, blocked) })).filter((o) => o.at);
  const fresh = list.filter((o) => o.h.id !== trader.last), from = fresh.length ? fresh : list;
  if (!from.length) return false;
  const best = Math.min(...from.map((o) => o.at.cost)), pick = pickOf(from.filter((o) => o.at.cost < best + 4)); // een mooie vaarweg gaat voor
  Object.assign(trader, { step: "voor", h: pick.h.id, last: pick.h.id, at: pick.at, used: [], left: 0 });
  return true;
}

// Begin van elke beurt, na floodTurn() en stormTurn()
function traderTurn() {
  if (trader.step === "voor") {
    Object.assign(trader, { step: "ligt", left: gameConfig.players.length });
    safely(async () => {
      const myGame = gameSerial;
      await within(12000, () => Koopschip.arrive(trader.at), Koopschip.skip);
      if (gameStarted && gameSerial === myGame) broadcastState();
    }, () => {});
  } else if (trader.step === "ligt") {
    if (--trader.left <= 0) traderLeave();
  } else if (gameConfig.koopschip && !flood.step && !storm.step && turnNo >= trader.next) {
    trader.next = turnNo + (traderPlan() ? between(TRADER_GAP) : 1); // nergens plek of niemand in de buurt: volgende beurt weer kijken
    if (trader.step) Koopschip.omen(trader.at);
  }
}
function traderLeave() {
  Object.assign(trader, { step: "", h: null, left: 0, used: [], at: null });
  Koopschip.leave();
}

// Host-bericht ruil { give, get }
async function traderDeal({ give, get }) {
  const seat = curSeat(), myGame = gameSerial;
  if (trader.step !== "ligt" || Koopschip.mode !== "ligt") { rejectHost("Het koopmansschip ligt er nog niet"); return; }
  if (phase !== "rolled") { rejectHost("Ruilen met het schip mag pas na het dobbelen"); return; }
  if (trader.used.includes(seat)) { rejectHost(`${currentPlayer()?.name} heeft al geruild met het schip`); return; }
  if (!mayTrade(seat)) { rejectHost(`${currentPlayer()?.name} woont niet binnen twee straten van deze haven`); return; }
  if (!TRADE_KINDS.includes(give) || !TRADE_KINDS.includes(get) || give === get) { rejectHost("Kies twee verschillende grondstoffen"); return; }
  const h = model.harbors.find((o) => o.id === trader.h), far = (v) => Math.hypot(v.x - h.x, v.y - h.y);
  const home = traderHomes(h).filter((v) => v.seat === seat).sort((a, b) => far(a) - far(b))[0];
  trader.used.push(seat);
  traderBusy = true;
  broadcastState();
  await within(9000, () => Koopschip.trade(home, give, get), Koopschip.skip);
  if (!gameStarted || gameSerial !== myGame) return;
  Cards.add(model, [{ seat, type: get }], { x: home.x, y: home.y - 0.55 }); // van het dorp door naar de hand
  lockUntil = Math.max(lockUntil, Date.now() + Cards.flightMs(1));
  traderBusy = false;
  broadcastState();
}

// Voor de host: waar hij ligt (of komt), wie nog mag, en of er nu geruild kan worden
function traderState() {
  if (!trader?.step) return null;
  const may = gameConfig.players.map((p) => p.seat).filter(mayTrade);
  return { step: trader.step, x: trader.at.o.x, y: trader.at.o.y, left: trader.left, used: trader.used, may, busy: traderBusy,
    now: phase === "rolled" && Koopschip.mode === "ligt" && !traderBusy && may.includes(curSeat()) };
}

// ---------- Dorpsfeest (js/feest.js) ----------
// Aan of uit bij de spelregels. Wie vijf worpen achter elkaar (van wie dan ook, een 7 telt mee) geen kaart krijgt, krijgt een
// feest bij een willekeurig eigen dorp of stad, en een kaart naar keuze uit een tegel ernaast. Na een 7 gaat de struikrover
// voor: dan is het feest bij de volgende worp. Tellen begint daarna opnieuw.
const FEAST_AFTER = 5, FEAST_DELAY_MS = 1200;

function resetFeast() { feast = {}; feastBusy = false; Feest.stop(); }

// Na elke worp: list = de kaarten die er vielen
function feastCount(list) {
  const got = new Set(list.map((c) => c.seat));
  for (const { seat } of gameConfig.players) feast[seat] = (feast[seat] ?? 0) >= FEAST_AFTER ? feast[seat] : got.has(seat) ? 0 : (feast[seat] ?? 0) + 1;
}
const feastHomes = (seat) => [...builds].filter(([, b]) => b.seat === seat && ["dorp", "stad"].includes(b.kind)).map(([id]) => id);
const feastTiles = (vid) => model.tiles.filter((t) => t.vertexIds.includes(vid) && t.terrain !== "mist");

async function feastTurn(delay = FEAST_DELAY_MS) { // delay 0 = testconsole
  const due = gameConfig.players.filter((p) => feast[p.seat] >= FEAST_AFTER);
  if (feastBusy || !gameConfig.dorpsfeest || !due.length) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && feastBusy;
  feastBusy = true;
  broadcastState();
  await pause(delay);
  while (alive() && (volcanoBusy || wanderBusy || rouletteBusy || honeyBusy || fortBusy || DevCards.busy || Treasures.busy)) await pause(200);
  for (const p of due) {
    if (!alive()) return;
    const homes = feastHomes(p.seat); // pas nu: een uitbarsting kan net een dorp hebben weggehaald
    if (!homes.length) continue;
    const vid = pickOf(homes), v = vertexById(vid), near = feastTiles(vid), green = near.filter((t) => t.terrain !== "woestijn");
    const tile = pickOf(green.length ? green : near).center;
    const onGift = () => {
      if (!alive()) return;
      feast[p.seat] = 0;
      const gift = [{ seat: p.seat, type: "goud" }];
      Stats.gains(gift);
      Cards.add(model, gift, { x: tile.x, y: tile.y });
      lockUntil = Math.max(lockUntil, Date.now() + Cards.flightMs(1));
    };
    await within(14000, () => Feest.play({ home: { x: v.x, y: v.y }, tile: { x: tile.x, y: tile.y }, color: p.color, model }, { onGift }), Feest.skip);
    if (!alive()) return;
    await pause(Cards.flightMs(1) + (p === due[due.length - 1] ? 0 : 1500));
  }
  if (!alive()) return;
  feastBusy = false;
  broadcastState();
}

// ---------- Piratenburcht (js/burcht.js) ----------
// De burcht geeft zelf niets. Zijn eerste getal zet het kanon klaar, het tweede vuurt op een willekeurige tegel met een
// getal waar een dorp of stad aan staat: die geeft de eerstvolgende keer niets en is dan weer heel (fortSkip). Dorpen en
// steden blijven staan. Alles gaat vanzelf, na de kaarten, een vulkaan en het Dwaalbos.
const FORT_DELAY_MS = 1200; // de eerste kaarten zijn dan aangekomen
async function fortTurn(sum, delay = FORT_DELAY_MS) { // delay 0 = testconsole
  const i = Burcht.which(sum);
  if (!fortSkip && i < 0) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && fortBusy;
  const kind = i < 0 ? "" : Burcht.state.hit[1 - i] ? "vuur" : "kanon"; // tweede getal = schot
  fortBusy = fortSkip ? "herstel" : kind;
  broadcastState();
  await pause(delay);
  if (fortSkip) {
    if (!alive()) return;
    await within(12000, Burcht.repair, () => Burcht.skip(true));
    if (!alive()) return;
    fortBusy = kind;
    broadcastState();
    if (i < 0) return;
  }
  await pause(900);
  while (alive() && (volcanoBusy || wanderBusy || rouletteBusy || honeyBusy || DevCards.busy || Treasures.busy || Rover.busy)) await pause(200);
  if (!alive()) return;
  await within(30000, () => Burcht.strike(i, () => model.tiles.filter((t) => t.number != null && !flood.tiles.includes(t.id) && !furyMark(t.id) && t.vertexIds.some((v) => ["dorp", "stad"].includes(builds.get(v)?.kind))), broadcastState), Burcht.skip);
  if (!alive()) return;
  fortBusy = "";
  broadcastState();
}

// Ligt er een boot van een speler binnen r van punt p?
function shipNear(p, r) {
  for (const [id, b] of builds) {
    if (b.kind !== "boot") continue;
    const e = edgeById(id), a = e && vertexById(e.a), c = e && vertexById(e.b);
    if (a && c && Math.hypot((a.x + c.x) / 2 - p.x, (a.y + c.y) / 2 - p.y) < r) return true;
  }
  return false;
}

// Rustig moment in het spel: geen worp, alle animaties klaar en niemand hoeft iets te kiezen (js/ambush.js)
function boardCalm() {
  return gameStarted && (phase === "roll" || phase === "rolled") &&
    !busyReason("calm") && !treasureRoads && !metroPending;
}

// Mag het piratenschip langs punt p varen? Niet langs de zeerover, de Kraken, een boot of een schat
function fortLaneFree(p) {
  const near = (o, r) => Math.hypot(o.x - p.x, o.y - p.y) < r;
  if ((model.seaHexes ?? []).some((h) => [Pirate.hex, Kraken.hex].includes(`${h.q},${h.r}`) && near(h.center, 1.5))) return false;
  if (shipNear(p, 0.75)) return false;
  if (trader?.step && near(trader.at.o, 1.3)) return false;
  return !(Treasures.list ?? []).some((t) => t.x != null && near(t, 0.6));
}

// ---------- Slapende Reus (js/reus.js) ----------
// Geeft steen. Elke 7 (van wie dan ook) maakt hem onrustiger: eerst een oog open, dan een arm los. Bij de derde 7
// staat hij na de donkere dans op en husselt hij de fiches van de buurtegels (zijn eigen fiche blijft); daarna slaapt
// hij weer en begint het tellen opnieuw. Pas dan mag de struikrover verzet worden. Meer reuzen: na elkaar.
let giantDue = [];
function countSeven() {
  if (!Reus.count) return;
  giantDue = Reus.seven();
  giantBusy = giantDue.length > 0;
  broadcastState();
}

// Buurtegels met een fiche, met de klok mee (een kapotte tegel houdt zijn fiche)
function giantNeighbours(t) {
  const ang = (o) => Math.atan2(o.center.y - t.center.y, o.center.x - t.center.x);
  return model.tiles.filter((o) => o.number != null && o.id !== Burcht.broken && !floodMarks(o.id) && Hex.distance(o, t) === 1).sort((a, b) => ang(a) - ang(b));
}

async function wakeGiants() {
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && giantBusy;
  while (alive() && (DevCards.busy || Treasures.busy)) await pause(200);
  const hot = (n) => n === 6 || n === 8;
  for (const id of giantDue) {
    if (!alive()) return false;
    if (Burcht.broken === id) await within(12000, Burcht.repair, () => Burcht.skip(true)); // kapotgeschoten reus: hij wordt eerst heel
    if (!alive()) return false;
    const t = model.tiles.find((o) => o.id === id), nb = giantNeighbours(t), nums = nb.map((o) => o.number);
    // Mag deze verdeling? Geen 6 of 8 naast een andere 6 of 8 (ook niet naast tegels die niet meedoen)
    const fine = (out) => {
      const all = model.tiles.filter((o) => hot(nb.includes(o) ? out[nb.indexOf(o)] : o.number));
      if (superOn() && nb.some((o, i) => o.terrain === "vulkaan" && (out[i] < 4 || out[i] > 10))) return false; // een supervulkaan houdt een getal van 4 t/m 10
      if (nb.some((o, i) => !Rules.fits(o, out[i]))) return false; // de roulettetegel en het Dwaalbos ook
      return all.every((a) => all.every((b) => a === b || Hex.distance(a, b) > 1));
    };
    const to = Reus.shuffle(nums, fine);
    const done = await within(30000, () => Reus.wake({ tile: t, nb, to }), Reus.skip);
    if (!alive()) return false;
    if (!done) continue;
    to.forEach((d, i) => { nb[d].number = nums[i]; });
    for (const o of nb) Board.refreshTile($("board"), $("tokens"), o);
    Glow.setModel(model);
    TileLife.refresh();
    sendBoardToHost();
    broadcastState();
  }
  giantBusy = false;
  broadcastState();
  return true;
}

// ---------- Kraken (js/kraken.js) ----------
// Aan of uit bij de spelregels (krakenOn). Hij is er niet vanaf het begin: hij komt pas boven als hij voor het eerst verzet wordt.
// Regels van de gebruiker (2026-12-28): wie dubbel gooit, verzet na de opbrengst de Kraken naar een ander zeevak.
// Ligt daar een boot van een tegenstander die hij mag pakken, dan rolt de krakensteen: kruis = mis, Kraken = de boot
// gaat de diepte in (terug naar de voorraad). 50/50 (KRAKEN_CHANCE): bij 1 op 6 zonk er maar ±1,5 boot per potje en in
// 1 op de 5 potjes geen enkele; nu ±4,6, gemiddeld 1 boot (2 kaarten) per 2 aanvallen, net zo zwaar als de struikrover.
// Welke boot: van een open reeks alleen de laatste (zelfde regel als Verzetten), van een gesloten reeks (van een eigen
// dorp/stad naar een ander eigen dorp/stad) elke boot; zo kan een handelsroute breken. Eigen boten blijven veilig.
// Is er nergens een boot die hij kan pakken, dan gebeurt er bij dubbel niets.
const KRAKEN_CHANCE = 0.5;
const KRAKEN_DELAY_MS = 1800; // kaarten zijn dan grotendeels aangekomen

// Eigen dorpen/steden die vanaf hoekpunt vid over eigen boten te bereiken zijn, zonder boot `except`
function shipPorts(vid, seat, except) {
  const seen = new Set(), out = new Set();
  const go = (v) => {
    if (seen.has(v)) return;
    seen.add(v);
    const b = builds.get(v);
    if (b && b.seat === seat) { out.add(v); return; }
    if (b || foreignKnight(v, seat)) return; // andermans dorp, stad of ridder onderbreekt
    for (const e of ownShipsAt(v, seat, except)) go(e.a === v ? e.b : e.a);
  };
  go(vid);
  return out;
}
// Mag de Kraken de boot op rand e pakken?
function krakenMay(e, seat) {
  // Laatste van een open reeks. Andermans dorp, stad of ridder onderbreekt: de boot die daartegenaan ligt is ook de laatste
  // (anders was een reeks met een vreemde ridder ertussen nergens te pakken)
  const isEnd = (vid) => {
    const b = builds.get(vid);
    if (b && b.seat === seat) return false;
    return Boolean(b) || foreignKnight(vid, seat) || ownShipsAt(vid, seat, e.id).length === 0;
  };
  if (isEnd(e.a) || isEnd(e.b)) return true;
  const A = shipPorts(e.a, seat, e.id), B = shipPorts(e.b, seat, e.id);
  return [...A].some((a) => [...B].some((b) => a !== b)); // gesloten reeks tussen twee eigen dorpen/steden
}
const edgeMid = (e) => { const a = vertexById(e.a), b = vertexById(e.b); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rot: Math.atan2(b.y - a.y, b.x - a.x) }; };
// Per zeevak de boten van tegenstanders die hij daar mag pakken: Map "q,r" -> [rand-id]
function krakenPrey() {
  const cur = curSeat(), s = model.size, map = new Map();
  for (const e of allEdges()) {
    const b = builds.get(e.id);
    if (b?.kind !== "boot" || b.seat === cur || !krakenMay(e, b.seat)) continue;
    const m = edgeMid(e);
    for (const h of model.seaHexes ?? []) {
      // Rand van dit zeevak: het midden ligt op de binnenstraal (√3/2) van het middelpunt
      if (Math.abs(Math.hypot(m.x - h.center.x, m.y - h.center.y) - s * Math.sqrt(3) / 2) > 0.02 * s) continue;
      const k = `${h.q},${h.r}`;
      map.set(k, [...(map.get(k) ?? []), e.id]);
    }
  }
  return map;
}
// Waar mag hij heen: elk ander zeevak, behalve dat van de zeerover
const krakenKeys = () => (model.seaHexes ?? []).map((h) => `${h.q},${h.r}`).filter((k) => k !== Kraken.hex && k !== Pirate.hex);

// Aanwijzing op het bord bij het verzetten van struikrover, zeerover of Kraken: met een hosttelefoon kiest die, anders
// klik je op het bord. Valt de host weg of komt hij terug, dan verandert de tekst mee (renderSlots)
function setMoveHint(title, phone, ...board) {
  moveHint = { title, phone, board };
  renderMoveHint();
  $("rover-hint").style.setProperty("--c", currentPlayer()?.color ?? "#d6bf94");
  $("rover-hint").classList.add("show");
}
function renderMoveHint() {
  if (!moveHint) return;
  const lines = Lobby.getSlots().host ? [moveHint.phone] : moveHint.board;
  $("rover-hint").innerHTML = `<b>${moveHint.title}</b>` + lines.map((l) => `<span>${l}</span>`).join("");
}

async function krakenTurn() {
  const possible = () => { const prey = krakenPrey(); return krakenKeys().filter((k) => prey.has(k)); };
  if (krakenBusy || krakenPick || !possible().length) return;
  const myGame = gameSerial;
  const alive = () => gameStarted && gameSerial === myGame && krakenBusy;
  krakenBusy = true;
  broadcastState();
  await pause(KRAKEN_DELAY_MS);
  // Eerst afmaken wat nog bezig is (uitbarsting, Dwaalbos, kaart, schat)
  while (alive() && (volcanoBusy || wanderBusy || rouletteBusy || honeyBusy || fortBusy || feastBusy || DevCards.busy || Treasures.busy)) await pause(200);
  if (!alive()) return;
  krakenBusy = false;
  const prey = possible(); // na een uitbarsting kan een reeks anders liggen
  if (prey.length) {
    krakenPick = { step: "vak", keys: krakenKeys(), prey };
    Kraken.pickHex({ ...krakenPick, color: "#6ff3ff", picked: placeKraken });
    setMoveHint("Kraken verzetten", "de host kiest op de telefoon", "klik op een zeevak");
  }
  broadcastState();
}

// Zeevak gekozen (host of klik op het bord). false = mag niet
function placeKraken(key) {
  if (krakenPick?.step !== "vak" || !krakenPick.keys.includes(key)) return false;
  safely(() => krakenAttack(key), () => { krakenBusy = false; cancelKraken(); });
  return true;
}
function chooseKrakenBoat(id) {
  if (krakenPick?.step !== "boot" || !krakenPick.options.includes(id)) return false;
  krakenPick.resolve(id);
  return true;
}

async function krakenAttack(key) {
  const myGame = gameSerial, player = currentPlayer();
  const alive = () => gameStarted && gameSerial === myGame;
  const busy = (on) => { krakenBusy = on; broadcastState(); };
  krakenPick = null;
  Kraken.unpick();
  $("rover-hint").classList.remove("show");
  busy(true);
  await within(10000, () => Kraken.moveTo(key), Kraken.skip);
  if (!alive()) return;
  const options = krakenPrey().get(key) ?? [];
  let id = options[0];
  if (options.length > 1) {
    // Meer boten binnen bereik: de speler wijst er een aan (null = beurt geëindigd zonder te kiezen)
    id = await new Promise((resolve) => {
      krakenPick = { step: "boot", options, resolve };
      Kraken.pickBoat({ boats: options.map((o) => ({ id: o, ...edgeMid(edgeById(o)) })), color: "#6ff3ff", picked: chooseKrakenBoat });
      setMoveHint("Welke boot?", "de host kiest op de telefoon", "klik op een boot");
      busy(false);
    });
    krakenPick = null;
    Kraken.unpick();
    $("rover-hint").classList.remove("show");
    if (!alive()) return;
    if (id) busy(true);
  }
  if (!id) { busy(false); return; }
  const hit = Kraken.debug.hit ?? Math.random() < KRAKEN_CHANCE;
  await throwSpecialDie(player, (hit ? 4 : 1) + Math.floor(Math.random() * 3), "kraken"); // 1-3 kruis, 4-6 Kraken
  if (!alive()) return;
  const b = builds.get(id), color = playerBySeat(b.seat)?.color ?? "#888";
  const piece = document.querySelector(`#layer-roads .piece[data-key="${id}|boot|${b.seat}"]`);
  if (piece) piece.style.visibility = "hidden"; // de animatie tekent de boot zelf
  await within(20000, () => Kraken.strike({ ...edgeMid(edgeById(id)), color }, hit), Kraken.skip);
  if (!alive()) return;
  if (hit) {
    Stats.boat();
    builds.delete(id);
    buildHistory.push({ barrier: true, turn: -1 }); // de boot is weg: niets meer terugdraaien
    piecesChanged();
  } else if (piece) piece.style.visibility = "";
  busy(false);
}

// Beurt geëindigd zonder te verzetten (of zonder een boot te kiezen)
function cancelKraken() {
  if (!krakenPick) return;
  const { resolve } = krakenPick;
  krakenPick = null;
  Kraken.unpick();
  $("rover-hint").classList.remove("show");
  resolve?.(null);
}
function stopKraken() {
  krakenBusy = false;
  cancelKraken();
  Kraken.reset();
}

// ---------- Rover (js/rover.js) ----------
// Kiesmodus: de host tikt de tegel aan op de telefoon en bevestigt (klikken op het bord kan ook).
// Na de landing (of bij annuleren) krijgt de host de nieuwe stand.
const TERRAIN_NAMES = { hout: "Hout", wol: "Wol", graan: "Graan", steen: "Steen", erts: "Erts", goud: "Goud", woestijn: "Woestijn", meer: "Meer", vulkaan: "Vulkaan", roulette: "Roulette", honing: "Honingboom", dwaalbos: "Dwaalbos", reus: "Slapende Reus", burcht: "Piratenburcht" };
// pirate: ook de zeerover mag (Burchten en Barbaren, na een 7): zeevakken lichten mee op; wie het eerst
// gekozen wordt, gaat; de ander blijft staan.
// all: de Abt steelt van iedereen aan de tegel, dan hoeft de host niets te kiezen
function moveRover({ pirate = false, all = false } = {}) {
  if (!gameStarted || winBusy() || isCoop()) return; // samenwerken: er is geen struikrover
  if (wanderBusy || giantBusy || krakenBusy || krakenPick) return; // het Dwaalbos loopt: de struikrover lift misschien mee
  if (Pirate.choosing) return; // de zeerover wordt al verzet (ridder): anders annuleert een keuze voor de struikrover hem
  const color = currentPlayer()?.color;
  const thief = curSeat(), turn = turnSerial;
  const withPirate = pirate && Pirate.choose({
    color,
    picked: () => { Rover.cancel(true); broadcastState(); }, // zeerover gekozen: de struikrover blijft staan
    done: () => { pirateTurn = turnSerial; askSteal("pirate", thief, turn, Pirate.vertexIds()); broadcastState(); },
    cancelled: () => { Rover.cancel(true); broadcastState(); },
  });
  setMoveHint(`${withPirate ? "Struikrover of zeerover" : "Struikrover"} verzetten`, `de host kiest ${withPirate ? "waar" : "de tegel"} op de telefoon`,
    `klik op ${withPirate ? "een tegel of zeevak" : "een tegel"}`, "Esc = annuleren");
  Rover.choose({
    color,
    picked: () => { Pirate.cancel(true); broadcastState(); }, // struikrover gekozen: de zeerover blijft liggen
    done: (t) => {
      askSteal("rover", thief, turn, t.vertexIds, all);
      broadcastState();
      showToast(`De struikrover staat op ${TERRAIN_NAMES[t.terrain] ?? t.terrain}${t.number ? ` (${t.number})` : ""}`);
    },
    cancelled: () => { Pirate.cancel(true); broadcastState(); },
  });
  broadcastState();
}

// Statistieken: wie er aan het vak woont kan bestolen zijn; dat weten alleen de spelers, dus de host tikt het aan.
// Houdt het spel niet op: zonder antwoord vervalt de vraag aan het einde van de beurt.
function askSteal(who, thief, turn, vertexIds, all = false) {
  if (!gameStarted) return;
  Stats.moved(who);
  const towns = vertexIds.map((id) => builds.get(id)).filter((b) => b && (b.kind === "dorp" || b.kind === "stad") && b.seat !== thief);
  const options = [...new Set(towns.map((b) => b.seat))];
  if (all) options.forEach((s) => Stats.stolen(thief, s));
  else {
    stealPending = options.length && turn === turnSerial ? { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, turn, thief, options } : null;
    if (stealPending) stealAsks = [...stealAsks, { id: stealPending.id, thief, options }].slice(-6);
  }
}
function stealNow() { return stealPending?.turn === turnSerial ? stealPending : null; }

// Antwoord van de host (seat null = niemand). Hij herhaalt het tot hij "stealOk" krijgt: elke vraag telt dus hoogstens één keer.
function stealAnswer({ id, seat }) {
  if (!gameStarted) return; // potje nog niet hervat: niet bevestigen, de host probeert het straks weer
  const ask = id ? stealAsks.find((a) => a.id === id) : stealNow(); // zonder id = hosttelefoon met een oudere versie
  if (ask?.options.includes(seat)) Stats.stolen(ask.thief, seat);
  if (ask) {
    stealAsks = stealAsks.filter((a) => a.id !== ask.id);
    if (stealPending?.id === ask.id) stealPending = null;
  }
  if (id) Lobby.send("host", { type: "stealOk", id });
  broadcastState();
}

// Alleen de zeerover verzetten (een ridder verjaagt hem): zeevakken lichten op, de host kiest er een
function movePirate() {
  if (!gameStarted || winBusy()) return;
  const off = () => { if (!Rover.choosing) $("rover-hint").classList.remove("show"); };
  const thief = curSeat(), turn = turnSerial;
  const ok = Pirate.choose({
    color: currentPlayer()?.color,
    picked: off,
    done: () => { pirateTurn = turnSerial; askSteal("pirate", thief, turn, Pirate.vertexIds()); broadcastState(); },
    cancelled: () => { off(); broadcastState(); },
  });
  if (!ok) return;
  setMoveHint("Zeerover verzetten", "de host kiest het zeevak op de telefoon", "klik op een zeevak", "Esc = annuleren");
  broadcastState();
}

// Wie woont er aan het vak van de zeerover (dorp of stad op een van de hoeken)? Niet de speler aan de beurt zelf.
function pirateVictims() {
  if (pirateTurn !== turnSerial || !Pirate.hex) return [];
  const cur = curSeat();
  return Pirate.vertexIds().filter((id) => { const b = builds.get(id); return b && (b.kind === "dorp" || b.kind === "stad") && b.seat !== cur; });
}

// ---------- Dobbelstenen (js/dice.js) ----------
// Gegooid vanuit de schermhoek van de speler; ze landen binnen het bord. Geen WebGL.
const DIE_SIZE_IN_TILES = 0.35; // steen = 0,35 tegelbreedte
const LAND_RADIUS = 3.0; // in tegelstralen vanaf het midden: ruim binnen het eiland

// Tegels voor "Start het spel!" (js/start-fx.js): schermpositie binnen #table
function fxTiles(filter) {
  const m = $("board").getScreenCTM();
  if (!m) return [];
  const r = $("table").getBoundingClientRect();
  return model.tiles.filter(filter).map((t) => ({
    id: t.id,
    x: t.center.x * m.a + m.e - r.left,
    y: t.center.y * m.d + m.f - r.top,
    r: model.size * m.a,
    size: model.size,
    els: [$("board").querySelector(`.tile[data-tile="${t.id}"] image`), document.querySelector(`#tokens .token[data-tile="${t.id}"] .token-inner`)],
  }));
}
// Schermhoek van de speler en hoe ver van het midden de stenen mogen landen (px)
function throwFrom(player) {
  const r = $("table").getBoundingClientRect(), seat = player?.seat ?? "br";
  return { corner: { x: seat[1] === "l" ? 0 : r.width, y: seat[0] === "t" ? 0 : r.height }, landR: LAND_RADIUS * model.size * $("board").getScreenCTM().a };
}
// Stenen gooien; onLanded zodra ze stilliggen (altijd, ook als het tekenen hapert). false = kon niet, spel gaat door.
function throwDice(player, values, onLanded, { look } = {}) {
  const m = $("board").getScreenCTM();
  if (!m) return false;
  clearAfterRoll();
  const r = $("table").getBoundingClientRect();
  try {
    return Dice.roll({
      values, look, onLanded,
      unit: DIE_SIZE_IN_TILES * 2 * model.size * m.a, // flat-top tegel = 2 stralen breed
      cx: m.e - r.left, cy: m.f - r.top,
      ...throwFrom(player),
    });
  } catch (err) {
    console.warn("Dobbelstenen konden niet rollen:", err);
    Dice.clear();
    return false;
  }
}

// Eén knop: dobbelen, of (na 5 s) beurt eindigen
function mainAction() {
  if (phase === "roll") roll();
  else if (phase === "startroll") startRoll();
  else endTurn();
}

// ---------- Berichten van telefoons ----------
// Alleen de telefoon aan de kant van de speler aan de beurt mag bedienen (links = tl/bl, rechts = tr/br)
const SIDE_OF_SEAT = { tl: "links", bl: "links", tr: "rechts", br: "rechts" };

function handleMessage(side, msg) {
  if (side === "host" && msg.type === "settings") { applyHostSettings(msg); return; } // mag altijd, ook vóór het spel
  if (side === "host" && msg.type === "number") { changeNumber(msg); return; }
  if (side === "host" && msg.type === "tuning") { hostTuning = Boolean(msg.open); if (!gameStarted) renderSlots(Lobby.getSlots()); return; }
  if (side === "host") { handleHostMessage(msg); return; }
  // Eén dobbeltelefoon: die bedient iedereen; anders alleen de kant van de speler aan de beurt
  if (playDiceMode() !== "one" && SIDE_OF_SEAT[currentPlayer()?.seat] !== side) return;
  const before = `${phase} ${turnSerial}`;
  if (msg.type === "roll") { if (phase === "startroll") startRoll(); else roll(); }
  if (msg.type === "endTurn") endTurn();
  if (msg.type === "gold") answerGold(msg.die);
  if (`${phase} ${turnSerial}` === before) broadcastState(); // geweigerd: de telefoon zette zijn knop al uit, dus de stand opnieuw
}

// Meldingen bovenaan het bord staan uit (gebruikerswens 2026-12-15: dubbelop met de animaties).
// De aanroepen blijven staan, zodat ze makkelijk terug te zetten zijn; nieuwe meldingen zijn niet nodig.
function showToast() {}

// ---------- Fullscreen ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch((err) => console.warn("Fullscreen geweigerd:", err));
}
document.querySelectorAll(".btn-fullscreen").forEach((b) => b.addEventListener("click", toggleFullscreen));
document.addEventListener("fullscreenchange", () => {
  const on = Boolean(document.fullscreenElement);
  document.body.classList.toggle("is-fullscreen", on);
  document.querySelectorAll(".btn-fullscreen").forEach((b) => {
    if (b.classList.contains("mm-icon")) b.setAttribute("aria-label", b.title = on ? "Venster" : "Fullscreen"); // icoon in de menuschermen
    else b.textContent = on ? "Venster" : "Fullscreen";
  });
});

// ---------- Debuglaag (tegelnamen en hoekpunten, alleen via de D-toets) + sneltoetsen ----------
const toggleDebug = () => document.body.classList.toggle("show-debug");

document.addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea")) return; // niet tijdens typen (bijv. een naam met een f)
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; // Ctrl+R, Ctrl+D: van de browser; een toets ingedrukt houden telt één keer
  if (e.key === "f" || e.key === "F") toggleFullscreen();
  if (e.key === "d" || e.key === "D") toggleDebug();
  if (!gameStarted || !confirmHome.classList.contains("hidden")) return; // "Naar het hoofdmenu?" staat open
  if ((e.key === "r" || e.key === "R") && (phase === "roll" || phase === "rolled") && !rollBusy) { Rover.choosing ? Rover.cancel() : moveRover(); } // bijv. ridderkaart
  if (e.key === " ") { e.preventDefault(); mainAction(); } // spatie = telefoonknop
});

// ---------- Zijmenu: opent als de muis de linkerrand raakt ----------
const sideMenu = $("side-menu");
const EDGE_PX = 8;
let menuCloseTimer;

function setSideMenu(open) {
  clearTimeout(menuCloseTimer);
  sideMenu.classList.toggle("open", open);
}

document.addEventListener("mousemove", (e) => {
  if (gameStarted && !Stats.isOpen && e.clientX <= EDGE_PX) setSideMenu(true);
});
// Aanraakscherm: tik langs de linkerrand opent, tik ernaast sluit
document.addEventListener("pointerdown", (e) => {
  if (!gameStarted || e.pointerType === "mouse") return;
  if (Stats.isOpen) return;
  if (e.clientX <= 28) setSideMenu(true);
  else if (!sideMenu.contains(e.target)) setSideMenu(false);
});
sideMenu.addEventListener("mouseenter", () => clearTimeout(menuCloseTimer));
sideMenu.addEventListener("mouseleave", () => {
  menuCloseTimer = setTimeout(() => setSideMenu(false), 400);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  setSideMenu(false);
  setConfirmHome(false);
});

// Terug naar het hoofdmenu: eerst bevestigen
const confirmHome = $("confirm-home");

function setConfirmHome(open) {
  confirmHome.classList.toggle("hidden", !open);
  if (open) $("btn-confirm-cancel").focus(); // veilige keuze heeft de focus
}

$("btn-stats").addEventListener("click", () => { setSideMenu(false); Stats.setOpen(true); });
$("btn-menu-stats").addEventListener("click", () => Stats.setOpen(!Stats.isOpen)); // hoofdmenu: alle potjes of het laatste
$("btn-home").addEventListener("click", () => {
  $("confirm-text").textContent = withPhones
    ? "Het potje wordt bewaard: kies later Verder spelen in het hoofdmenu. De telefoons worden losgekoppeld."
    : "Het testbord stopt en de telefoon wordt losgekoppeld.";
  setSideMenu(false);
  setConfirmHome(true);
});
$("btn-confirm-cancel").addEventListener("click", () => setConfirmHome(false));
confirmHome.addEventListener("click", (e) => { if (e.target === confirmHome) setConfirmHome(false); });
$("btn-confirm-home").addEventListener("click", () => {
  setConfirmHome(false);
  goToMainMenu();
});

// Spel stoppen en telefoons loskoppelen
function goToMainMenu() {
  TestConsole.reset(); // js/test-console.js
  Autosave.end(); // nog één keer bewaren, dan staat het potje klaar onder "Verder spelen"
  gameStarted = false;
  rollBusy = false; // de worp die nog liep is van tafel
  Winner.reset();
  Stats.setOpen(false);
  resetTurns();
  Sea.setShore(false);
  Dice.clear();
  TurnFx.stop();
  StartFx.stop();
  Rover.hide();
  Pirate.hide();
  $("rover-hint").classList.remove("show"); // Pirate.hide annuleert stil: de aanwijzing van movePirate() blijft anders staan
  setTimeout(() => { if (!gameStarted) { Weather.stop(); TileLife.stop(); Mist.stop(); } }, 1000); // na het uitfaden van het bord
  clearAfterRoll();
  Board.setRolled($("tokens"), model, []); FishGrounds.setRolled($("tokens"), model, null);
  Cards.clear(true);
  DevCards.clear();
  Treasures.clear();
  treasureRoads = 0;
  gameSerial++;
  ShipLeap.stop(); shipBusy = false;
  Barbarians.reset();
  stopAttack(); defenders.clear();
  stopVolcano();
  stopWander();
  stopRoulette();
  stopHoney();
  giantBusy = false;
  stopKraken();
  fortBusy = "";
  floodBusy = stormBusy = draakBusy = traderBusy = feastBusy = false;
  Draak.stop();
  setTimeout(() => { if (!gameStarted) { draak = null; Draak.hide(); } }, 1000); // na het uitfaden van het bord
  Progress.stop();
  setTimeout(() => { if (!gameStarted) { Reus.stop(); Burcht.stop(); Tsunami.stop(); Tornado.stop(); SuperVulkaan.stop(); Koopschip.stop(); Feest.stop(); } }, 1000); // na het uitfaden van het bord
  setTimeout(() => { if (!gameStarted) { Boats.stop(); SeaLife.stop(); Ambush.stop(); } }, 1000); // na het uitfaden van het bord
  Lobby.close();
  KeepAwake.off(); // in het menu mag het scherm weer uit
  $("side-host").hidden = true;
  $("table").classList.add("hidden");
  setTimeout(() => {
    document.body.classList.remove("game-started", "board-settled", "show-debug"); // zodat de fade-in volgende keer opnieuw speelt
    showScreen("menu", true);
    MenuSea.start();
    Music.start(); // menumuziek weer aan
  }, 1000);
}
