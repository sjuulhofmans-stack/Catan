// Hosttelefoon: toont het bord plat (zonder animaties) en wie er aan de beurt is.
// Zet een speler fysiek een dorp, stad of straat neer, dan tikt de host hier aan waar.
// Het bord (index.html) is de baas: het krijgt "build"/"remove"/"undo" en stuurt "builds" terug.
//   bord -> host: welcome, full, board (tegels, hoekpunten, randen, spelers), builds, state
//   host -> bord: build { kind, id, seat }, remove { id }, undo, rover { id } (na een 7, na bevestigen),
//                 attack (samenwerken: 1 treffer op de draak),
//                 dev { card } (ontwikkelingskaart voor de speler aan de beurt),
//                 move { from, to } (boot verzetten: rand-ids; max. 1 per beurt, alleen een boot aan het open einde)
//   board.edges: coast = kustrand (straat of boot), sea = rand in open zee (alleen boot); board.vertices: sea = in zee
//   bord -> host: dev { cards: [{ id, name, vp, left, total }], busy, used (al een kaart gespeeld deze beurt) }
//   state.rover = { tile, choosing }: waar de struikrover staat en of hij verzet moet worden
//     + pirate (zeevak "q,r"), pirateChoosing (na een 7: ook de zeerover mag), victims (hoekpunt-ids: daar mag de zeerover stelen)
//     + asleep (7 gegooid, maar de rovers slapen nog tot de eerste aanval van de Noormannen)
//   host -> bord: number { id, n } (getal van een tegel, ook in de lobby), tuning { open } (bezig met getallen: lobby wacht)
//   host -> bord: pirate { hex } (zeerover naar zeevak "q,r", na bevestigen; Burchten en Barbaren)
//   bord -> host: state.kraken { hex, busy, step ("vak"|"boot"|null), keys, prey, options }
//   host -> bord: kraken { hex } (Kraken naar zeevak "q,r") of kraken { boat } (welke boot hij aanvalt), na bevestigen
const NS = "http://www.w3.org/2000/svg";
const TILE_PATH = "assets/tiles/land/";
const SNAP = 0.45;         // max. afstand (in tegelstralen) van tik tot hoekpunt/rand
const ROT_KEY = "hexbord-host-rot";
const $ = (id) => document.getElementById(id);

// Computer (breed, liggend scherm): menu "Alles open" uit css/host-desk.css. Kaarten en voortgang staan dan altijd
// open naast het gereedschap, met titel en uitleg in plaats van plaatjes. Zelfde media-query als de <link>.
const WIDE = window.matchMedia($("css-desk").media);

let board = null;          // laatste "board"-bericht
let vById = new Map();
let builds = [];
let points = {};
let current = null;        // speler aan de beurt
let started = false;
let buildSeat = null;      // wie er bouwt (standaard de speler aan de beurt)
let tool = "dorp";          // null = niets gekozen
let rotated = null;        // 180° gedraaid (bovenste spelers kijken van de andere kant)
let shipMoved = false;     // deze beurt al een boot verzet (max. 1 per beurt)
let treasures = [];        // gevonden schatten (open kistjes) [{ id, x, y, reward }]
let hiddenTreasures = [];  // nog niet gevonden: verzonken kist onder water [{ id, x, y }]
let treasureRoads = 0;     // schat: zoveel straten moet de speler aan de beurt nog bouwen
let movePick = null;       // Verzetten: gekozen boot (rand-id), wacht op de nieuwe plek
// Ridders (Burchten en Barbaren): [{ id (hoekpunt), seat, l (1-3), a (actief), turn, act, prom }]
let knights = [];
let knightPending = null;  // weggeduwde ridder: { seat, options: [hoekpunt-ids] }, die speler zet hem neer
let knightPerLevel = 2;
let knightPick = null;     // Inzetten: gekozen ridder (hoekpunt-id), wacht op de actie
let expansion = "basis";
const KNIGHT_TOOLS = new Set(["ridder", "activeer", "promoveer", "inzet"]);
// Stadsmuren en metropolen (Burchten en Barbaren): muur = veld `wall` op de stad in builds
let wallMax = 3;
let metros = [null, null, null];  // per spoor [handel, politiek, wetenschap] de stad met de metropool
let metroPending = null;          // { seat, t, options } tik een van de gouden steden aan
const TRACK_LABELS = ["Handel", "Politiek", "Wetenschap"];
const TRACK_COLORS = ["#e0a91b", "#2d63c8", "#2f8f46"];
const { EDGE_KINDS } = Rules; // bouwregels: js/rules.js, dezelfde als op het bord
let eById = new Map();

// ---------- Berichten van het bord ----------
// Verbinden, opnieuw verbinden en het joinscherm: js/phone-link.js (gestart onderaan dit bestand)
function onMessage(msg) {
  switch (msg.type) {
    case "welcome":
      started = msg.started;
      renderTurn();
      break;
    case "stealOk": // het bord heeft het antwoord: niet meer herhalen
      stealOut.delete(msg.id);
      saveSteals();
      break;
    case "board":
      board = msg;
      if (board.hostViewBox) board.viewBox = board.hostViewBox; // ook de zee eromheen (boten)
      vById = new Map(board.vertices.map((v) => [v.id, v]));
      eById = new Map(board.edges.map((e) => [e.id, e]));
      if (rotated === null) {
        let saved = null;
        try { saved = localStorage.getItem(ROT_KEY); } catch { /* opslag geblokkeerd */ }
        rotated = saved !== null ? saved === "1" : msg.host === "tl" || msg.host === "tr";
      }
      if (!board.players.some((p) => p.seat === buildSeat)) buildSeat = current?.seat ?? board.players[0]?.seat ?? null;
      expansion = msg.expansion ?? "basis";
      document.body.classList.toggle("exp-bb", expansion === "bb");
      if (expansion !== "bb" && (KNIGHT_TOOLS.has(tool) || tool === "muur")) selectTool("dorp");
      renderBoard();
      renderPlayers();
      renderNum();
      if (numOpen && !started) send({ type: "tuning", open: true }); // opnieuw verbonden: het bord weet het niet meer
      break;
    case "builds":
      builds = msg.builds;
      points = msg.points || {};
      turnNo = msg.turn ?? null;
      if (msg.max) buildMax = msg.max;
      shipMoved = Boolean(msg.shipMoved);
      treasures = msg.treasures || [];
      hiddenTreasures = msg.hiddenTreasures || [];
      if (movePick && !builds.some((b) => b.id === movePick && b.kind === "boot")) movePick = null;
      knights = msg.knights || [];
      knightPending = msg.knightPending || null;
      if (msg.knightPerLevel) knightPerLevel = msg.knightPerLevel;
      if (knightPick && !knights.some((k) => k.id === knightPick && canInzet(k))) knightPick = null;
      improvements = msg.improvements || {};
      merchant = msg.merchant || null;
      progUsed = msg.progUsed || [];
      if (msg.wallMax) wallMax = msg.wallMax;
      metros = msg.metros || [null, null, null];
      if (msg.metroPending && !metroPending) flash("Metropool! Tik de stad aan waar hij komt", 5000);
      metroPending = msg.metroPending || null;
      boot = msg.boot || null;
      renderBoot();
      $("btn-undo").disabled = !msg.canUndo;
      renderTools();
      renderBuilds();
      renderPlayers();
      renderStock();
      renderMerchant();
      renderProg();
      renderTurn(); // metropool kiezen: regel in de beurtbalk
      break;
    case "state": {
      started = msg.started !== false;
      const prevSetup = setup;
      phase = msg.phase;
      setup = msg.setup || null;
      current = msg.player;
      buildSeat = current?.seat ?? null; // bouwen kan alleen voor de speler aan de beurt
      // Telefoon: de regel in de beurtbalk is daar te smal, dus ook even als melding
      if (msg.rover?.asleep && !rover.asleep) flash("7! De rovers slapen tot de eerste aanval van de Noormannen", 5000);
      rover = msg.rover || { tile: null, choosing: false };
      if (!roverActive()) { roverPick = null; piratePick = null; }
      { const step = kraken?.step; kraken = msg.kraken || null; if (kraken?.step !== step) krakenChoice = null; } // Kraken: zeevak of boot kiezen
      stealId = msg.stealId ?? null;
      steal = stealOut.has(stealId) ? null : msg.steal || null; // al beantwoord, alleen nog niet aangekomen
      sendSteals();
      if (msg.winner && !winner) navigator.vibrate?.([60, 80, 60]);
      winner = msg.winner || null; // einde van het spel: { name, color, points, step, stats, tabs }
      roverSent = false;
      devBusy = Boolean(msg.devBusy);
      barbarians = msg.barbarians || null; // Burchten en Barbaren: Noormannenspoor { pos, attacks }
      volcano = msg.volcano || null; // vulkaan barst uit: { busy, tile, n }
      renderVolcano();
      wander = Boolean(msg.wander);
      roulette = Boolean(msg.roulette);
      honey = msg.honey || null;
      storm = msg.storm || null;   // tornado: { tiles, busy }
      trader = msg.trader || null;
      feast = Boolean(msg.feast);
      renderTrade();
      draak = msg.draak || null;   // samenwerken: De Draak van Gennep
      document.body.classList.toggle("coop", Boolean(draak));
      flood = msg.flood || null;   // tsunami: { step, tiles, left, silt, busy }
      fury = msg.fury || null;     // supervulkaan: { n: { vulkaan: uitbarstingen }, marks: [{ tile, kind }] }
      renderFlood(); renderShip();
      buildWait = msg.wait?.build ?? null;
      fort = msg.fort || null;     // Piratenburcht: { id, n, hit, broken, busy }
      giants = msg.giants || null; // Slapende Reus: { busy, n: { tegel-id: zevens } }
      renderGiants();
      renderFort();
      // Schat "2 straten": meteen het gereedschap Straat kiezen
      if ((msg.treasureRoads || 0) > treasureRoads && tool !== "straat") selectTool("straat");
      treasureRoads = msg.treasureRoads || 0;
      if (current?.seat !== devSeat) { devSeat = current?.seat ?? null; devOpen = false; devPick = null; closeProg(); }
      progress = msg.progress || null; // Burchten en Barbaren: wie trekt een voortgangskaart, Goudmaker
      // Opbouw: na het dorp (of de stad) meteen door naar de straat, daarna het volgende stuk.
      // Burchten en Barbaren: heen een dorp, terug een stad, de laatste speler allebei.
      if (setup) {
        const needDorp = setup.needDorp ?? setup.need, needStad = setup.needStad ?? 0, stad = setup.stad ?? 0;
        const next = setup.dorp + stad > setup.straat ? "straat" : setup.dorp < needDorp ? "dorp" : stad < needStad ? "stad" : null;
        const changed = !prevSetup || prevSetup.dorp !== setup.dorp || (prevSetup.stad ?? 0) !== stad || prevSetup.straat !== setup.straat || prevSetup.need !== setup.need;
        // Straat of boot: wie zelf Boot gekozen heeft, houdt Boot
        if (next && (changed || (tool === "stad" && !needStad)) && !(next === "straat" && tool === "boot")) selectTool(next);
      } else if (tool === "stad" && phase === "setup") selectTool("dorp");
      renderTurn();
      renderPlayers();
      renderTools();
      renderBuilds(); // oplichtende dorpen volgen de speler aan de beurt
      renderBoot();
      renderRover();
      renderDev();
      renderProg();
      renderNum();
      break;
    }
    case "reject":
      flash(msg.text);
      navigator.vibrate?.([30, 60, 30]);
      if (roverSent) { roverSent = false; renderRover(); }
      break;
    case "settings": // wat het bord nu gebruikt (bij joinen en na elke wijziging)
      $("set-pieces").checked = msg.showPieces !== false;
      break;
    case "dev":
      devCards = msg.cards || [];
      devBusy = Boolean(msg.busy);
      devUsed = Boolean(msg.used);
      if (devPick && !devCards.some((c) => c.id === devPick && c.left > 0)) devPick = null;
      renderTools();
      renderDev();
      renderProg();
      break;
  }
}

// ---------- Ontwikkelingskaarten ----------
// Knop "Kaart": paneel met de kaarten die meedoen; tik = kiezen, "Spelen" = naar het bord (voor de speler aan de beurt)
let devCards = [];         // [{ id, name, vp, left, total }]
let devBusy = false;       // bord speelt nog een kaart af
let barbarians = null;     // Burchten en Barbaren: Noormannenspoor { pos, attacks } (null = basisspel)
let giants = null;         // Slapende Reus: hoe onrustig hij slaapt, en of hij wakker is
let fort = null;           // Piratenburcht: getallen op de torens, wat al viel, de kapotte tegel
let buildWait = null;      // waarom het bord nu geen stukken aanneemt (busyReason in main.js): tekst of null
let fury = null;           // supervulkaan: hoe vaak elke vulkaan al uitbarstte, vruchtbare tegels en krater
let storm = null;          // tornado: boven deze drie tegels hangt de wolk
let trader = null;         // koopmansschip: { step: "voor"|"ligt", x, y, left, may: [stoel], used, now: er kan nu geruild worden, busy }
let feast = false;         // er is een dorpsfeest bezig
let flood = null;          // tsunami: tegels waar hij komt of die onder water staan, en de tegel met slib
let draak = null;          // samenwerken: { life, max, pos, track, fires, lair, busy, camps: [stoel] }
let wander = false;        // het Dwaalbos loopt naar een andere plek
let roulette = false;      // de roulettetegel draait
let honey = null;          // Honingboom: { busy, n: { tegel-id: potten } }
let volcano = null;        // vulkaan barst uit: { busy, tile, n } (null = niets aan de hand)
let devUsed = false;       // deze beurt al een kaart gespeeld (max. 1 per beurt; testbord: altijd false)
let devOpen = false;
let devPick = null;
let devSeat = null;        // paneel sluit bij een nieuwe beurt

function canPlayDev() {
  return started && (phase === "roll" || phase === "rolled") && devCards.length > 0 && !devUsed;
}

// Welk paneel staat er onder de spelers: gereedschap, struikrover, getallen, kaarten of voortgang
function renderPanels() {
  const choosing = started && choosingNow(), num = numActive();
  const bb = expansion === "bb";
  const dev = !choosing && !num && (WIDE.matches ? !bb && devCards.length > 0 : devOpen);
  const prog = !choosing && !num && !dev && (WIDE.matches ? bb : progOpen);
  $("rover-panel").hidden = !choosing || Boolean(winner);
  renderWinner();
  $("num-panel").hidden = !num;
  $("dev-panel").hidden = !dev;
  $("prog-panel").hidden = !prog;
  $("tools").hidden = choosing || num || (!WIDE.matches && (dev || prog));
  $("dev-panel").classList.toggle("has-pick", Boolean(devPick));
  $("prog-panel").classList.toggle("has-pick", Boolean(progPick));
  renderTabs();
}

