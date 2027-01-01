// De Gulle Tornado (aan of uit bij de spelregels, main.js sectie "Tornado"): een ramp die alleen maar geeft.
// Eén beurt vooraf draait er een donkere wolk boven drie tegels; bij de volgende beurtwissel slingert hij over drie tegels,
// zuigt daar grondstoffen op en laat ze als kaarten vallen op één van die drie. Daarna breekt de zon door.
//   Tornado.omen(model, near)     wolk en schaduw boven de tegels near
//   Tornado.strike(model, route, { onGift })  Promise, klaar als de kaarten van het bord mogen; onGift = geef ze aan de spelers
//     route = { start: {x, y}, stops: [{ id, kind } x3], end: id, homes: [{x, y}], stacks: [{x, y}] }
//   Tornado.skip() / restore(model, storm) / stop()
// Ontwerpen: https://claude.ai/artifact/GK9pG2GHU4KHmPvH4fqSHS. Maten in bordeenheden (een tegel heeft straal 1).
const Tornado = (() => {
  const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const sm = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  const rnd = (i) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const H = 2.75;                        // hoogte van de slurf
  const DUR = 8;                         // de tocht, in seconden
  const ARR = [1.9, 3.9, 5.9, 7.7], GO = [2.8, 4.8, 6.8, 99]; // aankomst bij en vertrek van de drie tegels en het eindpunt
  const OFF = 3.9, GIVE = 5.3;           // na de tocht: kaarten naar de dorpen, en van daar naar de spelers
  const SUN = 13;                        // zo lang schijnt de zon daarna
  const DUST = "196,172,134", BODY = ["214,208,196", "142,136,128", "70,66,66"], STREAK = ["255,250,238", "176,168,156", "60,56,58"];
  const CLOUD = ["92,92,102", "150,150,160"], LEAF = "#5f7f34", BITS = ["#6b4a2a", "#d9b25a", "#8d8478", LEAF, "#3f3026", "#e6d3a4"];

  // ---------- Plaatjes (één keer getekend, dan alleen nog neergezet) ----------
  const cache = new Map();
  const canvasOf = (n) => { const c = document.createElement("canvas"); c.width = c.height = n; return c; };
  function soft(c) {
    if (cache.has(c)) return cache.get(c);
    const v = canvasOf(64), x = v.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${c},1)`); g.addColorStop(0.45, `rgba(${c},.55)`); g.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    cache.set(c, v);
    return v;
  }
  function puff(x, c, px, py, r, a, flat = 1) {
    if (a <= 0.004) return;
    x.globalAlpha = clamp(a); x.drawImage(soft(c), px - r, py - r * flat, r * 2, r * 2 * flat); x.globalAlpha = 1;
  }
  const poly = (x, c, pts) => { x.fillStyle = c; x.beginPath(); pts.forEach((q) => x.lineTo(...q)); x.fill(); };
  const disc = (x, a, b, r, r2 = r, rot = 0) => { x.beginPath(); x.ellipse(a, b, r, r2, rot, 0, TAU); x.fill(); };
  const DRAW = {
    hout(x) {
      for (const [a, b, r] of [[-0.1, 0.34, -0.12], [0.06, -0.1, 0.1]]) {
        x.save(); x.translate(a, b); x.rotate(r);
        x.fillStyle = "#6b3d1c"; x.beginPath(); x.roundRect(-0.82, -0.25, 1.6, 0.5, 0.2); x.fill();
        x.fillStyle = "#94602f"; x.fillRect(-0.66, -0.2, 1.3, 0.13);
        x.strokeStyle = "#4a2810"; x.lineWidth = 0.05; x.beginPath(); x.moveTo(-0.5, 0.05); x.lineTo(0.1, 0.05); x.moveTo(-0.1, 0.15); x.lineTo(0.4, 0.15); x.stroke();
        x.fillStyle = "#e7c58c"; disc(x, 0.76, 0, 0.16, 0.25); x.fillStyle = "#a8763c"; disc(x, 0.76, 0, 0.08, 0.13);
        x.restore();
      }
    },
    wol(x) {
      x.fillStyle = "#3b2f2a"; for (const a of [-0.36, -0.14, 0.2, 0.4]) x.fillRect(a - 0.05, 0.25, 0.11, 0.5);
      x.fillStyle = "#cfc4b2"; for (const [a, b, r] of [[-0.42, 0.1, 0.34], [0, 0.16, 0.4], [0.4, 0.1, 0.32]]) disc(x, a, b, r);
      x.fillStyle = "#fbf6ea"; for (const [a, b, r] of [[-0.46, -0.02, 0.31], [-0.16, -0.2, 0.34], [0.2, -0.18, 0.34], [0.44, 0, 0.28], [0, 0.06, 0.36]]) disc(x, a, b, r);
      x.fillStyle = "#3b2f2a"; disc(x, 0.72, -0.16, 0.2, 0.27, -0.35); disc(x, 0.52, -0.28, 0.16, 0.07, 0.5);
      x.fillStyle = "#fff"; disc(x, 0.77, -0.22, 0.06); x.fillStyle = "#111"; disc(x, 0.79, -0.22, 0.03);
    },
    graan(x) {
      x.lineCap = "round";
      for (let i = -3; i <= 3; i++) {
        const e = i * 0.2;
        x.strokeStyle = i % 2 ? "#d79a25" : "#b87a17"; x.lineWidth = 0.08; x.beginPath(); x.moveTo(-i * 0.09, 0.78); x.quadraticCurveTo(0, 0.1, e, -0.45); x.stroke();
        x.fillStyle = i % 2 ? "#ffd866" : "#f0b93a";
        for (let j = 0; j < 4; j++) for (const s of [-1, 1]) disc(x, e + s * 0.06 + i * 0.02 * j, -0.3 - j * 0.14, 0.055, 0.11, s * 0.5);
      }
      x.fillStyle = "#a33a1e"; x.beginPath(); x.roundRect(-0.24, 0.14, 0.48, 0.15, 0.06); x.fill();
    },
    steen(x) {
      for (const [a, b] of [[-0.44, 0.3], [0.42, 0.3], [0, -0.2]]) {
        x.fillStyle = "#8a3217"; x.beginPath(); x.roundRect(a - 0.42, b - 0.2, 0.84, 0.46, 0.05); x.fill();
        x.fillStyle = "#cf6237"; x.beginPath(); x.roundRect(a - 0.42, b - 0.24, 0.84, 0.34, 0.05); x.fill();
        x.fillStyle = "#e88a5c"; x.fillRect(a - 0.36, b - 0.21, 0.72, 0.07);
      }
    },
    erts(x) {
      poly(x, "#4d5663", [[-0.78, 0.4], [-0.6, -0.25], [-0.1, -0.66], [0.5, -0.42], [0.8, 0.2], [0.5, 0.6], [-0.4, 0.64]]);
      poly(x, "#8b98a8", [[-0.6, -0.25], [-0.1, -0.66], [0.12, -0.1], [-0.3, 0.16]]);
      poly(x, "#6c7887", [[-0.1, -0.66], [0.5, -0.42], [0.44, 0.06], [0.12, -0.1]]);
      poly(x, "#b9c7d6", [[-0.1, -0.66], [-0.34, -0.3], [-0.14, -0.2]]);
      for (const [a, b] of [[-0.3, 0.34], [0.3, 0.3], [0.56, 0.05]]) poly(x, "#8fe0ff", [[a, b - 0.13], [a + 0.09, b], [a, b + 0.13], [a - 0.09, b]]);
    },
  };
  function sprite(kind) {
    const key = `item-${kind}`;
    if (cache.has(key)) return cache.get(key);
    const v = canvasOf(128), x = v.getContext("2d");
    x.translate(64, 64); x.scale(60, 60); x.shadowColor = "rgba(20,8,0,.75)"; x.shadowBlur = 5;
    DRAW[kind](x);
    cache.set(key, v);
    return v;
  }
  function item(x, kind, px, py, s, rot = 0, a = 1) {
    if (a <= 0.01 || s <= 0.005) return;
    x.save(); x.globalAlpha = clamp(a); x.translate(px, py); x.rotate(rot); x.drawImage(sprite(kind), -s, -s, s * 2, s * 2); x.restore();
  }
  const cards = {};
  function loadCards() { for (const k of Object.keys(DRAW)) if (!cards[k]) { cards[k] = new Image(); cards[k].src = `assets/cards/${k}.webp`; } }
  function card(x, kind, px, py, h, rot, flip, a = 1) {
    const i = cards[kind];
    if (!i?.naturalWidth || a <= 0.01) return;
    const w = (h * i.naturalWidth) / i.naturalHeight;
    x.save(); x.globalAlpha = clamp(a); x.translate(px, py); x.rotate(rot); x.scale(Math.max(0.06, flip), 1);
    x.fillStyle = "rgba(20,8,0,.4)"; x.beginPath(); x.roundRect(-w / 2 + 0.03, -h / 2 + 0.04, w, h, 0.05); x.fill();
    x.drawImage(i, -w / 2, -h / 2, w, h);
    x.restore();
  }

  // ---------- De slurf ----------
  const R = (u) => 0.1 + 0.66 * u ** 1.7; // straal op hoogte u (0 = grond, 1 = wolk)
  const axis = (u, c, lean) => Math.sin(c * 1.9 - u * 2.8) * 0.17 * u + Math.sin(c * 0.9 + u * 4) * 0.07 * u + lean * u * u;
  // Rondvliegend stuk buit: { x, y, f: vóór de slurf langs? }
  function orbit(i, S, c) {
    const u = 0.3 + 0.5 * rnd(i * 3 + 1), a = c * (4.2 - 2 * u) + i * 2.4, r = R(u) + 0.17;
    return { x: S.x + axis(u, c, S.lean) + Math.cos(a) * r, y: S.y - u * H * S.h + Math.sin(a) * r * 0.32, f: Math.sin(a) > 0 };
  }
  // Los takje, steentje, strootje of blaadje
  function bit(x, i, px, py, s, rot) {
    x.save(); x.translate(px, py); x.rotate(rot); x.fillStyle = BITS[i % 6];
    if (i % 6 === 2 || i % 6 === 4) disc(x, 0, 0, s * 0.6, s * 0.45);
    else if (i % 6 === 3) { x.beginPath(); x.moveTo(-s, 0); x.quadraticCurveTo(0, -s * 0.75, s, 0); x.quadraticCurveTo(0, s * 0.75, -s, 0); x.fill(); }
    else x.fillRect(-s, -s * 0.17, s * 2, s * 0.34);
    x.restore();
  }
  // Ruis aan de voet: stofkrans, windstrepen over de grond en losse rommel; achter en vóór de slurf apart
  function grit(x, S, c, k, front) {
    for (let i = 0; i < 34; i++) {
      const q = (c * 0.55 + rnd(i + 800)) % 1, a = i * 2.4 + c * (3.4 - 1.6 * q);
      if (Math.sin(a) > 0 !== front) continue;
      const d = 0.16 + q * 1.05;
      puff(x, i % 3 ? DUST : BODY[1], S.x + Math.cos(a) * d, S.y + Math.sin(a) * d * 0.42 - Math.sin(q * Math.PI) * 0.16, 0.2 + q * 0.32, (front ? 0.8 : 1) * k * (1 - q * q) * sm(0, 0.12, q), 0.75);
    }
    x.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const q = rnd(i + 830), a = c * (6 - 3 * q) + rnd(i + 860) * TAU, d = 0.22 + q * 0.95;
      if (Math.sin(a + 0.4) > 0 !== front) continue;
      x.strokeStyle = `rgba(${i % 3 ? DUST : BODY[0]},${(0.75 - 0.45 * q) * k})`; x.lineWidth = 0.016 + 0.024 * rnd(i + 890);
      x.beginPath(); x.ellipse(S.x, S.y + 0.02, d, d * 0.42, 0, a, a + 0.5 + 0.7 * rnd(i + 880)); x.stroke();
    }
    for (let i = 0; i < 84; i++) {
      const q = rnd(i + 900), w = (c * (0.5 + rnd(i + 930) * 0.6) + rnd(i + 960)) % 1, a = c * (5.4 - 3 * q) + rnd(i + 990) * TAU;
      if (Math.sin(a) > 0 !== front) continue;
      const d = 0.2 + q * 1.02 + w * 0.14, up = Math.sin(w * Math.PI) * (0.1 + 0.42 * rnd(i + 1020));
      x.globalAlpha = k * sm(0, 0.12, w) * sm(1, 0.85, w);
      bit(x, i, S.x + Math.cos(a) * d, S.y + Math.sin(a) * d * 0.44 - up, 0.04 + 0.038 * rnd(i + 1050), a + c * 6 * (rnd(i + 1080) - 0.5));
    }
    x.globalAlpha = 1;
  }
  function funnel(x, S, c, k, loot = []) {
    if (k <= 0.01) return;
    x.lineCap = x.lineJoin = "round";
    const hh = H * S.h * Math.min(1, k * 1.1), w = 0.55 + 0.45 * k, cx = (u) => S.x + axis(u, c, S.lean), cy = (u) => S.y - u * hh, N = 22;
    const cloud = (front) => {
      for (let i = 0; i < 13; i++) {
        const a = (i * TAU) / 13 + c * 0.8, y = Math.sin(a);
        if (y > 0 === front) puff(x, CLOUD[i % 2], cx(1) + Math.cos(a) * 0.82 * w, cy(1) - 0.08 + y * 0.22, 0.5 + 0.16 * rnd(i), 0.8 * k, 0.62);
      }
    };
    const streaks = (front) => {
      for (let i = 0; i < 120; i++) {
        const u = (rnd(i) + c * 0.1 * (1 + rnd(i + 9))) % 1, a0 = c * (7 - 3.6 * u) + rnd(i + 20) * TAU, len = 0.7 + 1.3 * rnd(i + 30), m = (((a0 + len / 2) % TAU) + TAU) % TAU;
        if (m < Math.PI !== front) continue;
        const r = R(u) * w * (0.86 + 0.24 * rnd(i + 50));
        x.strokeStyle = `rgba(${STREAK[i % 3]},${(front ? 0.62 : 0.3) * (0.4 + 0.6 * rnd(i + 60)) * k * sm(0, 0.08, u) * sm(1, 0.85, u)})`;
        x.lineWidth = 0.014 + 0.04 * rnd(i + 70) * (0.5 + u);
        x.beginPath(); x.ellipse(cx(u), cy(u), r, r * 0.3, 0, a0, a0 + len); x.stroke();
      }
    };
    grit(x, S, c, k, false); cloud(false); streaks(false);
    for (const o of loot) if (!o.f) item(x, o.k, o.x, o.y, o.s, o.r, o.a * 0.85);
    const g = x.createLinearGradient(S.x - 0.75, 0, S.x + 0.75, 0), A = 0.78 * k;
    g.addColorStop(0, `rgba(${BODY[1]},${A * 0.8})`); g.addColorStop(0.36, `rgba(${BODY[0]},${A})`); g.addColorStop(0.62, `rgba(${BODY[1]},${A})`); g.addColorStop(1, `rgba(${BODY[2]},${A})`);
    x.fillStyle = g; x.beginPath();
    for (let i = 0; i <= N; i++) { const u = i / N; x.lineTo(cx(u) - R(u) * w * (1 + 0.05 * Math.sin(c * 9 + i * 1.3)), cy(u)); }
    for (let i = N; i >= 0; i--) { const u = i / N; x.lineTo(cx(u) + R(u) * w * (1 + 0.05 * Math.sin(c * 8 + i * 1.7 + 2)), cy(u)); }
    x.fill();
    streaks(true); cloud(true); grit(x, S, c, k, true);
    for (const o of loot) if (o.f) item(x, o.k, o.x, o.y, o.s, o.r, o.a);
  }
  function ground(x, S, c, k) { // schaduw en stof onder de fiches
    if (k <= 0.01) return;
    puff(x, "12,10,16", S.x + 0.12, S.y + 0.1, 0.95, 0.5 * k, 0.55);
    for (let i = 0; i < 16; i++) {
      const q = (c * 0.9 + rnd(i)) % 1, a = i * 2.4 + c * 2.6, r = 0.16 + q * 0.75;
      puff(x, DUST, S.x + Math.cos(a) * r, S.y + Math.sin(a) * r * 0.42 - q * 0.1, 0.14 + q * 0.24, 0.5 * k * (1 - q));
    }
  }

  // ---------- De tocht: W = { start, stops, end, homes, stacks, top } ----------
  function at(W, t) {
    const P = [W.start, ...W.stops, W.end];
    let i = 0;
    while (i < 3 && t > GO[i]) i++;
    const t0 = i ? GO[i - 1] : 0, q = clamp((t - t0) / (ARR[i] - t0)), e = i ? q * q * (3 - 2 * q) : 1 - (1 - q) ** 1.6;
    const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, bend = Math.sin(q * Math.PI) * (i % 2 ? -0.3 : 0.3) * (i ? 1 : 2);
    const d = q < 1 ? 0 : sm(0, 0.25, t - ARR[i]) * sm(0, 0.25, GO[i] - t) * 0.13; // boven een tegel blijft hij rondjes draaien
    return { x: a.x + dx * e - dy * 0.35 * bend + Math.sin(t * 7) * d, y: a.y + dy * e + dx * 0.35 * bend + Math.cos(t * 7) * d };
  }
  function pose(W, t) {
    const a = at(W, t), b = at(W, t - 0.25);
    return { ...a, lean: clamp((b.x - a.x) * 0.9, -0.5, 0.5), h: clamp((a.y - W.top) / (H + 0.35), 0.45, 1) }; // bovenaan het scherm is hij lager
  }
  function lootAt(W, S, t, c) {
    const out = [];
    for (let i = 0; i < 9; i++) {
      const n = Math.floor(i / 3), s = W.stops[n], p = (t - ARR[n] - (i % 3) * 0.16) / 0.95;
      if (p <= 0) continue;
      const q = sm(0, 1, p), o = orbit(i, S, c), a = i * 2.1, up = Math.sin(Math.min(1, p) * Math.PI) * 0.35;
      out.push({ k: s.kind, x: mix(s.x + Math.cos(a) * 0.5, o.x, q), y: mix(s.y + Math.sin(a) * 0.4, o.y, q) - up, s: (i % 3 ? 0.17 : 0.23) * mix(0.5, 1, sm(0, 0.4, p)), r: c * 3 * (i % 2 ? 1 : -1) + i, a: sm(0, 0.15, p), f: q < 1 || o.f });
    }
    return out;
  }
  function drawStorm(lo, hi, t, c) {
    const S = pose(W, t), k = sm(0, 1.1, t);
    for (let j = 16; j > 0; j--) { // stofspoor achter hem aan
      const b = t - j * 0.085, q = j / 16;
      if (b < 0) continue;
      const p = at(W, b), n = Math.floor(b * 9);
      puff(lo, DUST, p.x + (rnd(n) - 0.5) * 0.3, p.y + (rnd(n + 5) - 0.5) * 0.2, 0.2 + q * 0.34, 0.3 * (1 - q) * k);
    }
    for (let i = 0; i < 46; i++) { // weggeslingerde rommel
      const life = 1.5, n = Math.floor(t / life + rnd(i)), b = (n - rnd(i)) * life, q = (t - b) / life;
      if (b < 0.3) continue;
      const p = at(W, b), m = i + n * 53, a = rnd(m) * TAU, d = 0.15 + 0.75 * (1 - (1 - q) ** 2) * rnd(m + 3);
      puff(lo, DUST, p.x + Math.cos(a) * d * 0.7, p.y + Math.sin(a) * d * 0.4, 0.2 + 0.2 * q, 0.3 * (1 - q) * k);
      lo.globalAlpha = k * (1 - q * q);
      bit(lo, (m % 6) + 6, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.6 - Math.abs(Math.sin(q * TAU)) * 0.18 * (1 - q), 0.05 + 0.03 * rnd(m + 7), q * 9 * (rnd(m + 9) - 0.5) + m);
    }
    lo.globalAlpha = 1;
    ground(lo, S, c, k);
    funnel(hi, S, c, k, lootAt(W, S, t, c));
  }

  // ---------- Voorteken: draaiende wolk, en de tegels eronder liggen in de schaduw (geen rand: gebruikerskeuze) ----------
  function drawOmen(lo, hi, t, c, a) {
    const m = middle(near), calm = mix(1, 0.62, sm(5, 9, t)); // na een paar tellen dunner: de getallen moeten een beurt lang leesbaar blijven
    lo.save(); lo.beginPath();
    for (const p of near) { Hex.corners(p, 1).forEach((q, i) => (i ? lo.lineTo(q.x, q.y) : lo.moveTo(q.x, q.y))); lo.closePath(); }
    lo.fillStyle = `rgba(12,14,30,${0.3 * a})`; lo.fill(); lo.restore();
    puff(lo, "10,12,24", m.x, m.y, 2.5, 0.5 * a * calm);
    for (let i = 0; i < 40; i++) {
      const q = rnd(i), r = (0.25 + q * 1.55) * mix(1.5, 1, a), b = c * (0.75 - 0.4 * q) + (Math.floor(rnd(i + 7) * 3) * TAU) / 3 + q * 3.6;
      puff(hi, i % 4 ? "72,76,94" : "146,152,172", m.x + Math.cos(b) * r, m.y + Math.sin(b) * r * 0.9, 0.52 + 0.2 * rnd(i + 3), 0.46 * a * calm);
    }
    puff(hi, "24,26,40", m.x, m.y, 0.42, 0.4 * a * calm);
  }

  // ---------- Kaartenregen ----------
  function drawGift(lo, hi, t, c, a) {
    const E = W.end, S = pose(W, DUR), k = 1 - sm(0.1, 1.5, t), K = W.stops.map((s) => s.kind);
    Object.assign(S, { x: E.x, y: E.y });
    if (k > 0.01) { ground(lo, S, c, k); hi.save(); hi.translate(0, -(1 - k) * 1.1); funnel(hi, S, c, k); hi.restore(); } // hij lost op naar boven
    puff(lo, "255,220,120", E.x, E.y, 1.25, 0.5 * sm(1.2, 2.2, t) * a, 0.9);
    const spot = (n) => ({ x: E.x + (n - 1) * 0.52, y: E.y + 0.05 }), some = W.stacks.length > 0, away = some ? sm(OFF - 0.5, OFF, t) : 0;
    for (let n = 0; n < 3; n++) {
      const t0 = t - n * 0.35, o = orbit(n * 3, S, c), q = clamp((t0 - 0.3) / 2), e = 1 - (1 - q) ** 1.5, g = spot(n), w = 1 - q;
      item(hi, K[n], o.x, o.y, 0.23, c * 3, 1 - sm(0.05, 0.4, t0));
      if (t0 > 0.2) card(hi, K[n], mix(o.x, g.x, e) + Math.sin(q * 9 + n) * 0.35 * w, mix(o.y, g.y, e), 0.72, (n - 1) * 0.13 + Math.sin(q * 8 + n) * 0.5 * w, Math.abs(Math.cos(q * Math.PI * 3)) * w + 1 - w, (1 - away) * a);
    }
    const on = sm(OFF - 0.5, OFF, t) * a;
    for (const h of W.homes) if (on > 0) {
      hi.beginPath(); hi.arc(h.x, h.y, 0.4 + Math.sin(c * 4) * 0.02, 0, TAU);
      hi.strokeStyle = `rgba(70,34,6,${0.7 * on})`; hi.lineWidth = 0.13; hi.stroke(); hi.strokeStyle = `rgba(255,214,90,${on})`; hi.lineWidth = 0.07; hi.stroke();
    }
    const gone = 1 - sm(GIVE, GIVE + 0.35, t); // vanaf hier vliegen de echte kaarten naar de spelers (js/cards.js)
    for (const h of W.stacks) K.forEach((kind, n) => {
      const p = clamp((t - OFF + 0.25 - n * 0.16) / 0.8), e = sm(0, 1, p), g = spot(n);
      if (p > 0) card(hi, kind, mix(g.x, h.x + (n - 1) * 0.42, e), mix(g.y, h.y - 0.68, e) - Math.sin(p * Math.PI) * 0.5, 0.56, (n - 1) * 0.12 * e, 1, on * gone);
    });
  }

  // ---------- Zon door de wolken ----------
  let beam = null; // één straal als plaatje (hoogte 4,6, breedte 0,64), wordt per straal scheef getrokken
  function beamOf() {
    if (beam) return beam;
    beam = canvasOf(128);
    const x = beam.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "rgba(255,232,170,0)"); g.addColorStop(0.35, "rgba(255,232,170,1)"); g.addColorStop(0.85, "rgba(255,220,130,1)"); g.addColorStop(1, "rgba(255,220,130,0)");
    x.fillStyle = g; x.beginPath(); x.moveTo(38, 0); x.lineTo(90, 0); x.lineTo(128, 128); x.lineTo(0, 128); x.fill();
    return beam;
  }
  function drawSun(lo, hi, t, c, a) {
    const E = sunAt;
    puff(lo, "255,226,140", E.x, E.y, 1.5, 0.75 * a, 0.9);
    hi.save(); hi.globalCompositeOperation = "lighter";
    for (let i = 0; i < 5; i++) {
      const w = 0.16 + 0.16 * rnd(i), o = (i - 2) * 0.34 + Math.sin(c * 0.4 + i) * 0.1;
      hi.save(); hi.globalAlpha = a * (0.24 + 0.12 * Math.sin(c * 0.9 + i * 2));
      hi.transform(1, 0, -(1.8 - o * 0.5) / 4.6, 1, E.x + o, E.y + 0.6); hi.drawImage(beamOf(), -w, -4.6, w * 2, 4.6);
      hi.restore();
    }
    for (let i = 0; i < 22; i++) { const q = (c * 0.12 + rnd(i)) % 1; puff(hi, "255,240,190", E.x + (rnd(i + 4) - 0.5) * 1.5, E.y + 0.5 - q * 1.5, 0.05, a * Math.sin(q * Math.PI)); }
    hi.restore();
  }

  // ---------- Verloop ----------
  let el = null, home = null, guest = null, model = null;
  let mode = "";       // "" | voor | storm | gift | zon
  let near = [], W = null, sunAt = null, leaving = null; // leaving = { t } de wolk van het voorteken lost op terwijl de tornado komt
  let t = 0, clock = 0, last = 0, raf = 0, calmId = 0, waiting = null, spun = 0, held = false, audio = null, playing = [];

  function init(elements) { home = elements; el = guest || home; } // { board, tokens, low, fx, table }
  // Tijdelijk op andere canvassen (eilandjes achter het menu, js/menu-sea.js); zonder argument weer het bord.
  // elements.quiet = geen geluid, en de bootjes en schapen blijven bewegen
  function use(elements = null) { stop(); guest = elements; el = guest || home; }
  const middle = (P) => ({ x: P.reduce((s, p) => s + p.x, 0) / P.length, y: P.reduce((s, p) => s + p.y, 0) / P.length });
  const centerOf = (id) => model.tiles.find((o) => o.id === id).center;
  const go = (m) => { mode = m; t = 0; wake(); };

  function omen(m, ids) {
    model = m; near = ids.map(centerOf).map((p) => ({ x: p.x, y: p.y })); leaving = null;
    loadCards();
    go("voor");
  }
  function strike(m, route, { onGift } = {}) {
    model = m;
    loadCards();
    const pt = (id) => { const p = centerOf(id); return { id, x: p.x, y: p.y }; };
    W = { start: route.start, stops: route.stops.map((s) => ({ ...pt(s.id), kind: s.kind })), end: pt(route.end), homes: route.homes, stacks: route.stacks, top: topOf() };
    leaving = near.length ? { t: 0 } : null; spun = 0;
    CalmClock.cancel(calmId); calmId = 0;
    if (!el.quiet) { CalmClock.hold(true); held = true; } // bootjes en schapen staan stil tijdens de tocht: scheelt ±15 beelden per seconde
    go("storm");
    howl();
    return new Promise((resolve) => { waiting = { resolve, onGift }; });
  }
  function release() { if (held) { held = false; CalmClock.hold(false); } }
  function give() { const w = waiting; waiting = null; w?.onGift?.(); w?.resolve(true); }
  function skip() { // vangnet: meteen geven
    if (!waiting) return;
    hush(); release(); give(); near = []; leaving = null;
    sunAt = W.end; go("zon");
  }
  function restore(m, storm) { if (storm?.step === "voor") { omen(m, storm.near); t = 9; } }
  function stop() {
    cancelAnimationFrame(raf); CalmClock.cancel(calmId);
    raf = calmId = 0; mode = ""; near = []; W = leaving = null;
    hush(); release();
    if (el) { ctxOf("low", null); ctxOf("fx", null); }
    const w = waiting; waiting = null; w?.resolve(true);
  }

  // ---------- Tekenen ----------
  // Bovenkant van het scherm in bordeenheden
  function topOf() { const m = el.board.getScreenCTM(), b = el.table.getBoundingClientRect(); return m ? (b.top - m.f) / m.d : -9; }
  const around = (P, l, u, r, d) => [Math.min(...P.map((p) => p.x)) - l, Math.min(...P.map((p) => p.y)) - u, Math.max(...P.map((p) => p.x)) + r, Math.max(...P.map((p) => p.y)) + d];
  // Canvas zo groot als het stuk bord dat het nodig heeft, hoogstens 1280 beeldpunten breed; null = 0×0
  function ctxOf(name, box) {
    const c = el[name];
    if (!box) { if (c.width) { c.width = c.height = 0; c.dataset.k = ""; } return null; }
    const m = el.board.getScreenCTM();
    if (!m) return null;
    const T = el.table.getBoundingClientRect(), x = c.getContext("2d");
    const l = Math.max(0, Math.floor(box[0] * m.a + m.e - T.left)), o = Math.max(0, Math.floor(box[1] * m.d + m.f - T.top));
    const w = Math.max(1, Math.min(innerWidth, Math.ceil(box[2] * m.a + m.e - T.left)) - l), h = Math.max(1, Math.min(innerHeight, Math.ceil(box[3] * m.d + m.f - T.top)) - o);
    const d = Math.min(1.25, devicePixelRatio || 1, 1280 / w), k = [l, o, w, h, d].join();
    if (c.dataset.k !== k || !c.width) {
      c.dataset.k = k;
      Object.assign(c.style, { left: `${l}px`, top: `${o}px`, width: `${w}px`, height: `${h}px` });
      c.width = Math.round(w * d); c.height = Math.round(h * d);
    }
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height);
    x.setTransform(m.a * d, 0, 0, m.d * d, (m.e - T.left - l) * d, (m.f - T.top - o) * d);
    return x;
  }
  // De tocht en de kaarten op volle snelheid, wolk en zon op de rustige klok
  function wake() { if (!raf && !calmId) { last = performance.now(); next(); } }
  function next() {
    if (raf || calmId) return;
    if (mode === "storm" || mode === "gift") raf = requestAnimationFrame(frame);
    else if (mode) calmId = CalmClock.next(frame, 1);
    else { ctxOf("low", null); ctxOf("fx", null); }
  }
  function frame(now) {
    raf = calmId = 0;
    const dt = clamp((now - last) / 1000, 0, 0.06);
    last = now; clock += dt; t += dt;
    try { draw(dt); } catch (err) { console.warn("Tornado tekenen mislukt", err); give(); stop(); return; }
    next();
  }
  function draw(dt) {
    if (mode === "voor") {
      const b = around(near, 2.6, 2.6, 2.6, 2.6);
      drawOmen(ctxOf("low", b), ctxOf("fx", b), t, clock, sm(0, 1.6, t));
    } else if (mode === "storm" || mode === "gift") {
      if (mode === "storm" && t >= DUR) { release(); mode = "gift"; t -= DUR; near = []; leaving = null; }
      const b = around([W.start, ...W.stops, W.end, ...near], 2.4, 3.9, 2.4, 1.9), lo = ctxOf("low", b), hi = ctxOf("fx", b);
      if (mode === "storm") {
        spinTokens();
        if (leaving) { leaving.t += dt; drawOmen(lo, hi, 9, clock, 1 - sm(ARR[2], DUR - 0.3, leaving.t)); } // de wolk trekt weg als hij er bijna is
        drawStorm(lo, hi, t, clock);
      } else {
        drawGift(lo, hi, t, clock, 1 - sm(GIVE + 0.5, GIVE + 1.3, t));
        const s = sm(GIVE - 1, GIVE + 1.3, t);
        sunAt = W.end;
        if (s > 0) drawSun(lo, hi, t, clock, s);
        if (waiting && t >= GIVE) give();
        if (t > GIVE + 1.3) { mode = "zon"; t = 0; }
      }
    } else if (mode === "zon") {
      const b = around([sunAt], 2.2, 4.2, 3, 1.6), a = 1 - sm(SUN - 3, SUN, t);
      if (a > 0) drawSun(ctxOf("low", b), ctxOf("fx", b), t, clock, a); else mode = "";
    }
  }
  // Het fiche draait twee rondjes mee als hij eroverheen gaat
  function spinTokens() {
    const ids = [...W.stops, W.end].map((s) => s.id);
    while (spun < 4 && t > ARR[spun] - 0.5) {
      el.tokens.querySelector(`.token[data-tile="${ids[spun++]}"] .token-inner`)?.animate([{ transform: "rotate(0deg) scale(1)" }, { transform: "rotate(360deg) scale(1.18)" }, { transform: "rotate(720deg) scale(1)" }], { duration: 1500, easing: "ease-in-out" });
    }
  }

  // ---------- Geluid (Web Audio, geen bestanden) ----------
  // Huilende wind die aanzwelt en wegsterft, daarna drie tonen als de kaarten landen
  function howl() {
    if (!api.sound || el.quiet) return;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const a = audio, t0 = a.currentTime, len = DUR + 1.6, buf = a.createBuffer(1, a.sampleRate * 3, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      for (const [type, freq, swing, speed, q, vol] of [["lowpass", 210, 70, 0.31, 1, 0.5], ["bandpass", 520, 230, 0.47, 7, 0.34]]) {
        const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), o = a.createOscillator(), og = a.createGain();
        s.buffer = buf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.value = freq; o.frequency.value = speed; og.gain.value = swing;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 2); g.gain.setValueAtTime(vol, t0 + DUR - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
        o.connect(og).connect(f.frequency); s.connect(f).connect(g).connect(a.destination);
        s.start(t0); o.start(t0); s.stop(t0 + len); o.stop(t0 + len); playing.push(s, o);
      }
      [523, 659, 784].forEach((f, n) => {
        const o = a.createOscillator(), g = a.createGain(), at = t0 + DUR + 2.1 + n * 0.35;
        o.type = "triangle"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.2, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
        o.connect(g).connect(a.destination); o.start(at); o.stop(at + 1); playing.push(o);
      });
    } catch { /* geen geluid */ }
  }
  function hush() { for (const s of playing) try { s.stop(); } catch { /* al klaar */ } playing = []; }

  const api = { init, use, omen, strike, skip, restore, stop, sound: true, get mode() { return mode; } };
  return api;
})();
