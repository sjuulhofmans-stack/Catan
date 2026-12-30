// Supervulkaan (js/supervulkaan.js): elke derde uitbarsting van een vulkaan volgt er een gigantische knal met drie enorme
// blokken. De regels staan in main.js, sectie "Supervulkaan"; hier alleen beeld en geluid.
//  - show(model, { marks, n })  wat er op de tegels te zien is: marks = [{ tile, kind: "goud" | "puin" }] (gouden aderen,
//    krater), n = { vulkaan-id: aantal uitbarstingen } (1 = rook en barstjes, 2 = de hele tegel gloeit). Mag altijd opnieuw
//    aangeroepen worden: nieuwe dingen groeien, verdwenen dingen vervagen.
//  - blast({ tile, hits, onBang, onHit })  de knal; hits = [{ tile, dead }], op volgorde van landen.
// Tekenen: per tegel een klein canvas in #superlaag (onder het water en de fiches), de knal op #superfx (in rust 0×0).
// Alles in bordeenheden (straal van een tegel = 1). Testen in de console: SuperVulkaan.test(), of
// SuperVulkaan.debug.always = true (elke uitbarsting is dan een superuitbarsting).
const SuperVulkaan = (() => {
  const TAU = Math.PI * 2;
  const cl = (v) => Math.max(0, Math.min(1, v));
  const win = (t, a, b) => cl((t - a) / (b - a));
  const out = (k) => 1 - (1 - k) ** 3;
  const rand = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, k) => a + (b - a) * k;
  const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const debug = { always: false };

  // ---------- Bouwstenen ----------
  // Zachte lichtvlek: per kleur één keer gemaakt (scheelt honderden verlopen per beeld bij de knal)
  const spots = {};
  function glow(c, x, y, r, col, a) {
    if (r <= 0 || a <= 0) return;
    let s = spots[col];
    if (!s) {
      s = spots[col] = document.createElement("canvas"); s.width = s.height = 128;
      const g = s.getContext("2d"), f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      f.addColorStop(0, `rgba(${col},1)`); f.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    }
    const keep = c.globalAlpha;
    c.globalAlpha = keep * Math.min(1, a); c.drawImage(s, x - r, y - r, r * 2, r * 2); c.globalAlpha = keep;
  }
  function clip(c, r) { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(r * Math.cos(i * TAU / 6), r * Math.sin(i * TAU / 6)); c.closePath(); c.clip(); }

  // Rotsblok met vlakken en gloeiende naden
  function mkRock(seed) { const r = seeded(seed), o = []; for (let i = 0; i < 11; i++) o.push([(i + r() * 0.6) / 11 * TAU, 0.8 + r() * 0.26]); return o; }
  function rock(c, x, y, r, R, rot, hot = 1, al = 1) {
    if (al <= 0 || r <= 0) return;
    c.save(); c.globalAlpha *= al; c.translate(x, y); c.scale(r, r);
    if (hot > 0.02) { c.globalCompositeOperation = "lighter"; glow(c, 0, 0, 1.8, "255,120,30", 0.55 * hot); c.globalCompositeOperation = "source-over"; }
    const n = R.length, o = R.map(([a, d]) => [Math.cos(a + rot) * d, Math.sin(a + rot) * d, a + rot]);
    const q = R.map(([a, d], i) => { const k = d * (0.42 + (i % 3) * 0.07); return [Math.cos(a + rot + 0.15) * k - 0.08, Math.sin(a + rot + 0.15) * k - 0.1]; });
    const tone = (l, w) => `rgb(${Math.round((44 + l * 78) * w)},${Math.round((34 + l * 62) * w)},${Math.round((30 + l * 52) * w)})`;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = (o[i][2] + o[j][2] + (j ? 0 : TAU)) / 2;
      c.fillStyle = c.strokeStyle = tone(cl(0.5 - 0.5 * Math.cos(a - 0.8)), 1); c.lineWidth = 0.012;
      c.beginPath(); c.moveTo(o[i][0], o[i][1]); c.lineTo(o[j][0], o[j][1]); c.lineTo(...q[j]); c.lineTo(...q[i]); c.closePath(); c.fill(); c.stroke();
    }
    c.fillStyle = tone(0.8, 1.05); c.beginPath(); q.forEach((p) => c.lineTo(...p)); c.closePath(); c.fill();
    if (hot > 0.02) {
      c.lineCap = c.lineJoin = "round";
      for (const [w, s] of [[0.09, `rgba(255,80,15,${0.55 * hot})`], [0.035, `rgba(255,215,120,${hot})`]]) {
        c.strokeStyle = s; c.lineWidth = w;
        for (let i = 0; i < n; i += 2) { const e = q[(i + 2) % n]; c.beginPath(); c.moveTo(o[i][0] * 0.96, o[i][1] * 0.96); c.lineTo(...q[i]); c.lineTo(e[0] * 0.45, e[1] * 0.45); c.stroke(); }
      }
    }
    c.restore();
  }
  const ROCKS = [3, 11, 29, 47].map(mkRock);

  // Kronkelende lijnen vanaf het fiche naar de rand, met zijtakken: [punten]
  function branches(seed, n, r0, wob, turn, step, steps, side, twig) {
    const r = seeded(seed), l = [];
    for (let i = 0; i < n; i++) {
      let a = i / n * TAU + r() * wob, x = Math.cos(a) * r0, y = Math.sin(a) * r0;
      const p = [[x, y]];
      for (let k = 0; k < steps; k++) {
        a += (r() - 0.5) * turn; x += Math.cos(a) * step; y += Math.sin(a) * step; p.push([x, y]);
        if (k === side) l.push(twig(x, y, a, r));
      }
      l.push(p);
    }
    return l;
  }
  const VEINS = branches(8, 9, 0.29, 0.3, 1.1, 0.1, 7, 3, (x, y, a, r) => { const b = a + (r() < 0.5 ? -0.9 : 0.9); return [[x, y], [x + Math.cos(b) * 0.13, y + Math.sin(b) * 0.13], [x + Math.cos(b + 0.4) * 0.24, y + Math.sin(b + 0.4) * 0.24]]; });
  const CRACKS = branches(14, 11, 0.22, 0.35, 1.2, 0.135, 6, 2, (x, y, a) => [[x, y], [x + Math.cos(a + 1) * 0.16, y + Math.sin(a + 1) * 0.16], [x + Math.cos(a + 0.6) * 0.3, y + Math.sin(a + 0.6) * 0.3]]);
  function lines(c, list, k, looks) {
    c.lineCap = c.lineJoin = "round";
    for (const [w, s] of looks) {
      c.strokeStyle = s; c.lineWidth = w;
      for (const v of list) { const n = Math.max(1, (v.length - 1) * k); c.beginPath(); v.forEach((p, i) => { if (i <= n) c.lineTo(...p); }); c.stroke(); }
    }
  }
  const crackle = (c, k, hot) => lines(c, CRACKS, k, [[0.07, "rgba(12,6,4,.9)"], [0.035, `rgba(255,90,20,${hot})`], [0.013, `rgba(255,220,130,${hot * 0.8})`]]);

  // ---------- Op de tegels ----------
  // Vast deel (still) en bewegend deel (live) apart: het vaste deel wordt bewaard zodra het helemaal gegroeid is
  const LOOK = {
    goud: {
      box: [-1, -0.88, 1, 0.88],
      still(c, k) { clip(c, 0.95); glow(c, 0, 0, 1.05, "255,176,30", 0.42 * k); lines(c, VEINS, k, [[0.1, "#5e3205"], [0.068, "#e69a10"], [0.026, "#ffe07a"]]); },
      live(c, k, t) { // lichtjes die door de aderen lopen
        clip(c, 0.95); c.globalCompositeOperation = "lighter";
        for (let i = 0; i < 9; i++) {
          const v = VEINS[i * 2 + 1], a = ((t / 1600 + i * 0.23) % 1) * (v.length - 1), j = Math.floor(a), p = v[j], q = v[Math.min(j + 1, v.length - 1)];
          glow(c, mix(p[0], q[0], a - j), mix(p[1], q[1], a - j), 0.09, "255,225,130", 0.85 * k);
        }
      },
    },
    puin: {
      box: [-1, -0.88, 1, 0.88],
      still(c, k) {
        clip(c, 0.98); c.fillStyle = `rgba(20,10,6,${0.5 * k})`; c.fillRect(-1, -1, 2, 2);
        crackle(c, k, 0.65 * k);
        const r = seeded(3);
        for (const [R, f] of [[0.66, "#7a5a42"], [0.6, "#3b2519"], [0.52, "#1c0f0a"]]) {
          c.fillStyle = f; c.beginPath();
          for (let i = 0; i < 22; i++) { const a = i / 22 * TAU, d = R * k * (0.93 + r() * 0.14); c.lineTo(Math.cos(a) * d, Math.sin(a) * d * 0.95); }
          c.fill();
        }
      },
      live(c, k, t) { c.globalCompositeOperation = "lighter"; glow(c, 0, 0.03, 0.55 * k, "255,90,20", 0.75 + 0.15 * Math.sin(t / 500)); glow(c, 0, 0.03, 0.4 * k, "255,190,70", 0.5); },
    },
    top: { box: [-1.1, -2.1, 1.2, 0.88] }, // de vulkaan zelf: barsten en rook (drawTop)
    // de barsten van de vulkaan, los bewaard per niveau: donker (cold) en gloeiend (hot)
  };

  let el = null, items = [], calmId = 0, beat = 0, last = 0;
  function init(o) { el = o; addEventListener("resize", () => { for (const it of items) it.key = ""; }); }

  // now = true: meteen helemaal af (bewaard potje)
  function show(model, { marks = [], n = {} }, now = false) {
    const want = marks.map((m) => ({ id: m.tile, kind: m.kind, level: 1 }));
    for (const [id, k] of Object.entries(n)) if (k > 0) want.push({ id, kind: "top", level: Math.min(2, k) });
    for (const it of items) if (!want.some((w) => w.id === it.id && w.kind === it.kind)) it.go = false;
    for (const w of want) {
      let it = items.find((o) => o.id === w.id && o.kind === w.kind);
      if (!it) {
        const t = model.tiles.find((o) => o.id === w.id);
        if (!t) continue;
        const cv = document.createElement("canvas"); cv.width = cv.height = 0;
        el.layer.append(cv);
        it = { id: w.id, kind: w.kind, x: t.center.x, y: t.center.y, k: 0, lv: 0, cv, key: "", smoke: [] };
        items.push(it);
      }
      it.go = true; it.level = w.level;
      if (now) { it.k = 1; it.lv = w.level / 2; }
    }
    // Het getal op een verwoeste tegel wordt grijs, maar blijft leesbaar
    el.tokens.querySelectorAll(".token[data-tile]").forEach((g) => g.classList.toggle("sv-dead", marks.some((m) => m.kind === "puin" && m.tile === g.dataset.tile)));
    if (!bigs.length && Object.values(n).some((k) => k > 0)) setTimeout(() => warm(document.createElement("canvas").getContext("2d")), 1500);
    if (items.length && !calmId) { last = performance.now(); calmId = CalmClock.next(draw, 1); }
  }

  function draw(now) {
    calmId = 0;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; beat++;
    const m = el.board.getScreenCTM(), T = el.table.getBoundingClientRect();
    items = items.filter((it) => {
      const grown = it.k === 1 && it.go;
      it.k = cl(it.k + dt * (it.go ? 1.6 : -1.2));
      if (!it.go && it.k === 0) { it.cv.width = it.cv.height = 0; it.cv.remove(); return false; }
      if (!m || (grown && it.key && (busy() || (it.kind !== "top" && beat % 2)))) return true; // rustig licht: 15 beelden per seconde is genoeg; tijdens het schudden stil
      const u = m.a, d = Math.min(1.5, devicePixelRatio || 1), b = LOOK[it.kind].box;
      const px = it.x * m.a + m.e - T.left, py = it.y * m.d + m.f - T.top, key = [px, py, u, d].map((v) => v.toFixed(1)).join();
      const W = Math.ceil((b[2] - b[0]) * u), H = Math.ceil((b[3] - b[1]) * u);
      if (it.key !== key) {
        it.key = key; it.base = null;
        it.cv.width = Math.round(W * d); it.cv.height = Math.round(H * d);
        Object.assign(it.cv.style, { left: `${px + b[0] * u}px`, top: `${py + b[1] * u}px`, width: `${W}px`, height: `${H}px` });
      }
      const tile = el.board.querySelector(`.tile[data-tile="${it.id}"]`); // lichtdans: net als de tegel donker
      for (const k of ["dimmed", "dimmed-deep"]) it.cv.classList.toggle(k, Boolean(tile?.classList.contains(k)));
      const keep = (f) => { const b2 = document.createElement("canvas"); b2.width = it.cv.width; b2.height = it.cv.height; const x = b2.getContext("2d"); at(x); f(x); return b2; };
      const c = it.cv.getContext("2d"), at = (x) => x.setTransform(u * d, 0, 0, u * d, -b[0] * u * d, -b[1] * u * d);
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, it.cv.width, it.cv.height);
      if (it.kind === "top") {
        if (!it.base || it.base.level !== it.level) {
          const len = it.level > 1 ? 1 : 0.45;
          it.base = { level: it.level, cold: keep((x) => { clip(x, 0.97); lines(x, CRACKS, len, [[0.07, "rgba(12,6,4,.9)"]]); }), hot: keep((x) => { clip(x, 0.97); lines(x, CRACKS, len, [[0.035, "#ff5a14"], [0.013, "rgba(255,220,130,.8)"]]); }) };
        }
        it.lv += (it.level / 2 - it.lv) * Math.min(1, dt * 1.5);
        const a = Math.min(1, it.lv * 1.15 * out(it.k));
        c.globalAlpha = a; c.drawImage(it.base.cold, 0, 0);
        c.globalAlpha = a * (0.72 + 0.28 * Math.sin(now / 420)); c.drawImage(it.base.hot, 0, 0);
        c.globalAlpha = 1; at(c); drawTop(c, it, now, dt);
        return true;
      }
      const L = LOOK[it.kind], k = out(it.k);
      if (it.k === 1) {
        if (!it.base) it.base = keep((x) => L.still(x, 1));
        c.drawImage(it.base, 0, 0);
      } else { at(c); c.save(); L.still(c, k); c.restore(); }
      at(c); c.save(); L.live(c, k, now); c.restore();
      return true;
    });
    if (items.length) calmId = CalmClock.next(draw, 1);
  }

  // De vulkaan bouwt op: na 1 uitbarsting kleine barsten en rook, na 2 gloeit de hele tegel
  function drawTop(c, it, now, dt) {
    const lv = it.lv * out(it.k), beatGlow = 0.85 + 0.15 * Math.sin(now / 480);
    c.save(); c.globalCompositeOperation = "lighter"; glow(c, 0, 0, 0.35 + 0.6 * lv, "255,110,30", (0.2 + 0.55 * lv) * beatGlow); c.restore();
    if (it.go && Math.random() < dt * (it.level > 1 ? 7 : 3)) it.smoke.push({ x: rand(-0.12, 0.12), y: -0.2, vx: rand(-0.04, 0.14), vy: rand(-0.42, -0.28), r1: 0.3 + 0.17 * it.level, a: 0.34 + 0.12 * it.level, l: rand(2.2, 3.2), t: 0 });
    it.smoke = it.smoke.filter((p) => {
      p.t += dt; if (p.t >= p.l) return false;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = p.t / p.l;
      glow(c, p.x, p.y, mix(0.1, p.r1, out(k)), "58,48,44", p.a * (1 - k) * Math.min(1, p.t * 4) * it.k);
      return true;
    });
  }

  // Rotsen als plaatje (per rots één keer getekend): brokstukken koud en heet, en de grote blokken met gloed
  const chips = [], bigs = [], CELL = 200;
  function big(c, i, x, y, r, rot) {
    const k = CELL / 105 * r;
    c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(bigs[i], -k, -k, k * 2, k * 2); c.restore();
  }
  // Alle plaatjes klaarzetten: al bij de eerste gewone uitbarsting (show), en in het eerste beeld van het gerommel naar het canvas
  function warm(c) {
    for (const col of ["58,48,44", "44,34,30", "120,98,74", "255,225,150", "255,255,235", "255,110,30", "255,225,140"]) glow(c, -99, -99, 0.1, col, 0.01);
    for (const col of ["255,170,60", "255,130,40", "255,214,90"]) ember(c, -99, -99, 0.1, col, 0.01);
    chip(c, 0, -99, -99, 0.1, 0, 1, 0.01);
    if (!bigs.length) for (const R of ROCKS) { const s = document.createElement("canvas"); s.width = s.height = CELL * 2; const g = s.getContext("2d"); g.setTransform(105, 0, 0, 105, CELL, CELL); rock(g, 0, 0, 1, R, 0, 1); bigs.push(s); }
    for (let i = 0; i < 4; i++) big(c, i, -99, -99, 0.1, 0);
    c.globalAlpha = 1;
  }
  // Vonk: gekleurde gloed met een lichte kern in één plaatje
  const embers = {};
  function ember(c, x, y, r, col, a) {
    let s = embers[col];
    if (!s) {
      s = embers[col] = document.createElement("canvas"); s.width = s.height = 32;
      const g = s.getContext("2d"), f = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      f.addColorStop(0, "rgba(255,240,205,1)"); f.addColorStop(0.35, `rgba(${col},.9)`); f.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = f; g.fillRect(0, 0, 32, 32);
    }
    c.globalAlpha = a; c.drawImage(s, x - r, y - r, r * 2, r * 2);
  }
  function chip(c, i, x, y, r, rot, hot, al) {
    if (!chips.length) for (const h of [0, 1]) for (const R of ROCKS) {
      const s = document.createElement("canvas"); s.width = s.height = 96;
      const g = s.getContext("2d"); g.setTransform(26, 0, 0, 26, 48, 48); rock(g, 0, 0, 1, R, 0, h); chips.push(s);
    }
    const k = 48 / 26 * r;
    c.save(); c.translate(x, y); c.rotate(rot);
    c.globalAlpha = al; c.drawImage(chips[i], -k, -k, k * 2, k * 2);
    if (hot > 0.15) { c.globalAlpha = al * hot; c.drawImage(chips[4 + i], -k, -k, k * 2, k * 2); }
    c.restore();
  }

  // ---------- De knal ----------
  const BANG = 1500, FLY = [1500, 1900, 2500], TOP = [3.2, 3.6, 4.6], SIZE = [0.62, 0.62, 0.78];
  let ctx = null, raf = 0, S = null, parts = [], fx = [];
  const few = (n) => Math.round(n * (S?.slow ? 0.55 : 1)); // trage laptop: minder deeltjes

  const smoke = (x, y, n, o = {}) => { if (n > 1) n = few(n); for (let i = 0; i < n; i++) { const d = o.d ?? 0.1, v = o.v ?? 0.4; parts.push({ s: 1, x: x + rand(-d, d), y: y + rand(-d, d), vx: rand(-0.3, 0.3) * v, vy: rand(-0.3, 0.3) * v - (o.up ?? 0.25), r0: o.r0 ?? 0.12, r1: (o.r1 ?? 0.5) * rand(0.8, 1.2), a: o.a ?? 0.5, l: (o.l ?? 2.2) * rand(0.7, 1.2), t: 0, c: o.c ?? "58,48,44" }); } };
  const sparks = (x, y, n, v, col = "255,170,60") => { if (n > 1) n = few(n); for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.2, 1) * v; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, z: 0, vz: rand(0.5, 2.2) * v * 0.6, r: rand(0.02, 0.05), l: rand(0.6, 1.5), t: 0, c: col }); } };
  const debris = (x, y, n, v) => { n = few(n); for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.3, 1) * v; parts.push({ b: 1, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, z: 0.1, vz: rand(1, 3) * v * 0.55, r: rand(0.05, 0.14), l: rand(1.2, 2), t: 0, R: i % 4, w: rand(-7, 7) }); } };
  const ring = (x, y, r, ms, col, w = 0.12, wait = 0) => fx.push({ t: -wait, ms, f: (c, k) => { c.globalAlpha = 1 - k; c.strokeStyle = col; c.lineWidth = w * (1 - k) + 0.01; c.beginPath(); c.arc(x, y, r * out(k) + 0.1, 0, TAU); c.stroke(); } });
  const flash = (x, y, r, ms) => fx.push({ t: 0, ms, f: (c, k) => { c.globalCompositeOperation = "lighter"; glow(c, x, y, r, "255,225,150", 1 - k); glow(c, x, y, r * 0.5, "255,255,235", 1 - k); } });
  const white = (a) => fx.push({ t: 0, ms: 480, f: (c, k) => { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = `rgba(255,240,210,${a * (1 - k) ** 2})`; c.fillRect(0, 0, el.fx.width, el.fx.height); } });

  function bang({ x, y }) {
    const z = 1.4;
    Volcano.fx.boom(1.5); Volcano.fx.shakeTable(2.4, 1100); Volcano.fx.whoosh(2);
    white(0.35); flash(x, y, 2.2 + 2.4 * z, 620); ring(x, y, 2 + 3.5 * z, 900, "#ffd58a", 0.18 * z);
    sparks(x, y, 70, 3 + z); smoke(x, y, 11, { d: 0.3, v: 1.2, r0: 0.3, r1: 1 + 0.5 * z, a: 0.7, l: 3.4 }); debris(x, y, 11, 2.4);
  }
  function land(b) {
    const { x, y } = b, d = b.dead;
    Volcano.fx.boom(d ? 1.7 : 1.1); Volcano.fx.shakeTable(d ? 3.2 : 1.7, d ? 1500 : 800);
    if (d) white(0.75);
    flash(x, y, d ? 3.6 : 2.4, d ? 800 : 600);
    ring(x, y, d ? 4.6 : 2.6, 1000, d ? "#fff" : "#ffe08a", d ? 0.26 : 0.16); ring(x, y, d ? 3.4 : 1.9, 1000, "#ff9a3c", 0.14, 140);
    debris(x, y, d ? 16 : 8, d ? 3.4 : 2.2); sparks(x, y, d ? 60 : 36, d ? 3.6 : 2.6, d ? "255,130,40" : "255,214,90");
    smoke(x, y, d ? 13 : 7, { d: 0.5, v: 1.6, r0: 0.35, r1: d ? 1.3 : 0.9, a: 0.62, l: d ? 3.6 : 2.4, c: d ? "44,34,30" : "120,98,74" });
  }

  function blast({ tile, hits, onBang = null, onHit = null }) {
    return new Promise((resolve) => {
      skip();
      if (!el?.fx) { onBang?.(); hits.forEach((_, i) => onHit?.(i)); resolve(); return; }
      ctx = el.fx.getContext("2d");
      const C = tile.center;
      const B = hits.map((h, i) => { const j = h.dead ? 2 : i; return { x: h.tile.center.x, y: h.tile.center.y, dead: h.dead, R: j, r: SIZE[j], d: FLY[j], top: TOP[j], sp: rand(2, 4) * (i % 2 ? -1 : 1) }; });
      const ev = [[BANG, () => { bang(C); onBang?.(); }], ...B.map((b, i) => [BANG + b.d, () => { land(b); onHit?.(i); }])].sort((a, b) => a[0] - b[0]);
      S = { C, B, ev, t0: performance.now(), end: ev.at(-1)[0] + 1500, last: performance.now(), resolve, n: 0, slow: false };
      CalmClock.hold(true); document.body.classList.add("sv-blast");
      Volcano.fx.shakeTable(0.35, BANG); Volcano.fx.rumble(BANG / 1000); // niet rumbleTile: die laat het hele bord elk beeld opnieuw tekenen
      raf = requestAnimationFrame(frame);
    });
  }

  function frame(now) {
    raf = 0;
    const m = el.board.getScreenCTM(), cv = el.fx, T = cv.getBoundingClientRect(), q = Math.min(1, (S.slow ? 800 : 1280) / cv.clientWidth), w = Math.round(cv.clientWidth * q), h = Math.round(cv.clientHeight * q);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } // hoogstens 1280 breed: genoeg voor rook en vuur, en veel lichter
    const c = ctx, dt = Math.min(0.05, Math.max(0, (now - S.last) / 1000)), t = now - S.t0;
    S.last = now;
    if (++S.n === 1) warm(c);
    if (!S.slow && S.n > 12 && t < BANG && t / S.n > 32) S.slow = true; // tijdens het gerommel gemeten: minder dan 30 beelden per seconde
    if (S.n % 2 && items.some((it) => it.k < 1 || !it.go)) { CalmClock.cancel(calmId); draw(now); } // de geraakte tegels groeien door
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    while (S.ev.length && t >= S.ev[0][0]) S.ev.shift()[1]();
    if (!S) return; // gestopt vanuit een terugroep
    if (m) {
      c.setTransform(m.a * q, 0, 0, m.d * q, (m.e - T.left) * q, (m.f - T.top) * q);
      if (t < BANG + 300) { // de krater gloeit op
        const k = win(t, 0, BANG) * (1 - win(t, BANG, BANG + 300));
        c.globalCompositeOperation = "lighter"; glow(c, S.C.x, S.C.y, 0.4 + 0.9 * k, "255,110,30", k); glow(c, S.C.x, S.C.y, 0.5 * k, "255,225,140", k); c.globalCompositeOperation = "source-over";
        if (t < BANG && Math.random() < dt * (6 + 20 * k)) smoke(S.C.x, S.C.y - 0.2, 1, { r0: 0.15, r1: 0.6 + 0.4 * k, a: 0.5, l: 2.6, up: 0.5 });
      }
      blocks(c, t, dt, false);
      parts = parts.filter((p) => {
        p.t += S.resolve ? dt : dt * 2.5; if (p.t >= p.l) return false;
        const k = p.t / p.l; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.s) { glow(c, p.x, p.y, mix(p.r0, p.r1, out(k)), p.c, p.a * (1 - k) * Math.min(1, p.t * 5)); return true; }
        p.vz -= 5 * dt; p.z += p.vz * dt;
        if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
        if (p.b) chip(c, p.R, p.x, p.y - p.z, p.r * (1 + p.z * 0.3), p.t * p.w, 0.8 * (1 - k), 1 - k ** 3);
        return true;
      });
      c.globalCompositeOperation = "lighter";
      for (const p of parts) if (!p.s && !p.b) ember(c, p.x, p.y - p.z, p.r * 2, p.c, 1 - p.t / p.l);
      c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
      blocks(c, t, dt, true);
      fx = fx.filter((f) => { f.t += dt * 1000; if (f.t < 0) return true; if (f.t >= f.ms) return false; c.save(); f.f(c, f.t / f.ms); c.restore(); return true; });
    }
    if (t >= S.end && S.resolve) { const r = S.resolve; S.resolve = null; const me = S; setTimeout(() => { if (S === me) skip(); }, 3000); r(); } // het spel gaat door; de laatste rook trekt snel weg, dan pas beweegt de rest weer (skip)
    if (S && (S.resolve || parts.length || fx.length)) raf = requestAnimationFrame(frame);
    else skip();
  }

  // De drie blokken: front = false tekent de schaduw op de grond, true het blok zelf
  function blocks(c, t, dt, front) {
    for (const b of S.B) {
      const p = (t - BANG) / b.d;
      if (p < 0 || p >= 1) continue;
      const x = mix(S.C.x, b.x, p), y = mix(S.C.y, b.y, p), arc = 4 * p * (1 - p), h = arc * b.top * 0.55, s = (0.45 + 0.55 * cl(p * 4)) * (1 + 1.7 * arc);
      if (!front) { c.fillStyle = `rgba(0,0,0,${0.2 + 0.35 * p * p})`; c.beginPath(); c.ellipse(x, y, b.r * (1.5 - 0.4 * p), b.r * (1.15 - 0.25 * p), 0, 0, TAU); c.fill(); continue; }
      if (Math.random() < dt * 22) smoke(x, y - h, 1, { d: 0.2, r0: 0.2 * s, r1: 0.55 * s, a: 0.5, l: 1.2, v: 0.2, up: 0 });
      if (Math.random() < dt * 25) sparks(x, y - h, 1, 0.8);
      big(c, b.R, x, y - h, b.r * s, b.sp * t / 1000);
    }
  }

  const busy = () => Boolean(S?.resolve);
  function release() { CalmClock.hold(false); document.body.classList.remove("sv-blast"); }
  // De knal meteen weg (de tegels blijven)
  function skip() {
    cancelAnimationFrame(raf); raf = 0;
    parts = []; fx = [];
    const r = S?.resolve; S = null;
    release();
    if (el?.fx) el.fx.width = el.fx.height = 0;
    r?.();
  }
  // Alles weg: nieuw potje of naar het menu
  function stop() {
    skip();
    CalmClock.cancel(calmId); calmId = 0;
    for (const it of items) { it.cv.width = it.cv.height = 0; it.cv.remove(); }
    items = [];
    el?.tokens.querySelectorAll(".sv-dead").forEach((g) => g.classList.remove("sv-dead"));
  }

  // Console: de knal vanaf de eerste vulkaan (of een willekeurige tegel), zonder regels
  function test() {
    // eslint-disable-next-line no-undef
    const m = model, v = m.tiles.find((t) => t.terrain === "vulkaan") ?? m.tiles[0];
    const pick = m.tiles.filter((t) => t !== v && t.number != null).sort(() => Math.random() - 0.5).slice(0, 3), marks = [];
    return blast({ tile: v, hits: pick.map((tile, i) => ({ tile, dead: i === 2 })), onHit: (i) => { marks.push({ tile: pick[i].id, kind: i === 2 ? "puin" : "goud" }); show(m, { marks }); } });
  }

  return { init, show, blast, skip, stop, test, debug, get busy() { return busy(); }, hides: (id) => items.some((it) => it.go && it.kind === "puin" && it.id === id) };
})();