// Einde van het spel: dezelfde knoppen als onder de kroon op het bord, plus de bladen van de statistieken
function renderWinner() {
  const w = started ? winner : null, wait = w?.step === "anim";
  $("win-panel").hidden = !w;
  if (!w) return;
  $("win-panel").style.setProperty("--c", w.color);
  $("win-title").textContent = w.coop ? coopEnd(w) : wait ? "Het laatste punt!" : `${w.name} wint!`;
  $("win-text").textContent = w.coop === "won" ? "Jullie hebben samen gewonnen" : w.coop ? `De draak had nog ${draak?.life === 1 ? "1 leven" : `${draak?.life ?? 0} levens`}` : wait ? "Kijk naar het bord…" : `Met ${w.points} punten`;
  const open = w.stats >= 0;
  $("win-tabs").hidden = !open;
  $("win-tabs").replaceChildren(...(open ? w.tabs : []).map((name, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "win-tab" + (i === w.stats ? " on" : "");
    b.textContent = name;
    b.addEventListener("click", () => sendWin("stats", i));
    return b;
  }));
  $("win-stats").textContent = open ? "Statistieken sluiten" : "Statistieken";
  $("win-board").textContent = w.step === "bord" ? (w.coop ? "Terug" : "Terug naar de winnaar") : "Bord bekijken";
  $("win-play").hidden = w.step !== "bord" || Boolean(w.coop);
  for (const id of ["win-stats", "win-board", "win-play"]) $(id).disabled = wait;
}
const coopEnd = (w) => (w.coop === "won" ? "De draak is verslagen!" : "Gennep staat in brand");
function sendWin(action, tab) {
  send({ type: "win", action, tab });
}
$("win-stats").addEventListener("click", () => sendWin("stats"));
$("win-board").addEventListener("click", () => sendWin(winner?.step === "bord" ? "kroon" : "bord"));
$("win-play").addEventListener("click", () => sendWin("verder"));

// Telefoon: tabbladen Bouwen / Ridders (Burchten en Barbaren) / Kaarten. Ridders of Bouwen volgt het gekozen
// gereedschap (selectTool), Kaarten = devOpen of progOpen.
let knightTab = false;
const lastTool = { bouwen: "dorp", ridders: "ridder" }; // terug op een tabblad: weer hetzelfde gereedschap
const cardsOpen = () => !WIDE.matches && (devOpen || progOpen);
function renderTabs(choosing = (started && choosingNow()) || numActive()) {
  const tab = cardsOpen() ? "kaarten" : knightTab ? "ridders" : "bouwen";
  const playing = started && (phase === "roll" || phase === "rolled");
  $("tabs").hidden = choosing;
  document.body.classList.toggle("tab-ridders", tab === "ridders");
  for (const b of $("tabs").children) {
    const t = b.dataset.tab;
    b.classList.toggle("on", t === tab);
    b.disabled = t === "ridders" ? !playing : t === "kaarten" ? !(expansion === "bb" ? canOpenProg() : canPlayDev()) : false;
  }
}
$("tabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-tab]")?.dataset.tab;
  if (!t || (t === "kaarten" && cardsOpen())) return;
  navigator.vibrate?.(15);
  devOpen = false; devPick = null; closeProg();
  if (t === "kaarten") { expansion === "bb" ? progOpen = true : devOpen = true; }
  else selectTool(lastTool[t]);
  renderDev();
  renderProg();
});

function renderDev() {
  if (!canPlayDev()) { devOpen = false; devPick = null; }
  renderPanels();
  if (WIDE.matches ? expansion === "bb" : !devOpen) return;
  $("dev-title").textContent = WIDE.matches ? "Ontwikkelingskaarten" : current ? `Kaart voor ${current.name}` : "Ontwikkelingskaart";
  const grid = $("dev-grid");
  grid.replaceChildren();
  for (const c of devCards) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `dev-card${c.id === devPick ? " picked" : ""}`;
    b.disabled = c.left <= 0 || !canPlayDev();
    infoCard(b, c.name, c.vp ? "1 overwinningspunt. Meteen openleggen." : draak && c.id === "ridder" ? "Een treffer op de draak. Alleen met een dorp op het vuureiland." : DEV_INFO[c.id] ?? "", "#6d8fd0",
      c.vp ? (c.left > 0 ? "" : "gespeeld") : c.left > 0 ? c.left : "op");
    b.addEventListener("click", () => { devPick = devPick === c.id ? null : c.id; navigator.vibrate?.(20); renderDev(); });
    grid.append(b);
  }
  const pick = devCards.find((c) => c.id === devPick);
  $("btn-dev-play").disabled = !pick || devBusy;
  $("btn-dev-play").textContent = devBusy ? "Even wachten…" : pick ? `${pick.name} spelen` : WIDE.matches ? "Kies een kaart" : "Spelen";
  fitText([$("btn-dev-play")]);
  $("dev-help").textContent = devUsed ? "Deze beurt is al een kaart gespeeld" : canPlayDev() && !pick && !devBusy ? "Klik een kaart aan om hem te spelen" : "";
}

// Vak met titel en uitleg (telefoon: uitleg pas als de kaart gekozen is; randje links = kleur van de stapel, rechtsboven hoeveel er nog zijn)
const DEV_INFO = {
  ridder: "Verzet de struikrover en steel een kaart.",
  monopolie: "Noem een grondstof: iedereen geeft die aan jou.",
  stratenbouw: "Bouw gratis twee straten.",
  overvloed: "Pak twee grondstoffen naar keuze.",
};
function infoCard(b, name, info, color, left = "") {
  b.classList.remove("dev-card", "prog-card");
  b.classList.add("info-card");
  b.style.setProperty("--c", color);
  const t = document.createElement("b");
  t.textContent = name;
  const i = document.createElement("span");
  i.className = "card-info";
  i.textContent = info;
  b.replaceChildren(t, i);
  if (left !== "") { const n = document.createElement("span"); n.className = "card-left"; n.textContent = left; b.append(n); }
}

$("btn-dev").addEventListener("click", () => {
  if (!canPlayDev()) return;
  devOpen = true;
  devPick = null;
  renderDev();
});
$("btn-dev-cancel").addEventListener("click", () => { devPick = null; renderDev(); });
$("btn-dev-play").addEventListener("click", () => {
  if (!devPick || devBusy) return;
  if (send({ type: "dev", card: devPick })) { devOpen = false; devPick = null; renderDev(); }
});

// ---------- Voortgang (Burchten en Barbaren) ----------
// Knop "Voortgang": stad verbeteren (niveau 1-5 per kleur, bepaalt wie na een poort mag trekken) en de
// voortgangskaarten die het bord veranderen. De rest van de kaarten regelen de spelers zelf aan tafel.
// Kaarten met een plek op het bord: kies de kaart, tik op het bord (markeringen in #h-prog), dan "Spelen".
const PROG_CARDS = [
  { id: "goudmaker", name: "Goudmaker", c: "groen", how: "dice", info: "Kies vóór het dobbelen zelf de rode en de gele steen." },
  { id: "uitvinder", name: "Uitvinder", c: "groen", how: "tiles", info: "Wissel twee getalfiches. Niet de 2, 12, 6 of 8." },
  { id: "drukpers", name: "Drukpers", c: "groen", how: "seat", info: "1 overwinningspunt. Meteen openleggen." },
  { id: "abt", name: "Abt", c: "blauw", how: "none", info: "Verzet de struikrover en steel 1 kaart van elke speler daar." },
  { id: "overloper", name: "Overloper", c: "blauw", how: "desert", info: "Een ander haalt een ridder weg, jij zet er een even sterke neer." },
  { id: "gezant", name: "Gezant", c: "blauw", how: "way", info: "Haal een open straat of boot weg. Van jou? Leg hem opnieuw." },
  { id: "samenzwering", name: "Samenzwering", c: "blauw", how: "plot", info: "Verdrijf een ridder van een ander aan een van jouw straten." },
  { id: "handvest", name: "Handvest", c: "blauw", how: "seat", info: "1 overwinningspunt. Meteen openleggen." },
  { id: "koopman", name: "Koopman", c: "geel", how: "tile", info: "Zet hem bij je dorp of stad: die grondstof 2:1 en 1 punt." },
];
const PROG_COLORS = { geel: "#e0a91b", blauw: "#2d63c8", groen: "#2f8f46" };
const TRACKS = [["geel", "Handel"], ["blauw", "Politiek"], ["groen", "Wetenschap"]];
const RESOURCES = new Set(["hout", "wol", "graan", "steen", "erts", "dwaalbos", "reus", "honing"]);
let improvements = {};   // stoel -> [handel, politiek, wetenschap]
let merchant = null;     // koopman { tile, seat }
let progUsed = [];       // gespeelde puntenkaarten
let progress = null;     // state: { draw: { color, red, seats }, alchemist: { red, yellow } }
let progOpen = false, progPick = null, progArgs = {};

const progCard = () => PROG_CARDS.find((c) => c.id === progPick);
// Op de computer staat Voortgang altijd open zolang er gespeeld mag worden
const progActive = () => (WIDE.matches ? canOpenProg() : progOpen);
const canOpenProg = () => started && expansion === "bb" && (phase === "roll" || phase === "rolled");
const touches = (edgeId, vid) => { const e = eById.get(edgeId); return e && (e.a === vid || e.b === vid); };
const ownWayAt = (vid, seat) => builds.some((b) => EDGE_KINDS.has(b.kind) && b.seat === seat && touches(b.id, vid));
const hasCity = (seat) => builds.some((b) => b.kind === "stad" && b.seat === seat);
// Wat er op het bord gekozen kan worden voor de gekozen kaart
const progTiles = () => (board?.tiles ?? []).filter((t) => t.land && typeof t.number === "number" && ![2, 12, 6, 8].includes(t.number));
const progMerchantTiles = () => (board?.tiles ?? []).filter((t) => RESOURCES.has(t.terrain)
  && board.vertices.some((v) => v.t?.includes(t.id) && builds.some((b) => b.id === v.id && b.seat === buildSeat)));
const progForeign = () => knights.filter((k) => k.seat !== buildSeat);
const progPlot = () => progForeign().filter((k) => ownWayAt(k.id, buildSeat));
const progWays = () => builds.filter((b) => EDGE_KINDS.has(b.kind) && eById.has(b.id) && Rules.wayOpen(rulesView(), eById.get(b.id), b.seat));
const progDesertSpots = () => board.vertices.filter((v) => !v.sea && vertexFree(v.id) && ownWayAt(v.id, buildSeat));

// Klaar om te spelen? (alle keuzes gemaakt)
function progReady() {
  const c = progCard();
  if (!c) return false;
  const a = progArgs;
  switch (c.how) {
    case "dice": return a.red && a.yellow;
    case "seat": return Boolean(a.seat);
    case "tiles": return a.tiles?.length === 2;
    case "desert": return Boolean(a.from && a.to);
    case "way": case "plot": return Boolean(a.id);
    case "tile": return Boolean(a.tile);
    default: return true;
  }
}

function progHelp() {
  const c = progCard();
  if (metroPending) return "Plaats eerst de metropool: klik een gouden stad aan";
  if (!c) return WIDE.matches ? (canOpenProg() ? "Klik een kaart aan om hem te spelen" : "") : "Kies een kaart, of verbeter een stad";
  const a = progArgs;
  switch (c.how) {
    case "tiles": return a.tiles?.length === 2 ? `Wissel ${tileOf(a.tiles[0])?.number} en ${tileOf(a.tiles[1])?.number}` : `Tik twee getalfiches aan (${a.tiles?.length ?? 0}/2, geen 2, 12, 6, 8)`;
    case "desert": return !a.from ? "Tik de ridder van een ander aan die weggaat" : !a.to ? "Tik een vrije plek aan een eigen straat" : "Ridder wisselt van kant";
    case "way": return a.id ? "Deze straat/boot gaat weg" : "Tik een straat of boot die aan één kant open is";
    case "plot": return a.id ? "Deze ridder wordt weggeduwd" : "Tik een ridder van een ander aan je eigen straat";
    case "tile": return a.tile ? `Koopman op ${TERRAIN_NAMES[tileOf(a.tile)?.terrain] ?? "deze tegel"}` : "Tik een grondstoftegel aan een eigen dorp of stad";
    case "none": return "Daarna verzet je de struikrover (ook vóór de eerste aanval)";
    case "seat": return "Wie heeft de kaart? (+1 punt)";
    case "dice": return "Kies de rode en de gele steen";
  }
  return "";
}

