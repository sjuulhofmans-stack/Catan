// Autosave: het bord bewaart het potje vanzelf, "Verder spelen" in het hoofdmenu gaat er weer mee door.
// Laadt na main.js en gebruikt de spelstand die daar staat (builds, knights, turnOrder, ...).
//
// Bewaren: elke seconde kijkt tick() of het bord rustig is (geen worp, animatie of keuze bezig, zie calm()) en of er
// iets veranderd is; dan gaat de hele stand naar localStorage. Na een crash ben je dus hooguit de lopende worp of
// animatie kwijt. Het testbord wordt niet bewaard, en een nieuw potje pas als er iets gebouwd is.
//
// Opslag: per potje één sleutel KEY + id, de laatste MAX_GAMES potjes blijven:
//   { v, id, started, savedAt, code (roomcode), base (wat niet verandert), now (stand), turns (begin van de laatste beurten) }
// Een nieuw soort spelstand (nieuwe tegel, kaart, stuk)? Zet hem in snapshot() én restore().
//
// Verder spelen: resume() legt het bord opnieuw neer (newBoard(saved)) en opent de lobby met dezelfde roomcode;
// startGame() haalt het potje op met begin() en zet met restore() en layCards() alles terug.
const Autosave = (() => {
  const VERSION = 1, KEY = "hexbord-potje-", MAX_GAMES = 3, MAX_TURNS = 6;
  const SETTLE_MS = 6000; // zo lang na de start staan de rover en de kaarten er zeker weer
  const copy = (o) => JSON.parse(JSON.stringify(o));

  let game = null;     // het potje dat nu bewaard wordt
  let pending = null;  // gekozen in "Verder spelen", start na de lobby
  let last = "";       // laatst bewaarde stand (JSON)
  let quietUntil = 0;

  // ---------- Opslag ----------
  function list() {
    const out = [];
    let keys = [];
    try { keys = Object.keys(localStorage).filter((k) => k.startsWith(KEY)); } catch { /* opslag geblokkeerd */ }
    for (const k of keys) {
      try { const g = JSON.parse(localStorage.getItem(k)); if (g?.v === VERSION && g.now) out.push(g); } catch { /* kapot: overslaan */ }
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }
  const remove = (id) => { try { localStorage.removeItem(KEY + id); } catch { /* opslag geblokkeerd */ } };

  function write() {
    const put = () => localStorage.setItem(KEY + game.id, JSON.stringify(game));
    try { put(); } catch {
      // Opslag vol: eerst de eerdere beurten van dit potje laten vallen. Lukt het dan nog niet, dan blijft de vorige stand staan
      game.turns = game.turns.slice(-1);
      try { put(); } catch (err) { console.warn("Het potje kon niet bewaard worden:", err); return false; }
    }
    return true;
  }

  // ---------- Bewaren ----------
  function calm() {
    return gameStarted && withPhones && performance.now() > quietUntil && builds.size > 0
      && (phase === "setup" || phase === "roll" || phase === "rolled") && !busyReason("save");
  }

  function snapshot() {
    return {
      tiles: model.tiles.map((t) => ({ id: t.id, terrain: t.terrain, variant: t.variant, number: t.number ?? null, ...(t.vstart != null ? { vstart: t.vstart } : {}) })),
      treasures: Treasures.save(),
      builds: [...builds], knights: [...knights], improvements: [...improvements], defenders: [...defenders],
      metros: [...metros], progUsed: [...progUsed], goldUsed: [...goldUsed],
      metroPending, knightPending, merchant, alchemist, progDraw, treasureRoads,
      phase, turnOrder, turnIndex, turnSerial, turnNo, setupQueue, setupPos, startRolls,
      lastRoll, devTurn, shipMoveTurn, pirateTurn,
      rover: Rover.tile, pirate: Pirate.hex, kraken: Kraken.hex, giants: Reus.levels(),
      fort: Burcht.state, fortSkip, flood, storm, trader, feast, fury, honey, draak,
      barbarians: { pos: Barbarians.pos, attacks: Barbarians.attacks },
      dev: DevCards.save(), cards: Cards.save(),
      points: Object.fromEntries(gameConfig.players.map((p) => [p.seat, pointsOf(p.seat)])), // alleen voor de lijst
      seat: curSeat(),
      stats: Stats.save(), stealPending, stealAsks, winner, laars,
    };
  }
  const turnKey = (s) => (s.phase === "setup" ? `opbouw ${s.setupPos}` : `beurt ${s.turnNo}`);

  function tick() {
    if (!game || !calm()) return;
    const now = snapshot(), json = JSON.stringify(now);
    if (json === last) return;
    if (!game.turns.length || turnKey(game.turns[game.turns.length - 1]) !== turnKey(now)) {
      game.turns.push(JSON.parse(json));
      game.turns = game.turns.slice(-MAX_TURNS);
    }
    game.now = JSON.parse(json);
    game.code = api.room;
    game.savedAt = Date.now();
    if (!write()) return;
    last = json;
    for (const old of list().slice(MAX_GAMES)) if (old.id !== game.id) remove(old.id);
  }
  setInterval(tick, 1000);
  window.addEventListener("pagehide", tick);

  // ---------- Vanuit main.js ----------
  // Begin van een potje: geeft het bewaarde potje terug als dat verder gaat, anders null
  function begin() {
    const saved = pending;
    pending = null;
    last = "";
    quietUntil = performance.now() + SETTLE_MS;
    if (!withPhones) { game = null; return null; }
    game = { v: VERSION, id: saved?.id ?? Date.now().toString(36), started: saved?.started ?? Date.now(), savedAt: Date.now(), code: api.room,
      base: copy({ map: boardMap, config: gameConfig, diceMode, harbors: model.harbors, fish: FishGrounds.raw(model) }), now: null, turns: saved?.turns ?? [] };
    return saved;
  }
  function end() {
    tick();
    game = null;
    renderButton();
  }
  // Terug vanuit de lobby: true = er stond een bewaard potje klaar
  function cancel() {
    const was = Boolean(pending);
    pending = null;
    return was;
  }

  // newBoard(saved): het bord is net gemaakt (zelfde kaart, dus dezelfde tegel-, hoekpunt- en rand-id's)
  function layTiles(m, saved) {
    const byId = new Map(saved.tiles.map((t) => [t.id, t]));
    for (const t of m.tiles) {
      if (!byId.has(t.id)) throw new Error(`Bewaard potje past niet op het bord: tegel ${t.id}`);
      Object.assign(t, byId.get(t.id));
    }
    m.harbors = copy(saved.harbors);
    FishGrounds.restore(m, copy(saved.fish));
  }

  function restore(s) {
    const fill = (map, entries) => { map.clear(); for (const [k, v] of copy(entries)) map.set(k, v); };
    fill(builds, s.builds); fill(knights, s.knights); fill(improvements, s.improvements); fill(defenders, s.defenders);
    metros.splice(0, 3, ...s.metros);
    progUsed.clear(); s.progUsed.forEach((id) => progUsed.add(id));
    goldUsed.clear(); (s.goldUsed ?? []).forEach((seat) => goldUsed.add(seat));
    ({ metroPending, knightPending, merchant, alchemist, progDraw, lastRoll, turnOrder, setupQueue, startRolls } = copy(s));
    ({ treasureRoads, phase, turnIndex, turnSerial, turnNo, setupPos, devTurn, shipMoveTurn, pirateTurn } = s);
    buildHistory = []; // "Terug" werkt niet voorbij het bewaren
    stealPending = s.stealPending ? copy(s.stealPending) : null;
    stealAsks = copy(s.stealAsks ?? []);
    winner = s.winner ? copy(s.winner) : null;
    laars = s.laars ?? null;
    lockUntil = 0;
    DevCards.restore(s.dev);
    Barbarians.restore(s.barbarians);
    Reus.restore(s.giants);
    Burcht.restore(s.fort, model);
    fortSkip = s.fortSkip ?? null;
    if (s.flood) flood = copy(s.flood); // tekenen: Tsunami.restore in startGame()
    if (s.storm) storm = copy(s.storm); // tekenen: Tornado.restore in startGame()
    if (s.trader) trader = copy(s.trader); // tekenen: Koopschip.restore in startGame()
    if (s.feast) feast = copy(s.feast);
    if (s.honey) honey = copy(s.honey); // tekenen: Honing.sync in startGame()
    if (s.fury) fury = copy(s.fury);    // tekenen: furyShow in startGame()
    if (s.draak) draak = copy(s.draak); // tekenen: Samen.draw in startGame()
    if (merchant) Progress.renderMerchant(model, merchant, playerBySeat(merchant.seat)?.color);
    renderStartRolls();
    updatePoints();
    renderPieces();
    Treasures.renderMarkers();
    sendBoardToHost();
  }

  // De spelershoeken staan op hun plek: kaarten terug, gegooide tegels weer gemarkeerd, timer opnieuw vol
  function layCards(s) {
    if (phase === s.phase && turnSerial === s.turnSerial) {
      Cards.restore(model, s.cards);
      if (phase === "rolled") {
        const sum = lastRoll.sum;
        if (sum !== 7) {
          Board.setRolled($("tokens"), model, model.tiles.filter((t) => Board.hits(t, sum) && pays(t.id)).map((t) => t.id), sum);
          FishGrounds.setRolled($("tokens"), model, sum);
        }
        if (gameConfig.timer.enabled) startTimer();
      }
    }
    DevCards.relayout();
  }

  // ---------- Verder spelen (hoofdmenu) ----------
  // step 0 = laatste stand, 1.. = begin van een eerdere beurt
  const states = (g) => [g.now, ...[...g.turns].reverse().filter((t) => JSON.stringify(t) !== JSON.stringify(g.now))];

  function resume(g, step) {
    const s = states(g)[step], keep = g.turns.findIndex((t) => turnKey(t) === turnKey(s)) + 1;
    // Vanaf een eerdere beurt = een nieuw potje in de lijst, zodat de laatste stand niet verloren gaat
    const saved = { ...copy(g.base), ...copy(s), code: g.code, id: step ? undefined : g.id, started: g.started, turns: copy(g.turns.slice(0, keep)) };
    withPhones = true;
    diceMode = saved.diceMode;
    applyConfig(saved.config);
    try { newBoard(saved); } catch (err) {
      console.error(err);
      newBoard();
      return false;
    }
    pending = saved;
    setOpen(false);
    openLobby(saved);
    return true;
  }

  function when(ms) {
    const d = new Date(ms), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const ago = Math.round((day(new Date()) - day(d)) / 86400000);
    const date = ago === 0 ? "vandaag" : ago === 1 ? "gisteren" : d.toLocaleDateString("nl-NL", { day: "numeric", month: "long" });
    return `${date} ${d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`;
  }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (cls, text, label, fn) => { const b = el("button", cls, text); b.type = "button"; if (label) b.title = label, b.setAttribute("aria-label", label); b.addEventListener("click", fn); return b; };

  function card(g) {
    const li = el("li", "sv-game"), all = states(g), cfg = g.base.config;
    let step = 0;
    const info = el("div", "sv-info"), players = el("div", "sv-players"), points = {};
    for (const p of cfg.players) {
      const s = el("span", "sv-player");
      const hex = el("i", "sv-hex");
      hex.style.background = p.color;
      s.append(hex, el("span", "", p.name), points[p.seat] = el("b", ""));
      players.append(s);
    }
    info.append(players, el("div", "sv-meta", [cfg.coop ? "Samenwerken" : cfg.expansion === "bb" ? "Burchten en Barbaren" : "Basisspel", g.base.map ? g.base.map.name || "Eigen kaart" : "Standaardbord", when(g.savedAt)].join(" · ")));
    const out = el("output", "sv-step");
    const older = button("", "−", "Een beurt eerder", () => set(step + 1)), newer = button("", "+", "Een beurt later", () => set(step - 1));
    const stepper = el("div", "mm-stepper sv-stepper");
    stepper.append(older, out, newer);
    function set(n) {
      step = n;
      const s = all[step], who = cfg.players.find((p) => p.seat === s.seat)?.name ?? "";
      out.replaceChildren(el("b", "", s.phase === "setup" ? "Opbouw" : `Beurt ${s.turnNo}`), el("small", "", step ? `begin, ${who}` : `laatste stand, ${who}`));
      older.disabled = step >= all.length - 1;
      newer.disabled = step === 0;
      for (const p of cfg.players) points[p.seat].textContent = cfg.coop ? "" : s.points[p.seat] ?? 0;
    }
    set(0);
    const go = button("mm-btn pri", "Verder", "", () => {
      if (!resume(g, step)) { go.disabled = true; go.textContent = "Lukt niet"; }
    });
    // Weggooien: twee keer klikken
    let sure = 0;
    const del = button("mm-btn sv-del", "×", "Potje weggooien", () => {
      if (!sure) {
        del.textContent = "Weg?";
        sure = setTimeout(() => { sure = 0; del.textContent = "×"; }, 3000);
        return;
      }
      clearTimeout(sure);
      remove(g.id);
      render();
      renderButton();
    });
    li.append(info, stepper, go, del);
    return li;
  }

  const box = $("screen-resume");
  function render() {
    const games = list();
    $("resume-list").replaceChildren(...games.map(card));
    if (!games.length) setOpen(false);
  }
  function setOpen(on) {
    box.classList.remove("no-fade");
    box.classList.toggle("hidden", !on);
  }
  function renderButton() { $("btn-resume").hidden = !list().length; }

  $("btn-resume").addEventListener("click", () => { render(); setOpen(true); });
  $("btn-resume-close").addEventListener("click", () => setOpen(false));
  box.addEventListener("click", (e) => { if (e.target === box) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  renderButton();

  const api = { begin, end, cancel, layTiles, restore, layCards, tick, list, calm, room: null, get started() { return game?.started ?? null; } }; // started: kenmerk van dit potje, null op het testbord
  return api;
})();
