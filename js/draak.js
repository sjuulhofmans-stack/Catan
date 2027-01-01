// Draken (samenwerken): de kaart van De Draak van Gennep en alles wat je op het bord van draken ziet. De regels staan in js/samen.js,
// hoe een draak eruitziet in js/draak-art.js.
// Lagen: #draak-nest (per draak een canvas boven de struikrover, onder de stukken; ademt via CalmClock), #draak (svg: brandende tegels,
// stilstaand), #draakfx (vuur over het bord, in rust 0×0), #draak-spoor (links) = hoe ver hij is, #draak-levens (rechts) = zijn levens,
// #draak-einde = gewonnen of verloren (js/draak-einde.js, tekent mee in de lus hieronder).
// Een scenario mag meer draken hebben: s.nests = [{ lair, kind, color }], elk met een eigen canvas en een eigen stand.
const Draak = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const $id = (id) => document.getElementById(id);
  let svg, board, model, box, fires, fxc;
  let run0 = 0; // telt op bij stop(): lopende animaties houden dan op

  // ---------- De kaart ----------
  // Thuiseiland links (18 tegels), vuureiland rechts met het nest in het midden. Er liggen precies drie boten tussen.
  // Het thuiseiland wordt elke keer anders gehusseld. map.draak = { lair, isle } reist mee met de kaart (ook bij het bewaren).
  const COLS = { 1: 4, 2: 5, 3: 4, 4: 5 }, ISLE = { 7: 4, 8: 3, 9: 2 }; // kolom → aantal tegels, verticaal gecentreerd
  const WIDTH = 11, HEIGHT = 7;
  function cells(cols) { // oneven kolommen liggen een halve tegel lager (js/scenarios.js)
    return Object.entries(cols).flatMap(([q, n]) => {
      const top = Math.round((HEIGHT - 1) / 2 - (n - 1) / 2 - (q % 2 ? 0.5 : 0));
      return Array.from({ length: n }, (_, i) => ({ q: +q, row: top + i }));
    });
  }
  const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  function map() {
    const home = cells(COLS), isle = cells(ISLE);
    const at = new Set(home.map((c) => `${c.q},${c.row}`));
    const rows = Array.from({ length: HEIGHT }, (_, r) => Array.from({ length: WIDTH }, (_, q) => (at.has(`${q},${r}`) ? "#" : ".")).join(""));
    const m = Scenarios.build({
      name: "De Draak van Gennep", seed: 1 + Math.floor(Math.random() * 1e9), rows,
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3 },
      harbors: ["algemeen", "algemeen", "algemeen", "hout", "wol", "graan", "steen", "erts"],
    });
    const mid = isle.filter((c) => c.q === 8)[1], kinds = shuffled(["erts", "erts", "wol", "wol", "graan", "graan", "hout", "steen"]);
    const key = (c) => `${c.q},${c.row - Math.floor(c.q / 2)}`;
    for (const c of isle) {
      const t = m.tiles.find((o) => `${o.q},${o.r}` === key(c));
      t.terrain = c === mid ? "woestijn" : kinds.pop();
      t.variant = 1 + Math.floor(Math.random() * 6);
    }
    m.draak = { lair: key(mid), isle: isle.map(key) };
    return m;
  }

  // ---------- Hulp ----------
  const el = (name, attrs = {}, html = "") => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (html) n.innerHTML = html; return n; };
  const tile = (id) => model.tiles?.find((t) => t.id === id);
  const hex = (r) => [0, 1, 2, 3, 4, 5].map((i) => `${(Math.cos(i * Math.PI / 3) * r).toFixed(3)},${(Math.sin(i * Math.PI / 3) * r).toFixed(3)}`).join(" ");
  const FLAME = '<path d="M0 .1C-.13 .1-.15-.04-.08-.13C-.07-.07-.03-.06-.03-.1C-.05-.2 .01-.26 .04-.33C.05-.22 .14-.15 .13-.02C.12 .07 .07 .1 0 .1Z" fill="#ff6a1a" stroke="#7a1c05" stroke-width=".015"/><path d="M.01 .09C-.06 .09-.07 .01-.02-.05C0 -.1 .03-.12 .03-.17C.08-.09 .09 .08 .01 .09Z" fill="#ffd84a"/>';

  function init(els) {
    ({ svg, board, model } = els);
    box = $id("draak-nest"); fxc = $id("draakfx");
    fires = el("g");
    svg.append(fires);
  }

  // ---------- De stand tonen ----------
  // s = draak (main.js): { pos, track, life, max, lair, fires, nests }
  function show(s) {
    hud(s);
    svg.setAttribute("viewBox", board.getAttribute("viewBox"));
    const k = model.size;
    syncNests(s);
    for (const g of [...fires.children]) if (!s.fires.includes(g.dataset.tile)) g.remove();
    for (const id of s.fires) {
      const f = tile(id);
      if (!f || fires.querySelector(`[data-tile="${id}"]`)) continue;
      // Vlammen langs de randen: de hoeken (dorpen) en het getal blijven vrij
      const g = el("g", { "data-tile": id, transform: `translate(${f.center.x} ${f.center.y}) scale(${k})` }, `<polygon points="${hex(0.97)}" fill="rgba(25,6,2,.45)" stroke="#ff6a1a" stroke-width=".04"/>`
        + [30, 90, 150, 210, 270, 330].map((a) => `<g transform="translate(${Math.cos(a * Math.PI / 180) * 0.6} ${Math.sin(a * Math.PI / 180) * 0.6 + 0.08})">${FLAME}</g>`).join(""));
      fires.append(g);
    }
  }

  // Links het spoor (van onder naar boven, dan brandt Gennep), rechts de levens
  const HEART = "M0 9C-14-1-9-11-4-10C-1-10 0-7 0-6C0-7 1-10 4-10C9-11 14-1 0 9Z";
  function hud(s) {
    const a = $id("draak-spoor"), b = $id("draak-levens");
    a.hidden = b.hidden = !s;
    if (!s) return;
    const y = (i) => 545 - (i / s.track) * 480;
    if (a.dataset.n !== String(s.track)) {
      a.dataset.n = s.track;
      a.innerHTML = `<svg viewBox="0 0 65 575"><path d="M32.5 ${y(0)}V${y(s.track)}" stroke="#d9ae48" stroke-width="3"/>
        ${Array.from({ length: s.track + 1 }, (_, i) => `<circle class="dk-stap" cx="32.5" cy="${y(i)}" r="${i * 2 === s.track ? 8 : 5}"/>`).join("")}
        <g transform="translate(32.5 34)"><path d="M-20 16V-2L-8-13 4-2V16ZM4 16V-10H8V-16H12V-10H19V16Z" fill="#e8d6b3" stroke="#1a0d06" stroke-width="2"/><g transform="translate(-4 10) scale(62)">${FLAME}</g></g>
        <g class="dk-kop"><circle r="19" fill="#b3322a" stroke="#f6dc8c" stroke-width="3"/><path d="M-13-13L-19-25-5-18ZM13-13L19-25 5-18Z" fill="#f0d9a0" stroke="#2a0705" stroke-width="1.5"/><text class="dk-rest" y="1"></text></g></svg>`;
    }
    a.querySelectorAll(".dk-stap").forEach((c, i) => c.classList.toggle("on", i <= s.pos));
    a.querySelector(".dk-kop").style.transform = `translate(32.5px, ${y(Math.min(s.pos, s.track))}px)`;
    a.querySelector(".dk-rest").textContent = Math.max(0, s.track - s.pos);
    a.classList.toggle("boos", s.pos * 2 >= s.track);
    if (b.dataset.n !== String(s.max)) {
      b.dataset.n = s.max;
      const gap = Math.min(40, 540 / s.max), top = 287.5 - (gap * (s.max - 1)) / 2;
      b.innerHTML = `<svg viewBox="0 0 65 575">${Array.from({ length: s.max }, (_, i) => `<path class="dk-hart" transform="translate(32.5 ${top + i * gap}) scale(${Math.min(1.5, gap / 23)})" d="${HEART}"/>`).join("")}</svg>`;
    }
    b.querySelectorAll(".dk-hart").forEach((h, i) => h.classList.toggle("weg", i < s.max - s.life)); // van boven naar beneden leeg
  }

  // ---------- De draken zelf ----------
  const VIEW = 1.95;   // canvas = zoveel tegelstralen naar elke kant (open vleugels steken over de tegel heen)
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
  const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from)); // kortste draai
  const beasts = new Map(); // tegel → draak
  let raf = 0, calm = 0, last = 0, clock = 0, ours = false; // ours: wij houden CalmClock vast

  function syncNests(s) {
    const gone = s.life <= 0;
    for (const [id, b] of beasts) if (!s.nests.some((n) => n.lair === id)) { b.el.remove(); beasts.delete(id); }
    for (const look of s.nests) {
      const t = tile(look.lair);
      if (!t) continue;
      let b = beasts.get(look.lair);
      if (!b || b.look.kind !== look.kind || b.look.color !== look.color) {
        b?.el.remove();
        b = { el: document.createElement("canvas"), look: { ...look }, a: 0, f: 0, fade: 1, dead: gone ? 1 : 0, lost: 0, lostT: [0, 0, 0], rot: null, puffs: [], hitAt: -9, up: -9, blow: false };
        box.append(b.el);
        beasts.set(look.lair, b);
        b.fresh = true;
      }
      b.tile = t;
      b.awake = s.pos * 2 >= s.track; // tot de helft van het spoor slaapt hij, daarna ligt hij wakker
      b.gone = gone;
      b.lost = gone ? 3 : Math.min(2, Math.floor((s.max - s.life) / (s.max / 3))); // Driekoppige: per derde deel een kop weg
      b.home = homeAngle(t, s);
      if (b.fresh) { b.rot = b.home; b.a = b.awake ? 1 : 0; b.lostT = b.lostT.map((_, i) => (i < b.lost ? 1 : 0)); b.fresh = false; }
    }
    run();
  }
  // In rust kijkt hij naar het thuiseiland
  function homeAngle(t, s) {
    const land = model.tiles.filter((o) => o.terrain !== "zee" && !s.isle.includes(o.id));
    if (!land.length) return Math.PI;
    const at = (k) => land.reduce((n, o) => n + o.center[k], 0) / land.length;
    return Math.atan2(at("y") - t.center.y, at("x") - t.center.x);
  }

  // Eén lus: rustig via CalmClock, op volle snelheid zolang er vuur is of het einde speelt
  function run() {
    if (raf || calm || !beasts.size) return;
    if (jets.length || DraakEinde.busy) raf = requestAnimationFrame((n) => { raf = 0; frame(n); });
    else calm = CalmClock.next((n) => { calm = 0; frame(n); }, 1);
  }
  function halt() {
    cancelAnimationFrame(raf); CalmClock.cancel(calm);
    raf = calm = 0;
  }
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.06);
    last = now; clock += dt;
    const m = board.getScreenCTM();
    if (m) {
      for (const b of beasts.values()) drawBeast(b, m, dt);
      drawFire(m, dt);
      DraakEinde.frame(m, dt);
      if (ours && DraakEinde.on && !DraakEinde.busy) { ours = false; CalmClock.hold(false); } // einde gespeeld: de sfeer loopt weer
    }
    run();
  }

  const sprite = (stops) => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([o, k]) => q.addColorStop(o, k)); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return c; };
  const HOT = sprite([[0, "rgba(255,250,200,1)"], [0.3, "rgba(255,190,60,.9)"], [0.65, "rgba(255,80,10,.45)"], [1, "rgba(200,20,0,0)"]]);
  const SMOKE = sprite([[0, "rgba(40,34,34,.5)"], [1, "rgba(40,34,34,0)"]]);
  const dot = (g, img, x, y, r) => g.drawImage(img, x - r, y - r, 2 * r, 2 * r);

  function drawBeast(b, m, dt) {
    const unit = model.size * m.a, dpr = Math.min(1.5, window.devicePixelRatio || 1), px = Math.min(900, Math.round(2 * VIEW * unit * dpr)), css = 2 * VIEW * unit;
    if (b.px !== px) {
      b.drawn = -9;
      b.px = b.el.width = b.el.height = px;
      b.el.style.width = b.el.style.height = `${css}px`;
      b.layer = Object.assign(document.createElement("canvas"), { width: px, height: px });
      b.bg = Object.assign(document.createElement("canvas"), { width: px, height: px });
      const g = b.bg.getContext("2d");
      g.setTransform(px / 2 / VIEW, 0, 0, px / 2 / VIEW, px / 2, px / 2);
      DraakArt.ground(g, b.look.kind);
    }
    b.el.style.left = `${b.tile.center.x * m.a + m.e - css / 2}px`;
    b.el.style.top = `${b.tile.center.y * m.d + m.f - css / 2}px`;
    // In rust ademt hij alleen: 15 beelden per seconde is genoeg. Versteend en klaar: niets meer te tekenen
    const still = b.fade === b.shown && !b.blow && clock - b.hitAt > 0.7 && b.a === (b.awake && !b.gone ? 1 : 0) && b.f === 0 && b.dead === (b.gone ? 1 : 0)
      && clock > b.up && b.lostT.every((v, i) => v === (i < b.lost ? 1 : 0)) && Math.abs(turn(b.rot, b.aim ?? b.home)) < 0.001;
    if (still && b.drawn > 0 && (((b.gone || !b.fade) && b.cold) || clock - b.drawn < 0.06)) return;
    if ((jets.length || DraakEinde.busy) && b.drawn > 0 && clock - b.drawn < 0.03) return; // tijdens het vuur de draak 30, het vuur zelf op volle snelheid
    dt = Math.max(dt, Math.min(0.1, clock - b.drawn));
    b.cold = still && (b.gone || !b.fade);
    b.shown = b.fade;
    b.drawn = clock;
    const step = (v, to, speed) => v + clamp(to - v, -dt * speed, dt * speed);
    const ht = clock - b.hitAt, K = px / 2 / VIEW;
    b.a = step(b.a, !b.gone && (b.awake || clock < b.up) ? 1 : 0, 1.6);
    b.f = step(b.f, b.blow && !b.gone ? 1 : 0, 2.6);
    b.dead = step(b.dead, b.gone ? 1 : 0, 0.8);
    b.lostT = b.lostT.map((v, i) => step(v, i < b.lost ? 1 : 0, 1.6));
    const to = b.aim ?? b.home;
    b.rot += clamp(turn(b.rot, to), -dt * 3.2, dt * 3.2);
    const a = ease(b.a), L = b.layer.getContext("2d"), g = b.el.getContext("2d");
    L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, px, px);
    L.setTransform(K, 0, 0, K, px / 2, px / 2); L.rotate(b.rot - DraakArt.AIM);
    const mouths = DraakArt.draw(L, b.look, { t: clock, a, f: ease(b.f), open: a * (1 - b.dead), bek: b.spit ? 1 : clamp(b.f * 1.1 - 0.3) * 0.7, lost: b.lostT.filter((v) => v > 0).length, lostT: b.lostT });
    const c = Math.cos(b.rot - DraakArt.AIM), s = Math.sin(b.rot - DraakArt.AIM);
    b.mouths = mouths.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
    L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = "source-atop";
    if (b.dead > 0) { L.fillStyle = `rgba(70,64,62,${b.dead * 0.72})`; L.fillRect(0, 0, px, px); } // verslagen: versteend
    if (ht < 0.5) { L.fillStyle = `rgba(255,255,255,${0.75 * (1 - ht * 2)})`; L.fillRect(0, 0, px, px); }
    L.globalCompositeOperation = "source-over";
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.drawImage(b.bg, 0, 0);
    const shake = ht < 0.5 ? Math.sin(ht * 70) * K * 0.04 * (1 - ht * 2) : 0;
    g.globalAlpha = b.fade; g.drawImage(b.layer, shake, 0); g.globalAlpha = 1;
    if (!b.fade) { b.puffs = []; return; } // weggevlogen of in goud veranderd: een leeg nest
    g.setTransform(K, 0, 0, K, px / 2, px / 2);
    // Keel licht op vlak voor het vuur
    if (b.blow && !b.spit) { g.globalCompositeOperation = "lighter"; g.globalAlpha = ease(b.f) * 0.9; for (const p of b.mouths) dot(g, HOT, p.x, p.y, 0.22); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
    // Rook uit de neus
    if (!b.gone && b.mouths.length && Math.random() < dt * 1.6) b.puffs.push({ ...b.mouths[Math.floor(Math.random() * b.mouths.length)], t: 0 });
    b.puffs = b.puffs.filter((p) => (p.t += dt / 1.8) < 1);
    for (const p of b.puffs) { g.globalAlpha = (1 - p.t) * 0.8; dot(g, SMOKE, p.x + Math.cos(b.rot) * p.t * 0.15, p.y - p.t * 0.18, lerp(0.04, 0.2, p.t)); }
    g.globalAlpha = 1;
    if (ht < 0.6) slash(g, ht / 0.6, b.hitColor);
  }
  // Treffer: een houw in de kleur van de speler
  function slash(g, k, color) {
    const x = lerp(-1, 1, clamp(k * 3));
    g.save(); g.globalAlpha = 1 - k * k; g.rotate(0.7);
    g.fillStyle = "#fff"; g.strokeStyle = color; g.lineWidth = 0.06;
    g.beginPath(); g.moveTo(-1, 0); g.quadraticCurveTo((x - 1) / 2, -0.17, x, 0); g.quadraticCurveTo((x - 1) / 2, 0.05, -1, 0); g.stroke(); g.fill();
    g.restore();
  }

  // ---------- Vuur ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let jets = [], sparks = []; // jets: { b, head, to, on, t }, sparks: vuurbolletjes in bordmaten
  function drawFire(m, dt) {
    if (!jets.length && !sparks.length) { if (fxc.width) fxc.width = fxc.height = 0; return; }
    const W = fxc.clientWidth, H = fxc.clientHeight, q = Math.min(1, 960 / W), w = Math.round(W * q), h = Math.round(H * q), g = fxc.getContext("2d"), k = model.size;
    if (fxc.width !== w || fxc.height !== h) { fxc.width = w; fxc.height = h; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.setTransform(m.a * q, 0, 0, m.d * q, m.e * q, m.f * q);
    for (const j of jets) {
      const mouth = j.b.mouths?.[j.head] ?? j.b.mouths?.[0];
      if (!j.on || !mouth) continue;
      const x = j.b.tile.center.x + mouth.x * k, y = j.b.tile.center.y + mouth.y * k, c = j.to.center, far = Math.hypot(c.x - x, c.y - y);
      j.due = (j.due ?? 0) + dt * (j.b.mouths.length > 1 ? 75 : 130);
      for (; j.due > 1; j.due--) sparks.push({ x, y, dx: c.x - x, dy: c.y - y, side: (Math.random() - 0.5) * k * 0.75, v: 1 / j.fly * (0.9 + Math.random() * 0.25), t: Math.random() * 0.03, r0: 0.15 * k, r1: (0.34 + Math.min(0.14, far * 0.02)) * k, far });
    }
    sparks = sparks.filter((p) => (p.t += p.v * dt) < 1);
    g.globalCompositeOperation = "lighter";
    for (const p of sparks) {
      const nx = -p.dy / (p.far || 1), ny = p.dx / (p.far || 1);
      g.globalAlpha = 0.8 * Math.min(1, (1 - p.t) * 5);
      dot(g, HOT, p.x + p.dx * p.t + nx * p.side * p.t, p.y + p.dy * p.t + ny * p.side * p.t, lerp(p.r0, p.r1, p.t));
    }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  }
  const splash = (t) => { for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, d = (0.5 + Math.random() * 0.6) * model.size; sparks.push({ x: t.center.x, y: t.center.y, dx: Math.cos(a) * d, dy: Math.sin(a) * d, side: 0, v: 1.6 + Math.random(), t: 0, r0: 0.3 * model.size, r1: 0.05 * model.size, far: d }); } };

  // Vuurspuwen: hij draait zich naar de tegel en zet hem in brand, onHit(id) als het vuur er is. Twee tegels: de Driekoppige neemt ze
  // met twee koppen tegelijk als ze ongeveer dezelfde kant op liggen, anders na elkaar
  async function breathe(lair, ids, onHit) {
    const me = run0, b = beasts.get(lair);
    if (!b) return;
    const to = ids.map(tile).filter(Boolean), angle = (t) => Math.atan2(t.center.y - b.tile.center.y, t.center.x - b.tile.center.x);
    const both = to.length > 1 && b.look.kind === "drie" && b.lost < 2 && Math.abs(turn(angle(to[0]), angle(to[1]))) < 1;
    try {
      for (const group of both ? [to] : to.map((t) => [t])) {
        b.aim = angle(group[0]) + (both ? turn(angle(group[0]), angle(group[1])) / 2 : 0);
        b.up = clock + 9; b.blow = true;
        await wait(950);
        if (me !== run0) return;
        const heads = Math.max(1, b.mouths?.length ?? 1), mine = [];
        for (let i = 0; i < Math.max(heads, group.length); i++) {
          const t = group[i % group.length], far = Math.hypot(t.center.x - b.tile.center.x, t.center.y - b.tile.center.y) / model.size;
          mine.push({ b, head: i % heads, to: t, on: true, fly: 0.3 + far * 0.05 });
        }
        jets.push(...mine); b.spit = true;
        if (!ours) { ours = true; CalmClock.hold(true); } // sfeer even stil, dan is er genoeg over voor het vuur
        CalmClock.cancel(calm); calm = 0; run();
        await wait(Math.max(...mine.map((j) => j.fly)) * 1000 + 150);
        if (me !== run0) return;
        for (const t of group) { splash(t); onHit(t.id); }
        await wait(750);
        if (me !== run0) return;
        mine.forEach((j) => { j.on = false; }); b.spit = b.blow = false;
        await wait(650);
        if (me !== run0) return;
        jets = jets.filter((j) => !mine.includes(j));
      }
    } finally {
      if (me === run0) calmDown();
    }
  }
  function calmDown() {
    jets = []; sparks = [];
    for (const b of beasts.values()) { b.blow = b.spit = false; b.aim = null; b.up = Math.min(b.up, clock + 1); }
    if (fxc.width) fxc.width = fxc.height = 0;
    if (ours) { ours = false; CalmClock.hold(false); }
  }

  // Treffer: hij schrikt wakker, wit flitsje en een houw in de kleur van de speler
  function strike(lair, color) {
    const b = beasts.get(lair);
    if (b) { b.hitAt = clock; b.hitColor = color; b.up = Math.max(b.up, clock + 3); run(); }
  }

  // Gewonnen of verloren ("won" | "lost") met een einde uit DraakEinde.ENDS. null = weg
  function finish(result, end, { players, isle } = {}) {
    DraakEinde.stop();
    if (!result || !beasts.size) { if (beasts.size) calmDown(); return; }
    DraakEinde.start({ result, end, players, isle, model, beasts: [...beasts.values()], nest: box });
    if (!ours) { ours = true; CalmClock.hold(true); }
    CalmClock.cancel(calm); calm = 0; run();
  }

  // Lopende animaties weg (vangnet en nieuw potje); hide() haalt ook de draak zelf weg
  function stop() { run0++; calmDown(); }
  function hide() { stop(); halt(); beasts.clear(); box.replaceChildren(); fires.replaceChildren(); hud(null); finish(null); }

  return { map, init, show, hud, breathe, strike, finish, stop, hide };
})();
