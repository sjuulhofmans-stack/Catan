// Hosttelefoon: toont het bord plat (zonder animaties) en wie er aan de beurt is.
// Zet een speler fysiek een dorp, stad of straat neer, dan tikt de host hier aan waar.
// Het bord (index.html) is de baas: het krijgt "build"/"remove"/"undo" en stuurt "builds" terug.
//   bord -> host: welcome, full, board (tegels, hoekpunten, randen, spelers), builds, state
//   host -> bord: build { kind, id, seat }, remove { id }, undo, rover { id } (na een 7, na bevestigen),
//                 dev { card } (ontwikkelingskaart voor de speler aan de beurt),
//                 move { from, to } (boot verzetten: rand-ids; max. 1 per beurt, alleen een boot aan het open einde)
//   board.edges: coast = kustrand (straat of boot), sea = rand in open zee (alleen boot); board.vertices: sea = in zee
//   bord -> host: dev { cards: [{ id, name, vp, left, total }], busy, used (al een kaart gespeeld deze beurt) }
//   state.rover = { tile, choosing }: waar de struikrover staat en of hij verzet moet worden
//     + pirate (zeevak "q,r"), pirateChoosing (na een 7: ook de zeerover mag), victims (hoekpunt-ids: daar mag de zeerover stelen)
//   host -> bord: pirate { hex } (zeerover naar zeevak "q,r", na bevestigen; Burchten en Barbaren)
const PREFIX = "hexbord-";
const NS = "http://www.w3.org/2000/svg";
const TILE_PATH = "assets/tiles/land/";
const SNAP = 0.45;         // max. afstand (in tegelstralen) van tik tot hoekpunt/rand
const ROT_KEY = "hexbord-host-rot";
const $ = (id) => document.getElementById(id);

let peer = null;
let conn = null;
let board = null;          // laatste "board"-bericht
let vById = new Map();
let builds = [];
let points = {};
let current = null;        // speler aan de beurt
let started = false;
let buildSeat = null;      // wie er bouwt (standaard de speler aan de beurt)
let tool = "dorp";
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
const EDGE_KINDS = new Set(["straat", "boot"]);
let eById = new Map();

// ---------- Verbinden ----------
function setStatus(text) { $("status").textContent = text; }

function showJoin() {
  $("step-join").hidden = false;
  $("step-joined").hidden = true;
  $("btn-join").disabled = false;
}

function join() {
  const code = $("code").value.trim().toUpperCase();
  if (code.length !== 4) { setStatus("Vul een code van 4 letters in."); return; }
  if (typeof Peer === "undefined") { setStatus("PeerJS kon niet laden. Is er internet?"); return; }

  setStatus("Verbinden…");
  $("btn-join").disabled = true;
  clearInterval(heartbeat);
  peer?.destroy();
  peer = new Peer();
  peer.on("open", () => {
    const c = conn = peer.connect(PREFIX + code, { reliable: true, metadata: { role: "host" } });
    c.on("open", () => {
      setStatus("Verbonden");
      lastFromBoard = Date.now();
      clearInterval(heartbeat);
      heartbeat = setInterval(beat, 2000);
    });
    c.on("data", (msg) => { lastFromBoard = Date.now(); if (msg?.type !== "pong") onMessage(msg); });
    c.on("close", () => {
      if (c !== conn) return; // oude verbinding na opnieuw verbinden
      clearInterval(heartbeat);
      setStatus("Verbinding verbroken.");
      showJoin();
    });
  });
  peer.on("error", (err) => {
    setStatus(err.type === "peer-unavailable" ? "Room niet gevonden. Klopt de code?" : `Fout: ${err.type}`);
    showJoin();
  });
  keepScreenAwake();
}

// Hartslag: elke 2 s een ping; het bord antwoordt. Hoort de telefoon 8 s niets (bijv. na scherm uit),
// dan opnieuw verbinden met dezelfde code: het bord geeft de hostplek aan de nieuwe verbinding.
let heartbeat = null, lastFromBoard = 0;
const SILENT_MS = 8000;
function beat() {
  if (Date.now() - lastFromBoard > SILENT_MS) { setStatus("Opnieuw verbinden…"); join(); return; }
  if (conn?.open) conn.send({ type: "ping" });
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && heartbeat && Date.now() - lastFromBoard > SILENT_MS) join();
});