function renderProg() {
  if (!canOpenProg()) closeProg();
  $("btn-prog").disabled = !canOpenProg() || choosingNow() || Boolean(metroPending);
  renderPanels();
  renderProgMarks();
  if (WIDE.matches ? expansion !== "bb" : !progOpen) return;
  $("prog-title").textContent = WIDE.matches ? "Voortgangskaarten" : current ? `Voortgang voor ${current.name}` : "Voortgang";
  // Stad verbeteren: drie knoppen in de kleur van het spoor met het niveau als vakjes
  const lv = improvements[buildSeat] ?? [0, 0, 0];
  const city = hasCity(buildSeat);
  $("prog-improve").replaceChildren(...TRACKS.map(([col, name], t) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "prog-imp";
    b.style.setProperty("--c", PROG_COLORS[col]);
    b.disabled = !city || lv[t] >= 5 || !canOpenProg() || Boolean(metroPending); // metropool: eerst de stad aantikken
    b.innerHTML = `<span class="prog-imp-name"></span><span class="prog-cells">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < lv[t] ? "on" : ""}"></i>`).join("")}</span>`;
    b.querySelector(".prog-imp-name").textContent = name; // "+1" staat rechts van de vakjes (CSS)
    b.title = metroPending ? "Tik eerst de stad voor de metropool aan" : city ? `${name}: niveau ${lv[t]} van 5` : "Eerst een stad bouwen";
    b.addEventListener("click", () => send({ type: "improve", track: t }));
    return b;
  }));
  // Kaarten: op stapel, geel - blauw - groen
  const cards = TRACKS.flatMap(([col]) => PROG_CARDS.filter((c) => c.c === col));
  $("prog-grid").replaceChildren(...cards.map((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `prog-card${c.id === progPick ? " picked" : ""}`;
    b.style.setProperty("--c", PROG_COLORS[c.c]);
    const used = progUsed.includes(c.id);
    b.disabled = used || metroPending || !canOpenProg() || (c.id === "goudmaker" && phase !== "roll");
    infoCard(b, c.name, c.info, PROG_COLORS[c.c], used ? (WIDE.matches ? "gespeeld" : "✓") : "");
    b.addEventListener("click", () => { progPick = c.id === progPick ? null : c.id; progArgs = {}; navigator.vibrate?.(20); renderProg(); });
    return b;
  }));
  // Wat er bij de kaart hoort: stenen, speler, of een aanwijzing voor het bord
  const opts = $("prog-opts");
  opts.replaceChildren();
  const help = document.createElement("span");
  help.className = "prog-help";
  help.textContent = progHelp();
  opts.append(help);
  const c = progCard();
  const row = (label, items) => {
    const r = document.createElement("div");
    r.className = "prog-row";
    if (label) { const s = document.createElement("span"); s.className = "prog-row-label"; s.textContent = label; r.append(s); }
    r.append(...items);
    opts.append(r);
  };
  const pickBtn = (text, on, click, color) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `prog-pick${on ? " on" : ""}`;
    if (color) b.style.setProperty("--c", color);
    b.textContent = text;
    b.addEventListener("click", () => { click(); navigator.vibrate?.(15); renderProg(); });
    return b;
  };
  if (c?.how === "dice") {
    row("Rood", [1, 2, 3, 4, 5, 6].map((n) => pickBtn(n, progArgs.red === n, () => { progArgs.red = n; }, "#c0262e")));
    row("Geel", [1, 2, 3, 4, 5, 6].map((n) => pickBtn(n, progArgs.yellow === n, () => { progArgs.yellow = n; }, "#e0a91b")));
  } else if (c?.how === "seat") {
    row("", (board?.players ?? []).map((p) => pickBtn(p.name, progArgs.seat === p.seat, () => { progArgs.seat = p.seat; }, p.color)));
  }
  $("btn-prog-play").disabled = !progReady() || devBusy;
  $("btn-prog-play").textContent = devBusy ? "Even wachten…" : c ? `${c.name} spelen` : WIDE.matches ? "Kies een kaart" : "Spelen";
  fitText([$("btn-prog-play"), ...document.querySelectorAll(".prog-pick")]); // spelersnamen bij Drukpers en Handvest
}

// Markeringen op het bord voor de gekozen kaart
function renderProgMarks() {
  window.HostGhost?.refresh();
  const layer = $("h-prog");
  if (!layer || !board) return;
  layer.replaceChildren();
  const c = !numActive() && progActive() && progCard();
  if (!c && !numActive()) return;
  const s = board.size;
  const hex = (t, picked) => layer.append(el("polygon", { class: `h-prog-tile${picked ? " picked" : ""}`, points: hexPoints(t.x, t.y, s * 0.9) }));
  const ring = (id, picked, r = 0.27) => { const v = vById.get(id); if (v) layer.append(el("circle", { class: `h-prog-ring${picked ? " picked" : ""}`, cx: v.x, cy: v.y, r: r * s })); };
  if (numActive()) { numTiles().forEach((t) => hex(t, t.id === numPick)); return; }
  const a = progArgs;
  if (c.how === "tiles") progTiles().forEach((t) => hex(t, a.tiles?.includes(t.id)));
  else if (c.how === "tile") progMerchantTiles().forEach((t) => hex(t, a.tile === t.id));
  else if (c.how === "plot") progPlot().forEach((k) => ring(k.id, a.id === k.id));
  else if (c.how === "desert") {
    if (!a.from) progForeign().forEach((k) => ring(k.id, false));
    else { ring(a.from, true); progDesertSpots().forEach((v) => ring(v.id, a.to === v.id, 0.2)); }
  } else if (c.how === "way") {
    for (const b of progWays()) {
      const e = eById.get(b.id), p = vById.get(e.a), q = vById.get(e.b);
      layer.append(el("line", { class: `h-prog-way${a.id === b.id ? " picked" : ""}`, x1: p.x, y1: p.y, x2: q.x, y2: q.y }));
    }
  }
}

// Tik op het bord terwijl een kaart met een plek gekozen is. true = afgehandeld.
function progTap(p) {
  const c = progActive() && progCard();
  if (!c || ["dice", "seat", "none"].includes(c.how)) return false;
  const s = board.size, a = progArgs;
  const nearestTile = (list) => {
    let best = null, bd = 0.75 * s;
    for (const t of list) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < bd) { bd = d; best = t; } }
    return best;
  };
  if (c.how === "tiles") {
    const t = nearestTile(progTiles());
    if (!t) { flash("Tik op een getalfiche (geen 2, 12, 6 of 8)"); return true; }
    const list = a.tiles ?? [];
    a.tiles = list.includes(t.id) ? list.filter((x) => x !== t.id) : [...list, t.id].slice(-2);
  } else if (c.how === "tile") {
    const t = nearestTile(progMerchantTiles());
    if (!t) { flash("Tik op een grondstoftegel aan een eigen dorp of stad"); return true; }
    a.tile = t.id;
  } else if (c.how === "plot") {
    const k = nearestKnight(p, (x) => progPlot().includes(x));
    if (!k) { flash("Tik op een ridder van een ander die aan je eigen straat staat"); return true; }
    a.id = k.id;
  } else if (c.how === "desert") {
    if (!a.from) {
      const k = nearestKnight(p, (x) => x.seat !== buildSeat);
      if (!k) { flash("Tik op een ridder van een ander"); return true; }
      a.from = k.id;
    } else {
      const v = nearestVertex(p);
      if (v?.id === a.from) { a.from = null; a.to = null; }
      else if (!v || !progDesertSpots().includes(v)) { flash("Tik een vrije plek aan een eigen straat"); return true; }
      else a.to = v.id;
    }
  } else if (c.how === "way") {
    let best = null, bd = SNAP * s;
    for (const b of progWays()) {
      const e = eById.get(b.id), m = vById.get(e.a), n = vById.get(e.b);
      const d = Math.hypot((m.x + n.x) / 2 - p.x, (m.y + n.y) / 2 - p.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) { flash("Tik op een straat of boot die aan één kant open is"); return true; }
    a.id = best.id;
  }
  navigator.vibrate?.(20);
  renderProg();
  return true;
}

function closeProg() { progOpen = false; progPick = null; progArgs = {}; }

$("btn-prog").addEventListener("click", () => {
  if (!canOpenProg()) return;
  progOpen = true;
  progPick = null;
  progArgs = {};
  renderProg();
});
$("btn-prog-cancel").addEventListener("click", () => { progPick = null; progArgs = {}; renderProg(); });
$("btn-prog-play").addEventListener("click", () => {
  const c = progCard();
  if (!c || !progReady() || devBusy) return;
  const a = progArgs;
  const msg = { type: "prog", card: c.id };
  if (c.how === "dice") Object.assign(msg, { red: a.red, yellow: a.yellow });
  else if (c.how === "seat") msg.seat = a.seat;
  else if (c.how === "tiles") Object.assign(msg, { a: a.tiles[0], b: a.tiles[1] });
  else if (c.how === "desert") Object.assign(msg, { from: a.from, to: a.to });
  else if (c.how === "way" || c.how === "plot") msg.id = a.id;
  else if (c.how === "tile") msg.tile = a.tile;
  if (send(msg)) { closeProg(); renderProg(); }
});

// Koopman op de host: kraampje op een schijfje in de spelerskleur boven het getal
function merchantFigure(t, c) {
  const s = board.size;
  const g = el("g", { class: "h-merchant", transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0}) translate(0 ${-0.56 * s}) scale(${s})` });
  g.innerHTML = `<circle r="0.2" fill="#4a2810" stroke="#d9a93f" stroke-width="0.025"/><circle r="0.165" fill="none" stroke="${c}" stroke-width="0.035"/>
    <path d="M-0.15 -0.1H0.15L0.13 -0.03H-0.13Z" fill="${c}" stroke="#2a1208" stroke-width="0.015"/>
    <rect x="-0.13" y="0.02" width="0.26" height="0.08" rx="0.015" fill="#a8743a" stroke="#2a1208" stroke-width="0.015"/>`;
  return g;
}

function renderMerchant() {
  const layer = $("h-merchant");
  if (!layer || !board) return;
  layer.replaceChildren();
  const t = merchant && tileOf(merchant.tile);
  if (!t) return;
  layer.append(merchantFigure(t, colorOf(merchant.seat)));
}

let phase = null;
let setup = null;          // opbouw: { need, dorp, straat, ready }
let rover = { tile: null, choosing: false }; // struikrover: waar hij staat en of hij verzet moet worden
let roverPick = null;      // gekozen tegel, nog niet bevestigd
let piratePick = null;     // gekozen zeevak voor de zeerover ("q,r"), nog niet bevestigd
// Na een 7 (of een ridder): struikrover, en bij Burchten en Barbaren ook de zeerover
const roverActive = () => Boolean(rover.choosing || rover.pirateChoosing);
let kraken = null;         // Kraken: { hex, busy, step: "vak"|"boot"|null, keys, prey, options }
let krakenChoice = null;   // gekozen zeevak ("q,r") of boot (rand-id), nog niet bevestigd
const krakenActive = () => Boolean(kraken?.step);
let boot = null;           // de laars: { seat } (seat null = nog in de visstapel), null = geen vis op deze kaart
let steal = null;          // stoelen waarvan gestolen kan zijn (net struikrover of zeerover verzet), null = geen vraag
let stealId = null;        // nummer van die vraag
// Antwoorden die het bord nog niet bevestigd heeft (vraag -> stoel of null). Ze gaan bij elke hartslag en na opnieuw
// verbinden nog eens mee, en overleven ook het herladen van de pagina: zo gaat bij een haperende verbinding geen tik verloren.
const STEAL_KEY = "hexbord-gestolen";
let stealOut = new Map();
try { stealOut = new Map(JSON.parse(localStorage.getItem(STEAL_KEY)) ?? []); } catch { /* niets bewaard */ }
function saveSteals() {
  try { if (stealOut.size) localStorage.setItem(STEAL_KEY, JSON.stringify([...stealOut])); else localStorage.removeItem(STEAL_KEY); } catch { /* geen opslag */ }
}
function sendSteals() {
  for (const [id, seat] of stealOut) PhoneLink.send({ type: "steal", id, seat });
}
let winner = null;         // winnaar in beeld op het bord: het spel ligt stil, paneel met de knoppen
const stealActive = () => Boolean(steal) && !roverActive() && !krakenActive();
const choosingNow = () => Boolean(winner) || roverActive() || krakenActive() || stealActive(); // paneel "verzetten" in plaats van het gereedschap
let roverSent = false;     // bevestigd, wacht op het bord
let turnNo = null;         // beurtnummer van het bord: weghalen kan alleen wat deze beurt gebouwd is

function selectTool(name) {
  tool = name;
  if (name && name !== "weg") { knightTab = KNIGHT_TOOLS.has(name); lastTool[knightTab ? "ridders" : "bouwen"] = name; }
  renderTabs();
  movePick = null;
  knightPick = null;
  document.querySelectorAll("#tools [data-tool]").forEach((x) => x.classList.toggle("selected", x.dataset.tool === name));
  document.body.classList.toggle("tool-boot", name === "boot");
  document.body.classList.toggle("tool-verzet", name === "verzet");
  renderBuilds(); // bij Stad: eigen dorpen oplichten; bij Verzetten: verzetbare boten
  renderTurn();
}

// Opbouw in Burchten en Barbaren: deze beurt moet er een stad komen (op een lege plek)
function setupCity() { return phase === "setup" && (setup?.needStad ?? 0) > 0; }

// Wie begint: nog niet bouwen. Opbouw: niet verzetten, stad alleen als die deze beurt moet komen
// (Burchten en Barbaren), dorp niet als er alleen een stad hoort. Verzetten: één keer per beurt.
function renderTools() {
  const noBuild = !started || phase === "startroll" || phase === "busy";
  // Metropool plaatsen gaat voor alles: alle knoppen uit en niets meer gekozen (daarna kies je opnieuw)
  const metro = Boolean(metroPending);
  if (metro) { if (tool) selectTool(null); if (progPick || progOpen) closeProg(); }
  const noDorp = phase === "setup" && setup && (setup.needDorp ?? setup.need) === 0;
  document.querySelectorAll("#tools [data-tool]").forEach((b) => {
    const t = b.dataset.tool;
    b.disabled = noBuild || metro || (phase === "setup" && (t === "verzet" || KNIGHT_TOOLS.has(t) || t === "muur" || (t === "stad" && !setupCity()) || (t === "dorp" && noDorp))) || (t === "verzet" && shipMoved);
  });
  if (document.querySelector(`#tools [data-tool="${tool}"]`)?.disabled && !noBuild) selectTool(noDorp ? "stad" : "dorp");
  if (noBuild) $("btn-undo").disabled = true;
  $("btn-dev").disabled = !canPlayDev();
  $("btn-attack").disabled = !draak || (phase !== "roll" && phase !== "rolled"); // geen kamp? Dan zegt het bord waarom niet
  renderTabs();
  renderStock();
}

// Voorraad van de speler aan de beurt: badge per knop met wat er nog over is (bord stuurt de maxima mee)
let buildMax = null;
function renderStock() {
  document.querySelectorAll("#tools [data-tool]").forEach((b) => {
    const kind = b.dataset.tool;
    let badge = b.querySelector(".tool-left");
    const isKnight = kind === "ridder" && expansion === "bb", isWall = kind === "muur" && expansion === "bb";
    if (!current || (!isKnight && !isWall && (!buildMax || !(kind in buildMax)))) { badge?.remove(); return; }
    if (!badge) { badge = document.createElement("span"); badge.className = "tool-left"; b.append(badge); }
    // Ridder: hoeveel gewone ridders (niveau 1) de speler nog kan bouwen; Muur: hoeveel muren nog
    const left = isKnight
      ? knightPerLevel - knights.filter((k) => k.seat === current.seat && k.l === 1).length
      : isWall ? wallMax - (builds || []).filter((x) => x.seat === current.seat && x.kind === "stad" && x.wall != null).length
      : buildMax[kind] - (builds || []).filter((x) => x.seat === current.seat && x.kind === kind).length;
    badge.textContent = Math.max(0, left);
    badge.classList.toggle("empty", left <= 0);
  });
}

// ---------- Tekenen ----------
function el(name, attrs = {}) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function hexPoints(x, y, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push(`${x + r * Math.cos((Math.PI / 3) * i)},${y + r * Math.sin((Math.PI / 3) * i)}`);
  return pts.join(" ");
}

