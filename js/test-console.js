// Testconsole (alleen op het testbord): toets T opent een invoerregel midden op het scherm waarin je een monster, ramp,
// lichtdans, weer of zeedier meteen afspeelt, of een tegel verandert. Alles loopt via de echte spelroute (main.js), dus de
// stand en de host kloppen daarna ook. Nieuwe opdracht? Eén regel in COMMANDS; run() geeft een tekst terug als het niet kan.
//   subs = wat er achter de naam kan staan (tegel hout, gooi 8), als functie als het pas in het potje vaststaat
//   tab = blad onder de knop "Alles"; also = andere woorden waarop je hem vindt; any = mag ook als het spel even stilligt
// Gebruikt net als js/stress-test.js de variabelen van main.js en laadt daarna.
const TestConsole = (() => {
  const NAMES = {
    dwaalbos: "Dwaalbos", burcht: "Piratenburcht", vulkaan: "Vulkaan", roulette: "Roulette", honing: "Honingboom", reus: "Slapende Reus", goud: "Goud", meer: "Meer",
    hout: "Hout", wol: "Wol", graan: "Graan", steen: "Steen", erts: "Erts", woestijn: "Woestijn",
  };
  const BARE = new Set(["woestijn", "meer", "burcht"]); // zonder gewoon fiche
  const OMEN_MS = 4500; // zo lang zie je het voorteken
  const ROWS = 6;

  const TABS = ["Monsters", "Worp en tegels", "Sfeer", "Lichtdansen"];
  const BIRDS = { meeuw: "een vlucht meeuwen", gans: "ganzen in een strakke V", zwaan: "een paar zwanen", aalscholver: "aalscholvers achter elkaar", ooievaar: "zwevende ooievaars" };
  const COMMANDS = [
    { name: "tsunami", tab: 0, info: "de zee trekt zich terug, daarna de golf", also: ["vloedgolf"], run: tsunami },
    { name: "tornado", tab: 0, info: "eerst de wolk, daarna de tocht en de kaarten", also: ["windhoos", "storm"], run: tornado },
    { name: "koopmansschip", tab: 0, info: "belboei, aanleggen en ruilen; nog eens = het vaart weg", also: ["schip", "koopman", "ruilen"], run: koopschip },
    { name: "feest", tab: 0, info: "dorpsfeest met vuurwerk en een kaart naar keuze", also: ["dorpsfeest", "vuurwerk"], run: () => feest(), title: "Feest",
      subs: () => (gameConfig?.players ?? []).map((p) => ({ arg: clean(p.name), label: p.name, info: `feest bij ${p.name}`, run: () => feest(p.seat) })) },
    { name: "dwaalbos", tab: 0, info: "het bos ruilt van plek met een buurtegel", run: dwaalbos },
    { name: "roulette", tab: 0, info: "het rad draait, met een nieuw getal", also: ["rad", "wiel"], run: roulette },
    { name: "honing", tab: 0, info: "de boom vol potten, daarna de honingknal", also: ["honingboom", "bijen"], run: () => honing(3), title: "Honingboom",
      subs: [1, 2, 3].map((n) => ({ arg: `${n}`, info: `knal met ${n} ${n === 1 ? "pot" : "potten"}`, run: () => honing(n) })) },
    { name: "burcht", tab: 0, info: "het kanon komt omhoog en vuurt", also: ["piratenburcht", "kanon"], run: burcht },
    { name: "vulkaan", tab: 0, info: "uitbarsting op een willekeurige hoek", run: () => vulkaan(), title: "Vulkaan op hoek",
      subs: [1, 2, 3, 4, 5, 6].map((n) => ({ arg: `${n}`, info: `de rots valt op hoek ${n}`, run: () => vulkaan(n) })) },
    { name: "reus", tab: 0, info: "de reus wordt wakker en husselt de getallen", run: reus },
    { name: "kraken", tab: 0, info: "grijpt een boot, raak of mis", run: () => kraken(), title: "Kraken",
      subs: [{ arg: "raak", info: "de boot gaat de diepte in", run: () => kraken(true) }, { arg: "mis", info: "de boot blijft drijven", run: () => kraken(false) }] },
    { name: "draak", tab: 0, info: "spuwt vuur op een tegel (bij Samenwerken)", run: () => draakTest(), title: "Draak",
      subs: () => DraakArt.KINDS.flatMap((kind) => DraakArt.COLORS.map((color) => ({ arg: `${kind} ${color}`, info: `${kind === "drie" ? "driekoppige" : "opgerolde"} draak in ${color}`, run: () => draakTest({ kind, color }) }))) },
    { name: "drakeneinde", tab: 0, info: "een einde van Samenwerken, alleen beeld; nog eens = weg", run: () => draakEinde(), title: "Drakeneinde",
      subs: () => Object.entries(DraakEinde.ENDS).flatMap(([result, list]) => list.map((end) => ({ arg: end, info: result === "won" ? "gewonnen" : "verloren", run: () => draakEinde(result, end) }))) },
    { name: "noormannen", tab: 0, info: "het schip vaart naar de poort en valt aan", run: noormannen },
    { name: "gooi", tab: 1, info: "gooi een vast getal", fill: true, title: "Gooien",
      subs: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({ arg: `${n}`, info: n === 7 ? "daarna de struikrover verzetten" : `iedereen krijgt zijn opbrengst van de ${n}`, run: () => gooi(n) })) },
    { name: "tegel", tab: 1, info: "verander een tegel", fill: true, title: "Tegel veranderen",
      subs: Object.entries(NAMES).map(([kind, label]) => ({ arg: kind, info: `klik daarna een tegel aan: ${label}`, run: () => startPick(kind) })) },
    { name: "weer", tab: 2, info: "ander weer boven het eiland", fill: true, any: true, title: "Weer",
      subs: [["helder", "een paar wolken"], ["bewolkt", "veel wolkenschaduwen"], ["bui", "regen boven het eiland", "regen"], ["mist", "mistslierten boven zee"]]
        .map(([arg, info, ...also]) => ({ arg, info, also, any: true, run: () => { Weather.debug.now(arg); } })) },
    { name: "walvis", tab: 2, info: "komt boven in de open zee", any: true, run: () => animal("walvis"), title: "Walvis",
      subs: [["spuit", "spuit twee keer en duikt"], ["staart", "slaat met zijn staart op het water"], ["wit", "de zeldzame witte walvis"]]
        .map(([arg, info]) => ({ arg, info, any: true, run: () => animal("walvis", arg) })) },
    { name: "dolfijnen", tab: 2, info: "een groepje springt langs", any: true, run: () => animal("dolfijnen") },
    { name: "vissen", tab: 2, info: "een school onder water", any: true, run: () => animal("vissen") },
    { name: "vogels", tab: 2, info: "een vlucht trekt over", any: true, run: () => animal("vogels"), title: "Vogels",
      subs: Object.entries(BIRDS).map(([arg, info]) => ({ arg, info, any: true, run: () => animal("vogels", arg) })) },
    { name: "winnaar", tab: 2, info: "wie aan de beurt is wint: telling, kroon, knoppen", also: ["kroon"], run: () => { Winner.test(); }, title: "Winnaar",
      subs: () => (gameConfig?.players ?? []).map((p) => ({ arg: clean(p.name), label: p.name, info: `${p.name} wint`, run: () => { Winner.test(p.seat); } })) },
    { name: "dans", tab: 3, info: "willekeurige lichtdans op een willekeurig getal", also: ["lichtdans"], run: () => dance(), title: "Lichtdans",
      subs: Glow.dances.map((d) => ({ arg: d, info: "lichtdans op een willekeurig getal", run: () => dance(d) })) },
    { name: "donker", tab: 3, info: "willekeurige donkere dans van de 7", run: () => darkDance(), title: "Donkere dans",
      subs: Glow.SEVENS.map(({ name }) => ({ arg: name.toLowerCase(), label: name, info: "donkere dans, eindigt bij de struikrover", run: () => darkDance(name) })) },
  ];
  const subsOf = (c) => (typeof c.subs === "function" ? c.subs() : c.subs ?? []).map((s) => ({ ...s, name: `${c.name} ${s.arg}` }));

  const tileOf = (id) => model.tiles.find((t) => t.id === id);
  const near = (t) => model.tiles.filter((o) => Hex.distance(o, t) === 1);

  // ---------- Kan het nu? ----------
  let laidUntil = 0; // burcht en reus komen na het leggen eerst op (canvas neemt het plaatje over)
  function waiting(any = false) {
    if (!document.body.classList.contains("board-settled")) return "het bord wordt neergelegd";
    if (any) return null; // sfeer waar het spel niets van merkt
    if (phase !== "roll" && phase !== "rolled") return "het spel is nog niet zover";
    if (performance.now() < laidUntil) return "de tegel wordt neergelegd";
    return busyReason("calm")?.text ?? null;
  }

  // ---------- Afspelen ----------
  function tsunami() {
    if (flood.step !== "voor") {
      const tiles = Tsunami.pick(model, flood.last, (id) => id === Burcht.broken);
      if (!tiles) return "nergens een stuk kust aan open zee";
      if (flood.step || flood.silt) Tsunami.stop(); // vorige golf of slib: meteen weg
      Object.assign(flood, { step: "voor", tiles, last: tiles, left: 0, silt: null, next: turnNo + between(FLOOD_GAP) });
      Tsunami.omen(model, tiles);
    }
    floodBusy = true;
    broadcastState();
    safely(async () => {
      const game = gameSerial;
      await pause(OMEN_MS);
      if (gameStarted && gameSerial === game && floodBusy) await floodStrike();
    }, () => { floodBusy = false; });
  }

  function tornado() {
    if (storm.step !== "voor") {
      if (!stormPlan()) return "er woont nog niemand op het eiland";
      Tornado.omen(model, storm.near);
    }
    stormBusy = true;
    broadcastState();
    safely(async () => {
      const game = gameSerial;
      await pause(OMEN_MS - 2000); // stormStrike wacht zelf ook 2 tellen
      if (gameStarted && gameSerial === game && stormBusy) await stormStrike();
    }, () => { stormBusy = false; });
  }

  function koopschip() {
    if (trader.step === "ligt") { traderLeave(); broadcastState(); return undefined; }
    if (trader.step !== "voor") {
      if (!traderPlan()) return "er woont niemand bij een haven waar het schip kan liggen";
      Koopschip.omen(trader.at);
      broadcastState();
    }
    safely(async () => {
      const game = gameSerial;
      await pause(OMEN_MS);
      if (gameStarted && gameSerial === game && trader.step === "voor") { traderTurn(); broadcastState(); }
    }, () => {});
    return undefined;
  }

  function feest(seat = curSeat()) {
    if (!gameConfig.dorpsfeest) return "het dorpsfeest staat uit bij de speciale evenementen";
    if (!feastHomes(seat).length) return "deze speler woont nog nergens";
    feast[seat] = FEAST_AFTER;
    safely(() => feastTurn(0), () => { feastBusy = false; Feest.stop(); });
    return undefined;
  }

  // Alleen het beeld: geen stap op het spoor en er blijft niets branden
  function draakTest(look) {
    if (!draak?.nests) return "geen draak op dit bord, start eerst Samenwerken";
    if (look) { Object.assign(draak.nests[0], look); Draak.show(draak); return undefined; }
    const ids = [...draak.fires, ...model.tiles.filter((t) => t.number != null).map((t) => t.id)];
    draakBusy = true;
    broadcastState();
    safely(() => Draak.breathe(draak.lair, [ids[Math.floor(Math.random() * ids.length)]], () => {}), () => { draakBusy = false; });
    return undefined;
  }

  function draakEinde(result, end) {
    if (!draak?.nests) return "geen draak op dit bord, start eerst Samenwerken";
    if (winBusy()) return "het potje is al klaar";
    if (!end && DraakEinde.on) { Draak.finish(null); Draak.show(draak); return undefined; }
    if (!end) { result = draak.life <= 0 || Math.random() < 0.5 ? "won" : "lost"; end = pickOf(DraakEinde.ENDS[result]); }
    Draak.show(result === "won" ? { ...draak, life: 0 } : draak); // gewonnen: hij ligt versteend
    Draak.finish(result, end, { players: gameConfig.players, isle: draak.isle });
    return undefined;
  }

  function dwaalbos() {
    const all = model.tiles.filter((t) => t.terrain === "dwaalbos");
    if (!all.length) return "geen Dwaalbos op dit bord, typ eerst: tegel dwaalbos";
    const t = all.find((o) => !isWet(o.id) && wanderTargets(o).length);
    if (!t) return "het Dwaalbos kan nu met geen enkele buurtegel ruilen";
    safely(async () => {
      const game = gameSerial;
      await wanderForests(t.number, 0);
      if (gameStarted && gameSerial === game) Board.setRolled($("tokens"), model, []); // er is niet echt gegooid
    }, stopWander);
  }

  function roulette() {
    const all = model.tiles.filter((t) => t.terrain === "roulette");
    if (!all.length) return "geen roulettetegel op dit bord, typ eerst: tegel roulette";
    const t = all.find((o) => o.id !== Rover.tile && pays(o.id));
    if (!t) return "de roulettetegel kan nu niet draaien (struikrover, water of kapot)";
    safely(async () => {
      const game = gameSerial;
      await spinRoulettes(t.number, 0);
      if (gameStarted && gameSerial === game) Board.setRolled($("tokens"), model, []); // er is niet echt gegooid
    }, stopRoulette);
  }

  function honing(pots) {
    const all = model.tiles.filter(Honing.isTree);
    if (!all.length) return "geen Honingboom op dit bord, typ eerst: tegel honing";
    const t = all.find((o) => o.id !== Rover.tile && pays(o.id) && honeyShare(o, 1).length);
    if (!t) return "de Honingboom kan nu niets geven (niemand woont eraan, struikrover, water of kapot)";
    const same = all.filter((o) => o !== t && o.number === t.number).map((o) => [o.id, honey.n[o.id] ?? 0]);
    honey.n[t.id] = pots;
    for (const [id] of same) honey.n[id] = 0; // alleen deze boom
    Honing.sync(model, honey.n);
    safely(async () => {
      await harvestHoney(t.number, 1500); // eerst de volle raten laten zien
      for (const [id, n] of same) honey.n[id] = n;
      Honing.sync(model, honey.n);
    }, stopHoney);
  }

  function burcht() {
    if (!Burcht.state) return "geen Piratenburcht op dit bord, typ eerst: tegel burcht";
    const numbers = Burcht.state.n.filter((n, i) => !Burcht.state.hit[i]); // staat het kanon al klaar, dan alleen het schot
    fortSkip = null; // geen worp, dus er hoeft geen tegel te herstellen
    safely(async () => {
      const game = gameSerial;
      for (const n of numbers) if (gameStarted && gameSerial === game) await fortTurn(n, 0);
    }, () => { fortBusy = ""; });
  }

  // Eén vulkaan barst uit (met lavasteen); n = vaste hoek
  function vulkaan(n = null) {
    const all = model.tiles.filter((t) => t.terrain === "vulkaan");
    if (!all.length) return "geen vulkaan op dit bord, typ eerst: tegel vulkaan";
    const t = all.find((o) => eruptingVolcanoes(o.number).includes(o));
    if (!t) return "de vulkaan kan nu niet uitbarsten (struikrover, water of kapot)";
    const corner = Volcano.debug.corner;
    volcanoBusy = true;
    if (n) Volcano.debug.corner = n;
    safely(() => eruptVolcanoes(t.number), stopVolcano).finally(() => { Volcano.debug.corner = corner; });
  }

  function reus() {
    const all = model.tiles.filter((t) => t.terrain === "reus");
    if (!all.length) return "geen Slapende Reus op dit bord, typ eerst: tegel reus";
    const t = all.find((o) => giantNeighbours(o).length > 1);
    if (!t) return "de reus heeft geen buurtegels met getallen om te husselen";
    giantDue = [t.id];
    giantBusy = true;
    broadcastState();
    safely(wakeGiants, () => { giantBusy = false; });
  }

  // Zeevak met een boot van een ander die hij mag pakken, liefst met maar één boot (dan hoeft niemand te kiezen)
  function krakenSpot() {
    const prey = krakenPrey();
    return krakenKeys().filter((k) => prey.has(k)).sort((a, b) => prey.get(a).length - prey.get(b).length)[0] ?? null;
  }
  // Nog geen boot om te grijpen: leg er een van een tegenstander neer, het liefst aan zijn eigen dorp of straat
  function layBoat() {
    const own = (vid, seat) => builds.get(vid)?.seat === seat || Rules.ownEdgesAt(rulesView(), vid, seat).length > 0;
    const edges = allEdges().filter((e) => isSeaEdge(e) && !builds.has(e.id) && !Treasures.at([e.a, e.b]).length).sort(() => Math.random() - 0.5);
    const others = gameConfig.players.filter((p) => p.seat !== curSeat());
    const list = others.flatMap((p) => edges.map((e) => ({ e, seat: p.seat, near: own(e.a, p.seat) || own(e.b, p.seat) }))).sort((a, b) => b.near - a.near);
    for (const { e, seat } of list) {
      builds.set(e.id, { kind: "boot", seat, turn: turnSerial });
      if (krakenSpot()) { piecesChanged(); return true; }
      builds.delete(e.id);
    }
    return false;
  }
  function kraken(hit = null) {
    let laid = false;
    if (!krakenSpot() && !(laid = layBoat())) return "er is geen plek voor een boot die de Kraken kan grijpen";
    const key = krakenSpot(), old = Kraken.debug.hit;
    if (hit != null) Kraken.debug.hit = hit;
    krakenBusy = true;
    broadcastState();
    safely(async () => {
      const game = gameSerial;
      if (laid) await pause(1200); // eerst ziet iedereen de boot
      if (gameStarted && gameSerial === game) await krakenAttack(key);
    }, () => { krakenBusy = false; cancelKraken(); }).finally(() => { Kraken.debug.hit = old; });
  }

  // Schip in één keer tot vlak voor de poort, dan de laatste stap: de aanval. Klaar als het schip terugvaart
  function noormannen() {
    if (!isBB()) return "alleen met Burchten en Barbaren (kies die bij Uitbreiding)";
    shipBusy = true;
    broadcastState();
    safely(async () => {
      const game = gameSerial;
      if (Barbarians.pos < 6) { Barbarians.debug.to(6); await pause(Barbarians.SAIL_MS + 300); }
      if (!gameStarted || gameSerial !== game) return;
      await Barbarians.advance({ onAttack: () => safely(barbarianAttack, stopAttack) });
      if (gameSerial !== game) return;
      shipBusy = false;
      broadcastState();
    }, () => { shipBusy = false; });
  }

  // Echte worp met een vaste uitkomst. Is er deze beurt al gegooid, dan gooit dezelfde speler nog een keer
  function gooi(sum) {
    const wait = busyReason("roll");
    if (wait) return `even wachten: ${wait.text}`;
    const red = Math.max(1, sum - 6) + Math.floor(Math.random() * (Math.min(6, sum - 1) - Math.max(1, sum - 6) + 1));
    phase = "roll";
    alchemist = { red, yellow: sum - red, turn: turnSerial };
    roll();
  }

  // ---------- Sfeer ----------
  // Alleen licht: het spel wacht er niet op, en een echte worp breekt hem af (clearAfterRoll). Een volgende dans mag er dus meteen overheen
  function dance(name = null) {
    const numbers = model.tiles.map((t) => t.number).filter((n) => n != null);
    if (!numbers.length) return "geen tegel met een getal op dit bord";
    const old = Glow.debug.force;
    Glow.debug.force = name;
    Glow.play(numbers[Math.floor(Math.random() * numbers.length)]);
    Glow.debug.force = old;
  }
  function darkDance(name = null) {
    const old = Glow.debug.seven;
    Glow.debug.seven = name;
    Glow.play(7);
    Glow.debug.seven = old;
  }
  function animal(kind, variant) {
    if (!SeaLife.showNow(kind, variant)) return "er is nu geen plek in de open zee, probeer het zo nog eens";
  }

  // ---------- Tegel veranderen ----------
  // Havenpoort van de burcht: de kant met de meeste vrije zee, liefst niet waar al een haven ligt (-1 = geen zee)
  function gateOf(t) {
    const solid = (q, r) => model.tiles.some((o) => o.q === q && o.r === r);
    const best = Board.burchtDir(t.q, t.r, solid);
    const harbor = (d) => {
      const p = Hex.toPixel({ q: Board.DIRS[d][0], r: Board.DIRS[d][1] }, 1), l = Math.hypot(p.x, p.y);
      return model.harbors.some((h) => h.tileId === t.id && (h.nx * p.x + h.ny * p.y) / l > 0.9);
    };
    if (best < 0 || !harbor(best)) return best;
    const free = Board.DIRS.findIndex(([q, r], d) => !solid(t.q + q, t.r + r) && !harbor(d));
    return free < 0 ? best : free;
  }

  // Waarom deze tegel niet kan (null = mag)
  function refuse(t, kind) {
    if (t.terrain === "mist") return "daar ligt nog mist";
    if (t.id === Burcht.broken) return "die tegel is kapotgeschoten";
    if (flood.tiles.includes(t.id) || flood.silt === t.id) return "daar is de tsunami nog bezig";
    if (furyMark(t.id)) return "daar ligt nog goud of een krater van de supervulkaan";
    if (kind === "burcht" && t.terrain !== "burcht" && gateOf(t) < 0) return "de Piratenburcht moet aan zee liggen";
    if (kind === "burcht" && t.id === Rover.tile) return "daar staat de struikrover";
    return null;
  }

  // Nieuw fiche: liefst geen 6 of 8 naast een andere 6 of 8
  const mild = (kind, n) => (Rules.fits({ terrain: kind }, n) && (kind !== "vulkaan" || !superOn())) || (n >= 4 && n <= 10); // een supervulkaan, de roulettetegel en het Dwaalbos hebben een getal van 4 t/m 10
  function freshNumber(t) {
    const hot = near(t).some((o) => o.number === 6 || o.number === 8);
    const list = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].filter((n) => mild(t.terrain, n) && (!hot || (n !== 6 && n !== 8)));
    return list[Math.floor(Math.random() * list.length)];
  }

  function setTile(t, kind) {
    const no = refuse(t, kind);
    if (no) return no;
    if (t.terrain === kind) return `dat is al ${NAMES[kind]}`;
    const touched = new Set([kind, t.terrain]), changed = [t];
    const old = kind === "burcht" && model.tiles.find((o) => o.terrain === "burcht"); // hoogstens één: hij verhuist
    if (old) {
      for (const k of ["terrain", "variant", "number"]) old[k] = t[k];
      if (old.terrain === "vulkaan") old.vstart = null;
      changed.push(old);
    }
    t.terrain = kind;
    t.variant = kind === "burcht" ? gateOf(t) + 1 : 1 + Math.floor(Math.random() * 6);
    t.number = BARE.has(kind) ? null : t.number != null && mild(kind, t.number) ? t.number : freshNumber(t);
    if (touched.has("burcht")) { fortSkip = null; Burcht.start(model); } // ook weg: dan ruimt start() hem op
    for (const o of changed) Board.layTile($("board"), $("tokens"), model, o);
    if (touched.has("reus")) { // de andere reuzen houden hun zevens
      const n = Reus.levels();
      for (const o of changed) delete n[o.id];
      Reus.start(model);
      Reus.restore(n);
    }
    if (touched.has("vulkaan")) {
      Volcano.setup(model); Volcano.render($("tokens"), model);
      for (const o of changed) { delete fury.n[o.id]; delete fury.last[o.id]; fury.marks = fury.marks.filter((m) => m.from !== o.id); } // supervulkaan: telt vanaf nul
      furyShow(true);
    }
    if (touched.has("honing")) { // een nieuwe boom begint leeg
      for (const o of changed) { delete honey.n[o.id]; delete honey.c[o.id]; }
      Honing.sync(model, honey.n);
    }
    laidUntil = performance.now() + (kind === "burcht" ? 4500 : kind === "reus" ? 3400 : 600);
    Glow.setModel(model);
    TileLife.refresh();
    sendBoardToHost();
    broadcastState();
    return null;
  }

  // ---------- Tegel aanklikken ----------
  let picker = null;
  function startPick(kind) {
    const NS = "http://www.w3.org/2000/svg";
    const list = model.tiles.filter((t) => t.terrain !== kind && !refuse(t, kind));
    if (!list.length) return "er is geen tegel waar dat kan";
    picker = document.createElement("div");
    picker.className = "tc-pick";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", $("board").getAttribute("viewBox"));
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    for (const t of list) {
      const p = document.createElementNS(NS, "polygon");
      p.setAttribute("points", t.corners.map((c) => `${c.x},${c.y}`).join(" "));
      p.dataset.tile = t.id;
      svg.append(p);
    }
    const hint = document.createElement("p");
    hint.className = "tc-hint";
    hint.textContent = `Klik een tegel aan: ${NAMES[kind]} (Esc = annuleren)`;
    picker.append(svg, hint);
    picker.addEventListener("click", (e) => {
      const id = e.target.dataset?.tile;
      if (!id) return;
      stopPick();
      const err = waiting() ?? setTile(tileOf(id), kind); // er kan intussen iets begonnen zijn
      if (err) { open(); say(err); }
    });
    $("table").append(picker);
    return null;
  }
  function stopPick() { picker?.remove(); picker = null; }

  // ---------- De balk ----------
  let box = null, input, rows, note, all, allBtn, items = [], pickAt = 0, past = [], pastAt = 0, timer = 0;
  function build() {
    box = document.createElement("div");
    box.className = "tc-back hidden";
    box.innerHTML = '<div class="tc-box" role="dialog" aria-label="Testconsole"><div class="tc-line"><input type="text" class="tc-input" aria-label="Opdracht" placeholder="Wat wil je zien?" autocomplete="off" spellcheck="false"><button type="button" class="tc-all-btn" aria-expanded="false">Alles</button></div><div class="tc-all" hidden></div><ul class="tc-rows"></ul><p class="tc-note"></p></div>';
    [input, rows, note, all, allBtn] = [".tc-input", ".tc-rows", ".tc-note", ".tc-all", ".tc-all-btn"].map((s) => box.querySelector(s));
    input.addEventListener("input", () => { showAll(false); pickAt = 0; pastAt = past.length; say(""); suggest(); });
    input.addEventListener("keydown", onKey);
    box.addEventListener("pointerdown", (e) => {
      if (e.target === box) { e.preventDefault(); close(); return; }
      if (e.target === input) return;
      e.preventDefault(); // de balk houdt de focus, dus Enter werkt meteen
      if (e.target.closest(".tc-all-btn")) { showAll(all.hidden); return; }
      const leaf = e.target.closest("[data-tab]");
      if (leaf) { tab = Number(leaf.dataset.tab); showAll(true); return; }
      // Aanklikken vult alleen in; afspelen gaat met Enter (gebruikerswens)
      const li = e.target.closest("li"), name = li ? items[Number(li.dataset.i)].name : e.target.closest("[data-name]")?.dataset.name;
      if (!name) return;
      showAll(false); say(""); pastAt = past.length;
      fill(COMMANDS.find((c) => c.name === name)?.fill ? `${name} ` : name);
    });
    $("table").append(box);
  }
  // Alle opdrachten bij elkaar, per blad (alles tegelijk past niet op een klein scherm)
  let tab = 0;
  function renderAll() {
    const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
    const button = (text, key, value, cls) => { const b = el("button", cls, text); b.type = "button"; b.dataset[key] = value; return b; };
    const chips = (title, list) => [el("b", "", title), el("div", "", ...list.map((c) => button(c.label ?? c.arg ?? c.name, "name", c.name)))];
    const mine = COMMANDS.filter((c) => c.tab === tab), play = mine.filter((c) => c.run);
    all.replaceChildren(
      el("div", "tc-tabs", ...TABS.map((t, i) => button(t, "tab", i, i === tab ? "on" : ""))),
      ...(play.length ? chips("Afspelen", play) : []),
      ...mine.filter((c) => c.subs).flatMap((c) => chips(c.title, subsOf(c))),
    );
  }
  function showAll(on) {
    if (on) renderAll();
    all.hidden = !on; rows.hidden = on;
    allBtn.setAttribute("aria-expanded", on);
  }
  const isOpen = () => Boolean(box) && !box.classList.contains("hidden");
  function open() {
    if (!box) build();
    stopPick();
    setSideMenu(false);
    if (Winner.testing) Winner.reset(); // winnaar uit de console: weg voor de volgende opdracht
    input.value = ""; pickAt = 0; pastAt = past.length;
    say(""); suggest(); showAll(false);
    box.classList.remove("hidden");
    input.focus();
    clearInterval(timer);
    timer = setInterval(() => { if (!gameStarted) close(); else showNote(); }, 250);
  }
  function close() {
    clearInterval(timer);
    box?.classList.add("hidden");
    input?.blur();
  }

  let message = "";
  function say(text) { message = text; showNote(); }
  function showNote() {
    const w = waiting(all.hidden && items[pickAt]?.any), more = all.hidden ? items.length - ROWS : 0;
    const text = message || (w ? `Even wachten: ${w}` : `Enter = afspelen, Esc = sluiten${more > 0 ? `, pijltjes = nog ${more} meer` : ", pijltjes = kiezen"}`);
    if (note.textContent !== text) note.textContent = text;
    note.classList.toggle("warn", Boolean(message || w));
  }

  const clean = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");
  function suggest() {
    const q = clean(input.value), raw = input.value.trimStart().toLowerCase();
    const parent = COMMANDS.find((c) => c.subs && raw.startsWith(`${c.name} `)); // "gooi " = kies een getal
    if (parent) items = subsOf(parent).filter((c) => c.name.startsWith(q));
    else {
      // Eerst de opdrachten zelf (heb je er een helemaal getypt, dan ook wat erachter kan), dan alles waar het woord op past:
      // "hout" = tegel hout, "meeuw" = vogels meeuw
      const hit = (c) => (c.arg ?? c.name).startsWith(q) || c.also?.some((a) => a.startsWith(q));
      const found = [...COMMANDS.filter(hit), ...COMMANDS.filter((c) => c.name === q).flatMap(subsOf), ...(q ? COMMANDS.flatMap(subsOf).filter(hit) : [])];
      items = found.filter((c, i) => found.findIndex((o) => o.name === c.name) === i);
    }
    pickAt = Math.max(0, Math.min(pickAt, items.length - 1));
    const from = Math.max(0, Math.min(pickAt - ROWS + 1, items.length - ROWS)); // hooguit ROWS regels, de keuze blijft in beeld
    rows.replaceChildren(...items.slice(from, from + ROWS).map((c, k) => {
      const li = document.createElement("li"), b = document.createElement("b"), s = document.createElement("span");
      li.dataset.i = from + k;
      li.classList.toggle("on", from + k === pickAt);
      b.textContent = c.name; s.textContent = c.info;
      li.append(b, s);
      return li;
    }));
    showNote(); // hangt van de keuze af
  }
  function fill(text) { input.value = text; pickAt = 0; suggest(); }

  function choose(c) {
    if (!c) return;
    if (c.fill) { fill(`${c.name} `); return; }
    execute(c.name, c.run, c.any);
  }
  function execute(text, run, any = false) {
    if (waiting(any)) { say(""); return; } // de regel onder de balk zegt al waarop
    if (!any) Glow.stop(); // een lichtdans uit de console (een echte is dan altijd al klaar)
    const err = run();
    if (err) { say(err); return; }
    past = [...past.filter((p) => p !== text), text];
    close();
  }
  function enter() {
    const q = clean(input.value);
    const m = q.match(/^tegel (\S+) (-?\d+) ?, ?(-?\d+)$/); // tegel dwaalbos 0,-1
    if (m) {
      const t = tileOf(`${m[2]},${m[3]}`);
      if (!Object.hasOwn(NAMES, m[1])) say(`onbekende tegel: ${m[1]}`);
      else if (!t) say(`geen tegel met de naam ${m[2]},${m[3]} (toets D laat de namen zien)`);
      else execute(q, () => setTile(t, m[1]));
      return;
    }
    if (items.length) choose(items[pickAt]);
    else say(`onbekende opdracht: ${q}`);
  }

  function onKey(e) {
    e.stopPropagation(); // sneltoetsen van het bord doen niet mee
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Enter") { e.preventDefault(); if (!e.repeat && all.hidden) enter(); }
    else if (e.key === "Tab") { e.preventDefault(); if (items[pickAt]) fill(items[pickAt].name + (items[pickAt].fill ? " " : "")); }
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      showAll(false);
      const d = e.key === "ArrowUp" ? -1 : 1;
      // Lege balk (of al aan het bladeren) + omhoog = vorige opdracht
      if (past.length && ((d < 0 && !input.value) || pastAt < past.length)) {
        pastAt = Math.max(0, Math.min(past.length, pastAt + d));
        fill(past[pastAt] ?? "");
      } else if (items.length) { pickAt = (pickAt + d + items.length) % items.length; suggest(); }
    }
  }

  document.addEventListener("keydown", (e) => {
    if (picker && e.key === "Escape") { stopPick(); return; }
    if (e.key !== "t" && e.key !== "T") return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.("input, select, textarea")) return;
    if (!gameStarted || withPhones || Stats.isOpen || !confirmHome.classList.contains("hidden")) return;
    e.preventDefault(); // anders staat er meteen een t in de balk
    open();
  });
  window.addEventListener("resize", stopPick); // de vakken liggen dan niet meer goed

  // Potje gestopt (hoofdmenu): niets laten staan
  function reset() { stopPick(); close(); laidUntil = 0; }

  return { open, close, reset, setTile: (id, kind) => setTile(tileOf(id), kind), waiting, get isOpen() { return isOpen(); }, get picking() { return Boolean(picker); } };
})();
