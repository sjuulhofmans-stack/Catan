// Grondstofkaarten na een worp: elke kaart vliegt van de gegooide tegel naar de speler die hem krijgt
// en blijft (per grondstof één kaart met "+n"; de kaarten landen op elkaar) boven het spelersvak liggen
// tot de beurt eindigt.
// Dorp = 1 kaart, stad = 2 kaarten per tegel met het gegooide getal; de rovertegel levert niets.
// Burchten en Barbaren: een stad op hout/wol/erts geeft 1 grondstof + 1 handelsgoed (papier/doeken/munten).
// Kaarten: assets/cards/<naam>.webp (eigen ontwerp). Goud levert een kaart met de achterkant (vrije keuze).
// Vis: aan een meer krijgt elk dorp 1 en elke stad 2 viskaarten bij 2, 3, 11 of 12 (Board.hits);
// viskaart = klein vierkant kaartje (assets/cards/vis.svg), de speler pakt zelf een echt kaartje van de stapel.
const Cards = (() => {
  const IMG = { hout: "hout", wol: "wol", graan: "graan", steen: "steen", erts: "erts", goud: "achterkant" };
  // Handelsgoederen (Burchten en Barbaren): doeken (uit wol), munten (uit erts), papier (uit hout), eigen SVG-ontwerp
  const COMMODITIES = ["doeken", "munten", "papier"];
  // Kaartrug van een voortgangskaart (Burchten en Barbaren, js/progress.js): wie na een poort mag trekken.
  // Blijft liggen tot het einde van de beurt, ook als daarna de grondstofkaarten van de worp aankomen (keep).
  const PROGRESS = ["vg-geel", "vg-blauw", "vg-groen"];
  const ORDER = ["hout", "wol", "graan", "steen", "erts", "goud", ...COMMODITIES, "vis", ...PROGRESS];
  const SQUARE = new Set(["vis"]); // vierkante kaartjes: even breed, minder hoog, onderkant gelijk
  const SVG = new Set(["vis", ...COMMODITIES, ...PROGRESS]);
  const PER_BUILD = { dorp: 1, stad: 2 };
  const FLY_MS = 1800;
  const STAGGER_MS = 200;
  const flightMs = (n) => FLY_MS + (n - 1) * STAGGER_MS + 600; // zo lang duurt het tot alle n kaarten van show() liggen
  const src = (type) => (SVG.has(type) ? `assets/cards/${type}.svg` : `assets/cards/${IMG[type]}.webp`);
  // Welke grondstof geeft een landtegel? (null = niets)
  // Vulkaan: net als goud een kaart naar keuze (achterkant), nooit een handelsgoed
  // Dwaalbos: gewoon hout (een stad bij Burchten en Barbaren dus hout + papier). Slapende Reus: gewoon steen. Honingboom: gewoon graan
  const SPECIAL = { vulkaan: "goud", dwaalbos: "hout", reus: "steen", roulette: "roulette", honing: "graan" };
  const kindOf = (t) => SPECIAL[t.terrain] ?? (IMG[t.terrain] ? t.terrain : null);
  // Roulettetegel: elke hoek geeft iets anders (js/roulette.js)
  const cornerKind = (t, vid, type) => (type === "roulette" ? Roulette.typeAt(t, vid) : type);
  // En welk kaartje bij deze worp?
  const yieldOf = (t, sum) => (t.terrain === "meer" ? (Board.hits(t, sum) ? "vis" : null) : t.number === sum ? kindOf(t) : null);

  // Plaatjes alvast laden, zodat de eerste vlucht niet hapert
  [...Object.keys(IMG), ...SVG].forEach((t) => { new Image().src = src(t); });

  let layer = null;          // #cards: vliegende kaarten
  let current = [];          // wat nu in de handen ligt (of nog aanvliegt)
  const hands = {};          // seat -> div boven het spelersvak
  let timers = [];

  function hand(seat) {
    if (hands[seat]) return hands[seat];
    const h = document.createElement("div");
    h.className = `card-hand hand-${seat}`;
    $("table").appendChild(h);
    return (hands[seat] = h);
  }

  // Burchten en Barbaren: een stad op hout, wol of erts geeft 1 grondstof + 1 handelsgoed
  // (op graan, steen, goud en aan een meer gewoon 2 kaarten)
  const COMMODITY_OF = { hout: "papier", wol: "doeken", erts: "munten" };

  // Wat krijgt wie? -> [{ seat, type, tileId }] in de volgorde van de tegels
  // commodities: true = steden leveren handelsgoederen (Burchten en Barbaren); broken = kapotte tegel (Piratenburcht);
  // wet = tegels die niets geven (onder water, krater), rich = tegel met slib: geeft dubbel (Tsunami);
  // gold = tegels met gouden aderen: een dorp krijgt 2 kaarten, een stad niets extra (Supervulkaan)
  function gains(model, builds, sum, blockedTile, { commodities = false, broken = null, wet = [], rich = null, gold = [] } = {}) {
    const out = [];
    for (const t of model.tiles) {
      const kind = yieldOf(t, sum);
      if (!kind || t.id === blockedTile || t.id === broken || wet.includes(t.id)) continue;
      for (let times = t.id === rich ? 2 : 1; times--;) for (const vid of t.vertexIds) {
        const type = cornerKind(t, vid, kind);
        const b = builds.get(vid);
        const n = b && (b.kind === "dorp" && gold.includes(t.id) ? 2 : PER_BUILD[b.kind]);
        for (let i = 0; i < (n || 0); i++) {
          const goods = commodities && b.kind === "stad" && i === 1 && COMMODITY_OF[type];
          out.push({ seat: b.seat, type: goods || type, tileId: t.id });
        }
      }
    }
    // Visgronden (js/fishgrounds.js): net als het meer, dorp 1 en stad 2 viskaarten
    for (const f of model.fishgrounds || []) {
      if (f.number !== sum) continue;
      for (const vid of f.vertexIds) {
        const b = builds.get(vid);
        const n = b && PER_BUILD[b.kind];
        for (let i = 0; i < (n || 0); i++) out.push({ seat: b.seat, type: "vis", tileId: f.id });
      }
    }
    return out;
  }

  // Schermrechthoeken van alle tegels (incl. mist): de hand mag daar niet overheen
  function tileBoxes(model, ctm) {
    return model.tiles.map((t) => {
      const ps = t.corners.map((c) => new DOMPoint(c.x, c.y).matrixTransform(ctm));
      const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
      return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
    });
  }

  // Hand boven het vak: één kaart per grondstof naast elkaar; de kaarten schuiven
  // over elkaar heen als de ruimte tot de eerste tegel te klein is; pas daarna worden de kaarten kleiner.
  function buildHand(seat, groups, boxes) {
    const vmin = Math.min(innerWidth, innerHeight) / 100;
    // Ankerpunt in de spelershoek: boven de zeshoek, tegen de zijbalk (breedte 0, dus left = right)
    const panelEl = document.querySelector(`.player-panel[data-seat="${seat}"]`);
    const panel = (panelEl.querySelector(".pc-hand-anchor") || panelEl).getBoundingClientRect();
    const top = seat === "tl" || seat === "tr";
    const left = seat === "tl" || seat === "bl";
    // De blijvende kaarten (devcards.js) liggen op dezelfde plank, het dichtst bij het vak: de hand begint erachter
    let ax = left ? panel.left : panel.right;
    for (const g of document.querySelectorAll(`.dev-pile.pile-${seat} .dev-group`)) {
      const r = g.getBoundingClientRect();
      if (r.width) ax = left ? Math.max(ax, r.right + 0.8 * vmin) : Math.min(ax, r.left - 0.8 * vmin);
    }
    const G = groups.length;
    // Per grondstof één kaart: alle kaarten van die soort vliegen naar dezelfde plek en landen op elkaar;
    // het getal ("+3") zegt hoeveel het er zijn (gebruikerswens: geen waaier van kaarten meer).
    const dTot = 0;
    const BADGE = 2.4 * vmin, GAP = 0.6 * vmin, MARGIN = 2.2 * vmin;
    let w = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--card-w")) * vmin || 8.5 * vmin;

    // Vrije breedte in de band waar de hand komt (hoogte hangt van w af: twee keer rekenen)
    const freeWidth = (w) => {
      const hgt = w * 1.4 + dTot + BADGE;
      const y0 = top ? panel.bottom + GAP : panel.top - GAP - hgt;
      const y1 = y0 + hgt;
      let room = Infinity;
      for (const b of boxes) {
        if (b.b < y0 || b.t > y1) continue;
        room = Math.min(room, left ? b.l - ax : ax - b.r);
      }
      return Math.max(panel.width, room - MARGIN);
    };
    const MIN_STEP = 0.55; // minstens ruim de helft van elke stapel zichtbaar (plaatje in het midden)
    const need = (w, step) => (G - 1) * step + w + dTot;
    let avail = freeWidth(w);
    let step = w + 0.8 * vmin;
    if (need(w, step) > avail && G > 1) step = (avail - w - dTot) / (G - 1);
    if (step < MIN_STEP * w || need(w, step) > avail) {
      w = Math.max(4 * vmin, (avail - dTot) / (1 + MIN_STEP * (G - 1)));
      avail = freeWidth(w);
      w = Math.max(4 * vmin, Math.min(w, (avail - dTot) / (1 + MIN_STEP * (G - 1))));
      // Nooit minder dan MIN_STEP: tegen een tegel aan schoven de kaarten anders de verkeerde kant op, over het vak zelf
      step = G > 1 ? Math.max(MIN_STEP * w, Math.min(w + 0.8 * vmin, (avail - w - dTot) / (G - 1))) : 0;
    }
    const h = w * 1.4;
    const width = need(w, step), height = h + dTot;

    const el = hand(seat);
    el.replaceChildren();
    el.classList.remove("out");
    Object.assign(el.style, {
      width: `${width}px`,
      height: `${height}px`,
      left: `${left ? ax : ax - width}px`,
      top: `${top ? panel.bottom + GAP : panel.top - GAP - height}px`,
    });

    groups.forEach((cards, k) => {
      const grp = document.createElement("div");
      grp.className = "card-group";
      const img = document.createElement("img");
      img.className = "card pending";
      img.src = src(cards[0].type);
      img.alt = "";
      // Vierkant kaartje (vis): zelfde breedte, onderkant gelijk met de andere kaarten
      const ch = SQUARE.has(cards[0].type) ? w : h;
      Object.assign(img.style, { left: `${k * step}px`, top: `${h - ch}px`, width: `${w}px`, height: `${ch}px` });
      grp.appendChild(img);
      cards.forEach((g) => { g.slot = img; g.group = grp; });
      // Aantal linksboven op de kaart: zo bedekt de volgende kaart het nooit
      const badge = document.createElement("span");
      badge.className = "card-count";
      badge.textContent = "+0";
      badge.dataset.n = "0";
      Object.assign(badge.style, { left: `${k * step - 0.9 * vmin}px`, top: `${h - ch - 1.4 * vmin}px` });
      grp.appendChild(badge);
      el.appendChild(grp);
    });
  }

  function give(model, builds, sum, blockedTile, opts) {
    return show(model, gains(model, builds, sum, blockedTile, opts));
  }

  // Startgrondstoffen: elk tweede dorp uit de opbouw krijgt 1 kaart per aangrenzende grondstoftegel
  // (getal maakt niet uit). seconds = hoekpunt-ids van die dorpen, met hun eigenaar in builds.
  function startGains(model, builds, seconds) {
    const out = [];
    for (const t of model.tiles) {
      const type = kindOf(t);
      if (!type) continue;
      for (const vid of t.vertexIds) {
        if (seconds.includes(vid)) out.push({ seat: builds.get(vid).seat, type: cornerKind(t, vid, type), tileId: t.id });
      }
    }
    return out;
  }

  // Een lijst kaarten [{ seat, type, tileId }] laten vliegen en bij de spelers neerleggen
  function show(model, list) {
    table = model;
    // Kaartruggen van voortgangskaarten (keep) blijven liggen: ze komen meteen weer in de hand, zonder vlucht
    const kept = current.filter((g) => g.keep && g.landed && !g.dropped).map((g) => ({ seat: g.seat, type: g.type, keep: true, stay: true }));
    clear(true);
    list = [...kept, ...list];
    current = list;
    if (!list.length) return list;
    ensureLayer();

    const svg = $("board");
    const ctm = svg.getScreenCTM();
    const boxes = tileBoxes(model, ctm);

    // Eerst de handen opbouwen met onzichtbare kaarten: zo weten we precies waar elke kaart landt
    const bySeat = {};
    list.forEach((g) => { ((bySeat[g.seat] ||= {})[g.type] ||= []).push(g); });
    for (const seat in bySeat) {
      const groups = ORDER.filter((t) => bySeat[seat][t]).map((t) => bySeat[seat][t]);
      buildHand(seat, groups, boxes);
    }

    const tiles = new Map(model.tiles.map((t) => [t.id, t]));
    for (const f of model.fishgrounds || []) tiles.set(f.id, { center: f.token }); // viskaarten vliegen vanaf het fiche
    let k = 0;
    list.forEach((g) => {
      if (g.stay) { land(g, false); return; }
      const delay = (g.delay || 0) + k++ * STAGGER_MS;
      timers.push(setTimeout(() => fly(g, tiles.get(g.tileId), ctm), delay));
    });
    return list;
  }

  function ensureLayer() {
    if (layer) return;
    layer = document.createElement("div");
    layer.id = "cards";
    $("table").appendChild(layer);
  }

  // Kaarten erbij zonder wat er al ligt weg te halen (bijv. een schat: 3 grondstoffen naar keuze).
  // list = [{ seat, type }], from = { x, y } in bordeenheden (daar vliegen ze vandaan).
  // fly: false = alleen de plek in de hand klaarzetten (onzichtbaar); de beller laat zelf iets vliegen en
  // roept daarna land(g) aan (js/progress.js: grote kaartrug vanuit het midden).
  function add(model, list, from, { fly: flyIn = true } = {}) {
    if (!list.length) return list;
    table = model;
    ensureLayer();
    const ctm = $("board").getScreenCTM();
    const boxes = tileBoxes(model, ctm);
    list.forEach((g) => { g.from = from; });
    const seats = new Set(list.map((g) => g.seat));
    current = current.filter((g) => !g.dropped);
    for (const seat of seats) {
      const h = hand(seat);
      if (h.classList.contains("out")) { h.replaceChildren(); h.classList.remove("out"); current = current.filter((g) => g.seat !== seat); }
      const mine = [...current.filter((g) => g.seat === seat), ...list.filter((g) => g.seat === seat)];
      const by = {};
      mine.forEach((g) => { (by[g.type] ||= []).push(g); });
      buildHand(seat, ORDER.filter((t) => by[t]).map((t) => by[t]), boxes);
      // Wat er al lag meteen weer neerleggen, met het juiste aantal
      for (const g of current) {
        if (g.seat !== seat || !g.landed) continue;
        g.slot.classList.remove("pending");
        const badge = g.group.querySelector(".card-count");
        const n = Number(badge.dataset.n) + 1;
        badge.dataset.n = String(n);
        badge.textContent = `+${n}`;
      }
    }
    current = [...current, ...list];
    if (flyIn) list.forEach((g, k) => timers.push(setTimeout(() => fly(g, null, ctm), k * STAGGER_MS)));
    return list;
  }

  function fly(g, tile, ctm) {
    if (!g.slot.isConnected) return;
    const c0 = g.from ?? tile.center;
    const from = new DOMPoint(c0.x, c0.y).matrixTransform(ctm);
    const r = g.slot.getBoundingClientRect();
    const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const top = g.seat === "tl" || g.seat === "tr";
    const endRot = top ? 180 : 0;
    // boog: middelpunt iets opzij van de rechte lijn, richting het midden van het scherm
    const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const bend = 0.18 * Math.hypot(to.x - from.x, to.y - from.y);
    const nx = -(to.y - from.y), ny = to.x - from.x;
    const nl = Math.hypot(nx, ny) || 1;
    const sgn = (nx * (cx - mx) + ny * (cy - my)) > 0 ? -1 : 1; // buiten om, weg van het midden
    const px = mx + sgn * bend * nx / nl, py = my + sgn * bend * ny / nl;

    const c = document.createElement("img");
    c.className = "card flying";
    c.src = g.slot.src;
    c.style.width = `${r.width}px`;
    c.style.height = `${r.height}px`;
    layer.appendChild(c);
    const at = (x, y, s, rot) => `translate(${x - r.width / 2}px, ${y - r.height / 2}px) rotate(${rot}deg) scale(${s})`;
    const anim = c.animate([
      { transform: at(from.x, from.y, 0.15, endRot - 25), opacity: 0 },
      { transform: at(from.x, from.y, 0.9, endRot - 12), opacity: 1, offset: 0.14 },
      { transform: at(px, py, 1.15, endRot + 8), opacity: 1, offset: 0.6 },
      { transform: at(to.x, to.y, 1, endRot), opacity: 1 },
    ], { duration: FLY_MS, easing: "cubic-bezier(0.45, 0.05, 0.35, 1)", fill: "forwards" });
    anim.onfinish = () => {
      c.remove();
      land(g);
    };
  }

  // Bewaard potje (js/autosave.js): wat er nu in de handen ligt, en dat zonder vlucht weer neerleggen
  const save = () => current.filter((g) => g.landed && !g.dropped).map((g) => ({ seat: g.seat, type: g.type, ...(g.keep ? { keep: true } : {}) }));
  function restore(model, list) {
    clear(true);
    for (const g of add(model, list.map((x) => ({ ...x })), null, { fly: false })) land(g, false);
  }

  // Ander schermformaat (bijv. alsnog fullscreen): plek en maat komen uit het scherm, dus de handen opnieuw neerleggen
  let table = null, again = 0; // table = het bord van de laatste kaarten
  function relayout() {
    if (!current.length) return;
    if (current.some((g) => !g.landed)) again = setTimeout(relayout, 500); // eerst laten landen
    else restore(table, save());
  }
  addEventListener("resize", () => { clearTimeout(again); again = setTimeout(relayout, 300); });

  // Kaart ligt in de hand: zichtbaar maken en het getal ophogen (pop = even oplichten)
  function land(g, pop = true) {
    g.landed = true;
    if (g.dropped || !g.slot?.isConnected) return;
    g.slot.classList.remove("pending", "landed");
    const badge = g.group.querySelector(".card-count");
    const n = Number(badge.dataset.n) + 1;
    badge.dataset.n = String(n);
    badge.textContent = `+${n}`;
    if (!pop) return;
    // Elke kaart die op de stapel landt, laat hem even oplichten (animatie opnieuw starten)
    void g.slot.offsetWidth;
    g.slot.classList.add("landed");
    badge.classList.remove("bump");
    void badge.offsetWidth;
    badge.classList.add("bump");
  }

  // Kaarten weg (beurt eindigen, nieuwe worp, menu). now = meteen, anders vervagen.
  function clear(now = false) {
    current.forEach((g) => { g.dropped = true; });
    current = [];
    timers.forEach(clearTimeout);
    timers = [];
    layer?.replaceChildren();
    for (const seat in hands) {
      const h = hands[seat];
      if (now || !h.children.length) h.replaceChildren();
      else {
        h.classList.add("out");
        timers.push(setTimeout(() => { if (h.classList.contains("out")) { h.replaceChildren(); h.classList.remove("out"); } }, 700));
      }
    }
  }

  return { save, restore, give, show, add, land, clear, gains, startGains, flightMs, src, kindOf };
})();