function renderBoard() {
  if (!board) return;
  const s = board.size;
  // Zelfde bord (bijv. alleen een onthulde misttegel): zoom blijft staan; ander bord: helemaal uitzoomen
  if (board.viewBox !== baseKey) {
    baseKey = board.viewBox;
    const [x, y, w, h] = board.viewBox.split(/[\s,]+/).map(Number);
    base = { x, y, w, h };
    view = { ...base };
  }
  applyView();
  applyRotation();
  const tiles = $("h-tiles"), tokens = $("h-tokens");
  tiles.replaceChildren();
  tokens.replaceChildren();
  const w = 2 * s * 1.004, h = Math.sqrt(3) * s * 1.004;
  for (const t of board.tiles) {
    tiles.append(el("polygon", { class: "h-tile-bg", points: hexPoints(t.x, t.y, s) }));
    if (t.terrain === "mist") {
      tiles.append(el("polygon", { class: "h-mist", points: hexPoints(t.x, t.y, s * 0.98) }));
      const q = el("text", { class: "h-mist-q", transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0})` });
      q.textContent = "?";
      tiles.append(q);
    } else {
      tiles.append(el("image", { href: `${TILE_PATH}${t.terrain}_${t.variant}.webp`, x: t.x - w / 2, y: t.y - h / 2, width: w, height: h, preserveAspectRatio: "none" }));
    }
    if (t.number != null) {
      // Fiche blijft rechtop leesbaar, ook als het bord gedraaid is
      const g = el("g", { "data-tok": t.id, transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0})` });
      const hot = t.number === 6 || t.number === 8;
      g.append(el("circle", { class: "h-token", r: 0.27 }));
      const n = el("text", { class: `h-token-num${hot ? " hot" : ""}`, y: 0.01 });
      n.textContent = t.number;
      g.append(n);
      tokens.append(g);
    } else if (t.terrain === "meer") {
      // Meer: vier kleine fiches (vis bij 2, 3, 12, 11), net als op het bord
      const g = el("g", { transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0})` });
      [[2, -0.235, -0.2], [3, 0.235, -0.2], [12, -0.235, 0.2], [11, 0.235, 0.2]].forEach(([num, x, y]) => {
        g.append(el("circle", { class: "h-token", cx: x, cy: y, r: 0.15 }));
        const n = el("text", { class: "h-token-num", x, y: y + 0.005, style: "font-size: 0.14px" });
        n.textContent = num;
        g.append(n);
      });
      tokens.append(g);
    }
    // Vulkaan: cijfers 1-6 op de hoeken (de 1 op hoek vstart, dan met de klok mee; zelfde hoekvolgorde als het bord)
    if (t.vstart != null) {
      for (let n = 1; n <= 6; n++) {
        const a = (Math.PI / 3) * ((t.vstart + n - 1) % 6);
        const x = t.x + s * 0.72 * Math.cos(a), y = t.y + s * 0.72 * Math.sin(a);
        const g = el("g", { class: "h-vc", "data-tile": t.id, "data-n": n, transform: `translate(${x} ${y}) rotate(${rotated ? 180 : 0})` });
        g.append(el("circle", { class: "h-vc-stone", r: 0.1 }));
        const txt = el("text", { class: "h-vc-num", y: 0.005 });
        txt.textContent = n;
        g.append(txt);
        tokens.append(g);
      }
    }
  }
  renderVolcano();
  renderGiants();
  renderFort();
  renderFlood(); renderShip();
  // Visgronden: haak in zee langs twee kustranden met een klein fiche in de knik
  for (const f of board.fishgrounds ?? []) {
    tiles.prepend(el("polygon", { class: "h-fish", points: f.band.map((p) => `${p.x},${p.y}`).join(" ") }));
    const g = el("g", { transform: `translate(${f.token.x} ${f.token.y}) rotate(${rotated ? 180 : 0})` });
    g.append(el("circle", { class: "h-token h-fish-token", r: 0.19 }));
    const n = el("text", { class: `h-token-num${f.number === 6 || f.number === 8 ? " hot" : ""}`, y: 0.01, style: "font-size: 0.18px" });
    n.textContent = f.number;
    g.append(n);
    tokens.append(g);
  }
  // Zeevakken: subtiel randje, net als op het bord (onder alles)
  if (board.seaGrid) tiles.prepend(el("path", { class: "h-sea-grid", d: board.seaGrid }));
  renderBuilds();
  renderRover();
  renderMerchant();
  renderProgMarks();
}

// Vulkaan barst uit: het steentje van de gegooide hoek licht op (het bord doet de rest zelf)
function renderVolcano() {
  document.querySelectorAll("#h-tokens .h-vc").forEach((g) => g.classList.toggle("hit", Boolean(volcano?.n) && g.dataset.tile === volcano.tile && Number(g.dataset.n) === volcano.n));
}

// Slapende Reus: drie bolletjes boven zijn fiche, één gevuld per gegooide 7 (bij drie wordt hij wakker). Honingboom: één per pot
function renderGiants() {
  document.querySelectorAll("#h-tokens .h-reus").forEach((g) => g.remove());
  for (const t of board?.tiles ?? []) {
    if (t.terrain !== "reus" && t.terrain !== "honing") continue;
    const bee = t.terrain === "honing", lit = (bee ? honey : giants)?.n?.[t.id] ?? 0;
    const g = el("g", { class: `h-reus${bee ? " h-honing" : ""}`, transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0})` });
    for (let i = 0; i < 3; i++) g.append(el("circle", { class: `h-reus-dot${i < lit ? " on" : ""}`, cx: (i - 1) * 0.17, cy: 0.42, r: 0.06 }));
    $("h-tokens").append(g);
  }
}

// Piratenburcht: getallen op de twee kleine torens (gevallen = zwart); kapotte tegel = donker met een barst
function renderFort() {
  document.querySelectorAll("#h-tokens .h-fort").forEach((g) => g.remove());
  document.querySelectorAll("#h-tokens .broken").forEach((g) => g.classList.remove("broken"));
  if (!fort || !board) return;
  const t = board.tiles.find((o) => o.id === fort.id), k = board.tiles.find((o) => o.id === fort.broken), s = board.size || 1;
  if (t) {
    const [q, r] = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]][t.variant - 1], a = Math.atan2(Math.sqrt(3) * (r + q / 2), 1.5 * q) - Math.PI / 2; // poort wijst naar zee
    fort.n.forEach((num, i) => {
      const x = (i ? 0.555 : -0.555) * s, y = 0.1 * s;
      const g = el("g", { class: `h-fort${fort.hit[i] ? " hit" : ""}`, transform: `translate(${t.x + x * Math.cos(a) - y * Math.sin(a)} ${t.y + x * Math.sin(a) + y * Math.cos(a)}) rotate(${rotated ? 180 : 0})` });
      g.append(el("circle", { class: "h-token", r: 0.21 }));
      const n = el("text", { class: `h-token-num${num === 6 || num === 8 ? " hot" : ""}`, y: 0.01, style: "font-size: 0.22px" });
      n.textContent = num;
      g.append(n);
      $("h-tokens").append(g);
    });
  }
  if (k) {
    const g = el("g", { class: "h-fort h-broken", transform: `translate(${k.x} ${k.y}) scale(${s})` });
    g.append(el("polygon", { points: [0, 1, 2, 3, 4, 5].map((i) => `${Math.cos(i * Math.PI / 3) * 0.97},${Math.sin(i * Math.PI / 3) * 0.97}`).join(" ") }));
    g.append(el("path", { d: "M-0.2 -0.8 L0.02 -0.42 L-0.1 -0.12 L0.12 0.16 L-0.06 0.44 L0.18 0.82 M0.02 -0.42 L0.5 -0.5 M0.12 0.16 L0.62 0.3 M-0.1 -0.12 L-0.64 -0.2 M-0.06 0.44 L-0.44 0.56" }));
    const tok = document.querySelector(`#h-tokens [data-tok="${k.id}"]`);
    if (tok) { tok.classList.add("broken"); tok.before(g); } else $("h-tokens").prepend(g);
  }
}

// Supervulkaan (zelfde vlakken): goud = dorpen krijgen de volgende keer 2 kaarten, puin = de volgende keer niets, vulkaan = 1/3 of 2/3
// Tornado: donker vlak = daar hangt de wolk. Tsunami: voorteken = blauwe streepjesrand, onder water = blauw vlak met "nog n" (beurten), slib = gouden rand met 2×
function renderFlood() {
  document.querySelectorAll("#h-tokens .h-flood").forEach((g) => g.remove());
  if (!board) return;
  const s = board.size || 1, hex = (r) => [0, 1, 2, 3, 4, 5].map((i) => `${Math.cos(i * Math.PI / 3) * r},${Math.sin(i * Math.PI / 3) * r}`).join(" ");
  const add = (id, cls, text) => {
    const t = tileOf(id);
    if (!t) return;
    const g = el("g", { class: `h-flood ${cls}`, transform: `translate(${t.x} ${t.y}) scale(${s})` });
    g.append(el("polygon", { points: hex(0.9) }));
    if (text) { const n = el("text", { transform: `rotate(${rotated ? 180 : 0})`, y: 0.52 }); n.textContent = text; g.append(n); }
    $("h-tokens").prepend(g);
  };
  for (const m of fury?.marks ?? []) add(m.tile, m.kind, m.kind === "goud" ? "dorp 2×" : "niets");
  for (const [id, n] of Object.entries(fury?.n ?? {})) if (n) add(id, n > 1 ? "vol hot" : "vol", `${n}/3`);
  for (const id of storm?.tiles ?? []) add(id, "wind");
  for (const id of draak?.fires ?? []) add(id, "puin", "brand");
  if (draak) add(draak.lair, "draak", `♥ ${draak.life}`);
  if (!flood) return;
  for (const id of flood.tiles) add(id, flood.step === "nat" ? "wet" : "soon", flood.step === "nat" ? `nog ${flood.left}` : "");
  if (flood.silt) add(flood.silt, "silt", "2×");
}

// ---------- Struikrover ----------
const TERRAIN_NAMES = { hout: "Hout", wol: "Wol", graan: "Graan", steen: "Steen", erts: "Erts", goud: "Goud", woestijn: "Woestijn", meer: "Meer", vulkaan: "Vulkaan", roulette: "Roulette", honing: "Honingboom", dwaalbos: "Dwaalbos", reus: "Slapende Reus", burcht: "Piratenburcht" };
const tileOf = (id) => board?.tiles.find((t) => t.id === id);
const canRoverGo = (t) => t && t.land && t.id !== rover.tile;

// Gestalte met kap (zelfde vorm als op het bord), midden op (0,0), hoogte ±1
const ROVER_ICON = `
  <path class="h-rover-cloak" d="M -0.25 0.5 C -0.23 0.16 -0.19 -0.05 -0.1 -0.17 L 0.1 -0.17 C 0.19 -0.05 0.23 0.16 0.25 0.5 Q 0 0.56 -0.25 0.5 Z"/>
  <path class="h-rover-hood" d="M -0.16 -0.1 C -0.18 -0.31 -0.08 -0.47 0 -0.48 C 0.08 -0.47 0.18 -0.31 0.16 -0.1 Q 0 -0.04 -0.16 -0.1 Z"/>
  <circle class="h-rover-eye" cx="-0.034" cy="-0.235" r="0.022"/>
  <circle class="h-rover-eye" cx="0.034" cy="-0.235" r="0.022"/>`;

function roverFigure(t, cls) {
  const s = board.size;
  // Links naast het fiche, zoals op het bord (bij een gedraaid bord dus de andere kant op)
  const x = t.x + (rotated ? 0.47 : -0.47) * s, y = t.y + (rotated ? -0.08 : 0.08) * s;
  const g = el("g", { class: cls, transform: `translate(${x} ${y}) rotate(${rotated ? 180 : 0}) scale(${0.62 * s})` });
  g.innerHTML = ROVER_ICON;
  return g;
}

// ---------- Zeerover (Burchten en Barbaren): kaperschip op een zeevak, ketting om het vak ----------
// Plat getekend zoals in het plan-artifact (variant A, rand R2): zwarte romp met wit doodshoofd, grijze ketting.
const seaHexOf = (k) => board?.seaHexes?.find((h) => h.k === k);
function pirateHull(L, W) {
  const a = L / 2, b = L * 0.3, c = -L * 0.32, d = -L / 2, w2 = W * 0.72;
  return `M${a} 0C${b} ${-W} ${c} ${-W} ${d} ${-w2}L${d} ${w2}C${c} ${W} ${b} ${W} ${a} 0Z`;
}
const PIRATE_ICON = `<path d="${pirateHull(0.9, 0.2)}" fill="#151515" stroke="#fff" stroke-width=".03" stroke-linejoin="round"/>
  <circle r=".085" fill="#f1ece0" stroke="#111" stroke-width=".01"/><circle cx="-.031" cy="-.01" r=".02" fill="#111"/><circle cx=".031" cy="-.01" r=".02" fill="#111"/><path d="M-.027 .043H.027" stroke="#111" stroke-width=".014"/>`;
const hexPath = (r) => "M" + [0, 1, 2, 3, 4, 5].map((i) => `${r * Math.cos((Math.PI / 3) * i)} ${r * Math.sin((Math.PI / 3) * i)}`).join("L") + "Z";
function pirateFigure(h, cls, chain = true) {
  const g = el("g", { class: cls, transform: `translate(${h.x} ${h.y}) scale(${board.size})` });
  g.innerHTML = (chain ? `<path class="h-pirate-chain" d="${hexPath(0.97)}"/>` : "") + PIRATE_ICON;
  return g;
}
// Namen van wie er aan het vak van de zeerover woont (bord stuurt de hoekpunten mee)
function victimNames() {
  const seats = [...new Set((rover.victims ?? []).map((id) => builds.find((b) => b.id === id)?.seat).filter(Boolean))];
  return seats.map((s) => board?.players.find((p) => p.seat === s)?.name ?? "?");
}

// ---------- Kraken: wie dubbel gooit verzet hem, en wijst bij meer boten daar een boot aan ----------
const KRAKEN_ICON = `<g fill="none" stroke-linecap="round">${[["#062b45", 0.13], ["#5fd8e8", 0.075]].map(([c, w]) => `<path d="M-.1 .1C-.16 .4 -.42 .22 -.5 .48M-.04 .14C-.06 .46 -.2 .42 -.18 .62M.04 .14C.06 .46 .2 .42 .18 .62M.1 .1C.16 .4 .42 .22 .5 .48" stroke="${c}" stroke-width="${w}"/>`).join("")}</g>
  <ellipse cy="-.16" rx=".29" ry=".34" fill="#5fd8e8" stroke="#062b45" stroke-width=".035"/><circle cx="-.11" cy="-.06" r=".06" fill="#04202f"/><circle cx=".11" cy="-.06" r=".06" fill="#04202f"/><circle cx="-.095" cy="-.08" r=".02" fill="#fff"/><circle cx=".125" cy="-.08" r=".02" fill="#fff"/>`;
function krakenFigure(h, cls) {
  const g = el("g", { class: cls, transform: `translate(${h.x} ${h.y}) scale(${board.size})` });
  g.innerHTML = KRAKEN_ICON;
  return g;
}
const boatMid = (id) => { const e = eById.get(id), a = vById.get(e?.a), b = vById.get(e?.b); return a && b ? { id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null; };

function drawKraken(layer) {
  if (!kraken) return;
  const s = board.size, vak = started && kraken.step === "vak";
  if (vak) for (const k of kraken.keys) {
    const h = seaHexOf(k);
    if (h) layer.append(el("polygon", { class: `h-pirate-target${kraken.prey.includes(k) ? " h-kraken-prey" : ""}${k === krakenChoice ? " picked" : ""}`, points: hexPoints(h.x, h.y, s * 0.9) }));
  }
  const cur = seaHexOf(kraken.hex), to = vak && seaHexOf(krakenChoice);
  if (cur) layer.append(krakenFigure(cur, `h-pirate${to ? " leaving" : ""}`));
  if (to) layer.append(krakenFigure(to, "h-pirate ghost"));
  // Boten waaruit gekozen wordt: gouden ringen boven de stukken
  if (started && kraken.step === "boot") $("h-victims").append(...kraken.options.map(boatMid).filter(Boolean)
    .map((b) => el("circle", { class: `h-victim${b.id === krakenChoice ? " picked" : ""}`, cx: b.x, cy: b.y, r: 0.34 * s })));
}

function krakenPanel() {
  const boot = kraken.step === "boot", b = boot && builds.find((x) => x.id === krakenChoice);
  $("rover-art").innerHTML = KRAKEN_ICON;
  $("rover-title").textContent = boot ? "Kraken: welke boot?" : "Dubbel! Kraken verzetten";
  $("rover-pick").textContent = boot
    ? (b ? `De boot van ${board.players.find((p) => p.seat === b.seat)?.name ?? "?"}` : "Tik een van de gouden boten aan")
    : krakenChoice ? (kraken.prey.includes(krakenChoice) ? "Hier kan hij een boot pakken" : "Hier ligt geen boot voor hem") : "Tik een zeevak aan (goud = boot binnen bereik)";
  $("btn-rover-ok").disabled = !krakenChoice || roverSent;
  $("btn-rover-ok").textContent = roverSent ? "De Kraken komt…" : "Bevestigen";
}

function krakenTap(p) {
  if (roverSent) return;
  const boot = kraken.step === "boot";
  const list = boot ? kraken.options.map(boatMid).filter(Boolean) : kraken.keys.map((k) => { const h = seaHexOf(k); return h && { id: k, x: h.x, y: h.y }; }).filter(Boolean);
  let best = null, bd = (boot ? SNAP * 1.6 : 1) * board.size;
  for (const o of list) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; best = o; } }
  if (!best) { flash(boot ? "Tik een van de gouden boten aan" : "Tik op een ander zeevak"); return; }
  krakenChoice = best.id;
  navigator.vibrate?.(20);
  renderRover();
}