function onMessage(msg) {
  switch (msg.type) {
    case "welcome":
      $("step-join").hidden = true;
      $("step-joined").hidden = false;
      started = msg.started;
      renderTurn();
      break;
    case "full":
      setStatus("Er is al een hosttelefoon verbonden.");
      showJoin();
      break;
    case "board":
      board = msg;
      if (board.hostViewBox) board.viewBox = board.hostViewBox; // ook de zee eromheen (boten)
      vById = new Map(board.vertices.map((v) => [v.id, v]));
      eById = new Map(board.edges.map((e) => [e.id, e]));
      if (rotated === null) {
        const saved = localStorage.getItem(ROT_KEY);
        rotated = saved !== null ? saved === "1" : msg.host === "tl" || msg.host === "tr";
      }
      if (!board.players.some((p) => p.seat === buildSeat)) buildSeat = current?.seat ?? board.players[0]?.seat ?? null;
      expansion = msg.expansion ?? "basis";
      document.body.classList.toggle("exp-bb", expansion === "bb");
      if (expansion !== "bb" && KNIGHT_TOOLS.has(tool)) selectTool("dorp");
      renderBoard();
      renderPlayers();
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
      $("btn-undo").disabled = !msg.canUndo;
      renderTools();
      renderBuilds();
      renderPlayers();
      renderStock();
      break;
    case "state": {
      started = msg.started !== false;
      const prevSetup = setup;
      phase = msg.phase;
      setup = msg.setup || null;
      current = msg.player;
      buildSeat = current?.seat ?? null; // bouwen kan alleen voor de speler aan de beurt
      rover = msg.rover || { tile: null, choosing: false };
      if (!roverActive()) { roverPick = null; piratePick = null; }
      roverSent = false;
      devBusy = Boolean(msg.devBusy);
      barbarians = msg.barbarians || null; // Burchten en Barbaren: Noormannenspoor { pos, attacks }
      // Schat "2 straten": meteen het gereedschap Straat kiezen
      if ((msg.treasureRoads || 0) > treasureRoads && tool !== "straat") selectTool("straat");
      treasureRoads = msg.treasureRoads || 0;
      if (current?.seat !== devSeat) { devSeat = current?.seat ?? null; devOpen = false; devPick = null; }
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
      renderRover();
      renderDev();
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
      break;
  }
}

// ---------- Ontwikkelingskaarten ----------
// Knop "Kaart": paneel met de kaarten die meedoen; tik = kiezen, "Spelen" = naar het bord (voor de speler aan de beurt)
let devCards = [];         // [{ id, name, vp, left, total }]
let devBusy = false;       // bord speelt nog een kaart af
let barbarians = null;     // Burchten en Barbaren: Noormannenspoor { pos, attacks } (null = basisspel)
let devUsed = false;       // deze beurt al een kaart gespeeld (max. 1 per beurt; testbord: altijd false)
let devOpen = false;
let devPick = null;
let devSeat = null;        // paneel sluit bij een nieuwe beurt

function canPlayDev() {
  return started && (phase === "roll" || phase === "rolled") && devCards.length > 0 && !devUsed;
}

// Welk paneel staat er onder de spelers: gereedschap, struikrover of kaarten
function renderPanels() {
  const choosing = started && roverActive();
  const dev = devOpen && !choosing;
  $("rover-panel").hidden = !choosing;
  $("dev-panel").hidden = !dev;
  $("tools").hidden = choosing || dev;
}

function renderDev() {
  if (devOpen && !canPlayDev()) { devOpen = false; devPick = null; }
  renderPanels();
  if (!devOpen) return;
  $("dev-title").textContent = current ? `Kaart voor ${current.name}` : "Ontwikkelingskaart";
  const grid = $("dev-grid");
  grid.replaceChildren();
  for (const c of devCards) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `dev-card${c.id === devPick ? " picked" : ""}`;
    b.disabled = c.left <= 0;
    b.innerHTML = `<img src="assets/devcards/${c.id}.webp" alt=""><span class="dev-left"></span>`;
    b.querySelector(".dev-left").textContent = c.vp ? (c.left > 0 ? "+1 punt" : "gespeeld") : (c.left > 0 ? `nog ${c.left}` : "op");
    b.addEventListener("click", () => { devPick = c.id; navigator.vibrate?.(20); renderDev(); });
    grid.append(b);
  }
  const pick = devCards.find((c) => c.id === devPick);
  $("btn-dev-play").disabled = !pick || devBusy;
  $("btn-dev-play").textContent = devBusy ? "Even wachten…" : pick ? `${pick.name} spelen` : "Spelen";
}

