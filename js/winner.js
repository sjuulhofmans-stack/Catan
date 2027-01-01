// Einde van het spel: wie wint, wanneer, en de knoppen erna. Laadt na main.js en gebruikt de spelstand daar.
// De animatie zelf zit in js/win-fx.js, de knoppen op het bord en het kroontje in css/winner.css.
//
// Regel (gebruikerskeuze 2026-12-29): winnen kan alleen in je eigen beurt, na het dobbelen, met het puntendoel of meer
// (wie de laars heeft: 1 punt meer, goalOf in main.js).
// Wie zijn laatste punt in de beurt van een ander krijgt, wint dus zodra hij zelf gedobbeld heeft (en het punt nog heeft).
// Eerst moet het bord rustig zijn (alle animaties en keuzes klaar) en dan nog WAIT_MS wachten: zolang kan de host Terug
// kiezen bij een misklik. Eindigt de speler eerder zijn beurt, dan begint de animatie meteen (claim() in endTurn).
//
// winner (main.js) = { seat, turn, points, step }: "anim" → "kroon" (knoppen) ↔ "bord" (eindstand bekijken) → "klaar" (verder spelen).
// Tot "klaar" ligt het spel stil: winBusy() blokkeert bouwen, dobbelen en beurt eindigen. Daarna komt er geen winnaar meer,
// behalve als hij in dezelfde beurt met Terug weer onder het doel zakt (misklik).
const Winner = (() => {
  const WAIT_MS = 2000, STEAL_WAIT_MS = 8000; // langer als de host nog moet aantikken van wie er gestolen is
  const bar = $("win-bar");
  let quietSince = 0, seen = "", game = -1;
  let order = new Map(); // stoel → Map(punt → volgnummer): in welke volgorde de punten kwamen, het laatste punt vliegt als laatste

  // ---------- Waar komen de punten vandaan? ----------
  // [{ key, n (punten), v (hoekpunt) | tile | card }]; wat overblijft (Beschermer van Gennep) komt uit de spelershoek
  function pointsList(seat) {
    const list = [];
    for (const [id, b] of builds) if (b.seat === seat && BUILD_POINTS[b.kind]) list.push({ key: `${b.kind} ${id}`, n: BUILD_POINTS[b.kind], v: id });
    metros.forEach((id, t) => { if (id && builds.get(id)?.seat === seat) list.push({ key: `metropool ${t} ${id}`, n: 2, v: id }); });
    for (const c of DevCards.pointCards(seat)) list.push({ key: `kaart ${c.id}`, n: c.n, card: c.id });
    if (merchant?.seat === seat) list.push({ key: `koopman ${merchant.tile}`, n: 1, tile: merchant.tile });
    const rest = pointsOf(seat) - list.reduce((a, p) => a + p.n, 0);
    for (let i = 0; i < rest; i++) list.push({ key: `overig ${i}`, n: 1 });
    return list;
  }
  function track() {
    for (const { seat } of gameConfig.players) {
      const old = order.get(seat) ?? new Map(), now = new Map();
      let next = Math.max(-1, ...old.values()) + 1;
      for (const p of pointsList(seat)) now.set(p.key, old.get(p.key) ?? next++);
      order.set(seat, now);
    }
  }
  // Schermpunten: één per punt, in volgorde
  function where(seat) {
    const m = $("board").getScreenCTM(), score = scoreTarget(seat).target, o = order.get(seat);
    const at = (p) => {
      if (p.v) return screenOf(p.v);
      const c = p.tile && model.tiles.find((t) => t.id === p.tile)?.center;
      if (c && m) return { x: c.x * m.a + m.e, y: c.y * m.d + m.f };
      const r = p.card && document.querySelector(`.dev-pile img[data-id="${p.card}"]`)?.getBoundingClientRect();
      return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : score;
    };
    const list = pointsList(seat).sort((a, b) => (o?.get(a.key) ?? 0) - (o?.get(b.key) ?? 0));
    return { score, sources: list.flatMap((p) => Array(p.n).fill(at(p))) };
  }

  // ---------- Wanneer ----------
  const due = () => gameStarted && !isCoop() && // samenwerken heeft een eigen einde (js/samen.js)
    !winner && phase === "rolled" && pointsOf(curSeat()) >= goalOf(curSeat()); // met de laars 1 punt meer
  function tick() {
    if (!gameStarted || !gameConfig) { quietSince = 0; return; }
    if (game !== gameSerial) { game = gameSerial; order = new Map(); }
    track();
    // Misklik: in dezelfde beurt met Terug weer onder het doel, dan telt de overwinning niet
    // (een winnaar uit de testconsole telt nooit)
    if (winner?.step === "klaar" && (winner.test || (winner.turn === turnSerial && pointsOf(winner.seat) < goalOf(winner.seat)))) { if (!winner.test && Autosave.started) Profiles.drop(Autosave.started); winner = null; mark(); broadcastState(); }
    const now = performance.now(), key = `${turnSerial} ${pointsOf(curSeat())} ${buildHistory.length} ${laars}`;
    const calm = due() && boardCalm() && !knightPending && !plunderPending && !Barbarians.busy;
    if (!calm || key !== seen) { quietSince = calm ? now : 0; seen = key; return; }
    if (!quietSince) quietSince = now;
    if (now - quietSince >= (stealNow() && Lobby.getSlots().host ? STEAL_WAIT_MS : WAIT_MS)) start();
  }
  setInterval(tick, 250);

  // Beurt eindigen terwijl er gewonnen is (vóór de twee seconden om zijn): dan meteen de animatie
  function claim() {
    if (!due()) return false;
    Rover.cancel(); Pirate.cancel(); cancelKraken(); // niet verzet? dan blijven ze staan, net als bij beurt eindigen
    treasureRoads = 0;
    resolveKnightPending();
    track();
    start();
    return true;
  }

  // seat = testconsole: deze speler wint nu, met het puntendoel op de teller. Punten die hij nog niet heeft, vliegen als
  // eerste uit zijn spelershoek
  function start(seat = null) {
    const p = seat ? playerBySeat(seat) : currentPlayer(), goal = seat ? goalOf(seat) : 0;
    const spots = () => { const w = where(p.seat); return { ...w, sources: [...Array(Math.max(0, goal - w.sources.length)).fill(w.score), ...w.sources] }; };
    winner = { seat: p.seat, turn: turnSerial, points: Math.max(goal, pointsOf(p.seat)), step: "anim", ...(seat && { test: true }) };
    stopTimer();
    setSideMenu(false);
    show();
    if (!seat && Autosave.started) { // uitslag bij de profielen (niet op het testbord); na show(), dan is de laatste beurt geteld
      try { Profiles.record(Stats.result(Autosave.started, p.seat)); } catch (err) { console.warn("Uitslag niet bewaard:", err); }
    }
    try {
      WinFx.play({ name: p.name, color: p.color, top: p.seat[0] === "t", where: spots,
        onScore: () => panelOf(p.seat)?.querySelector(".pc-hex")?.animate([{ transform: "none" }, { transform: "scale(1.35)", offset: 0.35 }, { transform: "none" }], { duration: 500, easing: "ease-out" }),
        onDone: () => step("kroon") });
    } catch (err) { console.warn("Winnaarsanimatie overgeslagen:", err); WinFx.stop(); step("kroon"); } // het spel ligt stil tot "kroon": nooit blijven hangen
  }

  // ---------- Knoppen (bord en hosttelefoon) ----------
  function step(name) {
    if (!winBusy()) return;
    winner.step = name;
    show();
  }
  const panelOf = (seat) => document.querySelector(`.player-panel[data-seat="${seat}"]`);
  // Kroontje op de zeshoek van de winnaar
  function mark() {
    document.querySelectorAll(".player-panel").forEach((el) => {
      const on = Boolean(winner) && winner.step !== "anim" && el.dataset.seat === winner.seat;
      if (on && !el.querySelector(".pc-crown")) el.insertAdjacentHTML("beforeend", '<svg class="pc-crown" viewBox="0 0 60 44" aria-hidden="true"><path d="M10 36 4 12l14 10L30 4l12 18 14-10-6 24z" fill="#ffd34d" stroke="#5a340a" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 33h40v7H10z" fill="#d99a28" stroke="#5a340a" stroke-width="2.5" stroke-linejoin="round"/><g fill="#fff0ac" stroke="#5a340a" stroke-width="1.6"><circle cx="4.5" cy="10.5" r="3"/><circle cx="30" cy="4" r="3"/><circle cx="55.5" cy="10.5" r="3"/></g><circle cx="30" cy="36.5" r="2.4" fill="#e8433a"/></svg>');
      if (!on) el.querySelector(".pc-crown")?.remove();
      el.classList.toggle("pc-win", winBusy() && el.dataset.seat === winner.seat); // blijft helder boven het gedimde bord
    });
  }
  function show() {
    const s = winBusy() ? winner.step : null;
    document.body.classList.toggle("win-on", Boolean(s));
    document.body.classList.toggle("win-board", s === "bord");
    bar.classList.toggle("on", s === "kroon" || s === "bord");
    $("win-board").textContent = s === "bord" ? (winner.coop ? "Terug" : "De winnaar") : "Bord bekijken";
    $("win-play").hidden = s !== "bord" || Boolean(winner.coop); // samen gewonnen of verloren: dan is het potje klaar
    mark();
    if (gameStarted) broadcastState();
  }
  // action: "stats" (tab = blad 0-5, zonder tab open/dicht), "bord", "kroon" of "verder"
  function act(action, tab) {
    if (!winBusy() || winner.step === "anim") return;
    if (action === "stats") {
      if (Number.isInteger(tab) && Stats.TABS[tab]) { Stats.setTab(tab); Stats.setOpen(true); } else Stats.setOpen(!Stats.isOpen);
      return;
    }
    if (action === "bord" || action === "kroon") step(action);
    if (action === "verder" && !winner.coop) { Stats.setOpen(false); winner.step = "klaar"; WinFx.stop(); show(); sendBuilds(); }
  }
  Stats.onChange = () => { if (winBusy()) broadcastState(); }; // de host weet of het scherm open is, en welk blad
  // blur: anders drukt de spatiebalk de knop nog eens in
  const click = (id, fn) => $(id).addEventListener("click", (e) => { e.currentTarget.blur(); fn(); });
  click("win-stats", () => act("stats"));
  click("win-board", () => act(winner?.step === "bord" ? "kroon" : "bord"));
  click("win-play", () => act("verder"));

  // Voor de host: null of { name, color, points, step, stats: open blad of -1, tabs }
  function state() {
    if (!winBusy()) return null;
    const p = playerBySeat(winner.seat);
    if (winner.coop) return { coop: winner.coop, name: "", color: winner.coop === "won" ? "#d9b25a" : "#c93d31", points: 0, step: winner.step, stats: Stats.isOpen ? Stats.tab : -1, tabs: Stats.TABS };
    return { name: p?.name ?? "", color: p?.color ?? "#d9b25a", points: winner.points, step: winner.step, stats: Stats.isOpen ? Stats.tab : -1, tabs: Stats.TABS };
  }
  // Nieuw potje of menu
  function reset() { winner = null; quietSince = 0; WinFx.stop(); show(); }
  // Testconsole (winnaar): alles zoals bij een echte winst, met de knoppen op het bord en de host. Na Verder spelen is hij weer weg
  function test(seat = curSeat()) { track(); start(seat); }

  return { claim, act, refresh: show, state, reset, mark, test, get testing() { return winBusy() && Boolean(winner.test); } };
})();