function renderRover() {
  window.HostGhost?.refresh();
  const layer = $("h-rover");
  if (!layer || !board) return;
  layer.replaceChildren();
  const s = board.size;
  const choosing = started && rover.choosing;
  const pirateChoosing = started && rover.pirateChoosing;
  if (choosing) {
    for (const t of board.tiles) {
      if (!canRoverGo(t)) continue;
      layer.append(el("polygon", { class: `h-rover-target${t.id === roverPick ? " picked" : ""}`, points: hexPoints(t.x, t.y, s * 0.94) }));
    }
  }
  if (pirateChoosing) {
    for (const h of board.seaHexes ?? []) {
      if (h.k === rover.pirate || h.k === kraken?.hex) continue;
      layer.append(el("polygon", { class: `h-pirate-target${h.k === piratePick ? " picked" : ""}`, points: hexPoints(h.x, h.y, s * 0.9) }));
    }
  }
  const cur = tileOf(rover.tile);
  if (cur) {
    layer.append(el("polygon", { class: `h-rover-shade${roverPick ? " leaving" : ""}`, points: hexPoints(cur.x, cur.y, s) }));
    layer.append(roverFigure(cur, `h-rover-fig${roverPick ? " leaving" : ""}`));
  }
  const pcur = seaHexOf(rover.pirate);
  if (pcur) layer.append(pirateFigure(pcur, `h-pirate${piratePick ? " leaving" : ""}`));
  // Na het verzetten: gouden ringen om de dorpen en steden waar gestolen mag worden (boven de stukken)
  $("h-victims").replaceChildren(...(rover.victims ?? []).map((id) => vById.get(id)).filter(Boolean)
    .map((v) => el("circle", { class: "h-victim", cx: v.x, cy: v.y, r: 0.42 * s })));
  const pick = choosing && tileOf(roverPick);
  if (pick) layer.append(roverFigure(pick, "h-rover-fig ghost"));
  const ppick = pirateChoosing && seaHexOf(piratePick);
  if (ppick) layer.append(pirateFigure(ppick, "h-pirate ghost", false));

  drawKraken(layer);

  // Paneel in plaats van het gereedschap
  renderPanels();
  const asking = stealActive();
  $("steal-opts").hidden = !asking;
  $("btn-rover-ok").hidden = asking;
  if (krakenActive()) { krakenPanel(); renderTurn(); return; }
  if (asking) { stealPanel(); renderTurn(); return; }
  $("rover-art").innerHTML = ppick || (pirateChoosing && !choosing) ? PIRATE_ICON : ROVER_ICON;
  $("rover-title").textContent = pirateChoosing ? (choosing ? "Struikrover of zeerover" : "Zeerover verzetten") : "Struikrover verzetten";
  $("rover-pick").textContent = pick
    ? `Struikrover: ${TERRAIN_NAMES[pick.terrain] ?? pick.terrain}${pick.number ? ` (${pick.number})` : ""}`
    : ppick ? "Zeerover: dit zeevak"
    : pirateChoosing ? "Tik een tegel of een zeevak aan" : "Tik een tegel aan";
  $("btn-rover-ok").disabled = !(pick || ppick) || roverSent;
  $("btn-rover-ok").textContent = roverSent ? (ppick ? "Zeerover vaart…" : "Struikrover springt…") : "Bevestigen";
  renderTurn();
}

// Net verzet: van wie is er gestolen? Eén knop per speler die daar woont, en Niemand (geen kaarten, of niet gestolen)
function stealPanel() {
  $("rover-art").innerHTML = ROVER_ICON;
  $("rover-title").textContent = "Van wie gestolen?";
  $("rover-pick").textContent = "Telt mee in de statistieken";
  $("steal-opts").replaceChildren(...[...steal, null].map((seat) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "steal-btn";
    b.textContent = seat ? board.players.find((p) => p.seat === seat)?.name ?? "?" : "Niemand";
    if (seat) { b.style.setProperty("--c", colorOf(seat)); b.style.setProperty("--t", outlineOf(colorOf(seat))); }
    b.addEventListener("click", () => {
      if (stealId) { stealOut.set(stealId, seat); saveSteals(); sendSteals(); }
      else if (!send({ type: "steal", seat })) return; // bord met een oudere versie
      navigator.vibrate?.(20);
      steal = null;
      renderRover();
      renderTools();
    });
    return b;
  }));
  fitNames();
}

// Tik: dichtstbijzijnde landtegel (struikrover) of, als de zeerover ook mag, zeevak
function roverTap(p) {
  if (roverSent) return;
  let best = null, bd = board.size, sea = false;
  for (const t of board.tiles) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < bd) { bd = d; best = t; }
  }
  if (rover.pirateChoosing) {
    for (const h of board.seaHexes ?? []) {
      const d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < bd) { bd = d; best = h; sea = true; }
    }
  }
  if (!best) { flash(rover.pirateChoosing ? "Tik op een tegel of een zeevak" : "Tik op een tegel"); return; }
  if (sea) {
    if (best.k === rover.pirate || best.k === kraken?.hex) { flash("De zeerover moet naar een ander zeevak"); return; }
    piratePick = best.k;
    roverPick = null;
  } else {
    if (!rover.choosing) { flash("Alleen een zeevak voor de zeerover"); return; }
    if (best.id === rover.tile) { flash("De struikrover moet naar een andere tegel"); return; }
    if (!best.land) { flash(rover.pirateChoosing ? "Op een landtegel (struikrover) of een zeevak (zeerover)" : "Alleen op een landtegel"); return; }
    roverPick = best.id;
    piratePick = null;
  }
  navigator.vibrate?.(20);
  renderRover();
}

$("btn-rover-ok").addEventListener("click", () => {
  if (roverSent) return;
  if (krakenActive()) {
    if (krakenChoice && send(kraken.step === "boot" ? { type: "kraken", boat: krakenChoice } : { type: "kraken", hex: krakenChoice })) { roverSent = true; renderRover(); }
    return;
  }
  if (piratePick) { if (send({ type: "pirate", hex: piratePick })) { roverSent = true; renderRover(); } return; }
  if (!roverPick) return;
  if (send({ type: "rover", id: roverPick })) { roverSent = true; renderRover(); }
});

function applyRotation() {
  $("hrot").setAttribute("transform", rotated ? "rotate(180)" : "");
}

function colorOf(seat) { return board?.players.find((p) => p.seat === seat)?.color ?? "#888"; }

// Stukken op het bord: iedereen een donkere rand, alleen de speler aan de beurt daaromheen een brede witte
// (de rand zegt dus wie er is, niet welke kleur). width = lijndikte in de maat van het stuk zelf.
const PIECE_EDGE = "#14110f";
const atTurn = (seat) => Boolean(current) && seat === current.seat;
const turnHalo = (d, width) => el("path", { class: "h-halo", d, fill: "#fff", "stroke-width": width });

// Leesbare tekstkleur op een spelerskleur: donker op licht, wit op donker
function outlineOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#1a1a1a" : "#ffffff";
}

// De stand zoals js/rules.js hem nodig heeft (uitleg van de velden staat daar), uit de berichten van het bord
function rulesView() {
  const pieces = new Map(builds.map((b) => [b.id, b])), byKnight = new Map(knights.map((k) => [k.id, k]));
  return {
    bb: expansion === "bb", phase, turn: turnNo,
    setup: phase === "setup" ? { dorp: setup?.needDorp ?? setup?.need ?? 0, stad: setup?.needStad ?? 0, ways: setup?.need ?? 0 } : null,
    edges: board.edges, edge: (id) => eById.get(id),
    seaEdge: (e) => Boolean(e.sea || e.coast), landEdge: (e) => !e.sea,
    // De twee tegels van een rand zijn de tegels die zijn beide hoekpunten delen
    wetEdge: (e) => flood?.step === "nat" && (vById.get(e.a)?.t ?? []).filter((id) => flood.tiles.includes(id) && vById.get(e.b)?.t?.includes(id)).length === 2,
    land: (vid) => { const v = vById.get(vid); return Boolean(v) && !v.sea; },
    isleAt: (vid) => Boolean(vById.get(vid)?.t?.some((id) => board.isle?.includes(id))),
    volcanoAt: (vid) => Boolean(vById.get(vid)?.t?.some((id) => tileOf(id)?.terrain === "vulkaan")),
    rouletteAt: (vid) => Boolean(vById.get(vid)?.t?.some((id) => tileOf(id)?.terrain === "roulette")),
    pirateAt: pirateNear,
    roverAt: (vid) => rover.tile != null && Boolean(vById.get(vid)?.t?.includes(rover.tile)),
    build: (id) => pieces.get(id), builds: () => builds,
    knight: (id) => byKnight.get(id), knights: () => knights, pending: knightPending,
    roverBusy: Boolean(rover.choosing || rover.pirateChoosing), shipMoved,
    metro: (id) => metros.includes(id), politics: (seat) => improvements[seat]?.[1] ?? 0,
    name: (seat) => board.players.find((p) => p.seat === seat)?.name ?? "?",
    tiles: () => board.tiles, broken: fort?.broken ?? null,
  };
}

// ---------- Stukken tekenen (ook voor het spookstuk, js/host-ghost.js) ----------
// c = kleur, on = brede witte rand (speler aan de beurt)
function roadFigure(a, z, c, on) {
  const g = el("g");
  // Iets korter dan de rand, zodat dorpen op de hoekpunten vrij blijven
  const x1 = a.x + (z.x - a.x) * 0.18, y1 = a.y + (z.y - a.y) * 0.18;
  const x2 = a.x + (z.x - a.x) * 0.82, y2 = a.y + (z.y - a.y) * 0.82;
  if (on) g.append(el("line", { class: "h-halo", x1, y1, x2, y2, "stroke-width": 0.34 }));
  g.append(el("line", { class: "h-road-edge", x1, y1, x2, y2, stroke: PIECE_EDGE }));
  g.append(el("line", { class: "h-road", x1, y1, x2, y2, stroke: c }));
  return g;
}
function boatFigure(a, z, c, on) {
  const ang = (Math.atan2(z.y - a.y, z.x - a.x) * 180) / Math.PI;
  const g = el("g", { transform: `translate(${(a.x + z.x) / 2} ${(a.y + z.y) / 2}) rotate(${ang})` });
  const hull = "M0.32 0 C0.22 -0.11 -0.12 -0.12 -0.3 -0.09 L-0.32 0.09 C-0.12 0.12 0.22 0.11 0.32 0 Z";
  const sail = "M0.03 -0.19 Q0.14 0 0.03 0.19 L-0.03 0.19 Q0.07 0 -0.03 -0.19 Z";
  if (on) g.append(turnHalo(hull, 0.15), turnHalo(sail, 0.13));
  g.append(el("path", { class: "h-boat", d: hull, fill: c, stroke: PIECE_EDGE }));
  g.append(el("path", { class: "h-boat-sail", d: sail }));
  return g;
}
function townFigure(v, kind, c, on) {
  const stad = kind === "stad";
  const g = el("g", { transform: `translate(${v.x} ${v.y}) rotate(${rotated ? 180 : 0}) scale(${stad ? 0.38 : 0.29})` });
  const d = stad
    ? "M-0.9,0.7 V-0.1 L-0.45,-0.55 L0,-0.1 V-0.25 H0.9 V0.7 Z"
    : "M-0.7,0.65 V-0.05 L0,-0.7 L0.7,-0.05 V0.65 Z";
  if (on) g.append(turnHalo(d, stad ? 0.42 : 0.55));
  g.append(el("path", { class: "h-town", d, fill: c, stroke: PIECE_EDGE }));
  return g;
}

function renderBuilds() {
  if (!board) return;
  const roads = $("h-roads"), towns = $("h-towns"), seaLayer = $("h-sea");
  roads.replaceChildren();
  towns.replaceChildren();
  // Randen waar een boot kan komen (alleen zichtbaar met Boot of Verzetten gekozen, zie host.css)
  seaLayer.replaceChildren();
  for (const e of board.edges) {
    if (!e.sea && !e.coast) continue;
    const a = vById.get(e.a), z = vById.get(e.b);
    seaLayer.append(el("line", { class: "h-sea-edge", x1: a.x, y1: a.y, x2: z.x, y2: z.y }));
  }
  // Nog niet gevonden: dichte kist onder water (getint, doorschijnend) met een fonkelend sterretje
  for (const t of hiddenTreasures) {
    const g = el("g", { class: "h-treasure-sunk", transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0}) scale(1.35)` });
    g.append(el("circle", { class: "h-sunk-water", r: 0.26 }));
    const chest = el("g", { class: "h-sunk-chest" });
    chest.append(el("rect", { x: -0.17, y: -0.04, width: 0.34, height: 0.18, rx: 0.025, fill: "#7a4a22", stroke: "#3a210d", "stroke-width": 0.02 }));
    chest.append(el("path", { d: "M-0.18 -0.04 V-0.08 Q0 -0.17 0.18 -0.08 V-0.04 Z", fill: "#8a5428", stroke: "#3a210d", "stroke-width": 0.02 }));
    chest.append(el("rect", { x: -0.035, y: -0.05, width: 0.07, height: 0.08, rx: 0.012, fill: "#f0c95a" }));
    g.append(chest);
    g.append(el("path", { class: "h-sunk-spark", d: "M0.13 -0.24 Q0.136 -0.186 0.19 -0.18 Q0.136 -0.174 0.13 -0.12 Q0.124 -0.174 0.07 -0.18 Q0.124 -0.186 0.13 -0.24 Z" }));
    roads.append(g);
  }
  // Gevonden schatten: open kistje op de kruising
  for (const t of treasures) {
    const g = el("g", { class: "h-treasure", transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0})` });
    g.append(el("rect", { x: -0.15, y: -0.02, width: 0.3, height: 0.16, rx: 0.02, fill: "#7a4a22", stroke: "#3a210d", "stroke-width": 0.02 }));
    g.append(el("ellipse", { cx: 0, cy: -0.02, rx: 0.14, ry: 0.035, fill: "#ffd95a" }));
    g.append(el("path", { d: "M-0.15 -0.02 V-0.1 Q0 -0.16 0.15 -0.1 V-0.02", fill: "#8a5428", stroke: "#3a210d", "stroke-width": 0.02, transform: "translate(0 -0.02) scale(1 -0.6) translate(0 0.02)" }));
    roads.append(g);
  }
  const view = rulesView();
  for (const b of builds) {
    const c = colorOf(b.seat), on = atTurn(b.seat);
    if (b.kind === "boot") {
      const e = eById.get(b.id);
      if (!e) continue;
      const a = vById.get(e.a), z = vById.get(e.b);
      const g = boatFigure(a, z, c, on);
      if (tool === "verzet" && !Rules.lift(view, b.id, buildSeat)) {
        g.prepend(el("ellipse", { class: `h-movable${b.id === movePick ? " picked" : ""}`, rx: 0.38, ry: 0.18 }));
      }
      roads.append(g);
    } else if (b.kind === "straat") {
      const e = eById.get(b.id);
      if (!e) continue;
      const a = vById.get(e.a), z = vById.get(e.b);
      roads.append(roadFigure(a, z, c, on));
    } else {
      const v = vById.get(b.id);
      if (!v) continue;
      // Stad gekozen: de eigen dorpen van de speler aan de beurt lichten op (daar kan een stad komen)
      if (tool === "stad" && !setupCity() && b.kind === "dorp" && b.seat === buildSeat) {
        towns.append(el("circle", { class: "h-target", cx: v.x, cy: v.y, r: 0.3 * board.size }));
      }
      // Muur gekozen: eigen steden zonder muur (of met een muur van deze beurt: nog eens = weg)
      if (tool === "muur" && b.kind === "stad" && b.seat === buildSeat && (b.wall == null || b.wall === turnNo)) {
        towns.append(el("circle", { class: "h-target", cx: v.x, cy: v.y, r: 0.5 * board.size }));
      }
      const metroT = b.kind === "stad" ? metros.indexOf(b.id) : -1;
      const extra = el("g", { transform: `translate(${v.x} ${v.y}) scale(${board.size})` });
      const walled = b.kind === "stad" && b.wall != null;
      if (on && (walled || metroT >= 0)) extra.append(el("circle", { class: "h-halo", r: 0.52, fill: "none", "stroke-width": 0.09 }));
      if (walled) extra.innerHTML += hostWall();
      if (metroT >= 0) extra.innerHTML += hostCrown(metroT);
      if (extra.childNodes.length) towns.append(extra);
      towns.append(townFigure(v, b.kind, c, on));
      if (metroT >= 0) { const j = el("g", { transform: `translate(${v.x} ${v.y}) scale(${board.size})` }); j.innerHTML = hostJewels(metroT); towns.append(j); }
    }
  }
  renderKnights();
}