$("btn-dev").addEventListener("click", () => {
  if (!canPlayDev()) return;
  devOpen = true;
  devPick = null;
  renderDev();
});
$("btn-dev-cancel").addEventListener("click", () => { devOpen = false; devPick = null; renderDev(); });
$("btn-dev-play").addEventListener("click", () => {
  if (!devPick || devBusy) return;
  if (send({ type: "dev", card: devPick })) { devOpen = false; devPick = null; renderDev(); }
});

let phase = null;
let setup = null;          // opbouw: { need, dorp, straat, ready }
let rover = { tile: null, choosing: false }; // struikrover: waar hij staat en of hij verzet moet worden
let roverPick = null;      // gekozen tegel, nog niet bevestigd
let piratePick = null;     // gekozen zeevak voor de zeerover ("q,r"), nog niet bevestigd
// Na een 7 (of een ridder): struikrover, en bij Burchten en Barbaren ook de zeerover
const roverActive = () => Boolean(rover.choosing || rover.pirateChoosing);
let roverSent = false;     // bevestigd, wacht op het bord
let turnNo = null;         // beurtnummer van het bord: weghalen kan alleen wat deze beurt gebouwd is

function selectTool(name) {
  tool = name;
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
  const noDorp = phase === "setup" && setup && (setup.needDorp ?? setup.need) === 0;
  document.querySelectorAll("#tools [data-tool]").forEach((b) => {
    const t = b.dataset.tool;
    b.disabled = noBuild || (phase === "setup" && (t === "verzet" || KNIGHT_TOOLS.has(t) || (t === "stad" && !setupCity()) || (t === "dorp" && noDorp))) || (t === "verzet" && shipMoved);
  });
  if (document.querySelector(`#tools [data-tool="${tool}"]`)?.disabled && !noBuild) selectTool(noDorp ? "stad" : "dorp");
  if (noBuild) $("btn-undo").disabled = true;
  $("btn-dev").disabled = !canPlayDev();
  renderStock();
}

// Voorraad van de speler aan de beurt: badge per knop met wat er nog over is (bord stuurt de maxima mee)
let buildMax = null;
function renderStock() {
  document.querySelectorAll("#tools [data-tool]").forEach((b) => {
    const kind = b.dataset.tool;
    let badge = b.querySelector(".tool-left");
    const isKnight = kind === "ridder" && expansion === "bb";
    if (!current || (!isKnight && (!buildMax || !(kind in buildMax)))) { badge?.remove(); return; }
    if (!badge) { badge = document.createElement("span"); badge.className = "tool-left"; b.append(badge); }
    // Ridder: hoeveel gewone ridders (niveau 1) de speler nog kan bouwen
    const left = isKnight
      ? knightPerLevel - knights.filter((k) => k.seat === current.seat && k.l === 1).length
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
      const g = el("g", { transform: `translate(${t.x} ${t.y}) rotate(${rotated ? 180 : 0})` });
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
  }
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
}

// ---------- Struikrover ----------
const TERRAIN_NAMES = { hout: "Hout", wol: "Wol", graan: "Graan", steen: "Steen", erts: "Erts", goud: "Goud", woestijn: "Woestijn", meer: "Meer", vulkaan: "Vulkaan" };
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

function renderRover() {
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
      if (h.k === rover.pirate) continue;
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

  // Paneel in plaats van het gereedschap
  renderPanels();
  $("rover-title").textContent = pirateChoosing ? (choosing ? "Struikrover of zeerover" : "Zeerover verzetten") : "Struikrover verzetten";
  $("rover-pick").textContent = pick
    ? `Struikrover: ${TERRAIN_NAMES[pick.terrain] ?? pick.terrain}${pick.number ? ` (${pick.number})` : ""}`
    : ppick ? "Zeerover: dit zeevak"
    : pirateChoosing ? "Tik een tegel of een zeevak aan" : "Tik een tegel aan";
  $("btn-rover-ok").disabled = !(pick || ppick) || roverSent;
  $("btn-rover-ok").textContent = roverSent ? (ppick ? "Zeerover vaart…" : "Struikrover springt…") : "Bevestigen";
  renderTurn();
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
    if (best.k === rover.pirate) { flash("De zeerover moet naar een ander zeevak"); return; }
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
  if (piratePick) { if (send({ type: "pirate", hex: piratePick })) { roverSent = true; renderRover(); } return; }
  if (!roverPick) return;
  if (send({ type: "rover", id: roverPick })) { roverSent = true; renderRover(); }
});

