// Testconsole (alleen op het testbord): toets T opent een invoerregel midden op het scherm waarin je een monster of
// ramp meteen afspeelt, of een tegel verandert. Alles loopt via de echte spelroute (main.js), dus de stand en de host
// kloppen daarna ook. Nieuwe opdracht? Eén regel in COMMANDS; run() geeft een tekst terug als het niet kan.
// Gebruikt net als js/stress-test.js de variabelen van main.js en laadt daarna.
const TestConsole = (() => {
  const NAMES = {
    dwaalbos: "Dwaalbos", burcht: "Piratenburcht", vulkaan: "Vulkaan", reus: "Slapende Reus", goud: "Goud", meer: "Meer",
    hout: "Hout", wol: "Wol", graan: "Graan", steen: "Steen", erts: "Erts", woestijn: "Woestijn",
  };
  const BARE = new Set(["woestijn", "meer", "burcht"]); // zonder gewoon fiche
  const OMEN_MS = 4500; // zo lang ligt de zeebodem droog voor de golf komt
  const ROWS = 6;

  const COMMANDS = [
    { name: "tsunami", info: "de zee trekt zich terug, daarna de golf", run: tsunami },
    { name: "dwaalbos", info: "het bos ruilt van plek met een buurtegel", run: dwaalbos },
    { name: "burcht", info: "het kanon komt omhoog en vuurt", run: burcht },
    { name: "tegel", info: "verander een tegel", fill: true },
    ...Object.entries(NAMES).map(([kind, label]) => ({ name: `tegel ${kind}`, info: `klik daarna een tegel aan: ${label}`, sub: true, run: () => startPick(kind) })),
  ];

  const tileOf = (id) => model.tiles.find((t) => t.id === id);
  const near = (t) => model.tiles.filter((o) => Hex.distance(o, t) === 1);

  // ---------- Kan het nu? ----------
  let laidUntil = 0; // burcht en reus komen na het leggen eerst op (canvas neemt het plaatje over)
  function waiting() {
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

  function burcht() {
    if (!Burcht.state) return "geen Piratenburcht op dit bord, typ eerst: tegel burcht";
    const numbers = Burcht.state.n.filter((n, i) => !Burcht.state.hit[i]); // staat het kanon al klaar, dan alleen het schot
    fortSkip = null; // geen worp, dus er hoeft geen tegel te herstellen
    safely(async () => {
      const game = gameSerial;
      for (const n of numbers) if (gameStarted && gameSerial === game) await fortTurn(n, 0);
    }, () => { fortBusy = ""; });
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
  const mild = (kind, n) => kind !== "vulkaan" || !superOn() || (n >= 4 && n <= 10); // een supervulkaan heeft een getal van 4 t/m 10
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
  let box = null, input, rows, note, items = [], pickAt = 0, past = [], pastAt = 0, timer = 0;
  function build() {
    box = document.createElement("div");
    box.className = "tc-back hidden";
    box.innerHTML = '<div class="tc-box" role="dialog" aria-label="Testconsole"><input type="text" class="tc-input" aria-label="Opdracht" placeholder="Wat wil je zien?" autocomplete="off" spellcheck="false"><ul class="tc-rows"></ul><p class="tc-note"></p></div>';
    [input, rows, note] = [".tc-input", ".tc-rows", ".tc-note"].map((s) => box.querySelector(s));
    input.addEventListener("input", () => { pickAt = 0; pastAt = past.length; say(""); suggest(); });
    input.addEventListener("keydown", onKey);
    box.addEventListener("pointerdown", (e) => {
      if (e.target === box) { e.preventDefault(); close(); return; }
      const li = e.target.closest("li");
      if (li) { e.preventDefault(); choose(items[Number(li.dataset.i)]); }
    });
    $("table").append(box);
  }
  const isOpen = () => Boolean(box) && !box.classList.contains("hidden");
  function open() {
    if (!box) build();
    stopPick();
    setSideMenu(false);
    input.value = ""; pickAt = 0; pastAt = past.length;
    say(""); suggest();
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
    const w = waiting();
    const text = message || (w ? `Even wachten: ${w}` : "Enter = afspelen, pijltjes = kiezen, Esc = sluiten");
    if (note.textContent !== text) note.textContent = text;
    note.classList.toggle("warn", Boolean(message || w));
  }

  const clean = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");
  function suggest() {
    const q = clean(input.value), sub = q.startsWith("tegel");
    items = COMMANDS.filter((c) => (sub ? c.sub : !c.sub) && c.name.startsWith(q));
    // "vulkaan" typen terwijl dat alleen als tegel bestaat: dan toch de tegel aanbieden
    if (!sub && q) items.push(...COMMANDS.filter((c) => c.sub && c.name.slice(6).startsWith(q)));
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
  }
  function fill(text) { input.value = text; pickAt = 0; suggest(); }

  function choose(c) {
    if (!c) return;
    if (c.fill) { fill(`${c.name} `); return; }
    execute(c.name, c.run);
  }
  function execute(text, run) {
    if (waiting()) { say(""); return; } // de regel onder de balk zegt al waarop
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
    else if (e.key === "Enter") { e.preventDefault(); if (!e.repeat) enter(); }
    else if (e.key === "Tab") { e.preventDefault(); if (items[pickAt]) fill(items[pickAt].name + (items[pickAt].fill ? " " : "")); }
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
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