// Stadsmuur plat (variant A "Kantelen"): grijze ring met kantelen. Metropool plat (variant C "Kroon"):
// gouden kroon om de stad met edelstenen in de kleur van de verbetering (stenen bovenop, hostJewels).
function hostWall() {
  return `<circle r="0.42" fill="none" stroke="#14110f" stroke-width="0.12"/><circle r="0.42" fill="none" stroke="#9a948a" stroke-width="0.08"/>` +
    `<circle r="0.48" fill="none" stroke="#9a948a" stroke-width="0.04" stroke-dasharray="0.045 0.066"/>`;
}
const crownPol = (r, a) => [+(r * Math.cos((a * Math.PI) / 180)).toFixed(3), +(r * Math.sin((a * Math.PI) / 180)).toFixed(3)];
function hostCrown() {
  let p = "";
  for (let i = 0; i < 6; i++) {
    const a = i * 60 + 30;
    p += `<polygon points="${crownPol(0.35, a - 15)} ${crownPol(0.5, a)} ${crownPol(0.35, a + 15)}" fill="#f2c14e" stroke="#14110f" stroke-width="0.018" stroke-linejoin="round"/>`;
  }
  return p + `<circle r="0.35" fill="none" stroke="#14110f" stroke-width="0.08"/><circle r="0.35" fill="none" stroke="#f2c14e" stroke-width="0.048"/>`;
}
function hostJewels(t) {
  let j = "";
  for (let i = 0; i < 6; i++) { const [x, y] = crownPol(0.35, i * 60 + 30); j += `<circle cx="${x}" cy="${y}" r="0.04" fill="${TRACK_COLORS[t]}" stroke="#fff" stroke-width="0.012"/>`; }
  return j;
}

// ---------- Ridders (Burchten en Barbaren) ----------
// Zelfde regels als het bord (main.js, sectie "Ridders"); het bord beslist, de host markeert alleen wat kan.
const KNIGHT_SHIELD = "M-.17 -.19H.17V0C.17 .11 .08 .18 0 .22C-.08 .18 -.17 .11 -.17 0Z";
const KNIGHT_STARS = [[[0, -0.01]], [[-0.075, -0.03], [0.075, -0.03]], [[-0.08, -0.07], [0.08, -0.07], [0, 0.07]]];
function starPath(x, y, r) {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r, an = -Math.PI / 2 + (i * Math.PI) / 5;
    d += (i ? "L" : "M") + (x + rr * Math.cos(an)).toFixed(3) + " " + (y + rr * Math.sin(an)).toFixed(3);
  }
  return d + "Z";
}
const knightAt = (id) => knights.find((k) => k.id === id);
const canInzet = (k) => k.seat === buildSeat && k.a && k.act !== turnNo;
const vertexFree = (id) => !builds.some((b) => b.id === id) && !knightAt(id);

// Wat de gekozen ridder kan: lege plekken, zwakkere ridders van anderen, struikrover of zeerover verjagen
// Zeerover: de ridder staat op een hoek van zijn zeevak (hoekpunt op afstand ±size van het midden van het vak)
function pirateNear(pick) {
  const h = seaHexOf(rover.pirate), v = vById.get(pick);
  return Boolean(h && v && Math.abs(Math.hypot(v.x - h.x, v.y - h.y) - board.size) < 0.15 * board.size);
}
function knightTargets(pick) {
  const k = knightAt(pick);
  if (!k) return { go: [], push: [], rover: false, pirate: false };
  const view = rulesView();
  const may = (action, extra) => !Rules.knight(view, { action, id: pick, seat: k.seat, ...extra });
  const spots = [...Rules.reach(view, pick, k.seat)].filter((to) => may("move", { to }));
  return {
    go: spots.filter((id) => !knightAt(id)),
    push: spots.filter(knightAt),
    rover: may("chase"),
    pirate: may("chase", { target: "pirate" }),
  };
}

// Schild in de spelerskleur met 1-3 sterren (gouden sterren met zwarte rand = actief)
function knightFigure(v, k, c, on) {
  const g = el("g", { class: `h-knight${k.a ? " on" : ""}`, transform: `translate(${v.x} ${v.y}) rotate(${rotated ? 180 : 0}) scale(1.15)` });
  if (on) g.append(turnHalo(KNIGHT_SHIELD, 0.17));
  g.append(el("path", { d: KNIGHT_SHIELD, fill: PIECE_EDGE, stroke: PIECE_EDGE, "stroke-width": 0.07, "stroke-linejoin": "round" }));
  g.append(el("path", { d: KNIGHT_SHIELD, fill: k.a ? c : "#2a2522", stroke: k.a ? PIECE_EDGE : c, "stroke-width": 0.03, "stroke-linejoin": "round" }));
  for (const [x, y] of KNIGHT_STARS[k.l - 1]) {
    g.append(el("path", { d: starPath(x, y, 0.068), fill: k.a ? "#f2c14e" : "#9b958a", stroke: "#111", "stroke-width": 0.014, "stroke-linejoin": "round" }));
  }
  return g;
}

function renderKnights() {
  window.HostGhost?.refresh(); // ook na renderBuilds, dat hierop eindigt
  const layer = $("h-knights");
  if (!layer || !board) return;
  layer.replaceChildren();
  const ring = (id, cls, r = 0.27) => { const v = vById.get(id); if (v) layer.append(el("circle", { class: cls, cx: v.x, cy: v.y, r: r * board.size })); };
  // Noormannen: de steden waaruit gekozen wordt (welke wordt een dorp) pulseren rood
  if (barbarians?.plunder) barbarians.plunder.options.forEach((id) => ring(id, "h-plunder", 0.36));
  // Metropool: de steden waaruit gekozen wordt pulseren goud
  else if (metroPending) metroPending.options.forEach((id) => ring(id, "h-metro", 0.5));
  // Markeringen: wat er met het gekozen gereedschap kan
  else if (knightPending) {
    for (const id of knightPending.options) if (vertexFree(id)) ring(id, "h-kn-go", 0.2);
  } else if (tool === "activeer") {
    knights.filter((k) => k.seat === buildSeat && !k.a).forEach((k) => ring(k.id, "h-target"));
  } else if (tool === "promoveer") {
    knights.filter((k) => k.seat === buildSeat && k.l < 3 && k.prom !== turnNo).forEach((k) => ring(k.id, "h-target"));
  } else if (tool === "inzet") {
    if (knightPick) {
      ring(knightPick, "h-target picked");
      const t = knightTargets(knightPick);
      t.go.forEach((id) => ring(id, "h-kn-go", 0.2));
      t.push.forEach((id) => ring(id, "h-kn-push"));
      const rt = t.rover && tileOf(rover.tile);
      if (rt) layer.append(el("polygon", { class: "h-kn-rover", points: hexPoints(rt.x, rt.y, board.size * 0.9) }));
      const ph = t.pirate && seaHexOf(rover.pirate);
      if (ph) layer.append(el("polygon", { class: "h-kn-rover", points: hexPoints(ph.x, ph.y, board.size * 0.9) }));
    } else knights.filter(canInzet).forEach((k) => ring(k.id, "h-target"));
  }
  for (const k of knights) {
    const v = vById.get(k.id);
    if (!v) continue;
    layer.append(knightFigure(v, k, colorOf(k.seat), atTurn(k.seat)));
  }
}

// Dichtstbijzijnde ridder die aan `ok` voldoet
function nearestKnight(p, ok) {
  let best = null, bd = SNAP * 1.3 * board.size;
  for (const k of knights) {
    if (!ok(k)) continue;
    const v = vById.get(k.id);
    const d = v && Math.hypot(v.x - p.x, v.y - p.y);
    if (v && d < bd) { bd = d; best = k; }
  }
  return best;
}

// Tik met een ridder-gereedschap (of een weggeduwde ridder neerzetten). true = afgehandeld.
function knightTap(p) {
  if (knightPending) {
    let best = null, bd = SNAP * board.size;
    for (const id of knightPending.options) {
      const v = vById.get(id);
      const d = v && Math.hypot(v.x - p.x, v.y - p.y);
      if (v && vertexFree(id) && d < bd) { bd = d; best = id; }
    }
    if (!best) { flash("Tik op een plek die oplicht voor de weggeduwde ridder"); return true; }
    send({ type: "knight", action: "relocate", to: best });
    hint(best, "ridder");
    return true;
  }
  if (!KNIGHT_TOOLS.has(tool)) return false;
  if (!buildSeat) { flash("Nog niemand aan de beurt"); return true; }
  if (tool === "ridder") {
    const spot = nearestVertex(p);
    if (!spot) { flash("Tik op een hoekpunt"); return true; }
    const k = knightAt(spot.id);
    // Nog eens op een eigen ridder van deze beurt = weghalen (per ongeluk getikt)
    if (k && k.seat === buildSeat && k.turn === turnNo && k.l === 1 && !k.a) send({ type: "knight", action: "remove", id: spot.id });
    else send({ type: "knight", action: "build", id: spot.id });
    hint(spot.id, "ridder");
    return true;
  }
  if (tool === "activeer" || tool === "promoveer") {
    const own = knights.filter((k) => k.seat === buildSeat);
    const k = nearestKnight(p, (x) => x.seat === buildSeat);
    if (!k) { flash(own.length ? "Tik op een eigen ridder" : "Nog geen ridders"); return true; }
    send({ type: "knight", action: tool === "activeer" ? "activate" : "promote", id: k.id });
    hint(k.id, "ridder");
    return true;
  }
  // Inzetten: eerst een actieve ridder kiezen (die lichten op), dan waarheen of de struikrover
  if (!knightPick) {
    const k = nearestKnight(p, canInzet);
    if (!k) { flash(knights.some(canInzet) ? "Tik op een ridder die oplicht" : "Geen actieve ridder die iets kan doen"); return true; }
    knightPick = k.id;
    navigator.vibrate?.(20);
    renderKnights();
    renderTurn();
    return true;
  }
  const t = knightTargets(knightPick);
  const rt = t.rover && tileOf(rover.tile);
  const ph = t.pirate && seaHexOf(rover.pirate);
  if (rt && Math.hypot(rt.x - p.x, rt.y - p.y) < 0.55 * board.size) {
    send({ type: "knight", action: "chase", id: knightPick });
  } else if (ph && Math.hypot(ph.x - p.x, ph.y - p.y) < 0.55 * board.size) {
    send({ type: "knight", action: "chase", target: "pirate", id: knightPick });
  } else {
    const spot = nearestVertex(p);
    if (!spot) { flash("Tik op een hoekpunt"); return true; }
    if (spot.id === knightPick) { knightPick = null; renderKnights(); renderTurn(); return true; } // nog eens = loslaten
    send({ type: "knight", action: "move", id: knightPick, to: spot.id });
    hint(spot.id, "ridder");
  }
  knightPick = null;
  renderKnights();
  renderTurn();
  return true;
}