function applyRotation() {
  $("hrot").setAttribute("transform", rotated ? "rotate(180)" : "");
}

function colorOf(seat) { return board?.players.find((p) => p.seat === seat)?.color ?? "#888"; }

// Witte stukken krijgen een donkere rand, de rest een lichte
function outlineOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#1a1a1a" : "#ffffff";
}

// Boot aan het open einde van een vaarroute (zelfde regel als het bord): aan een van zijn hoekpunten
// staat geen eigen dorp/stad en ligt geen andere eigen boot
function shipIsOpenEnd(b) {
  const e = eById.get(b.id);
  if (!e) return false;
  return [e.a, e.b].some((vid) => {
    const town = builds.find((x) => x.id === vid);
    if (town && town.seat === b.seat) return false;
    return !builds.some((x) => x.kind === "boot" && x.seat === b.seat && x.id !== b.id && (eById.get(x.id)?.a === vid || eById.get(x.id)?.b === vid));
  });
}
const canMoveShip = (b) => b.kind === "boot" && b.seat === buildSeat && b.turn !== turnNo && shipIsOpenEnd(b);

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
  for (const b of builds) {
    const c = colorOf(b.seat), o = outlineOf(c);
    if (b.kind === "boot") {
      const e = eById.get(b.id);
      if (!e) continue;
      const a = vById.get(e.a), z = vById.get(e.b);
      const ang = (Math.atan2(z.y - a.y, z.x - a.x) * 180) / Math.PI;
      const g = el("g", { transform: `translate(${(a.x + z.x) / 2} ${(a.y + z.y) / 2}) rotate(${ang})` });
      if (tool === "verzet" && canMoveShip(b) && !shipMoved) {
        g.append(el("ellipse", { class: `h-movable${b.id === movePick ? " picked" : ""}`, rx: 0.38, ry: 0.18 }));
      }
      g.append(el("path", { class: "h-boat", d: "M0.32 0 C0.22 -0.11 -0.12 -0.12 -0.3 -0.09 L-0.32 0.09 C-0.12 0.12 0.22 0.11 0.32 0 Z", fill: c, stroke: o }));
      g.append(el("path", { class: "h-boat-sail", d: "M0.03 -0.19 Q0.14 0 0.03 0.19 L-0.03 0.19 Q0.07 0 -0.03 -0.19 Z" }));
      roads.append(g);
    } else if (b.kind === "straat") {
      const e = eById.get(b.id);
      if (!e) continue;
      const a = vById.get(e.a), z = vById.get(e.b);
      // Iets korter dan de rand, zodat dorpen op de hoekpunten vrij blijven
      const x1 = a.x + (z.x - a.x) * 0.18, y1 = a.y + (z.y - a.y) * 0.18;
      const x2 = a.x + (z.x - a.x) * 0.82, y2 = a.y + (z.y - a.y) * 0.82;
      roads.append(el("line", { class: "h-road-edge", x1, y1, x2, y2, stroke: o }));
      roads.append(el("line", { class: "h-road", x1, y1, x2, y2, stroke: c }));
    } else {
      const v = vById.get(b.id);
      if (!v) continue;
      const g = el("g", { transform: `translate(${v.x} ${v.y}) rotate(${rotated ? 180 : 0}) scale(${b.kind === "stad" ? 0.38 : 0.29})` });
      const d = b.kind === "stad"
        ? "M-0.9,0.7 V-0.1 L-0.45,-0.55 L0,-0.1 V-0.25 H0.9 V0.7 Z"
        : "M-0.7,0.65 V-0.05 L0,-0.7 L0.7,-0.05 V0.65 Z";
      // Stad gekozen: de eigen dorpen van de speler aan de beurt lichten op (daar kan een stad komen)
      if (tool === "stad" && !setupCity() && b.kind === "dorp" && b.seat === buildSeat) {
        towns.append(el("circle", { class: "h-target", cx: v.x, cy: v.y, r: 0.3 * board.size }));
      }
      g.append(el("path", { class: "h-town", d, fill: c, stroke: o }));
      towns.append(g);
    }
  }
  renderKnights();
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

