// Demobord bij de uitleg van een tegel (uitleg.html?tegel=<id>, in een iframe van js/tile-info.js). Speelt op een klein
// eiland de échte animaties van het spel af (dwaalbos.js, roulette.js, honing.js, reus.js, burcht.js, mist.js, volcano.js, supervulkaan.js, tsunami.js, tornado.js, koopschip.js, feest.js, kraken.js), stap voor stap, steeds opnieuw.
//
// Nieuwe tegel? Zet hier een demo in DEMOS (en de tekst in js/tile-info.js):
//   tiles   [q, r, terrein, getal]; "zee" = water waar een boot over kan
//   steps   aantal bolletjes onder de tekst
//   sea     (mag weg) extra zee rechts van het eiland, in bordeenheden
//   start   (mag weg) wat de module nodig heeft als het bordje klaarligt
//   play(d) het verhaal; d = de hulpjes hieronder: await d.step("tekst", ms), d.roll(4, 5), d.cards(...), d.piece(...)
//           Gebruik altijd die hulpjes om te wachten: ze stoppen vanzelf als het bordje opnieuw begint.
const UitlegDemo = (() => {
  const $ = (id) => document.getElementById(id);
  const RED = "#c8322b", BLUE = "#2d63c8";
  const NAMES = { hout: "hout", wol: "wol", graan: "graan", steen: "steen", erts: "erts", goud: "goud" };
  const model = {};
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const tile = (id) => model.tiles.find((t) => t.id === id);
  const near = (t) => { // buurtegels met de klok mee
    const ang = (o) => Math.atan2(o.center.y - t.center.y, o.center.x - t.center.x);
    return model.tiles.filter((o) => Hex.distance(o, t) === 1).sort((a, b) => ang(a) - ang(b));
  };

  // ---------- Het bordje ----------
  const TOP = ["board", "tokens", "pieces"];
  // Het eiland staat rechts van de tekst (tekst = 37 % van de breedte), of eronder als het venster smal is (telefoon,
  // zelfde grens als in css/uitleg-demo.css). Die ruimte komt bij de viewBox
  let sea = 0;
  function frame() {
    const b = model.bounds, p = 0.3, h = b.maxY - b.minY + 2 * p, w = b.maxX + sea - b.minX + 2 * p, ratio = innerWidth / Math.max(1, innerHeight);
    const under = matchMedia("(max-aspect-ratio: 8/5)").matches;
    const left = under ? 0 : 0.37, top = under ? $("demo-side").getBoundingClientRect().bottom / Math.max(1, innerHeight) : 0;
    const H = Math.max(h / (1 - top), w / ((1 - left) * ratio)), W = H * ratio;
    const cx = (b.minX + b.maxX + sea) / 2, cy = (b.minY + b.maxY) / 2;
    for (const id of TOP) $(id).setAttribute("viewBox", `${cx - W * (1 + left) / 2} ${cy - H * (1 + top) / 2} ${W} ${H}`);
  }
  function lay(demo) {
    const nums = new Map(demo.tiles.map(([q, r, , n]) => [`${q},${r}`, n ?? null]));
    for (const k of Object.keys(model)) delete model[k];
    Object.assign(model, Board.createModel({ map: { tiles: demo.tiles.map(([q, r, terrain], i) => ({ q, r, terrain, variant: 1 + (i % 6) })), harbors: [] } }));
    model.tiles.forEach((t) => { t.number = nums.get(t.id); });
    Board.render($("board"), model, { tokenSvg: $("tokens") });
    $("pieces").innerHTML = `<defs>${PIECE_DEFS}</defs>`;
    $("demo-cards").replaceChildren();
    sea = demo.sea || 0;
    frame();
  }

  // ---------- Hulpjes voor een demo ----------
  const STOP = Symbol("gestopt");
  function helpers(demo, alive) {
    let n = 0;
    const check = () => { if (!alive()) throw STOP; };
    const d = {
      model, tile, near, RED, BLUE, NAMES,
      async wait(ms) { await pause(ms); check(); },
      async done(promise) { const r = await promise; check(); return r; }, // wachten op een animatie
      say(html) {
        $("demo-text").innerHTML = html;
        $("demo-text").animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 350, easing: "ease-out" });
        $("demo-dots").replaceChildren(...Array.from({ length: demo.steps }, (_, i) => { const o = document.createElement("i"); o.className = i === n ? "on" : ""; return o; }));
        n++;
      },
      async step(html, ms = 4500) { d.say(html); await d.wait(ms); },
      // Stenen gooien; de tegels met dat getal lichten op (skip = tegels die niets geven)
      async roll(a, b, skip = []) {
        const sum = a + b;
        $("demo-dice").innerHTML = die(a, "#b3261e", "#fff") + die(b, "#e9b92f", "#3a2408") + `<span>= ${sum}</span>`;
        $("demo-dice").querySelectorAll("svg").forEach((s, i) => s.animate([{ transform: `translateY(-40px) rotate(${i ? 300 : -300}deg)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 650, easing: "cubic-bezier(.2,.8,.3,1.2)" }));
        d.mark(model.tiles.filter((t) => t.number === sum && !skip.includes(t.id)).map((t) => t.id), sum);
        await d.wait(900);
      },
      mark(ids, sum) { Board.setRolled($("tokens"), model, ids, sum); },
      clearRoll() { $("demo-dice").replaceChildren(); d.mark([], 0); },
      // Hoek i (0 = rechts, dan met de klok mee) van een tegel, of de rand van hoek i naar i + 1
      corner: (id, i) => tile(id).vertexIds[i],
      edge(a, b) { return [...model.edges, ...model.seaEdges].find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a)); },
      at: (vid) => [...model.vertices, ...model.seaVertices].find((v) => v.id === vid),
      piece(kind, color, a, b = null, size = kind === "boot" ? 0.85 : 1.15) { // b = tweede hoek, voor een straat of boot
        const p = d.at(a), q = b && d.at(b), x = q ? (p.x + q.x) / 2 : p.x, y = q ? (p.y + q.y) / 2 : p.y;
        const rot = q ? (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI : 0;
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("transform", `translate(${x} ${y}) rotate(${rot})`);
        g.innerHTML = `<g class="piece-pop"><use href="#pc-${kind}" color="${color}" transform="scale(${size})"/></g>`;
        $("pieces").append(g);
        return g;
      },
      gone(g) { g.classList.add("piece", "out"); setTimeout(() => g.remove(), 600); }, // stuk van het bord
      async special(html) { // een bijzondere steen
        $("demo-dice").innerHTML = html;
        $("demo-dice").querySelector("svg").animate([{ transform: "translateY(-40px) rotate(-400deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 800, easing: "cubic-bezier(.2,.8,.3,1.2)" });
        await d.wait(1100);
      },
      lava: (n) => d.special(die(n, "#2b1a14", "#ff8a1e") + `<span>hoek ${n}</span>`), // de lavasteen: welke hoek
      kraken: (hit) => d.special(krakenDie(hit) + `<span>${hit ? "raak" : "mis"}</span>`), // de krakensteen: kruis of Kraken
      // Kaart van een tegel naar een dorp
      card(kind, from, vid) {
        const m = $("board").getScreenCTM(), v = d.at(vid), a = tile(from).center, img = new Image();
        img.src = `assets/cards/${kind === "goud" ? "achterkant" : kind}.webp`;
        img.className = "demo-card";
        $("demo-cards").append(img);
        const pos = (p, s) => `translate(${p.x * m.a + m.e}px, ${p.y * m.d + m.f}px) translate(-50%, -50%) scale(${s})`;
        const up = { x: v.x, y: v.y - 0.25 };
        img.animate([{ transform: pos(a, 0.2), opacity: 0 }, { transform: pos(a, 1.25), opacity: 1, offset: 0.2 }, { transform: pos(up, 1), opacity: 1, offset: 0.5 }, { transform: pos(up, 1), opacity: 1, offset: 0.9 }, { transform: pos(up, 0.8), opacity: 0 }],
          { duration: 3200, easing: "ease-in-out", fill: "both" }).onfinish = () => img.remove();
      },
      refresh(...tiles) { for (const t of tiles) Board.refreshTile($("board"), $("tokens"), t); },
    };
    return d;
  }
  const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const die = (n, bg, dot) => `<svg viewBox="-10 -10 20 20"><rect x="-9.5" y="-9.5" width="19" height="19" rx="4" fill="${bg}" stroke="#0006"/>${PIPS[n].map(([x, y]) => `<circle cx="${x * 5}" cy="${y * 5}" r="1.9" fill="${dot}"/>`).join("")}</svg>`;

  // Krakensteen, zelfde tekening als krakenFace in js/dice.js (100 × 100)
  const CROSS = "M29 29L71 71M71 29L29 71", ARMS = "M43 50C38 68 24 62 20 76M47 54C46 72 36 72 37 86M53 54C54 72 64 72 63 86M57 50C62 68 76 62 80 76";
  const krakenDie = (hit) => `<svg viewBox="0 0 100 100"><rect x="2" y="2" width="96" height="96" rx="20" fill="#0f4a63" stroke="#08293b" stroke-width="3"/><g fill="none" stroke-linecap="round">${hit
    ? `<circle cx="50" cy="48" r="42" fill="#1d86a3"/><path d="${ARMS}" stroke="#062030" stroke-width="13"/><path d="${ARMS}" stroke="#aef8ff" stroke-width="7.5"/><ellipse cx="50" cy="35" rx="20" ry="23" fill="#aef8ff" stroke="#062030" stroke-width="3"/><g fill="#062030"><ellipse cx="42" cy="41" rx="4.5" ry="6"/><ellipse cx="58" cy="41" rx="4.5" ry="6"/></g>`
    : `<path d="${CROSS}" stroke="#062030" stroke-width="21"/><path d="${CROSS}" stroke="#f3e3c2" stroke-width="13"/>`}</g></svg>`;

  // ---------- De demo's ----------
  const DEMOS = {
    dwaalbos: {
      steps: 6,
      tiles: [[0, 0, "dwaalbos", 9], [0, -1, "graan", 12], [1, -1, "wol", 4], [1, 0, "erts", 8], [0, 1, "steen", 10], [-1, 1, "graan", 3], [-1, 0, "wol", 11]],
      async play(d) {
        const red = d.corner("0,0", 0), blue = d.corner("0,0", 3);
        d.piece("dorp", d.RED, red); d.piece("dorp", d.BLUE, blue);
        const walk = async (from, to, number) => {
          const a = d.tile(from), b = d.tile(to), cands = d.near(a);
          if (!await d.done(Dwaalbos.wander({ from: a, to: b, cands, number }))) return;
          for (const k of ["terrain", "variant", "number"]) [a[k], b[k]] = [b[k], a[k]];
          b.number = number;
          d.refresh(a, b);
        };
        await d.step("Dit is het <b>Dwaalbos</b>. Het heeft een getal van 4 tot en met 10, hier een <b>9</b>. Rood en blauw hebben er een dorp aan.", 6000);
        d.say("Er wordt <b>9</b> gegooid. Iedereen aan het bos krijgt eerst gewoon <b>hout</b>.");
        await d.roll(4, 5);
        d.card("hout", "0,0", red); d.card("hout", "0,0", blue);
        await d.wait(3800);
        d.clearRoll();
        d.say("Daarna gaat het bos <b>op pad</b>. Het ruilt van plek met een willekeurige buurtegel, en krijgt daar een <b>nieuw getal</b>.");
        await walk("0,0", "1,0", 5);
        await d.step("De dorpen blijven staan. Rood zit nog aan het bos, nu met een <b>5</b>. Blauw heeft nu <b>erts met een 8</b>.", 6500);
        d.say("Er valt een <b>5</b>: nu krijgt alleen rood hout.");
        await d.roll(2, 3);
        d.card("hout", "1,0", red);
        await d.wait(3800);
        d.clearRoll();
        d.say("En het bos loopt weer verder. Je weet nooit waar het naartoe gaat, en welk getal het krijgt.");
        await walk("1,0", "0,0", 10);
        await d.wait(1500);
      },
    },

    burcht: {
      steps: 7,
      tiles: [[1, 0, "burcht"], [0, 0, "graan", 10], [1, -1, "hout", 8], [0, 1, "erts", 6], [0, -1, "wol", 3], [-1, 1, "steen", 11], [-1, 0, "woestijn"]],
      start() { Burcht.debug.numbers = [5, 9]; Burcht.debug.target = "0,0"; Burcht.start(model); },
      async play(d) {
        const red = d.corner("0,0", 3);
        d.piece("dorp", d.RED, red);
        const hit = async (sum) => { const i = Burcht.which(sum); if (i >= 0) await d.done(Burcht.strike(i, () => [d.tile("0,0")])); };
        await d.step("Dit is de <b>Piratenburcht</b>. Hij ligt aan zee en geeft zelf niets. Op de twee kleine torens staat elk een getal: hier <b>5</b> en <b>9</b>.", 7500);
        d.say("Er valt een <b>5</b>. Dat getal wordt zwart en het <b>kanon</b> komt omhoog. Er gebeurt nog niets.");
        await d.roll(2, 3); await hit(5); await d.wait(2000);
        d.say("Valt ook de <b>9</b>, dan schiet het kanon op een tegel waar een dorp of stad aan staat.");
        Burcht.debug.numbers = [4, 8];
        await d.roll(4, 5); await hit(9);
        d.clearRoll();
        await d.step("Je dorp blijft staan, maar de <b>tegel is kapot</b>. Op de torens liggen meteen twee nieuwe getallen.", 5500);
        d.say("Er valt een <b>10</b>, het getal van de kapotte tegel: hij geeft deze keer <b>niets</b>.");
        await d.roll(4, 6, ["0,0"]); await d.wait(3000);
        d.say("Daarna wordt hij weer <b>heel</b>.");
        await d.done(Burcht.repair()); await d.wait(1200);
        d.clearRoll();
        d.say("De volgende keer dat er <b>10</b> valt, krijgt rood weer gewoon graan.");
        await d.roll(5, 5); d.card("graan", "0,0", red); await d.wait(4200);
      },
    },

    reus: {
      steps: 7,
      tiles: [[0, 0, "reus", 9], [0, -1, "graan", 5], [1, -1, "hout", 3], [1, 0, "erts", 8], [0, 1, "wol", 4], [-1, 1, "graan", 10], [-1, 0, "hout", 6]],
      start() { Reus.start(model); },
      async play(d) {
        const red = d.corner("0,0", 0), hot = (n) => n === 6 || n === 8;
        d.piece("dorp", d.RED, red);
        await d.step("Dit is de <b>Slapende Reus</b>. Hij ligt op een gewoon getal en slaapt.", 5500);
        d.say("Valt zijn getal, dan geeft hij <b>steen</b>.");
        await d.roll(4, 5); d.card("steen", "0,0", red); await d.wait(3800);
        d.say("Er valt een <b>7</b>, van wie dan ook. De reus wordt onrustig: er gaat <b>een oog open</b>.");
        await d.roll(3, 4); Reus.seven(); await d.wait(4500);
        d.say("De tweede <b>7</b>: nu komt er <b>een arm los</b>. Nog één keer…");
        await d.roll(1, 6); Reus.seven(); await d.wait(4500);
        d.say("De derde <b>7</b>: hij wordt <b>wakker</b> en husselt de getallen van alle tegels om hem heen!");
        await d.roll(5, 2); Reus.seven(); await d.wait(700);
        const t = d.tile("0,0"), nb = d.near(t), nums = nb.map((o) => o.number);
        const fine = (out) => nb.every((a, i) => nb.every((b, j) => i === j || !hot(out[i]) || !hot(out[j]) || Hex.distance(a, b) > 1));
        const to = Reus.shuffle(nums, fine);
        if (await d.done(Reus.wake({ tile: t, nb, to }))) {
          to.forEach((k, i) => { nb[k].number = nums[i]; });
          d.refresh(...nb);
        }
        d.clearRoll();
        await d.step("Alle buurtegels hebben nu een <b>ander getal</b>. Zijn eigen getal blijft hetzelfde.", 5500);
        await d.step("Hij slaapt weer in, en het tellen van de zevens begint <b>opnieuw</b>.", 4500);
      },
    },

    mist: {
      steps: 6,
      tiles: [[0, 0, "graan", 9], [0, 1, "hout", 4], [-1, 1, "wol", 10], [1, -1, "zee"], [1, 0, "zee"], [2, -1, "mist"], [2, 0, "mist"], [3, -1, "mist"]],
      start() { Mist.start(); },
      async play(d) {
        const home = d.corner("0,0", 0), w = d.corner("2,-1", 3), sw = d.corner("2,-1", 2), se = d.corner("2,-1", 1);
        const reveal = (id) => { const t = Board.revealMist($("board"), $("tokens"), model, id); Mist.lift(id); return t; };
        d.piece("dorp", d.RED, home);
        await d.step("In zee hangt <b>mist</b>. Eronder ligt land, maar niemand weet wat. Tot die tijd telt de mist als zee.", 6500);
        d.say("Rood bouwt een <b>boot</b> richting de mist.");
        await d.wait(1200); d.piece("boot", d.RED, home, w); await d.wait(2800);
        d.say("De volgende boot ligt <b>langs een misttegel</b>. Daarmee is hij ontdekt!");
        await d.wait(1200); d.piece("boot", d.RED, w, sw); await d.wait(700);
        const a = reveal("2,-1"); await d.wait(4200);
        await d.step(`De mist trekt op: het is <b>${d.NAMES[a.terrain]} met een ${a.number}</b>. Terrein en getal zijn elke keer een verrassing.`, 5000);
        d.say("Vaar je verder, dan komt ook de <b>volgende tegel</b> tevoorschijn.");
        await d.wait(1000); d.piece("boot", d.RED, sw, se); await d.wait(700);
        reveal("2,0"); await d.wait(4500);
        d.say("Op het nieuwe land kun je <b>bouwen</b>. Vanaf nu doen de tegels gewoon mee.");
        await d.wait(1000); d.piece("dorp", d.RED, se); await d.wait(4500);
      },
    },
  };

  // Vulkaan: cijfer 1 op hoek 0 (rechts), dan met de klok mee; rood op de 1, blauw op de 4
  DEMOS.vulkaan = {
    steps: 7,
    tiles: [[0, 0, "vulkaan", 5], [0, -1, "graan", 9], [1, -1, "hout", 4], [1, 0, "wol", 10], [0, 1, "steen", 3], [-1, 1, "erts", 8], [-1, 0, "graan", 11]],
    start() { tile("0,0").vstart = 0; Volcano.render($("tokens"), model); },
    async play(d) {
      const t = d.tile("0,0"), red = Volcano.vertexOf(t, 1), blue = Volcano.vertexOf(t, 4);
      const dorp = d.piece("dorp", d.RED, red), stad = d.piece("stad", d.BLUE, blue);
      const erupt = async (n, onImpact) => {
        await d.lava(n);
        Volcano.mark(t.id, n);
        await d.done(Volcano.erupt({ tile: { ...t, size: model.size }, vertex: d.at(Volcano.vertexOf(t, n)), onImpact }));
        Volcano.mark(null);
      };
      await d.step("Dit is de <b>vulkaan</b>. Hij heeft een gewoon getal, en op zijn hoeken liggen steentjes met <b>1 tot en met 6</b>.", 6500);
      d.say("Valt zijn getal, dan krijg je een <b>grondstof naar keuze</b>: 1 voor een dorp, 2 voor een stad.");
      await d.roll(2, 3);
      d.card("goud", "0,0", red); d.card("goud", "0,0", blue); await d.wait(450); d.card("goud", "0,0", blue);
      await d.wait(4200);
      d.say("Maar dan <b>barst hij uit</b>! Een lavasteen bepaalt op welke hoek de rots neerkomt. Het is de <b>1</b>, van rood.");
      d.mark([], 0);
      await erupt(1, () => d.gone(dorp));
      d.clearRoll();
      await d.step("Het <b>dorp van rood is weg</b> en gaat terug naar de voorraad.", 4000);
      d.say("Weer een <b>5</b>. Blauw krijgt eerst zijn twee kaarten.");
      await d.roll(1, 4);
      d.card("goud", "0,0", blue); await d.wait(450); d.card("goud", "0,0", blue);
      await d.wait(3600);
      d.say("De lavasteen valt op <b>4</b>, de stad van blauw. Een stad wordt weer een <b>dorp</b>.");
      d.mark([], 0);
      await erupt(4, () => { d.gone(stad); d.piece("dorp", d.BLUE, blue); });
      d.clearRoll();
      await d.step("Komt de rots op een <b>lege hoek</b> neer, dan gebeurt er niets. Veel opbrengst dus, maar met risico!", 5500);
    },
  };

  // Roulettetegel: rood (dorp) rechtsboven, blauw (stad) links; standen en getallen liggen vast, zodat de tekst klopt
  DEMOS.roulette = {
    steps: 6,
    tiles: [[0, 0, "roulette", 5], [0, -1, "graan", 9], [1, -1, "hout", 3], [1, 0, "wol", 10], [0, 1, "steen", 4], [-1, 1, "erts", 11], [-1, 0, "graan", 12]],
    async play(d) {
      const t = d.tile("0,0"), red = d.corner("0,0", 5), blue = d.corner("0,0", 3), what = (vid) => d.NAMES[Roulette.typeAt(t, vid)];
      d.piece("dorp", d.RED, red); d.piece("stad", d.BLUE, blue);
      const pay = async () => { d.card(Roulette.typeAt(t, red), "0,0", red); d.card(Roulette.typeAt(t, blue), "0,0", blue); await d.wait(450); d.card(Roulette.typeAt(t, blue), "0,0", blue); await d.wait(3600); };
      const spin = async (step, number) => {
        d.mark([], 0);
        if (!await d.done(Roulette.spin({ tile: t, step, size: model.size }))) return;
        t.variant = (t.variant - 1 + step) % 6 + 1; t.number = number;
        d.refresh(t); d.clearRoll(); await d.wait(300); Roulette.clear();
      };
      await d.step(`Dit is de <b>roulettetegel</b>. Elke hoek geeft iets anders: rood staat aan <b>${what(red)}</b>, blauw aan <b>${what(blue)}</b>.`, 6500);
      d.say(`De <b>5</b> valt. Het dorp krijgt 1 ${what(red)}, de stad 2 ${what(blue)}.`);
      await d.roll(2, 3); await pay();
      d.say("En dan <b>draait het rad</b>! Dorpen en steden blijven staan.");
      await spin(1, 8); await d.wait(900);
      await d.step(`Rood staat nu aan <b>${what(red)}</b> en blauw aan <b>${what(blue)}</b>. Er ligt ook een <b>nieuw getal</b>: de 8.`, 6000);
      d.say("De <b>8</b> valt. Goud is een grondstof <b>naar keuze</b>.");
      await d.roll(3, 5); await pay();
      d.say("En hij draait weer door. Het nieuwe getal is altijd <b>4, 5, 6, 8, 9 of 10</b>.");
      await spin(3, 10); await d.wait(4500);
    },
  };

  // Honingboom: rood (dorp) rechtsboven gooit, blauw (stad) links
  DEMOS.honing = {
    steps: 7,
    tiles: [[0, 0, "honing", 9], [0, -1, "hout", 5], [1, -1, "wol", 4], [1, 0, "erts", 8], [0, 1, "steen", 10], [-1, 1, "wol", 3], [-1, 0, "hout", 11]],
    async play(d) {
      const t = d.tile("0,0"), red = d.corner("0,0", 5), blue = d.corner("0,0", 3), show = (n) => Honing.sync(model, { [t.id]: n });
      const grain = async () => { d.card("graan", "0,0", red); d.card("graan", "0,0", blue); await d.wait(450); d.card("graan", "0,0", blue); await d.wait(3000); };
      const boom = async (pots, who) => {
        const to = who.map((v) => { const p = d.at(v); return { x: p.x + (p.x - t.center.x) * 0.28, y: p.y + (p.y - t.center.y) * 0.12 }; });
        await d.done(Honing.harvest({ tile: t, size: model.size, pots, left: pots - who.length, to, onBurst: () => show(pots - who.length), onLand: (i) => d.card("goud", "0,0", who[i]) }));
      };
      show(0);
      d.piece("dorp", d.RED, red); d.piece("stad", d.BLUE, blue);
      await d.step("Dit is de <b>Honingboom</b>. Hij heeft een gewoon getal, hier een <b>9</b>, en geeft <b>graan</b>.", 5500);
      d.say("Valt er een hele ronde geen 9? Dan loopt er een <b>raat</b> vol: één honingpot.");
      show(1); await d.wait(4500);
      d.say("Nog een ronde, nog een pot. Er passen er hoogstens <b>drie</b> in.");
      show(2); await d.wait(2200); show(3); await d.wait(2800);
      d.say("De <b>9</b> valt! Eerst krijgt iedereen gewoon zijn graan.");
      await d.roll(4, 5); await grain();
      d.clearRoll();
      d.say("En dan <b>knapt de boom</b>. Elke speler krijgt één pot: een grondstof <b>naar keuze</b>. Ook een stad krijgt er één.");
      await boom(3, [red, blue]); await d.wait(1200);
      await d.step("Er waren drie potten en twee spelers. De <b>laatste pot blijft staan</b> voor de volgende keer.", 5500);
      await d.step("Zijn er te weinig potten? Dan begint het bij wie <b>gooide</b>, en daarna met de klok mee.", 5500);
    },
  };

  // Tsunami: de zee ligt rechts; rood woont tussen twee tegels die onderlopen, blauw droog aan de andere kant (ook een 9)
  DEMOS.tsunami = {
    steps: 8, sea: 1.6,
    tiles: [[0, 0, "erts", 8], [0, -1, "hout", 5], [1, -1, "graan", 9], [1, 0, "wol", 4], [0, 1, "steen", 10], [-1, 1, "hout", 3], [-1, 0, "graan", 9]],
    async play(d) {
      const wet = ["0,-1", "1,-1", "1,0", "0,1"], red = d.corner("1,-1", 1), blue = d.corner("-1,0", 3);
      d.piece("dorp", d.RED, red); d.piece("dorp", d.BLUE, blue);
      await d.wait(900);
      d.say("Af en toe trekt <b>de zee zich terug</b>. Dat is het voorteken: over <b>één beurt</b> komt er een tsunami.");
      Tsunami.omen(model, wet); await d.wait(6500);
      d.say("Daar is de <b>golf</b>! Hij spoelt over <b>vier kusttegels</b> naast elkaar.");
      await d.done(Tsunami.strike(model, wet)); await d.wait(700);
      await d.step("Er gaat <b>niets stuk</b>: het dorp van rood blijft gewoon staan. Maar natte tegels geven een ronde lang niets.", 5500);
      d.say("Er valt een <b>9</b>. Blauw woont droog en krijgt graan. De 9 van rood staat onder water: <b>niets</b>.");
      await d.roll(4, 5, wet); d.card("graan", "-1,0", blue); await d.wait(5000);
      d.clearRoll();
      d.say("Elke beurt <b>zakt het water</b> een stukje. Na één ronde is het weg.");
      await d.wait(900); Tsunami.level(2, 3); await d.wait(1700); Tsunami.level(1, 3); await d.wait(1900);
      d.say("Op een van de tegels blijft <b>slib met schelpen en parels</b> liggen. Dat is vruchtbaar: <b>2×</b>!");
      Tsunami.drain(); Tsunami.setSilt(model, "1,0", 1.2); await d.wait(6000);
      d.say("Valt zijn getal, hier een <b>4</b>, dan geeft hij <b>dubbel</b>. Rood krijgt 2 wol.");
      await d.roll(1, 3); d.card("wol", "1,0", red); await d.wait(450); d.card("wol", "1,0", red); await d.wait(2500);
      Tsunami.setSilt(model, null); await d.wait(1700);
      d.clearRoll();
      await d.step("Het slib is nu op. Alles is weer gewoon, <b>tot de volgende golf</b>.", 4500);
    },
  };

  // Tornado: hij komt van rechts en laat de buit linksonder vallen, waar rood en blauw wonen
  DEMOS.tornado = {
    steps: 6, sea: 1.6,
    tiles: [[0, 0, "woestijn"], [0, -1, "hout", 5], [1, -1, "graan", 9], [1, 0, "wol", 4], [0, 1, "erts", 10], [-1, 1, "steen", 3], [-1, 0, "hout", 8]],
    async play(d) {
      const near = ["-1,1", "0,1", "0,0"], red = d.corner("-1,1", 3), blue = d.corner("-1,1", 1), at = (v) => ({ x: d.at(v).x, y: d.at(v).y });
      d.piece("dorp", d.RED, red); d.piece("stad", d.BLUE, blue); d.piece("dorp", d.BLUE, d.corner("1,-1", 5));
      await d.wait(900);
      d.say("Boven drie tegels draait een <b>donkere wolk</b>. Over <b>één beurt</b> komt er een tornado.");
      Tornado.omen(model, near); await d.wait(6500);
      d.say("Hij slingert over het eiland en zuigt van drie tegels een <b>grondstof</b> op. Niemand raakt iets kwijt.");
      const from = d.tile("1,-1").center;
      const gift = Tornado.strike(model, { start: { x: from.x + 1.7, y: from.y - 0.3 }, stops: [{ id: "1,-1", kind: "graan" }, { id: "1,0", kind: "wol" }, { id: "0,1", kind: "erts" }], end: "-1,1", homes: [at(red), at(blue)], stacks: [at(red), at(blue)] });
      await d.wait(7600);
      d.say("Op een van de tegels onder de wolk valt alles neer: <b>kaartenregen</b>!");
      await d.done(gift);
      await d.step("Rood en blauw wonen daar en krijgen allebei <b>graan, wol en erts</b>. Een stad krijgt niets extra.", 5500);
      await d.step("Een tegel van wie de <b>minste punten</b> heeft, maakt <b>twee keer zoveel kans</b>.", 5000);
      await d.step("Zie je de wolk? Bouw dan <b>nog snel een dorp</b> eronder, dan doe je ook mee.", 5000);
    },
  };

  // Koopmansschip: aanleggen bij een haven, rood en blauw wonen dichtbij
  DEMOS.koopschip = {
    steps: 5, sea: 3.4,
    tiles: [[0, 0, "wol", 5], [0, -1, "hout", 9], [1, -1, "graan", 4], [1, 0, "erts", 10], [0, 1, "steen", 3], [-1, 1, "hout", 6], [-1, 0, "graan", 11]],
    async play(d) {
      const t = d.tile("1,0"), v = [0, 5].map((i) => d.at(d.corner("1,0", i))), x = (v[0].x + v[1].x) / 2, y = (v[0].y + v[1].y) / 2, l = Math.hypot(x - t.center.x, y - t.center.y);
      const h = { id: "demo", tileId: t.id, x, y, nx: (x - t.center.x) / l, ny: (y - t.center.y) / l }, plan = Koopschip.berth(model, h);
      const red = d.corner("1,0", 0), blue = d.corner("1,-1", 0), at = (vid, id) => ({ id, x: d.at(vid).x, y: d.at(vid).y });
      d.piece("dorp", d.RED, red); d.piece("stad", d.BLUE, blue);
      await d.wait(900);
      d.say("Voor een haven dobbert een <b>belboei</b>. Over <b>één beurt</b> legt daar het koopmansschip aan.");
      Koopschip.omen(plan); await d.wait(5200);
      d.say("Daar is het! Het blijft <b>één ronde</b> liggen.");
      await d.done(Koopschip.arrive(plan)); await d.wait(800);
      d.say("Wie binnen <b>twee straten</b> van de haven woont, mag ruilen. Daar wappert een <b>vlag</b>.");
      Koopschip.flags([at(red, 1), at(blue, 2)]); await d.wait(5000);
      d.say("Rood is aan de beurt en ruilt <b>1 tegen 1</b>: hout erin, erts eruit. Dat mag <b>één keer</b>.");
      await d.done(Koopschip.trade(at(red, 1), "hout", "erts")); Koopschip.flags([at(blue, 2)]); await d.wait(2600);
      d.say("Is iedereen geweest, dan vaart het schip met <b>saluutschoten</b> weg.");
      Koopschip.leave(); await d.wait(9000);
    },
  };

  // Dorpsfeest: rood krijgt niets, tot het feest is
  DEMOS.dorpsfeest = {
    steps: 4,
    tiles: [[0, 0, "graan", 5], [0, -1, "hout", 9], [1, -1, "wol", 4], [1, 0, "erts", 10], [0, 1, "steen", 3], [-1, 1, "hout", 6], [-1, 0, "wol", 11]],
    async play(d) {
      const red = d.corner("0,1", 5), blue = d.corner("0,-1", 3);
      d.piece("dorp", d.RED, red); d.piece("dorp", d.BLUE, blue);
      d.say("Rood heeft pech: al <b>vier worpen</b> geen enkele kaart. En daar komt de vijfde…");
      await d.wait(2500); await d.roll(4, 5); d.card("hout", "0,-1", blue); await d.wait(3600);
      d.clearRoll();
      d.say("Weer niets! Dan is het <b>feest</b> in het dorp van rood, met vuurwerk.");
      const t = d.tile("0,1"), gift = Feest.play({ home: { x: d.at(red).x, y: d.at(red).y }, tile: { x: t.center.x, y: t.center.y }, color: d.RED, model });
      await d.done(gift);
      d.say("Uit een tegel ernaast komt een <b>kaart naar keuze</b>, net als bij goud.");
      d.card("goud", "0,1", red); await d.wait(5200);
      await d.step("Daarna begint het tellen <b>opnieuw</b>. Ook als je van een worp iets krijgt.", 5000);
    },
  };

  // Supervulkaan: de eerste twee uitbarstingen alleen als barsten en rook, de derde helemaal
  DEMOS.supervulkaan = {
    steps: 8,
    tiles: [[0, 0, "vulkaan", 5], [0, -1, "wol", 10], [1, -1, "graan", 9], [1, 0, "hout", 3], [0, 1, "erts", 8], [-1, 1, "steen", 11], [-1, 0, "hout", 4]],
    start() { tile("0,0").vstart = 0; Volcano.render($("tokens"), model); },
    async play(d) {
      const t = d.tile("0,0"), red = d.corner("1,-1", 0), blue = d.corner("0,1", 1), blue2 = d.corner("-1,0", 3), home = d.corner("0,0", 0);
      d.piece("dorp", d.RED, red); d.piece("dorp", d.BLUE, blue); d.piece("dorp", d.BLUE, blue2); d.piece("dorp", d.RED, home);
      let marks = [];
      const show = (n = 0) => SuperVulkaan.show(model, { marks, n: { [t.id]: n } });
      d.say("Elke vulkaan <b>telt zijn uitbarstingen</b>. Na de eerste komen er barsten in en gaat hij roken.");
      await d.wait(1200); show(1); await d.wait(4300);
      d.say("Na de tweede <b>gloeit de hele tegel</b>. Pas op: de volgende keer is het raak!");
      await d.wait(800); show(2); await d.wait(4200);
      d.say("Daar is zijn getal weer. Eerst gaat het <b>zoals altijd</b>: een kaart naar keuze, en de rots valt op een hoek.");
      await d.roll(2, 3); d.card("goud", "0,0", home); await d.wait(3400);
      d.mark([], 0);
      await d.lava(3); Volcano.mark(t.id, 3);
      await d.done(Volcano.erupt({ tile: { ...t, size: model.size }, vertex: d.at(Volcano.vertexOf(t, 3)), onImpact() {} }));
      Volcano.mark(null); d.clearRoll();
      d.say("Maar dan… de <b>supervulkaan</b>! Drie enorme blokken vliegen naar tegels waar gebouwd is.");
      const hits = [["-1,0", "goud"], ["1,-1", "goud"], ["0,1", "puin"]];
      await d.done(SuperVulkaan.blast({ tile: t, hits: hits.map(([id, kind]) => ({ tile: d.tile(id), dead: kind === "puin" })), onBang: () => show(),
        onHit: (i) => { marks.push({ tile: hits[i][0], kind: hits[i][1] }); show(); } }));
      await d.step("Twee tegels krijgen <b>gouden aderen</b>, de derde wordt een <b>krater</b>. De dorpen blijven gewoon staan.", 6000);
      const used = async (id) => { await d.wait(2500); marks = marks.filter((m) => m.tile !== id); show(); await d.wait(1800); d.clearRoll(); }; // net als in het spel: weg na de kaarten
      d.say("Er valt een <b>9</b>, een tegel met goud: elk <b>dorp krijgt 2</b> kaarten in plaats van 1.");
      await d.roll(4, 5); for (const v of [red, home]) d.card("graan", "1,-1", v);
      await d.wait(450); for (const v of [red, home]) d.card("graan", "1,-1", v); // allebei de dorpen aan deze tegel
      await used("1,-1");
      d.say("Er valt een <b>8</b>, het getal van de krater: hij geeft deze keer <b>niets</b>.");
      await d.roll(2, 6, ["0,1"]);
      await used("0,1");
      await d.step("Daarna zijn het weer <b>gewone tegels</b>. En de vulkaan begint opnieuw te tellen…", 5000);
    },
  };

  // Kraken: twee eilandjes met zee ertussen. Wit heeft boten van dorp naar dorp, rood een rij die nog nergens aankomt
  DEMOS.kraken = {
    steps: 9,
    tiles: [[0, 0, "hout", 4], [0, 1, "wol", 10], [3, -1, "graan", 9], [1, -1, "zee"], [1, 0, "zee"], [1, 1, "zee"], [2, -1, "zee"], [2, 0, "zee"]],
    async play(d) {
      const { model } = d, WHITE = "#f1f1f1"; // blauw valt weg tegen de zee
      const sea = (q, r, i) => { // hoek i van een zeevak (0 = rechts, dan met de klok mee)
        const c = model.seaHexes.find((h) => h.q === q && h.r === r).center, x = c.x + Math.cos(i * Math.PI / 3) * model.size, y = c.y + Math.sin(i * Math.PI / 3) * model.size;
        return [...model.vertices, ...model.seaVertices].find((v) => Math.hypot(v.x - x, v.y - y) < 0.05).id;
      };
      const boat = (color, a, b) => {
        const p = d.at(a), q = d.at(b);
        return { id: a + b, g: d.piece("boot", color, a, b, 0.6), color, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, rot: Math.atan2(q.y - p.y, q.x - p.x) };
      };
      const strike = async (b, hit) => { // de animatie tekent de boot zelf (maat 0,6 zoals op het bord)
        b.g.style.visibility = "hidden";
        await d.done(Kraken.strike(b, hit));
        if (hit) b.g.remove(); else b.g.style.visibility = "";
      };
      const look = { color: "#6ff3ff", picked() {} }; // zoals op het bord: licht = daar mag hij heen, goud = daar ligt een boot
      const show = (not, prey) => Kraken.pickHex({ ...look, keys: model.seaHexes.map((h) => `${h.q},${h.r}`).filter((k) => k !== not), prey });

      const white = d.corner("0,0", 0), port = d.corner("3,-1", 3), red = d.corner("0,1", 0), a = sea(1, 0, 5), b = sea(1, 0, 0), c = sea(1, 0, 1);
      boat(WHITE, white, a);
      const mid = boat(WHITE, a, b), next = boat(WHITE, b, port);
      boat(d.RED, red, c);
      const last = boat(d.RED, c, sea(1, 1, 0));
      d.piece("dorp", WHITE, white); d.piece("dorp", WHITE, port); d.piece("dorp", d.RED, red);

      await d.step("In het begin zie je de <b>Kraken</b> nergens. Hij ligt diep onder water, en de boten varen rustig.", 5500);
      d.say("Rood gooit <b>dubbel</b>! Eerst krijgt iedereen gewoon zijn kaarten.");
      await d.roll(2, 2); d.card("hout", "0,0", white); await d.wait(3500);
      d.mark([], 0);
      d.say("Daarna zet rood de Kraken op een zeevak. Bij <b>goud</b> ligt een boot die hij mag pakken.");
      show(null, ["1,-1", "1,0", "2,-1", "2,0"]); await d.wait(4500);
      await d.done(Kraken.moveTo("2,-1"));
      d.clearRoll();
      d.say("Daar is hij! De witte boten liggen <b>van dorp naar dorp</b>: dan mag hij elke boot pakken. Rood kiest er een.");
      await d.wait(1300); Kraken.pickBoat({ ...look, boats: [mid, next] }); await d.wait(4200); Kraken.unpick();
      d.say("De krakensteen rolt. Een <b>kruis</b>: hij slaat mis! De witte boot is gered.");
      await d.kraken(false); await strike(mid, false); await d.wait(1600);
      d.say("De Kraken <b>blijft nu op het bord</b>. Later gooit wit dubbel, dus mag wit hem verzetten.");
      await d.roll(5, 5); d.card("wol", "0,1", red); await d.wait(3500);
      d.mark([], 0); show("2,-1", ["1,1", "2,0"]); await d.wait(1800);
      await d.done(Kraken.moveTo("2,0"));
      d.clearRoll();
      d.say("De rode rij komt nog nergens aan: dan kan hij alleen de <b>laatste boot</b> pakken. Je eigen boten zijn altijd veilig.");
      await d.wait(900); Kraken.pickBoat({ ...look, boats: [last] }); await d.wait(4600); Kraken.unpick();
      d.say("De steen toont de Kraken: <b>raak!</b> De boot zinkt en gaat terug naar de voorraad.");
      await d.kraken(true); await strike(last, true); await d.wait(1800);
      d.clearRoll();
      await d.step("Ligt er nergens een boot van een ander die hij mag pakken? Dan gebeurt er bij dubbel <b>niets</b>.", 5000);
    },
  };

  // ---------- Afspelen, steeds opnieuw ----------
  async function run(id) {
    const demo = DEMOS[id];
    if (!demo) return;
    for (const m of [Dwaalbos, Roulette, Honing, Reus, Burcht, Volcano, Tsunami, Tornado, Koopschip, Feest, Kraken]) m.sound = false; // rustig lezen: geen geluid
    lay(demo);
    Dwaalbos.init($("dwaalfx"), $("board"));
    Roulette.init($("roulettefx"), $("board"), $("tokens"));
    Honing.init({ board: $("board"), low: $("honinglaag"), fx: $("honingfx") });
    Burcht.init({ svg: $("board"), tokenSvg: $("tokens"), canvas: $("burcht"), wreck: $("burchtkapot"), fx: $("burchtfx") });
    Reus.init({ svg: $("board"), tokenSvg: $("tokens"), napBox: $("reusnap"), armBox: $("reusarm"), fx: $("reusfx"), low: $("reuslaag") });
    Tsunami.init({ board: $("board"), tokens: $("tokens"), sand: $("tsuzand"), water: $("tsuwater"), fx: $("tsufx"), table: $("table") });
    Tornado.init({ board: $("board"), tokens: $("tokens"), low: $("stormlaag"), fx: $("stormfx"), table: $("table") });
    Koopschip.init({ board: $("board"), low: $("kooplaag"), fx: $("koopfx"), table: $("table") });
    Feest.init({ board: $("board"), fx: $("feestfx"), night: $("feestnacht"), table: $("table") });
    SuperVulkaan.init({ board: $("board"), tokens: $("tokens"), layer: $("superlaag"), fx: $("superfx"), table: $("table") });
    Kraken.init({ board: $("board"), low: $("krakenlaag"), fx: $("krakenfx"), dim: $("krakendim"), pick: $("krakenkies"), table: $("table"), model });
    Mist.init($("mist"), $("board"), model);
    window.addEventListener("resize", frame);
    document.body.classList.add("game-started");
    for (let first = true; ; first = false) {
      if (!first) lay(demo);
      demo.start?.();
      $("table").classList.remove("off");
      const d = helpers(demo, () => true);
      try { await d.wait(300); await demo.play(d); } catch (err) { if (err !== STOP) { console.error(err); await pause(3000); } }
      $("table").classList.add("off");
      await pause(700);
      d.clearRoll();
      Reus.stop(); Burcht.stop(); Dwaalbos.stop(); Roulette.stop(); Honing.stop(); Volcano.stop(); SuperVulkaan.stop(); Tsunami.stop(); Tornado.stop(); Koopschip.stop(); Feest.stop(); Kraken.reset();
    }
  }
  run(new URLSearchParams(location.search).get("tegel"));
  return { model, has: (id) => id in DEMOS };
})();