function renderTurn() {
  const bar = $("turn-bar");
  if (current) {
    bar.style.setProperty("--c", current.color);
    let text = current.name, rest = "is aan de beurt", sub = ""; // rest valt weg als hij er niet bij past (css/host-phone.css)
    if (phase === "startroll" || phase === "busy") { rest = "gooit"; sub = "Wie begint? Hoogste worp"; }
    else if (setup) {
      const n = setup.need, nd = setup.needDorp ?? n, ns = setup.needStad ?? 0, st = setup.stad ?? 0;
      text = `Opbouw: ${current.name}`; rest = "";
      sub = setup.dorp >= nd && st >= ns && setup.straat >= n
        ? "Klaar: speler eindigt de beurt"
        : [nd && `Dorp ${Math.min(setup.dorp, nd)}/${nd}`, ns && `stad ${Math.min(st, ns)}/${ns}`, `straat/boot ${Math.min(setup.straat, n)}/${n}`].filter(Boolean).join(" · ").replace(/^./, (c) => c.toUpperCase());
    } else if (winner) {
      text = winner.coop ? coopEnd(winner) : winner.step === "anim" ? "Het laatste punt!" : `${winner.name} wint!`; rest = "";
    } else if (draak?.busy) {
      sub = "De draak spuwt vuur! Even wachten…";
    } else if (flood?.busy) {
      sub = "De tsunami komt! Even wachten met dobbelen…";
    } else if (storm?.busy) {
      sub = "De tornado komt! Even wachten met dobbelen…";
    } else if (trader?.busy) {
      sub = "Het schip ruilt: kaart erin, kaart eruit…";
    } else if (feast) {
      sub = "Dorpsfeest! Wie pech had krijgt een kaart naar keuze…";
    } else if (volcano?.busy) {
      sub = volcano.big ? "SUPERUITBARSTING! Drie enorme blokken vliegen over het eiland…" : volcano.n ? `De vulkaan barst uit: de rots valt op hoek ${volcano.n}` : "De vulkaan barst uit! De lavasteen rolt…";
    } else if (giants?.busy) {
      sub = "De reus is wakker! Hij husselt de cijfers…";
    } else if (fort?.busy) {
      sub = fort.busy === "herstel" ? "De kapotte tegel geeft niets en wordt weer heel" : fort.busy === "vuur" ? "Het kanon van de Piratenburcht vuurt!" : "Het kanon van de Piratenburcht staat zo paraat";
    } else if (wander) {
      sub = "Het Dwaalbos gaat op pad…";
    } else if (roulette) {
      sub = "De roulettetegel draait…";
    } else if (honey?.busy) {
      sub = "De Honingboom knapt! De potten vliegen naar de spelers…";
    } else if (krakenActive()) {
      sub = roverSent ? "De Kraken komt…" : kraken.step === "boot" ? "Kraken: tik de boot aan die hij aanvalt" : "Dubbel! Tik een zeevak voor de Kraken aan";
    } else if (kraken?.busy) {
      sub = "De Kraken komt boven…";
    } else if (barbarians?.plunder) {
      sub = `Noormannen! ${board?.players.find((p) => p.seat === barbarians.plunder.seat)?.name ?? "?"}: tik de stad die een dorp wordt`;
    } else if (barbarians?.attacking) {
      sub = "De Noormannen vallen aan!";
    } else if (metroPending) {
      sub = `Metropool ${TRACK_LABELS[metroPending.t]}: tik de stad van ${board?.players.find((p) => p.seat === metroPending.seat)?.name ?? "?"} aan`;
    } else if (treasureRoads > 0) {
      sub = `Schat! Bouw nog ${treasureRoads === 1 ? "1 straat" : `${treasureRoads} straten`}`;
    } else if (roverActive()) {
      sub = roverSent ? (piratePick ? "De zeerover vaart…" : "De struikrover springt…")
        : rover.pirateChoosing ? "7! Tegel = struikrover, zeevak = zeerover" : "7! Tik de tegel voor de struikrover aan";
    } else if (rover.victims?.length) {
      sub = `Zeerover: stelen van ${victimNames().join(" of ")}`;
    } else if (knightPending) {
      sub = `Ridder van ${board?.players.find((p) => p.seat === knightPending.seat)?.name ?? "?"} weggeduwd: tik een nieuwe plek aan`;
    } else if (tool === "inzet" && knightPick) {
      sub = "Ridder: tik waarheen (of de struikrover/zeerover)";
    } else if (rover.asleep && phase === "rolled") {
      sub = `7! Rovers slapen tot de eerste aanval (${barbarians?.pos ?? 0} / 7)`;
    } else if (progress?.alchemist && phase === "roll") {
      sub = `Goudmaker: rood ${progress.alchemist.red} · geel ${progress.alchemist.yellow}`;
    } else if (progress?.draw) {
      const d = progress.draw, names = d.seats.map((s) => board?.players.find((p) => p.seat === s)?.name ?? "?");
      const track = { geel: "Handel", blauw: "Politiek", groen: "Wetenschap" }[d.color];
      sub = `${track} (rood ${d.red}): ${names.length ? `${names.join(", ").replace(/, ([^,]*)$/, " en $1")} ${names.length > 1 ? "pakken" : "pakt"} een kaart` : "niemand pakt een kaart"}`;
    } else if (draak) {
      sub = `Draak: nog ${draak.life === 1 ? "1 leven" : `${draak.life} levens`} · over ${draak.track - draak.pos} stappen brandt Gennep`;
    } else if (trader?.now) {
      sub = "Koopmansschip: ruil 1 tegen 1 met de scheepsknop";
    } else if (trader?.step === "voor") {
      sub = "Bij de gouden ring legt volgende beurt het koopmansschip aan";
    } else if (barbarians && phase !== "setup") {
      sub = barbarians.attacking || barbarians.pos >= 7 ? "De Noormannen vallen aan!" : `Noormannen ${barbarians.pos} / 7`;
    }
    $("turn-text").replaceChildren(...[text, rest].filter(Boolean).map((t) => { const s = document.createElement("span"); s.textContent = t; return s; }));
    $("turn-sub").textContent = sub;
    $("turn-sub").hidden = !sub;
    // Computer: alleen aanwijzingen boven het bord, niet de stand van het Noormannenspoor
    $("turn-sub").classList.toggle("quiet", /^Noormannen \d/.test(sub));
  } else {
    $("turn-sub").hidden = true;
    bar.style.setProperty("--c", "#2b302e");
    $("turn-text").textContent = started ? "" : "Het spel begint zo";
  }
  fitSub();
}

// Aanwijzing langer dan twee regels (smalle telefoon, lange namen): de naam erboven maakt plaats voor een derde regel
// (wie aan de beurt is staat ook bij de spelers), en is het dan nog te veel, dan krimpt de letter
function fitSub() {
  const n = $("turn-sub"), bar = $("turn-bar"), over = () => n.scrollHeight > n.clientHeight + 6; // 6: minder dan een halve regel
  bar.classList.remove("long");
  n.style.fontSize = "";
  if (WIDE.matches || n.hidden || !over()) return;
  bar.classList.add("long");
  let size = parseFloat(getComputedStyle(n).fontSize);
  while (over() && size > 10) n.style.fontSize = `${(size -= 0.5)}px`;
}

function renderPlayers() {
  const box = $("players");
  // Gouden schuif: blijft staan zodat hij naar de nieuwe speler glijdt (css/host.css)
  let slide = box.querySelector(".players-slide");
  if (!slide) { slide = document.createElement("div"); slide.className = "players-slide"; }
  const list = board?.players ?? [];
  const i = list.findIndex((p) => p.seat === current?.seat);
  box.replaceChildren(slide);
  box.style.setProperty("--n", Math.max(1, list.length));
  if (i >= 0) {
    box.style.setProperty("--i", i);
    box.style.setProperty("--c2", i % 2);
    box.style.setProperty("--r2", Math.floor(i / 2));
    box.style.setProperty("--cur", list[i].color);
  }
  slide.hidden = i < 0;
  for (const p of list) {
    // Geen knop: er wordt altijd gebouwd voor de speler aan de beurt (daar ligt de gouden schuif)
    const b = document.createElement("div");
    b.className = `player${p.seat === current?.seat ? " at-turn" : ""}`;
    b.style.setProperty("--c", p.color);
    b.style.setProperty("--t", outlineOf(p.color));
    b.style.setProperty("--ct", outlineOf(p.color)); // cijfer in de zeshoek (computer)
    // Computer: vakken zoals de spelers aan tafel zitten (mee met een gedraaid bord)
    if (WIDE.matches) b.style.order = ["tl", "tr", "bl", "br"].indexOf(p.seat) * (rotated ? -1 : 1);
    b.innerHTML = `<span class="pname"></span><span class="ppoints">${draak ? (draak.camps.includes(p.seat) ? "✓" : "–") : points[p.seat] ?? 0}</span>`; // samenwerken: ✓ = kamp op het vuureiland
    b.querySelector(".pname").textContent = p.name;
    if (boot?.seat === p.seat) b.insertAdjacentHTML("beforeend", `<svg class="pboot" viewBox="0 0 60 60" role="img" aria-label="Heeft de laars">${BOOT_ART}</svg>`);
    box.append(b);
  }
  fitNames();
}

// Een lange naam (of kaartnaam in de knop) krimpt tot hij in zijn vak past. Precies gemeten: scrollWidth is afgerond,
// en dan staat er soms toch "…"
function tooWide(n) {
  const r = document.createRange(), s = getComputedStyle(n);
  r.selectNodeContents(n);
  return r.getBoundingClientRect().width > n.getBoundingClientRect().width - [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth].reduce((a, v) => a + parseFloat(v), 0) + 0.05;
}
function fitNames() { fitText(document.querySelectorAll("#players .pname, .steal-btn, .dev-play")); }
function fitText(nodes) {
  for (const n of nodes) {
    n.style.fontSize = "";
    if (!n.getClientRects().length) continue; // niet in beeld: daar valt niets te meten
    let size = parseFloat(getComputedStyle(n).fontSize);
    while (tooWide(n) && size > 8) n.style.fontSize = `${(size -= 0.5)}px`;
  }
}
for (const f of [fitNames, fitSub]) {
  window.addEventListener("resize", f);
  document.fonts?.addEventListener("loadingdone", f);
}
// Venster smaller of breder gemaakt: wisselen tussen telefoon- en computermenu
WIDE.addEventListener("change", () => { devOpen = false; devPick = null; closeProg(); renderPlayers(); renderDev(); renderProg(); });

// ---------- De laars ----------
// Knop in de beurtbalk, alleen op kaarten met vis. Nog in de stapel: wie heeft hem getrokken? Anders: doorgeven.
// Het bord controleert de regel (handleBoot in main.js); hier staat alvast uit wie hem niet mag krijgen.
const BOOT_ART = $("btn-boot").querySelector("svg").innerHTML;
function renderBoot() {
  const on = Boolean(boot && started && (phase === "roll" || phase === "rolled") && !winner);
  $("btn-boot").hidden = !on;
  $("btn-boot").classList.toggle("on", Boolean(boot?.seat));
  if (!on) $("boot").hidden = true;
  const list = board?.players ?? [], owner = list.find((p) => p.seat === boot?.seat), mine = owner && owner.seat === current?.seat;
  const may = (p) => !owner || (mine && (points[p.seat] ?? 0) >= (points[owner.seat] ?? 0));
  const others = list.filter((p) => p !== owner);
  $("boot-text").textContent = !owner ? "Wie heeft de laars uit de visstapel getrokken? Die speler moet 1 punt meer halen om te winnen."
    : !mine ? `${owner.name} heeft de laars en moet 1 punt meer halen om te winnen. Doorgeven mag alleen in de eigen beurt.`
    : others.some(may) ? `${owner.name} mag de laars doorgeven aan iemand met evenveel of meer punten.`
    : `${owner.name} heeft de laars. Niemand heeft evenveel of meer punten, dus doorgeven kan nu niet.`;
  $("boot-opts").replaceChildren(...others.map((p) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "steal-btn";
    b.style.setProperty("--c", p.color);
    b.style.setProperty("--t", outlineOf(p.color));
    b.textContent = owner ? `${p.name} (${points[p.seat] ?? 0})` : p.name;
    b.disabled = !may(p);
    b.onclick = () => { if (send({ type: "boot", to: p.seat })) $("boot").hidden = true; };
    return b;
  }));
  $("btn-boot-back").hidden = !owner;
  fitNames();
}
$("btn-boot").addEventListener("click", () => { renderBoot(); $("boot").hidden = false; fitNames(); });
$("btn-boot-close").addEventListener("click", () => { $("boot").hidden = true; });
$("btn-boot-back").addEventListener("click", () => { if (send({ type: "boot", back: true })) $("boot").hidden = true; });
$("boot").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("boot").hidden = true; });

// ---------- Koopmansschip ----------
// Knop in de beurtbalk zolang de speler aan de beurt mag ruilen (bord: traderState in main.js). Het bord controleert alles.
const TRADE_KINDS = ["hout", "wol", "graan", "steen", "erts"];
const SHIP_ART = $("btn-trade").querySelector("svg").innerHTML;
let tradeGive = null, tradeGet = null;
function renderTrade() {
  const on = Boolean(trader?.now && !winner);
  $("btn-trade").hidden = !on;
  if (!on) { $("trade").hidden = true; tradeGive = tradeGet = null; }
  renderShip();
  if (!on) return;
  $("trade-text").textContent = `${current?.name ?? "?"} mag één keer 1 tegen 1 ruilen.`;
  for (const [id, chosen, other, pick] of [["trade-give", tradeGive, tradeGet, (k) => { tradeGive = k; }], ["trade-get", tradeGet, tradeGive, (k) => { tradeGet = k; }]]) {
    $(id).replaceChildren(...TRADE_KINDS.map((k) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `trade-card${k === chosen ? " on" : ""}`;
      b.disabled = k === other;
      b.setAttribute("aria-label", TERRAIN_NAMES[k]);
      b.setAttribute("aria-pressed", k === chosen);
      b.innerHTML = `<img src="assets/cards/${k}.webp" alt=""><span>${TERRAIN_NAMES[k]}</span>`;
      b.onclick = () => { pick(k === chosen ? null : k); renderTrade(); };
      return b;
    }));
  }
  $("btn-trade-ok").disabled = !(tradeGive && tradeGet);
}
// Het schip op het hostbord; gouden ring = daar komt het
function renderShip() {
  document.querySelector("#h-tokens .h-ship")?.remove();
  if (!board || !trader) return;
  const g = el("g", { class: `h-ship ${trader.step}`, transform: `translate(${trader.x} ${trader.y}) rotate(${rotated ? 180 : 0})` });
  g.append(el("circle", { r: 0.5 }));
  if (trader.step === "ligt") { const s = el("g", { transform: "scale(0.0135) translate(-30 -31)" }); s.innerHTML = SHIP_ART; g.append(s); }
  $("h-tokens").append(g);
}
const openTrade = () => { renderTrade(); $("trade").hidden = !trader?.now; };
$("btn-trade").addEventListener("click", openTrade);
$("btn-trade-close").addEventListener("click", () => { $("trade").hidden = true; });
$("trade").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("trade").hidden = true; });
$("btn-trade-ok").addEventListener("click", () => { if (tradeGive && tradeGet && send({ type: "ruil", give: tradeGive, get: tradeGet })) $("trade").hidden = true; });