// Hoekpunten die een ridder van `seat` vanaf `from` bereikt over eigen straten en boten; een dorp, stad of
// ridder van een ander is een eindpunt (wegduwen) maar geen doorgang
function knightReach(from, seat) {
  const own = builds.filter((b) => EDGE_KINDS.has(b.kind) && b.seat === seat).map((b) => eById.get(b.id)).filter(Boolean);
  const seen = new Set([from]), queue = [from];
  while (queue.length) {
    const v = queue.shift();
    if (v !== from) {
      const town = builds.find((b) => b.id === v), kn = knightAt(v);
      if ((town && town.seat !== seat) || (kn && kn.seat !== seat)) continue;
    }
    for (const e of own) {
      if (e.a !== v && e.b !== v) continue;
      const w = e.a === v ? e.b : e.a;
      if (!seen.has(w)) { seen.add(w); queue.push(w); }
    }
  }
  seen.delete(from);
  return seen;
}

// Wat de gekozen ridder kan: lege plekken, zwakkere ridders van anderen, struikrover verjagen
function knightTargets(pick) {
  const k = knightAt(pick);
  if (!k) return { go: [], push: [], rover: false };
  const reach = [...knightReach(pick, k.seat)].filter((id) => !vById.get(id)?.sea);
  return {
    go: reach.filter(vertexFree),
    push: reach.filter((id) => { const o = knightAt(id); return o && o.seat !== k.seat && o.l < k.l; }),
    rover: rover.tile != null && Boolean(vById.get(pick)?.t?.includes(rover.tile)),
  };
}

function renderKnights() {
  const layer = $("h-knights");
  if (!layer || !board) return;
  layer.replaceChildren();
  const ring = (id, cls, r = 0.27) => { const v = vById.get(id); if (v) layer.append(el("circle", { class: cls, cx: v.x, cy: v.y, r: r * board.size })); };
  // Noormannen: de steden waaruit gekozen wordt (welke wordt een dorp) pulseren rood
  if (barbarians?.plunder) barbarians.plunder.options.forEach((id) => ring(id, "h-plunder", 0.36));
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
    } else knights.filter(canInzet).forEach((k) => ring(k.id, "h-target"));
  }
  // Schild in de spelerskleur met 1-3 sterren (gouden sterren met zwarte rand = actief)
  for (const k of knights) {
    const v = vById.get(k.id);
    if (!v) continue;
    const c = colorOf(k.seat);
    const g = el("g", { class: `h-knight${k.a ? " on" : ""}`, transform: `translate(${v.x} ${v.y}) rotate(${rotated ? 180 : 0}) scale(1.15)` });
    g.append(el("path", { d: KNIGHT_SHIELD, fill: k.a ? c : "#2a2522", stroke: k.a ? outlineOf(c) : c, "stroke-width": 0.03, "stroke-linejoin": "round" }));
    for (const [x, y] of KNIGHT_STARS[k.l - 1]) {
      g.append(el("path", { d: starPath(x, y, 0.068), fill: k.a ? "#f2c14e" : "#9b958a", stroke: "#111", "stroke-width": 0.014, "stroke-linejoin": "round" }));
    }
    layer.append(g);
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
  if (rt && Math.hypot(rt.x - p.x, rt.y - p.y) < 0.55 * board.size) {
    send({ type: "knight", action: "chase", id: knightPick });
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
    let text = `${current.name} is aan de beurt`, sub = "";
    if (phase === "startroll" || phase === "busy") { text = `${current.name} gooit`; sub = "Wie begint? Hoogste worp"; }
    else if (setup) {
      const n = setup.need, nd = setup.needDorp ?? n, ns = setup.needStad ?? 0, st = setup.stad ?? 0;
      text = `Opbouw: ${current.name}`;
      sub = setup.dorp >= nd && st >= ns && setup.straat >= n
        ? "Klaar: speler eindigt de beurt"
        : [nd && `Dorp ${Math.min(setup.dorp, nd)}/${nd}`, ns && `stad ${Math.min(st, ns)}/${ns}`, `straat/boot ${Math.min(setup.straat, n)}/${n}`].filter(Boolean).join(" · ").replace(/^./, (c) => c.toUpperCase());
    } else if (barbarians?.plunder) {
      sub = `Noormannen! ${board?.players.find((p) => p.seat === barbarians.plunder.seat)?.name ?? "?"}: tik de stad die een dorp wordt`;
    } else if (barbarians?.attacking) {
      sub = "De Noormannen vallen aan!";
    } else if (treasureRoads > 0) {
      sub = `Schat! Bouw nog ${treasureRoads === 2 ? "2 straten" : "1 straat"}`;
    } else if (roverActive()) {
      sub = roverSent ? (piratePick ? "De zeerover vaart…" : "De struikrover springt…")
        : rover.pirateChoosing ? "7! Tegel = struikrover, zeevak = zeerover" : "7! Tik de tegel voor de struikrover aan";
    } else if (rover.victims?.length) {
      sub = `Zeerover: stelen van ${victimNames().join(" of ")}`;
    } else if (knightPending) {
      sub = `Ridder van ${board?.players.find((p) => p.seat === knightPending.seat)?.name ?? "?"} weggeduwd: tik een nieuwe plek aan`;
    } else if (tool === "inzet" && knightPick) {
      sub = "Ridder: tik waarheen (of de struikrover)";
    } else if (barbarians && phase !== "setup") {
      sub = barbarians.attacking || barbarians.pos >= 7 ? "De Noormannen vallen aan!" : `Noormannen ${barbarians.pos} / 7`;
    }
    $("turn-text").textContent = text;
    $("turn-sub").textContent = sub;
    $("turn-sub").hidden = !sub;
  } else {
    $("turn-sub").hidden = true;
    bar.style.setProperty("--c", "#2b302e");
    $("turn-text").textContent = started ? "" : "Het spel begint zo";
  }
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
    b.innerHTML = `<span class="pname"></span><span class="ppoints">${points[p.seat] ?? 0}</span>`;
    b.querySelector(".pname").textContent = p.name;
    box.append(b);
  }
}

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
  if (!conn?.open) { flash("Geen verbinding met het bord"); return false; }
  conn.send(msg);
  navigator.vibrate?.(30);
  return true;
}

