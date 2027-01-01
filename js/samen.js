// Samenwerken: de regels van "De Draak van Gennep". Laadt na main.js en gebruikt de spelstand daar (draak, builds, ...).
// Tekenen en de kaart: js/draak.js. Uitleg en keuzes: docs/samen.md.
//
// draak (main.js) = { lair, isle, pos, track, life, max, fires, skip }: spoor, levens, brandende tegels, en wat deze worp niets gaf.
// Alle spelers winnen of verliezen samen: punten, speciale kaarten, struikrover en de speciale evenementen doen niet mee.
const Samen = (() => {
  const LIFE_PER_PLAYER = 4, TRACK = { 3: 30, 4: 26 }; // doorgerekend: ruwweg de helft van de potjes gewonnen
  const LEVEL = { makkelijk: 4, gewoon: 0, moeilijk: -3 }; // stappen erbij of eraf
  const HIT_WAIT_MS = 2500; // na de laatste treffer: zo lang kan de host nog Terug kiezen

  // De instellingen van het menu, maar dan voor dit scenario
  const config = (c) => ({ ...c, coop: "draak", expansion: "basis", tsunami: false, supervulkaan: false, kraken: false, tornado: false, koopschip: false, dorpsfeest: false });

  function fresh() {
    const n = gameConfig.players.length, track = (TRACK[n] ?? TRACK[4]) + (LEVEL[gameConfig.coopLevel] ?? 0);
    return { ...boardMap.draak, pos: 0, track, life: LIFE_PER_PLAYER * n, max: LIFE_PER_PLAYER * n, fires: [], skip: [] };
  }
  // Nieuw potje (startGame). Een bewaard potje zet draak daarna zelf terug (js/autosave.js)
  function start() {
    draakBusy = false;
    Draak.hide();
    draak = isCoop() ? fresh() : null;
  }
  // Alvast de balken links en rechts (applyConfig): newBoard() houdt er ruimte voor vrij
  function preview() {
    const n = gameConfig.players.length;
    Draak.hud(isCoop() ? { pos: 0, track: TRACK[n] ?? TRACK[4], life: 4 * n, max: 4 * n } : null);
  }
  // Elk potje een andere draak: de soorten om de beurt, en een kleur die de laatste vijf keer niet geweest is.
  // n draken (voor een later scenario): allemaal een andere kleur. Ligt vast in de spelstand, dus Verder spelen houdt dezelfde
  const LOOK_KEY = "hexbord-draken"; // laatste kleuren en soort
  function looks(n) {
    let past = {};
    try { past = JSON.parse(localStorage.getItem(LOOK_KEY)) ?? {}; } catch { /* nog niets, of opslag geblokkeerd */ }
    const recent = Array.isArray(past.colors) ? past.colors : [], out = [];
    let kind = DraakArt.KINDS.indexOf(past.kind);
    if (kind < 0) kind = Math.floor(Math.random() * DraakArt.KINDS.length);
    for (let i = 0; i < n; i++) {
      const fresh = DraakArt.COLORS.filter((c) => !recent.slice(-5).includes(c));
      kind = (kind + 1) % DraakArt.KINDS.length;
      out.push({ kind: DraakArt.KINDS[kind], color: pickOf(fresh) });
      recent.push(out[i].color);
    }
    try { localStorage.setItem(LOOK_KEY, JSON.stringify({ kind: DraakArt.KINDS[kind], colors: recent.slice(-5) })); } catch { /* opslag geblokkeerd */ }
    return out;
  }
  // Ook voor een bewaard potje van voor de echte draken
  const ensureNests = () => { draak.nests ??= looks(1).map((look) => ({ lair: draak.lair, ...look })); };
  const draw = () => { if (draak) { ensureNests(); Draak.show(draak); check(); } };

  // ---------- Kampen ----------
  const onIsle = (vid) => Boolean(boardMap?.draak) && Boolean(vertexById(vid)?.tileIds.some((id) => boardMap.draak.isle.includes(id)));
  const hasCamp = (seat) => [...builds].some(([id, b]) => b.seat === seat && (b.kind === "dorp" || b.kind === "stad") && onIsle(id));
  const missing = () => gameConfig.players.filter((p) => !hasCamp(p.seat));
  const names = (list) => new Intl.ListFormat("nl").format(list.map((p) => p.name));

  // ---------- Aanvallen ----------
  // Mag deze speler een treffer geven (aanval of ridderkaart)? null = ja, anders de reden
  function mayHit(seat) {
    if (phase !== "roll" && phase !== "rolled") return "Aanvallen kan pas na de opbouw";
    if (!draak || draak.life <= 0) return "De draak is al verslagen";
    if (DevCards.busy) return "Even wachten: er wordt een kaart gespeeld";
    if (!hasCamp(seat)) return `${playerBySeat(seat)?.name} heeft nog geen dorp op het vuureiland`;
    const rest = missing();
    if (draak.life === 1 && rest.length) return `De laatste treffer kan pas als ook ${names(rest)} een dorp op het vuureiland ${rest.length > 1 ? "hebben" : "heeft"}`;
    return null;
  }
  function hit(player) {
    if (!draak || draak.life <= 0) return;
    draak.life--;
    Draak.show(draak);
    Draak.strike(draak.lair, player.color);
    check();
    broadcastState();
  }
  // Host-bericht attack: de speler betaalt zelf 1 erts, 1 wol en 1 graan
  function attack() {
    const cur = currentPlayer(), no = mayHit(cur?.seat);
    if (no) { rejectHost(no); return; }
    buildHistory.push({ hit: true, turn: turnSerial, roads: treasureRoads });
    hit(cur);
    sendBuilds();
  }
  const undoHit = () => { draak.life = Math.min(draak.max, draak.life + 1); Draak.show(draak); };
  const hitThisTurn = () => buildHistory.some((h) => h.hit && h.turn === turnSerial);

  // ---------- Het spoor en het vuur ----------
  // Na elke volle ronde een stap (endTurn: turnNo is al opgehoogd en begint bij 1)
  function round() {
    if (!draak) return;
    draak.skip = [];
    if (turnNo > 1 && (turnNo - 1) % turnOrder.length === 0) { draak.pos++; Draak.show(draak); check(); }
  }
  // Een 7: een stap erbij, en de draak zet een bebouwde tegel in brand (vanaf de helft van het spoor twee)
  async function seven() {
    const game = gameSerial, alive = () => gameStarted && gameSerial === game && draak;
    draakBusy = true;
    draak.pos++;
    Draak.show(draak);
    broadcastState();
    await pause(900);
    if (!alive()) return;
    const ids = targets(draak.pos * 2 >= draak.track ? 2 : 1);
    const burn = (id) => { if (alive() && !draak.fires.includes(id)) { draak.fires.push(id); Draak.show(draak); } };
    await within(8000, () => Draak.breathe(draak.lair, ids, burn), Draak.stop);
    if (!alive()) return;
    ids.forEach(burn); // ook als de animatie is overgeslagen
    draakBusy = false;
    check();
    broadcastState();
  }
  // Eerst een speler loten en dan een van zijn tegels, zodat niemand vaker aan de beurt is omdat hij meer gebouwd heeft
  function targets(n) {
    const out = [];
    while (out.length < n) {
      const per = gameConfig.players.map((p) => model.tiles.filter((t) => t.number != null && !draak.fires.includes(t.id) && !out.includes(t.id)
        && t.vertexIds.some((v) => { const b = builds.get(v); return b?.seat === p.seat && (b.kind === "dorp" || b.kind === "stad"); })).map((t) => t.id)).filter((l) => l.length);
      if (!per.length) break;
      out.push(pickOf(pickOf(per)));
    }
    return out;
  }
  // Er is gegooid (giveResources): een brandende tegel met dit getal geeft nu niets, en daarna is het vuur uit
  function rolled(sum) {
    if (!draak) return [];
    draak.skip = draak.fires.filter((id) => model.tiles.find((t) => t.id === id)?.number === sum);
    if (draak.skip.length) {
      draak.fires = draak.fires.filter((id) => !draak.skip.includes(id));
      later(() => { if (draak) Draak.show(draak); }, 2500);
    }
    return draak.skip;
  }

  // ---------- Einde ----------
  // Verslagen of te laat? Ook na Verder spelen. Even wachten, zodat iedereen het ziet gebeuren (en Terug nog kan)
  function check() {
    if (!draak || winner) return;
    if (draak.life <= 0) later(() => { if (draak?.life <= 0) end("won"); }, HIT_WAIT_MS);
    else if (draak.pos >= draak.track) { draakBusy = true; later(() => { draakBusy = false; end("lost"); }, HIT_WAIT_MS); }
  }
  // Gewonnen en verloren hebben elk drie eindes (js/draak-einde.js): loten, maar nooit hetzelfde als de vorige keer
  const END_KEY = "hexbord-draak-einde"; // { won, lost }: het laatste einde
  function pickEnd(result) {
    let past = {};
    try { past = JSON.parse(localStorage.getItem(END_KEY)) ?? {}; } catch { /* nog niets, of opslag geblokkeerd */ }
    const end = pickOf(DraakEinde.ENDS[result].filter((e) => e !== past[result]));
    try { localStorage.setItem(END_KEY, JSON.stringify({ ...past, [result]: end })); } catch { /* opslag geblokkeerd */ }
    return end;
  }
  function end(result) {
    if (winner) return;
    stopTimer();
    setSideMenu(false);
    winner = { seat: null, turn: turnSerial, points: 0, coop: result, step: "kroon" };
    Draak.finish(result, pickEnd(result), { players: gameConfig.players, isle: draak.isle });
    Winner.refresh();
  }

  // Voor de host
  const state = () => (draak ? { life: draak.life, max: draak.max, pos: draak.pos, track: draak.track, fires: draak.fires, lair: draak.lair, busy: draakBusy,
    camps: gameConfig.players.filter((p) => hasCamp(p.seat)).map((p) => p.seat) } : null);

  return { config, start, preview, draw, onIsle, hasCamp, mayHit, hit, attack, undoHit, hitThisTurn, round, seven, rolled, state, looks, pickEnd };
})();