// ---------- Aantikken ----------
function toLocal(e) {
  const m = $("hrot").getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

function nearestVertex(p) {
  let best = null, bd = SNAP * board.size;
  for (const v of board.vertices) {
    if (v.sea) continue; // dorpen en steden alleen op het land
    const d = Math.hypot(v.x - p.x, v.y - p.y);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}

// kind "straat": randen met land (ook de kust); "boot": randen aan of in zee
function nearestEdge(p, kind = "straat") {
  let best = null, bd = SNAP * board.size;
  for (const e of board.edges) {
    if (kind === "boot" ? !(e.sea || e.coast) : e.sea) continue;
    const a = vById.get(e.a), b = vById.get(e.b);
    const d = Math.hypot((a.x + b.x) / 2 - p.x, (a.y + b.y) / 2 - p.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function send(msg) {
  if (!PhoneLink.send(msg)) { flash("Geen verbinding met het bord"); return false; }
  navigator.vibrate?.(30);
  return true;
}

function onTap(e) {
  if (!board) return;
  const p = toLocal(e);
  if (!p) return;
  if (started && winner) { flash(winner.coop ? coopEnd(winner) : "Er is een winnaar: kies Bord bekijken en dan Verder spelen"); return; }
  // Noormannen plunderen: tik een van de rood omcirkelde steden aan
  if (started && barbarians?.plunder) {
    const opts = barbarians.plunder.options.map((id) => vById.get(id)).filter(Boolean);
    let best = null, bd = SNAP * 1.6 * board.size;
    for (const v of opts) { const d = Math.hypot(v.x - p.x, v.y - p.y); if (d < bd) { bd = d; best = v; } }
    if (best) send({ type: "plunder", id: best.id }); else flash("Tik een van de rode steden aan");
    return;
  }
  if (started && barbarians?.attacking) { flash("Even wachten: de Noormannen vallen aan"); return; }
  // Metropool: tik een van de goud omcirkelde steden aan
  if (started && metroPending) {
    let best = null, bd = SNAP * 1.6 * board.size;
    for (const id of metroPending.options) { const v = vById.get(id); const d = v && Math.hypot(v.x - p.x, v.y - p.y); if (v && d < bd) { bd = d; best = id; } }
    if (best) { send({ type: "metro", id: best }); hint(best, "stad"); } else flash("Tik een van de gouden steden aan");
    return;
  }
  if (started && krakenActive()) { krakenTap(p); return; } // dubbel gegooid: eerst de Kraken
  if (started && stealActive()) { flash("Kies eerst van wie er gestolen is, of Niemand"); return; }
  if (started && roverActive()) { roverTap(p); return; } // na een 7: eerst de struikrover (of de zeerover)
  if (numActive()) { numTap(p); return; } // getal van een tegel aanpassen
  if (progTap(p)) return; // voortgangskaart met een plek op het bord
  const built = (id) => builds.find((b) => b.id === id);
  if (cardsOpen() && !knightPending) { flash(progPick ? "Deze kaart hoeft geen plek op het bord" : "Kies een kaart, of ga naar Bouwen"); return; }
  if ((tool !== "weg" || knightPending) && knightTap(p)) return; // een weggeduwde ridder neerzetten: met elk gereedschap
  if (!tool) { flash("Kies eerst wat je wilt bouwen"); return; }

  if (tool === "weg") {
    // Dichtstbijzijnde stuk (hoekpunt of rand) dat de speler aan de beurt deze beurt gebouwd heeft
    let best = null, bd = SNAP * board.size;
    const freshKnights = knights.filter((k) => k.seat === buildSeat && k.turn === turnNo).map((k) => ({ ...k, kind: "ridder" }));
    // Muur van deze beurt eerst (staat op dezelfde plek als zijn stad: eerst de muur weg, dan pas de stad)
    const freshWalls = builds.filter((x) => x.seat === buildSeat && x.kind === "stad" && x.wall === turnNo).map((x) => ({ id: x.id, kind: "muur" }));
    const fresh = [...freshWalls, ...builds.filter((x) => x.seat === buildSeat && x.turn === turnNo), ...freshKnights];
    for (const b of fresh) {
      let x, y;
      if (EDGE_KINDS.has(b.kind)) {
        const ed = eById.get(b.id);
        const a = vById.get(ed.a), z = vById.get(ed.b);
        x = (a.x + z.x) / 2; y = (a.y + z.y) / 2;
      } else ({ x, y } = vById.get(b.id));
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) {
      send(best.kind === "ridder" ? { type: "knight", action: "remove", id: best.id }
        : best.kind === "muur" ? { type: "wall", id: best.id, remove: true } : { type: "remove", id: best.id });
      hint(best.id, best.kind);
    }
    else flash(fresh.length ? "Tik op een stuk van deze beurt" : "Deze beurt is nog niets gebouwd");
    return;
  }

  if (!buildSeat) { flash("Nog niemand aan de beurt"); return; }
  // Verzetten: eerst een boot aan het open einde kiezen (die pulseren), dan de nieuwe plek
  if (tool === "verzet") {
    if (shipMoved) { flash("Er is deze beurt al een boot verzet"); return; }
    const mid = (id) => { const e = eById.get(id), a = vById.get(e.a), z = vById.get(e.b); return { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 }; };
    if (movePick) {
      const m = mid(movePick);
      if (Math.hypot(m.x - p.x, m.y - p.y) < 0.25 * board.size) { movePick = null; renderBuilds(); return; } // nog eens = loslaten
      const to = nearestEdge(p, "boot");
      if (!to) { flash("Tik op een rand aan of in zee"); return; }
      send({ type: "move", from: movePick, to: to.id });
      hint(to.id, "boot");
      movePick = null;
      renderBuilds();
      return;
    }
    let best = null, bd = SNAP * board.size;
    const view = rulesView(), movable = builds.filter((b) => !Rules.lift(view, b.id, buildSeat));
    for (const b of movable) {
      const m = mid(b.id);
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) { flash(movable.length ? "Tik op een boot die oplicht (open einde)" : "Geen boot die verzet kan worden"); return; }
    movePick = best.id;
    navigator.vibrate?.(20);
    renderBuilds();
    return;
  }
  // Muur: om een eigen stad (de tik springt naar de dichtstbijzijnde eigen stad); nog eens = weer weg
  if (tool === "muur") {
    let best = null, bd = SNAP * 1.6 * board.size;
    for (const b of builds) {
      if (b.kind !== "stad" || b.seat !== buildSeat) continue;
      const v = vById.get(b.id), d = Math.hypot(v.x - p.x, v.y - p.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) { flash(builds.some((b) => b.kind === "stad" && b.seat === buildSeat) ? "Tik op een eigen stad" : "Een muur komt om een eigen stad"); return; }
    if (best.wall != null && best.wall !== turnNo) { flash("Deze stad heeft al een muur"); return; }
    send({ type: "wall", id: best.id, ...(best.wall === turnNo ? { remove: true } : {}) });
    hint(best.id, "stad");
    return;
  }
  // Stad: alleen op een eigen dorp (de tik springt naar het dichtstbijzijnde eigen dorp)
  // (Burchten en Barbaren: de stad uit de opbouw komt op een lege plek, die gaat zoals een dorp)
  if (tool === "stad" && !setupCity()) {
    let best = null, bd = SNAP * 1.3 * board.size;
    for (const b of builds) {
      if (b.kind !== "dorp" || b.seat !== buildSeat) continue;
      const v = vById.get(b.id);
      const d = Math.hypot(v.x - p.x, v.y - p.y);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) { flash("Een stad komt alleen op een eigen dorp"); return; }
    send({ type: "build", kind: "stad", id: best.id, seat: buildSeat });
    hint(best.id, "stad");
    return;
  }
  const spot = EDGE_KINDS.has(tool) ? nearestEdge(p, tool) : nearestVertex(p);
  if (!spot) {
    flash(tool === "straat" ? "Tik op een rand tussen twee tegels" : tool === "boot" ? "Tik op een rand aan of in zee" : "Tik op een hoekpunt");
    return;
  }
  const have = built(spot.id);
  // Nog eens hetzelfde stuk van dezelfde speler = weghalen (per ongeluk getikt)
  if (have && have.kind === tool && have.seat === buildSeat) {
    if (have.turn !== turnNo) { flash("Dit stuk is van een eerdere beurt"); return; }
    send({ type: "remove", id: spot.id });
  }
  else send({ type: "build", kind: tool, id: spot.id, seat: buildSeat });
  hint(spot.id, tool);
}

// Korte markering waar getikt is, voor het bord antwoordt
function hint(id, kind) {
  const layer = $("h-hint");
  layer.replaceChildren();
  let node;
  if (EDGE_KINDS.has(kind)) {
    const e = eById.get(id);
    const a = vById.get(e.a), b = vById.get(e.b);
    node = el("line", { class: "h-hint", x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  } else {
    const v = vById.get(id);
    node = el("circle", { class: "h-hint", cx: v.x, cy: v.y, r: 0.2 });
  }
  layer.append(node);
  setTimeout(() => node.remove(), 700);
}

let flashTimer;
function flash(text, ms = 1600) {
  const m = $("host-msg");
  m.textContent = text;
  m.classList.add("show");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => m.classList.remove("show"), ms);
}

// ---------- Zoomen en schuiven (alleen het bord; de kolom met knoppen blijft staan) ----------
// De viewBox van #hboard is het zichtbare stuk. Twee vingers = knijpen (zoomen rond het midden van de vingers)
// en tegelijk schuiven; één vinger slepen = schuiven (alleen als ingezoomd). Een tik blijft bouwen.
const MAX_ZOOM = 5;
const DRAG_PX = 10;   // zoveel bewegen en het is geen tik meer
let base = null, baseKey = null, view = null;
const pointers = new Map();
let gesture = null;   // { dist, mid } bij knijpen, { x, y } bij slepen
let moved = false;

function applyView() {
  if (!view) return;
  $("hboard").setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
  const zoomed = view.w < base.w * 0.999;
  $("btn-zoom-fit").hidden = !zoomed;
  $("btn-zoom-out").disabled = !zoomed;
  $("btn-zoom-in").disabled = view.w <= base.w / MAX_ZOOM * 1.001;
}

// Binnen het bord houden: ingezoomd nooit voorbij de rand schuiven
function clampView() {
  view.w = Math.min(base.w, Math.max(base.w / MAX_ZOOM, view.w));
  view.h = view.w * (base.h / base.w);
  view.x = Math.min(base.x + base.w - view.w, Math.max(base.x, view.x));
  view.y = Math.min(base.y + base.h - view.h, Math.max(base.y, view.y));
}

// Schermpunt -> viewBox-coördinaten (zonder de 180°-draaiing: die zit in #hrot)
function screenToView(cx, cy) {
  const m = $("hboard").getScreenCTM();
  const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

// Zoomen met factor f rond schermpunt (cx, cy): dat punt blijft onder de vinger
function zoomAt(f, cx, cy) {
  if (!view) return;
  const s = screenToView(cx, cy);
  const w = Math.min(base.w, Math.max(base.w / MAX_ZOOM, view.w / f));
  const k = w / view.w;
  view = { x: s.x - (s.x - view.x) * k, y: s.y - (s.y - view.y) * k, w, h: w * (base.h / base.w) };
  clampView();
  applyView();
}

function panBy(dxPx, dyPx) {
  const m = $("hboard").getScreenCTM();
  view.x -= dxPx / m.a;
  view.y -= dyPx / m.d;
  clampView();
  applyView();
}

function zoomCenter(f) {
  const r = $("hboard").getBoundingClientRect();
  zoomAt(f, r.left + r.width / 2, r.top + r.height / 2);
}

function twoFinger() {
  const [a, b] = [...pointers.values()];
  return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}

const hboard = $("hboard");
hboard.addEventListener("pointerdown", (e) => {
  hboard.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (pointers.size === 1) moved = false;
  if (pointers.size === 2) { gesture = twoFinger(); moved = true; } // twee vingers is nooit een tik
});

hboard.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p || !view) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size >= 2) {
    const g = twoFinger();
    if (gesture?.dist > 0) {
      zoomAt(g.dist / gesture.dist, g.mid.x, g.mid.y);
      panBy(g.mid.x - gesture.mid.x, g.mid.y - gesture.mid.y);
    }
    gesture = g;
  } else {
    if (!moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > DRAG_PX) moved = true;
    if (moved) panBy(dx, dy);
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  gesture = pointers.size >= 2 ? twoFinger() : null;
}
hboard.addEventListener("pointerup", endPointer);
hboard.addEventListener("pointercancel", endPointer);

// Muiswiel (laptop) zoomt ook
hboard.addEventListener("wheel", (e) => {
  e.preventDefault();
  zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
}, { passive: false });

$("btn-zoom-in").addEventListener("click", () => zoomCenter(1.5));
$("btn-zoom-out").addEventListener("click", () => zoomCenter(1 / 1.5));
$("btn-zoom-fit").addEventListener("click", () => { if (base) { view = { ...base }; applyView(); } });

// Een tik bouwt; na slepen of knijpen niet
hboard.addEventListener("click", (e) => {
  if (moved) { moved = false; return; }
  onTap(e);
});

$("tools").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tool]");
  if (!b) return;
  const hadCard = WIDE.matches && progPick;
  if (hadCard) { closeProg(); renderProg(); } // gereedschap gekozen: het bord luistert niet meer naar de kaart
  // Nog eens op het gekozen gereedschap = loslaten (niets gekozen: een tik op het bord bouwt dan niets)
  selectTool(b.dataset.tool === tool && !hadCard ? null : b.dataset.tool);
});

$("btn-undo").addEventListener("click", () => send({ type: "undo" }));
$("btn-attack").addEventListener("click", () => send({ type: "attack" })); // samenwerken: 1 treffer op de draak

$("btn-rotate").addEventListener("click", () => {
  rotated = !rotated;
  try { localStorage.setItem(ROT_KEY, rotated ? "1" : "0"); } catch { /* opslag geblokkeerd */ }
  renderBoard();
  renderPlayers();
});

// ---------- Instellingen voor het grote bord (het bord onthoudt ze en stuurt ze terug) ----------
$("btn-settings").addEventListener("click", () => { $("settings").hidden = false; });
$("btn-settings-done").addEventListener("click", () => { $("settings").hidden = true; });
$("settings").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("settings").hidden = true; });
$("set-pieces").addEventListener("change", (e) => {
  if (!send({ type: "settings", showPieces: e.target.checked })) e.target.checked = !e.target.checked;
});

// ---------- Getal van een tegel aanpassen (knop in de instellingen, vóór en tijdens het spel) ----------
// Tik een tegel aan, kies een getal: het bord legt het meteen neer. Blijft open tot "Klaar". Moet er tussendoor iets
// anders op het bord (rover, Kraken, weggeduwde ridder), dan gaat dat voor en komt dit paneel daarna terug.
let numOpen = false;
let numPick = null; // gekozen tegel
function numActive() { return numOpen && Boolean(board) && !(started && choosingNow()) && !knightPending; }
const numTiles = () => { const S = rulesView(); return board.tiles.filter((t) => !Rules.number(S, { id: t.id })); };

function openNum(open) {
  numOpen = open;
  numPick = null;
  send({ type: "tuning", open });
  renderNum();
}

function renderNum() {
  renderPanels();
  renderProgMarks();
  if (!numActive()) return;
  const S = rulesView();
  if (numPick && Rules.number(S, { id: numPick })) numPick = null;
  const t = tileOf(numPick), no = t && Rules.number(S, { id: t.id, n: 6 }); // 6 en 8 hebben dezelfde regel
  $("num-pick").textContent = !t ? "Tik een tegel aan" : `${TERRAIN_NAMES[t.terrain] ?? t.terrain} (${t.number})${no ? `. ${no}` : ": kies het nieuwe getal"}`;
  $("num-grid").replaceChildren(...Rules.NUMBERS.map((n) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `num-btn${n === 6 || n === 8 ? " hot" : ""}${t?.number === n ? " on" : ""}`;
    b.textContent = n;
    b.disabled = !t || (t.number !== n && Boolean(Rules.number(S, { id: t.id, n })));
    b.addEventListener("click", () => {
      if (t.number === n) return;
      navigator.vibrate?.(20);
      send({ type: "number", id: t.id, n });
    });
    return b;
  }));
}

function numTap(p) {
  const t = board.tiles.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < 0.85 * board.size);
  if (!t) { flash("Tik een tegel met een getal aan"); return; }
  const err = Rules.number(rulesView(), { id: t.id });
  if (err) { flash(err); return; }
  numPick = t.id === numPick ? null : t.id;
  navigator.vibrate?.(20);
  renderNum();
}
$("btn-numbers").addEventListener("click", () => { $("settings").hidden = true; openNum(true); });
$("btn-num-done").addEventListener("click", () => openNum(false));

PhoneLink.start({ role: "host", onMessage, onBeat: sendSteals });