function onTap(e) {
  if (!board) return;
  const p = toLocal(e);
  if (!p) return;
  // Noormannen plunderen: tik een van de rood omcirkelde steden aan
  if (started && barbarians?.plunder) {
    const opts = barbarians.plunder.options.map((id) => vById.get(id)).filter(Boolean);
    let best = null, bd = SNAP * 1.6 * board.size;
    for (const v of opts) { const d = Math.hypot(v.x - p.x, v.y - p.y); if (d < bd) { bd = d; best = v; } }
    if (best) send({ type: "plunder", id: best.id }); else flash("Tik een van de rode steden aan");
    return;
  }
  if (started && barbarians?.attacking) { flash("Even wachten: de Noormannen vallen aan"); return; }
  if (started && roverActive()) { roverTap(p); return; } // na een 7: eerst de struikrover (of de zeerover)
  const built = (id) => builds.find((b) => b.id === id);
  if (tool !== "weg" && knightTap(p)) return;

  if (tool === "weg") {
    // Dichtstbijzijnde stuk (hoekpunt of rand) dat de speler aan de beurt deze beurt gebouwd heeft
    let best = null, bd = SNAP * board.size;
    const freshKnights = knights.filter((k) => k.seat === buildSeat && k.turn === turnNo).map((k) => ({ ...k, kind: "ridder" }));
    const fresh = [...builds.filter((x) => x.seat === buildSeat && x.turn === turnNo), ...freshKnights];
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
      send(best.kind === "ridder" ? { type: "knight", action: "remove", id: best.id } : { type: "remove", id: best.id });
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
    const movable = builds.filter(canMoveShip);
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
function flash(text) {
  const m = $("host-msg");
  m.textContent = text;
  m.classList.add("show");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => m.classList.remove("show"), 1600);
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
  selectTool(b.dataset.tool);
});

$("btn-undo").addEventListener("click", () => send({ type: "undo" }));

$("btn-rotate").addEventListener("click", () => {
  rotated = !rotated;
  try { localStorage.setItem(ROT_KEY, rotated ? "1" : "0"); } catch { /* opslag geblokkeerd */ }
  renderBoard();
});

// ---------- Instellingen voor het grote bord (het bord onthoudt ze en stuurt ze terug) ----------
$("btn-settings").addEventListener("click", () => { $("settings").hidden = false; });
$("btn-settings-done").addEventListener("click", () => { $("settings").hidden = true; });
$("settings").addEventListener("click", (e) => { if (e.target === e.currentTarget) $("settings").hidden = true; });
$("set-pieces").addEventListener("change", (e) => {
  if (!send({ type: "settings", showPieces: e.target.checked })) e.target.checked = !e.target.checked;
});

async function keepScreenAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* niet ondersteund */ }
}

$("btn-join").addEventListener("click", join);
$("code").addEventListener("keydown", (e) => { if (e.key === "Enter") join(); });

const roomFromUrl = new URLSearchParams(location.search).get("room");
if (roomFromUrl) {
  $("code").value = roomFromUrl;
  join();
}
