// Koopmansschip (aan of uit bij de spelregels, main.js sectie "Koopmansschip"): een volgeladen kogge legt een ronde lang
// aan bij een haven. Wie binnen twee straten van die haven woont mag een keer 1 tegen 1 ruilen.
//   Koopschip.berth(model, haven, blocked)  ligplaats en route, of null (geen plek); blocked(p, r) = daar ligt al iets
//   Koopschip.omen(plek)      belboei voor de haven (een beurt vooraf)
//   Koopschip.arrive(plek)    Promise, klaar als hij ligt       Koopschip.leave()  saluutschoten en weg
//   Koopschip.flags(huizen)   koopmansvlag bij wie nog mag ruilen: [{ id, x, y, left }] (left = naar links, want rechtsboven ligt een getal)
//   Koopschip.trade(huis, geeft, krijgt)  Promise: kaart erin, kaart eruit
//   Koopschip.skip() / restore(plek, step) / stop()       .dry = waar de bootjes niet mogen varen (js/boats.js)
// plek = { o: ligplaats, a: richting, in: [4 punten], out: [4 punten], from, to } (route zichtbaar vanaf/tot, 0-1)
// Ontwerpen: https://claude.ai/artifact/Fm6DYiEjU5qC6Bjnf5aArN. Maten in bordeenheden (een tegel heeft straal 1).
const Koopschip = (() => {
  const { TAU, clamp, mix, sm, rnd, glow, at, oval, box, poly, line, card } = Teken;
  const GOODS = ["#8a5a2b", "#eeeae0", "#e0b43c", "#b8613c", "#7c87a6"];
  const PAPER = ["#ff6b4a", "#ffd257", "#5fd0c5", "#f78fb3", "#9be15d"];
  const L = 1.75, W = 0.86;     // lengte en breedte
  const SAIL = 7, AWAY = 9;     // binnenvaren en wegvaren, in seconden
  const TRADE = 4.8;            // kaart erin, kaart eruit

  // ---------- Het schip (x = vooruit); f = zeil opgerold, 0-1 ----------
  function hull(x, L, W, wood, deck, blunt = 0.5) {
    const p = (l, w) => { x.beginPath(); x.moveTo(l / 2, 0); x.bezierCurveTo(l * 0.4, -w * blunt, l * 0.2, -w / 2, 0, -w / 2); x.bezierCurveTo(-l * 0.25, -w / 2, -l * 0.46, -w * 0.44, -l / 2, -w * 0.3); x.lineTo(-l / 2, w * 0.3); x.bezierCurveTo(-l * 0.46, w * 0.44, -l * 0.25, w / 2, 0, w / 2); x.bezierCurveTo(l * 0.2, w / 2, l * 0.4, w * blunt, l / 2, 0); x.closePath(); };
    p(L, W); x.fillStyle = wood; x.fill(); x.strokeStyle = "rgba(30,14,4,.8)"; x.lineWidth = 0.014; x.stroke();
    p(L * 0.965, W * 0.9); x.strokeStyle = "#e0ac48"; x.lineWidth = 0.014; x.stroke();
    p(L * 0.92, W * 0.78); x.fillStyle = deck; x.fill();
    x.save(); x.clip(); x.strokeStyle = "rgba(70,36,12,.32)"; x.lineWidth = 0.006; x.beginPath();
    for (let y = -W / 2; y < W / 2; y += 0.045) { x.moveTo(-L / 2, y); x.lineTo(L / 2, y); } x.stroke(); x.restore();
  }
  function sail(x, px, span, belly, col, dark, f, stripe) { // f = 0 bol, 1 opgerold
    const b = mix(belly, 0.035, f), h = span / 2, path = () => { x.beginPath(); x.moveTo(px, -h); x.quadraticCurveTo(px + b * 2, -h * 0.25, px + b, 0); x.quadraticCurveTo(px + b * 2, h * 0.25, px, h); x.quadraticCurveTo(px + b * 0.35, 0, px, -h); x.closePath(); };
    if (f < 0.9) { x.save(); x.translate(-0.05, 0.08); path(); x.fillStyle = "rgba(20,8,0,.25)"; x.fill(); x.restore(); }
    path(); const g = x.createLinearGradient(px, 0, px + b * 1.4 + 0.01, 0); g.addColorStop(0, dark); g.addColorStop(0.6, col); g.addColorStop(1, col); x.fillStyle = g; x.fill();
    if (stripe) { x.save(); x.clip(); x.fillStyle = stripe; for (let i = 0; i < 4; i++) x.fillRect(px - 0.02, -h + span * (i * 2 + 1) / 8 - span / 32, b * 2.2, span / 8.5); x.restore(); }
    path(); x.strokeStyle = "rgba(50,26,8,.6)"; x.lineWidth = 0.009; x.stroke();
    line(x, "#4a2d14", 0.03, [px, -h - 0.04], [px, h + 0.04]); oval(x, "#5c3a1c", px, 0, 0.034); oval(x, "#a77a46", px - 0.008, -0.01, 0.014);
  }
  const crate = (x, a, b, c, s = 0.1) => { box(x, "rgba(20,8,0,.4)", a - s / 2 + 0.015, b - s / 2 + 0.02, s, s, 0.01); box(x, c, a - s / 2, b - s / 2, s, s, 0.01); x.strokeStyle = "rgba(40,18,4,.6)"; x.lineWidth = 0.008; x.strokeRect(a - s / 2, b - s / 2, s, s); line(x, "rgba(255,255,255,.25)", 0.01, [a - s * 0.36, b - s * 0.36], [a + s * 0.36, b - s * 0.36]); };
  const barrel = (x, a, b, s = 0.05) => { oval(x, "rgba(20,8,0,.4)", a + 0.014, b + 0.018, s); oval(x, "#7a4a22", a, b, s); oval(x, "#b07a42", a - s * 0.1, b - s * 0.1, s * 0.68); x.strokeStyle = "#3e2712"; x.lineWidth = 0.007; x.stroke(); };
  const pennant = (x, a, b, c, t, s = 1) => { const q = (i) => Math.sin(t * 5 - i * 1.6) * 0.018 * i * s; x.fillStyle = c; x.beginPath(); x.moveTo(a, b - 0.05 * s); for (let i = 1; i <= 4; i++) x.lineTo(a - 0.07 * i * s, b - 0.05 * s * (1 - i / 4) + q(i)); for (let i = 3; i >= 0; i--) x.lineTo(a - 0.07 * i * s, b + 0.05 * s * (1 - i / 4) + q(i)); x.fill(); };
  const lamp = (x, a, b, c, t) => { glow(x, "255,196,90", a, b, 0.16, 0.6 + 0.15 * Math.sin(t * 3 + a * 9)); oval(x, "#ffe7a0", a, b, 0.024); };
  let still = null; // aangemeerd: romp, lading en opgerold zeil als plaatje
  function kogge(x, t, f) {
    if (f < 1) body(x, f);
    else {
      if (!still) { still = document.createElement("canvas"); still.width = 480; still.height = 320; const y = still.getContext("2d"); y.setTransform(240, 0, 0, 240, 240, 160); body(y, 1); }
      x.drawImage(still, -1, -2 / 3, 2, 4 / 3);
    }
    pennant(x, 0.02, 0, "#e0a52a", t, 1.6); lamp(x, -0.84, 0, 0, t);
  }
  function body(x, f) {
    hull(x, 1.75, 0.86, "#7d4a22", "#c9975a", 0.78); box(x, "#8f5a2c", -0.82, -0.22, 0.24, 0.44, 0.03); box(x, "#b27a42", -0.79, -0.19, 0.18, 0.38, 0.02);
    for (let i = 0; i < 30; i++) { const a = -0.5 + (i % 10) * 0.11 + 0.03 * rnd(i), b = (Math.floor(i / 10) - 1) * 0.22 + 0.06 * (rnd(i + 40) - 0.5); if (Math.abs(a) < 0.08 && Math.abs(b) < 0.1) continue; rnd(i + 9) > 0.35 ? crate(x, a, b, GOODS[i % 5], 0.1 + 0.03 * rnd(i + 3)) : barrel(x, a, b, 0.055); }
    for (const [a, b] of [[0.05, 0.05], [0.18, -0.08], [-0.2, 0.1], [0.3, 0.06]]) crate(x, a, b, GOODS[Math.round(a * 20 + 9) % 5], 0.13);
    sail(x, 0.02, 1.16, 0.27, "#fff0d2", "#d9b67c", f, "#c8322b");
  }
  function shade(x, a) { x.save(); const c = Math.cos(-a), s = Math.sin(-a); x.translate(c * 0.07 - s * 0.1, s * 0.07 + c * 0.1); x.fillStyle = "rgba(0,18,34,.4)"; x.beginPath(); x.ellipse(0, 0, L * 0.5, W * 0.52, 0, 0, TAU); x.fill(); x.restore(); }
  function ship(x, p, t, k) {
    if (k <= 0.01) return;
    x.save(); x.globalAlpha = k; x.translate(p.x, p.y); x.rotate(p.a + Math.sin(t * 0.9) * 0.012);
    shade(x, p.a); kogge(x, t, p.f);
    x.restore();
  }
  function foam(x, px, py, a, v, c) { // boeggolf en kielzog
    if (v < 0.02) return;
    at(x, px, py, a, 1, () => {
      for (const s of [-1, 1]) for (let i = 0; i < 16; i++) { const q = i / 16, d = -q * 2.6; glow(x, "235,250,255", L * 0.42 + d, s * (W * 0.34 + q * 0.62) + Math.sin(c * 4 + i) * 0.02, 0.1 + q * 0.13, 0.55 * v * (1 - q)); }
    });
  }

  // ---------- Ligplaats en route ----------
  const bez = (p, q) => [0, 1].map((j) => (1 - q) ** 3 * p[0][j] + 3 * (1 - q) ** 2 * q * p[1][j] + 3 * (1 - q) * q * q * p[2][j] + q ** 3 * p[3][j]);
  // [langs de kust, van de kust af] vanaf de ligplaats; de eerste is het mooist, de rest voor kusten met eilanden ernaast
  const WAYS = [[[6.5, 4], [4.5, 1.5], [2.2, 0.1]], [[5, 6], [3.6, 2.6], [1.8, 0.1]], [[2.6, 7.5], [2.4, 3.6], [1.3, 0.15]], [[0.4, 7.5], [1.2, 4], [1, 0.3]]];
  const gapTo = (tiles, x, y) => { // afstand tot het dichtstbijzijnde land, < 0 = erop
    let best = 9;
    for (const t of tiles) { const a = Math.abs(x - t.center.x), b = Math.abs(y - t.center.y); best = Math.min(best, Math.max(b, a * 0.866 + b * 0.5) - 0.866); }
    return best;
  };
  const HULL = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.28, 0.42], [0.28, -0.42], [-0.42, 0.36], [-0.42, -0.36]];
  function berth(model, h, blocked = () => false) {
    const own = model.tiles.find((t) => t.id === h.tileId);
    if (!own || own.terrain === "mist") return null;
    const z = -h.ny * Math.sign(h.x) < 0 ? 1 : -1; // liefst van opzij binnen: boven en onder is weinig zee
    const m = el?.board.getScreenCTM(), T = el?.table.getBoundingClientRect(); // liefst helemaal in beeld
    const seen = (x, y) => { if (!m) return true; const X = x * m.a + m.e - T.left, Y = y * m.d + m.f - T.top; return X > 0 && Y > 0 && X < T.width && Y < T.height; };
    let best = null;
    for (const s of [z, -z]) {
      const tx = -h.ny * s, ty = h.nx * s, a = Math.atan2(ty, tx), c = Math.cos(a), n = Math.sin(a);
      for (const w of [0.86, 1, 1.15, 1.3]) for (const u of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6]) {
        const o = { x: h.x + h.nx * w + tx * u, y: h.y + h.ny * w + ty * u };
        if (blocked(o, 0.8) || HULL.some(([p, q]) => gapTo(model.tiles, o.x + c * p * L - n * q * W, o.y + n * p * L + c * q * W) < 0.04)) continue;
        const P = (p, q) => [o.x + tx * p + h.nx * q, o.y + ty * p + h.ny * q];
        // Zo min mogelijk over land of langs een ander schip; het stuk daarachter is niet te zien (from, to)
        const find = (dir) => WAYS.map((way, i) => {
          const pts = [...way.map(([p, q]) => P(p * dir, q)), P(0, 0)];
          let hit = 0, last = 0;
          for (let k = 0; k <= 40; k++) { const [x, y] = bez(pts, k / 40); if (gapTo(model.tiles, x, y) < 0.34 || (k < 36 && blocked({ x, y }, 0.75))) { hit++; last = k / 40; } }
          return { pts, last, cost: hit * 3 + i };
        }).reduce((p, q) => (q.cost < p.cost ? q : p));
        const A = find(-1), B = find(1), cost = A.cost + B.cost + HULL.filter(([p, q]) => !seen(o.x + c * p * L - n * q * W, o.y + n * p * L + c * q * W)).length * 1.5 + (w - 0.86) * 6 + Math.abs(u) * 2 + (s === z ? 0 : 1.5);
        if (A.last > 0.8 || B.last > 0.8) continue;
        if (!best || cost < best.cost) best = { o, a, in: A.pts, out: [...B.pts].reverse(), from: A.last, to: 1 - B.last, cost };
      }
    }
    return best;
  }
  function pose(S, t, away) { // v = vaart, k = zichtbaar
    const q = away ? clamp(t / AWAY) ** 1.8 : 1 - (1 - clamp(t / SAIL)) ** 1.8, P = away ? S.out : S.in, p = bez(P, q), e = 0.01;
    const n = q < 1 - e ? bez(P, q + e) : p, b = q < 1 - e ? p : bez(P, q - e);
    return { x: p[0], y: p[1], a: Math.atan2(n[1] - b[1], n[0] - b[0]), v: away ? sm(0, 2, t) : 1 - sm(SAIL - 3, SAIL - 0.3, t), f: away ? 1 - sm(0, 1.6, t) : sm(SAIL - 2.4, SAIL - 0.2, t),
      k: away ? 1 - sm(S.to - 0.16, S.to, q) : sm(S.from, S.from + 0.12, q) };
  }

  // ---------- Belboei, vlaggen, ruil en saluut ----------
  const ring = (x, px, py, c, n = 3, r = 0.8, rgb = "255,225,150") => { for (let i = 0; i < n; i++) { const q = (c * 0.35 + i / n) % 1; x.strokeStyle = `rgba(${rgb},${0.75 * (1 - q)})`; x.lineWidth = 0.03; x.beginPath(); x.ellipse(px, py, 0.15 + q * r, (0.15 + q * r) * 0.85, 0, 0, TAU); x.stroke(); } };
  function buoy(lo, hi, o, c, k) {
    const r = Math.sin(c * 2.2) * 0.16;
    ring(lo, o.x, o.y, c);
    at(hi, o.x, o.y, r, 1.15 * k, () => {
      oval(hi, "rgba(0,18,34,.4)", 0.06, 0.08, 0.24, 0.14);
      oval(hi, "#b3262b", 0, 0.02, 0.22, 0.15);
      oval(hi, "#fff3dc", 0, -0.01, 0.15, 0.1);
      poly(hi, "#8a5a22", [[-0.13, 0], [-0.05, -0.4], [0.05, -0.4], [0.13, 0]]);
      poly(hi, "#c99236", [[-0.13, 0], [-0.05, -0.4], [0, -0.4], [0, 0]]);
      hi.fillStyle = "#ffd76a";
      hi.beginPath();
      hi.arc(0, -0.2, 0.085, Math.PI, 0);
      hi.lineTo(0.11, -0.14);
      hi.lineTo(-0.11, -0.14);
      hi.fill();
      oval(hi, "#8a5a22", -r * 0.5, -0.13, 0.026);
      line(hi, "#4a2d14", 0.022, [0, -0.4], [0, -0.78]);
      at(hi, 0, -0.7, Math.PI, 1, () => pennant(hi, 0, 0, "#f0c65a", c, 1.5));
    });
  }
  function flag(lo, hi, w, q, c) { // q = 0 weg, 1 staat
    if (q <= 0) return;
    glow(lo, "255,215,110", w.x, w.y, 0.5, 0.6 * q);
    hi.globalAlpha = clamp(q * 3);
    const d = w.left ? -1 : 1; // over het land heen: naar de kant zonder getal
    at(hi, w.x + 0.12 * d, w.y - 0.08 - (1 - q) ** 2 * 1.4, 0, 1, () => {
        line(hi, "#4a2d14", 0.03, [0, 0], [0, -0.78]);
        const p = (u, v) => [u * 0.56 * d, -0.76 + v * 0.36 + Math.sin(c * 4 - u * 4) * 0.035 * u];
        hi.beginPath();
        for (let j = 0; j <= 8; j++) hi.lineTo(...p(j / 8, 0));
        for (let j = 8; j >= 0; j--) hi.lineTo(...p(j / 8, 1));
        hi.closePath();
        hi.fillStyle = "#1f7f8c";
        hi.fill();
        hi.strokeStyle = "#f0c65a";
        hi.lineWidth = 0.022;
        hi.stroke();
        line(hi, "#ffe9b8", 0.022, p(0.5, 0.2), p(0.5, 0.8));
        line(hi, "#ffe9b8", 0.022, p(0.25, 0.32), p(0.75, 0.32));
        for (const u of [0.25, 0.75]) { const [a, b] = p(u, 0.56); hi.fillStyle = "#ffe9b8"; hi.beginPath(); hi.arc(a, b, 0.055, 0, Math.PI); hi.fill(); }
        oval(hi, "#f0c65a", 0, -0.8, 0.034);
    });
    hi.globalAlpha = 1;
  }
  function swap(hi, from, mid, give, get, t) { // t in seconden, klaar bij TRADE
    const a = sm(0, 1.5, t), b = sm(3, TRADE, t), q = clamp((t - 1.7) / 1.2), there = t < 3, k = there ? a : b;
    const x = there ? mix(from.x, mid.x, a) : mix(mid.x, from.x, b), y = (there ? mix(from.y, mid.y, a) : mix(mid.y, from.y - 0.55, b)) - Math.sin(k * Math.PI) * 0.6;
    glow(hi, "255,226,130", mid.x, mid.y, 1.3, Math.sin(q * Math.PI));
    card(hi, q > 0.5 ? get : give, x, y, 0.5 + 0.35 * (there ? a : 1 - b * 0.6), 0, Math.cos(q * Math.PI * 3), sm(0, 0.3, t), q > 0.5 ? 0.7 : 0);
    const u = clamp((t - 2.2) / 1.1);
    if (u > 0 && u < 1) for (let n = 0; n < 14; n++) { const g = n * TAU / 14; glow(hi, "255,214,90", mid.x + Math.cos(g) * u * 1.1, mid.y + Math.sin(g) * u * 0.9, 0.09, 1 - u); }
  }
  const SHOTS = [0.9, 2, 3.1];
  function salute(hi, S, t, c) { // drie schoten vol gekleurd papier
    SHOTS.forEach((at0, n) => {
      const u = t - at0;
      if (u < 0 || u > 3) return;
      const b = pose(S, at0, true), a = b.a + (n % 2 ? 1.5 : -1.5);
      for (let j = 0; j < 7; j++) glow(hi, "240,240,240", b.x + Math.cos(a) * (0.3 + j * 0.12 + u * 0.25), b.y + Math.sin(a) * (0.3 + j * 0.12 + u * 0.25), 0.2 + u * 0.22, 0.7 * (1 - u / 2));
      hi.globalAlpha = clamp(3 - u);
      for (let j = 0; j < 44; j++) {
        const d = 0.4 + (1 - Math.exp(-u * 2.2)) * (0.7 + 1.5 * rnd(j + n * 50)), g = a + (rnd(j + 9) - 0.5) * 1.3;
        at(hi, b.x + Math.cos(g) * d, b.y + Math.sin(g) * d + u * 0.1, c * 4 * (rnd(j) - 0.5) + j, 1, () => box(hi, PAPER[j % 5], -0.035, -0.018 * Math.abs(Math.cos(c * 6 + j)), 0.07, 0.036, 0));
      }
      hi.globalAlpha = 1;
    });
  }

  // ---------- Verloop ----------
  let el = null, mode = "", S = null, t = 0, clock = 0, last = 0, raf = 0, calmId = 0;
  let waiting = null, deal = null, shots = 0, bell = 0;
  const flying = new Map(); // huis-id -> { x, y, q (0-1), on }

  function init(elements) { el = elements; } // { board, low, fx, table }
  function go(m, plan = S) { mode = m; S = plan; t = 0; wake(); }
  function omen(plan) { settle(); bell = 0; go("voor", plan); }
  function arrive(plan) { settle(); Teken.loadCards(); return new Promise((res) => { waiting = res; go("in", plan); }); }
  function leave() { if (mode !== "ligt" && mode !== "in") return; settle(); flags([]); shots = 0; go("uit"); }
  function trade(home, give, get) {
    if (mode !== "ligt") return Promise.resolve(true);
    settle();
    return new Promise((res) => {
      waiting = res;
      deal = { t: 0, from: { x: home.x, y: home.y }, mid: { x: S.o.x * 0.9, y: S.o.y * 0.9 - 0.75 }, give, get };
      if (api.sound) { const s = Teken.sound(); s.tone(1.9, 880, 0.5, 0.12, "triangle"); s.tone(2.05, 1319, 0.7, 0.12, "triangle"); }
      wake();
    });
  }
  function flags(homes) {
    for (const h of homes) { const f = flying.get(h.id); if (f) f.on = true; else flying.set(h.id, { x: h.x, y: h.y, left: h.left, q: 0, on: true }); }
    for (const [id, f] of flying) if (!homes.some((h) => h.id === id)) f.on = false;
  }
  function settle() { const w = waiting; waiting = null; deal = null; w?.(true); } // wie wacht mag door
  function skip() { if (mode === "in") { mode = "ligt"; t = 0; } settle(); wake(); } // vangnet
  function restore(plan, step) { if (step === "voor") { omen(plan); t = 9; } else if (step === "ligt") { Teken.loadCards(); go("ligt", plan); } }
  function stop() {
    cancelAnimationFrame(raf); CalmClock.cancel(calmId);
    raf = calmId = 0; mode = ""; S = null; flying.clear();
    settle();
    if (el) { Teken.fit(el, "low", null); Teken.fit(el, "fx", null); }
  }
  // Binnenvaren, ruilen en het saluut op volle snelheid, de rest op de rustige klok
  function wake() { if (!raf && !calmId) { last = performance.now(); next(); } }
  function next() {
    if (raf || calmId) return;
    if (mode === "in" || mode === "uit" || deal) raf = requestAnimationFrame(frame);
    else if (mode) calmId = CalmClock.next(frame, 1);
    else { Teken.fit(el, "low", null); Teken.fit(el, "fx", null); }
  }
  function frame(now) {
    raf = calmId = 0;
    const dt = clamp((now - last) / 1000, 0, 0.06);
    last = now; clock += dt; t += dt;
    try { draw(dt); } catch (err) { console.warn("Koopmansschip tekenen mislukt", err); stop(); return; }
    next();
  }
  function draw(dt) {
    if (mode === "voor") {
      const b = Teken.around([S.o], 1.2, 1.3, 1.2, 1.1);
      buoy(Teken.fit(el, "low", b), Teken.fit(el, "fx", b), S.o, clock, sm(0, 0.8, t));
      if (t < 4 && t > 0.4 + bell * 0.9 && bell < 4) { bell++; ding(); }
      return;
    }
    if (mode === "in" && t >= SAIL) { mode = "ligt"; t = 0; if (waiting) settle(); ding(); }
    if (mode === "uit" && (t >= AWAY || pose(S, t, true).k <= 0) && t > SHOTS[2] + 3) { mode = ""; S = null; flying.clear(); return; }
    const away = mode === "uit", p = mode === "ligt" ? { ...S.o, a: S.a, v: 0, f: 1, k: 1 } : pose(S, t, away);
    for (const [id, f] of flying) { f.q = clamp(f.q + (f.on ? dt : -dt) / 0.7); if (!f.on && !f.q) flying.delete(id); }
    const lo = Teken.fit(el, "low", Teken.around([p, ...(flying.size ? [S.o, ...flying.values()] : [])], p.v > 0.02 ? 2.8 : 1.3, p.v > 0.02 ? 2.8 : 1.3, p.v > 0.02 ? 2.8 : 1.3, p.v > 0.02 ? 2.8 : 1.3));
    const top = [...flying.values(), ...(deal ? [deal.from, deal.mid] : []), ...(away ? SHOTS.map((s) => pose(S, s, true)) : [])];
    const hi = Teken.fit(el, "fx", top.length ? Teken.around(top, away ? 2.9 : 1.5, away ? 2.9 : 1.8, away ? 2.9 : 1.5, away ? 2.9 : 1.4) : null);
    lo.globalAlpha = p.k; foam(lo, p.x, p.y, p.a, p.v, clock); lo.globalAlpha = 1;
    ship(lo, p, clock, p.k);
    if (!hi) return;
    for (const f of flying.values()) flag(lo, hi, f, f.q, clock);
    if (away) {
      salute(hi, S, t, clock);
      while (shots < SHOTS.length && t > SHOTS[shots]) { shots++; if (api.sound) { const s = Teken.sound(); s.noise(0, 0.9, 420, 0.5); s.tone(0, 62, 0.5, 0.4); } }
    }
    if (deal) { deal.t += dt; swap(hi, deal.from, deal.mid, deal.give, deal.get, deal.t); if (deal.t >= TRADE) settle(); }
  }
  function ding() { if (api.sound) { const s = Teken.sound(); s.tone(0, 1047, 1.1, 0.07); s.tone(0, 2637, 0.7, 0.03); } }

  // Hier mogen de bootjes niet varen: de ligplaats, en tijdens het varen ook de route
  function dry() {
    if (!S) return [];
    const list = [0.42, -0.42].map((u) => ({ x: S.o.x + Math.cos(S.a) * u, y: S.o.y + Math.sin(S.a) * u, r: 0.5 }));
    if (mode === "ligt") return list;
    const P = mode === "uit" ? S.out : S.in;
    for (let k = 1; k < 12; k++) { const [x, y] = bez(P, k / 12); list.push({ x, y, r: 0.5 }); }
    return list;
  }

  const api = { init, berth, omen, arrive, leave, flags, trade, skip, restore, stop, sound: true, get dry() { return dry(); }, get mode() { return mode; } };
  return api;
})();
