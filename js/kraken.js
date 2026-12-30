// De Kraken (Spookkraken): wordt bij dubbel gooien verzet naar een ander zeevak en trekt daar misschien een boot de
// diepte in (regels en verloop: main.js, sectie "Kraken"). Gestalte en aanvallen gekozen op de kiespagina
// https://claude.ai/artifact/F6BCuGUQJGbcorBxEcX1er: gestalte 5, alle zes de aanvallen om de beurt.
// Tekenen in bordeenheden (zeshoek met straal 1); de tekening houdt niets bij, alles volgt uit de tijd.
const Kraken = (() => {
  const TAU = Math.PI * 2, { sin, cos, min, max, hypot, atan2, abs, PI } = Math;
  const cl = (v, a = 0, b = 1) => max(a, min(b, v));
  const seg = (t, a, b) => cl((t - a) / (b - a));                    // 0..1 tussen tijd a en b
  const ease = (v) => v * v * (3 - 2 * v), lerp = (a, b, v) => a + (b - a) * v;
  const mix = (p, q, v) => ({ x: lerp(p.x, q.x, v), y: lerp(p.y, q.y, v) });
  const rnd = (n) => { const v = sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const dot = (x, X, Y, r) => { x.beginPath(); x.arc(X, Y, max(0, r), 0, TAU); };
  // Veel stippen in één keer vullen (los vullen kostte in rust ruim twee keer zoveel tekentijd). ds = [x, y, straal]
  const dots = (x, ds, fill) => { x.beginPath(); for (const [X, Y, r] of ds) { x.moveTo(X + r, Y); x.arc(X, Y, r, 0, TAU); } x.fillStyle = fill; x.fill(); };

  // Kleuren: licht, midden, donker, zuignap, oog; glow = lichtgevende stippen op de armen
  const L = { l: "#5fd8e8", m: "#14647f", d: "#062b45", s: "#b9fbff", eye: "#eaffff", glow: "#6ff3ff" };

  // ---------- Tentakel ----------
  // Een lijn van punten wordt een taps toelopende arm met schaduw, licht en zuignappen.
  function arm(x, pts, w, L, { lift = 0.02, suck = true, side = 1, flat = false } = {}) {
    const n = pts.length; if (n < 3) return;
    const A = [], B = [], M = [];
    for (let i = 0; i < n; i++) {
      const p = pts[max(0, i - 1)], q = pts[min(n - 1, i + 1)], h = hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / h, ny = (q.x - p.x) / h;
      const v = i / (n - 1), r = w * 0.5 * (0.13 + 0.87 * (1 - v) ** 0.8), P = pts[i];
      A.push({ x: P.x + nx * r, y: P.y + ny * r }); B.push({ x: P.x - nx * r, y: P.y - ny * r }); M.push({ nx, ny, r });
    }
    const shape = (a, b, ox = 0, oy = 0) => { x.beginPath(); a.forEach((p, i) => (i ? x.lineTo(p.x + ox, p.y + oy) : x.moveTo(p.x + ox, p.y + oy))); for (let i = n - 1; i >= 0; i--) x.lineTo(b[i].x + ox, b[i].y + oy); x.closePath(); };
    x.lineJoin = x.lineCap = "round";
    if (lift > 0) { shape(A, B, lift * 0.6, lift); x.fillStyle = "rgba(0,8,18,.38)"; x.fill(); }
    shape(A, B); x.strokeStyle = L.d; x.lineWidth = 0.022; x.stroke(); x.fillStyle = L.m; x.fill();
    if (flat) return;
    const mid = pts.map((p, i) => ({ x: p.x + M[i].nx * M[i].r * side * 0.25, y: p.y + M[i].ny * M[i].r * side * 0.25 }));
    shape(side > 0 ? A : B, mid); x.globalAlpha *= 0.55; x.fillStyle = L.l; x.fill(); x.globalAlpha /= 0.55;
    if (suck) {
      let run = 0; const S = [];
      for (let i = 1; i < n - 1; i++) {
        run += hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); const m = M[i]; if (run < m.r * 0.95) continue; run = 0;
        const X = pts[i].x - m.nx * m.r * side * 0.5, Y = pts[i].y - m.ny * m.r * side * 0.5, r = m.r * 0.32; if (r < 0.004) break;
        S.push([X, Y, r]);
      }
      dots(x, S, L.s); dots(x, S.map(([X, Y, r]) => [X, Y, r * 0.45]), L.d);
    }
    if (L.glow) {
      x.save(); x.globalCompositeOperation = "lighter";
      const G = []; for (let i = 1; i < n; i += 2) G.push([pts[i].x, pts[i].y, M[i].r]);
      dots(x, G.map(([X, Y, r]) => [X, Y, r * 1.5]), "rgba(60,220,255,.18)"); dots(x, G.map(([X, Y, r]) => [X, Y, r * 0.33]), "rgba(190,255,255,.9)");
      x.restore();
    }
  }
  // kronkelende arm vanaf (bx,by) in richting a
  function curl(bx, by, a, len, bend, clock, ph, n = 24) {
    const out = [{ x: bx, y: by }]; let X = bx, Y = by;
    for (let i = 1; i <= n; i++) { const s = i / n, h = a + bend * s * s * 2.6 + sin(clock * 0.9 + ph - s * 4) * 0.32 * s; X += cos(h) * len / n; Y += sin(h) * len / n; out.push({ x: X, y: Y }); }
    return out;
  }
  const quad = (p, c, q, g = 1, n = 26) => Array.from({ length: n + 1 }, (_, i) => { const v = (i / n) * g, u = 1 - v; return { x: u * u * p.x + 2 * u * v * c.x + v * v * q.x, y: u * u * p.y + 2 * u * v * c.y + v * v * q.y }; });
  // van basis naar de boot en er dan omheen gewikkeld; g = hoe ver de arm al is
  function wrap(base, B, dir, r0, r1, turns, g) {
    const a = atan2(base.y - B.y, base.x - B.x), e = { x: B.x + cos(a + dir * 0.9) * r0, y: B.y + sin(a + dir * 0.9) * r0 };
    const far = { x: lerp(base.x, e.x, 0.5) + cos(a + dir * PI / 2) * 0.16, y: lerp(base.y, e.y, 0.5) + sin(a + dir * PI / 2) * 0.16 };
    const all = quad(base, far, e, 1, 16);
    for (let i = 1; i <= 30; i++) { const v = i / 30, h = a + dir * (0.9 + v * turns * TAU), r = lerp(r0, r1, v); all.push({ x: B.x + cos(h) * r, y: B.y + sin(h) * r }); }
    return all.slice(0, max(3, Math.round(all.length * g)));
  }

  // ---------- Water ----------
  function ring(x, X, Y, r, a, w = 0.03) { if (a <= 0 || r <= 0) return; dot(x, X, Y, r); x.strokeStyle = `rgba(228,248,255,${a})`; x.lineWidth = w; x.stroke(); }
  function foam(x, X, Y, r, clock, a = 0.8) { for (let i = 0; i < 11; i++) { const h = i / 11 * TAU + sin(clock + i) * 0.1; dot(x, X + cos(h) * r, Y + sin(h) * r, r * (0.16 + 0.1 * sin(clock * 3 + i * 2))); x.fillStyle = `rgba(232,249,255,${a * 0.75})`; x.fill(); } }
  function splash(x, X, Y, t, p = 1, seed = 1) {
    if (t < 0 || t > 1.5) return; const v = t / 1.5;
    ring(x, X, Y, p * 0.95 * v ** 0.6, (1 - v) * 0.8, 0.06 * (1 - v)); ring(x, X, Y, p * 0.6 * v ** 0.6, (1 - v) * 0.7, 0.04 * (1 - v));
    for (let i = 0; i < 34; i++) {
      const life = 0.5 + rnd(i + seed) * 0.8, s = t / life; if (s > 1) continue;
      const h = rnd(i * 3 + seed) * TAU, d = p * (0.15 + rnd(i * 7 + seed) * 0.8) * (1 - (1 - s) ** 2), z = sin(s * PI);
      dot(x, X + cos(h) * d + z * 0.02, Y + sin(h) * d + z * 0.05, 0.02); x.fillStyle = "rgba(0,10,20,.25)"; x.fill();
      dot(x, X + cos(h) * d, Y + sin(h) * d, p * (0.013 + 0.03 * z * rnd(i + 5))); x.fillStyle = `rgba(236,250,255,${0.95 * (1 - s * s)})`; x.fill();
    }
  }
  function bubbles(x, X, Y, r, clock, a, n = 14) {
    if (a <= 0) return;
    for (let i = 0; i < n; i++) { const s = (clock * (0.5 + rnd(i) * 0.5) + rnd(i + 9)) % 1, h = rnd(i + 20 + Math.floor(clock * 0.7 + i)) * TAU, d = r * rnd(i + 40) ** 0.5; dot(x, X + cos(h) * d, Y + sin(h) * d, 0.012 + 0.026 * s); x.strokeStyle = `rgba(225,248,255,${a * sin(s * PI)})`; x.lineWidth = 0.011; x.stroke(); }
  }
  function wreck(x, X, Y, t, color, a, seed = 3) {
    if (t < 0 || a <= 0) return;
    x.save(); x.globalAlpha *= a;
    for (let i = 0; i < 8; i++) {
      const h = rnd(i + seed) * TAU, d = (0.08 + rnd(i + seed + 30) * 0.26) * (1 - Math.exp(-t * 2.4)), z = max(0, sin(cl(t / 0.6) * PI)) * 0.8;
      x.save(); x.translate(X + cos(h) * d, Y + sin(h) * d); x.rotate(h * 3 + t * (i % 2 ? 0.25 : -0.3) + z * 4); x.scale(1 + z * 0.6, 1 + z * 0.6);
      const w = 0.05 + rnd(i) * 0.06; x.fillStyle = "rgba(0,10,20,.35)"; x.fillRect(-w / 2 + 0.012, -0.008 + 0.014, w, 0.018);
      x.fillStyle = i % 4 === 0 ? color : i % 2 ? "#a87443" : "#7c5130"; x.fillRect(-w / 2, -0.01, w, 0.02); x.restore();
    }
    x.restore();
  }

  // ---------- Boot (zelfde vorm als pc-boot in het spel) ----------
  const HULL = "M0.32 0 C0.22 -0.09 -0.12 -0.1 -0.28 -0.075 L-0.3 0.075 C-0.12 0.1 0.22 0.09 0.32 0 Z", DECK = "M0.23 0 C0.15 -0.055 -0.1 -0.06 -0.22 -0.045 L-0.235 0.045 C-0.1 0.06 0.15 0.055 0.23 0 Z", SAIL = "M0.02 -0.17 Q0.12 0 0.02 0.17 L-0.025 0.17 Q0.06 0 -0.025 -0.17 Z";
  let P2 = null;
  function boat(x, B, { dx = 0, dy = 0, rot = 0, scale = 1, sink = 0, split = 0 } = {}) {
    if (sink >= 1 || scale <= 0.01) return; P2 ??= [HULL, DECK, SAIL].map((d) => new Path2D(d));
    const half = (s) => {
      x.save(); if (split) { x.translate(s * split * 0.1, 0); x.rotate(s * split * 0.55); const e = B.paint ? 1.2 : 0.5; x.beginPath(); x.moveTo(0, -e); x.lineTo(s * 0.03, -0.05); x.lineTo(-s * 0.02, 0.04); x.lineTo(0, e); x.lineTo(s * e, e); x.lineTo(s * e, -e); x.closePath(); x.clip(); }
      if (B.paint) { B.paint(x); x.restore(); return; } // rondvarend bootje (js/boats.js): zijn eigen tekening
      x.fillStyle = B.color; x.fill(P2[0]); x.strokeStyle = "#fff8e6"; x.lineWidth = 0.018; x.stroke(P2[0]); x.fillStyle = "#9a6a3c"; x.fill(P2[1]);
      if (!split || s > 0) { x.fillStyle = "#fff6e0"; x.fill(P2[2]); } x.strokeStyle = "#2b1d12"; x.lineWidth = 0.007; x.stroke(P2[0]); x.stroke(P2[2]);
      if (sink) { x.globalAlpha *= sink * 0.85; x.fillStyle = "#06263d"; x.fill(P2[0]); x.fill(P2[2]); }
      x.restore();
    };
    x.save(); x.globalAlpha *= 1 - sink ** 2; x.translate(B.x + dx, B.y + dy); x.rotate(B.rot + rot); const k = (B.paint ? 1 : 0.6) * scale * (1 - sink * 0.45); x.scale(k, k);
    if (!sink && !B.paint) { x.save(); x.translate(0.03, 0.05); x.fillStyle = "rgba(0,10,20,.4)"; x.fill(P2[0]); x.restore(); }
    if (split) { half(-1); half(1); } else half(1); x.restore();
  }

  // ---------- Gestaltes ----------
  function eye(x, X, Y, r, col, gaze, open = 1) {
    x.save(); x.translate(X, Y); dot(x, 0, 0, r * 1.25); x.fillStyle = "rgba(0,0,0,.5)"; x.fill();
    dot(x, 0, 0, r); const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, "#fff6cf"); g.addColorStop(0.45, col); g.addColorStop(1, "#7a3208"); x.fillStyle = g; x.fill();
    x.translate(cos(gaze) * r * 0.3, sin(gaze) * r * 0.3); x.beginPath(); x.ellipse(0, 0, r * 0.62 * max(0.1, open), r * 0.22, 0, 0, TAU); x.fillStyle = "#120406"; x.fill();
    dot(x, -r * 0.2, -r * 0.3, r * 0.14); x.fillStyle = "rgba(255,255,255,.9)"; x.fill(); x.restore();
  }
  const arms = (x, L, n, r, len, w, clock, from = 0, span = TAU) => { for (let i = 0; i < n; i++) { const a = from + (span === TAU ? i / n : (i + 0.5) / n - 0.5) * span, s = span < TAU ? (i < n / 2 ? -1 : 1) : i % 4 === 3 ? -1 : 1; arm(x, curl(cos(a) * r, sin(a) * r, a, len * (0.86 + 0.2 * rnd(i)), s * (span === TAU && i % 4 === 3 ? 0.3 : 0.55 + 0.5 * rnd(i + 4)), clock, i * 1.7), w, L, { side: s }); } };
  // Lijf rond (0,0); x-as = kijkrichting, gaze = waar de pupillen heen kijken
  function body(x, c, gaze) {
    x.save(); x.globalCompositeOperation = "lighter"; const h = x.createRadialGradient(0, 0, 0, 0, 0, 0.8); h.addColorStop(0, `rgba(40,210,255,${0.4 + 0.1 * sin(c * 1.5)})`); h.addColorStop(1, "rgba(0,120,255,0)"); dot(x, 0, 0, 0.8); x.fillStyle = h; x.fill(); x.restore();
    x.save(); x.globalAlpha *= 0.85; arms(x, L, 9, 0.14, 0.68, 0.1, c); x.restore();
    const p = 1 + 0.06 * sin(c * 2), g = x.createRadialGradient(-0.05, -0.05, 0, 0, 0, 0.3); g.addColorStop(0, "rgba(200,255,255,.95)"); g.addColorStop(0.4, "rgba(60,190,225,.85)"); g.addColorStop(1, "rgba(6,60,100,.8)"); x.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, r = 0.28 * p * (1 + 0.06 * cos(a * 8)); x.lineTo(cos(a) * r, sin(a) * r); } x.fillStyle = g; x.fill(); x.strokeStyle = "#b9fbff"; x.lineWidth = 0.014; x.stroke();
    const D = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; for (let k = 1; k < 4; k++) D.push([cos(a) * k * 0.07, sin(a) * k * 0.07, 0.008 + 0.009 * (0.5 + 0.5 * sin(c * 4 - k * 1.4))]); }
    dots(x, D, "#f2ffff");
    for (const s of [-1, 1]) { dot(x, 0.13 + cos(gaze) * 0.01, s * 0.09, 0.047); x.fillStyle = "#02182b"; x.fill(); dot(x, 0.13 + cos(gaze) * 0.022, s * 0.09 + sin(gaze) * 0.02, 0.022); x.fillStyle = "#fff"; x.fill(); }
  }
  // De Kraken in zijn vak. up 1 = boven, 0 = weg onder water; gaze = kijkrichting (radialen op het bord)
  function rest(x, clock, { up = 1, gaze = null, x: X = 0, y: Y = 0 } = {}) {
    x.save(); x.translate(X, Y);
    const g = x.createRadialGradient(0, 0, 0.1, 0, 0, 0.84); g.addColorStop(0, "rgba(0,12,24,.72)"); g.addColorStop(0.6, "rgba(0,14,28,.42)"); g.addColorStop(1, "rgba(0,14,28,0)"); dot(x, 0, 0, 0.84); x.globalAlpha = 0.35 + 0.65 * up; x.fillStyle = g; x.fill();
    if (up > 0.01) {
      const turn = gaze === null ? sin(clock * 0.17) * 0.5 - 0.5 : gaze, k = 0.72 + 0.28 * up;
      x.globalAlpha = up ** 1.5; x.save(); x.rotate(turn); x.scale(k, k); body(x, clock, gaze === null ? sin(clock * 0.6) * 2 : 0); x.restore();
      x.globalAlpha = 1; for (let i = 0; i < 2; i++) { const s = (clock * 0.22 + i / 2) % 1; ring(x, 0, 0, 0.42 + s * 0.4, sin(s * PI) * 0.16 * up, 0.018); }
    }
    x.globalAlpha = 1; if (up > 0.02 && up < 0.98) { bubbles(x, 0, 0, 0.6, clock, 0.9, 22); ring(x, 0, 0, 0.35 + 0.45 * up, 0.5 * sin(up * PI), 0.04); }
    x.restore();
  }

  // ---------- Aanvallen ----------
  // make(env) geeft { dur, hits: [[tijd, kracht]], poster, body(t) -> up, draw(x, t, clock) }
  // env: C (midden van zijn vak), B {x, y, rot, color}, look
  const jitter = (t, p) => ({ dx: sin(t * 47) * p, dy: cos(t * 53) * p });
  const MOVES = [
    { name: "Wurggreep", text: "Drie armen komen rond de boot omhoog, draaien zich eromheen en knijpen tot hij breekt.",
      make: ({ C, B, L, a }) => ({ dur: 5.6, poster: 2.4, hits: [[2.95, 0.6]], body: () => 1, draw(x, t, c) {
        const sq = ease(seg(t, 1.8, 2.95)), dn = ease(seg(t, 3.1, 4.4)), al = 1 - dn;
        const bases = [0, 2.3, -2.3].map((d, i) => ({ x: B.x - cos(a + d * 0.55) * (i ? 0.52 : 0.62), y: B.y - sin(a + d * 0.55) * (i ? 0.52 : 0.62) }));
        bases.forEach((b) => foam(x, b.x, b.y, 0.09 * seg(t, 0.1, 0.6), c, al)); if (t < 2.95) { boat(x, B, { ...jitter(t, 0.004 + 0.014 * sq), rot: sin(t * 6) * 0.05 * (1 + sq * 2) }); }
        else { wreck(x, B.x, B.y, t - 2.95, B.color, 1 - seg(t, 4.9, 5.6)); boat(x, B, { split: 0.5 + ease(seg(t, 2.95, 3.4)), sink: seg(t, 3.1, 4.4) }); }
        x.save(); x.globalAlpha = al; bases.forEach((b, i) => { const g = ease(seg(t, 0.25 + i * 0.25, 1.75 + i * 0.12)); if (g > 0) arm(x, wrap(b, B, i % 2 ? 1 : -1, 0.3 - 0.1 * sq - i * 0.02, (0.17 - 0.09 * sq) * (1 - dn * 0.6), 1.15, g), 0.13 * (1 - dn * 0.4), L, { lift: 0.05 * al, side: i % 2 ? 1 : -1 }); }); x.restore();
        splash(x, B.x, B.y, t - 2.95, 0.75, 4); bubbles(x, B.x, B.y, 0.26, c, seg(t, 3.2, 3.6) * (1 - seg(t, 4.7, 5.4)));
      } }) },
    { name: "Draaikolk", text: "Hij duikt en trekt zijn hele vak mee. De boot cirkelt steeds sneller naar het gat in het midden.",
      make: ({ C, B, L, a }) => ({ dur: 6, poster: 2.9, hits: [[4.35, 0.35]], body: (t) => 1 - ease(seg(t, 0, 0.9)) + ease(seg(t, 5.1, 6)), draw(x, t, c) {
        const g = ease(seg(t, 0.6, 1.9)) * (1 - ease(seg(t, 4.4, 5.3))), R = 0.8 * g, sp = t * t * 0.9;
        if (g > 0) { x.save(); x.translate(C.x, C.y); const q = x.createRadialGradient(0, 0, 0, 0, 0, max(0.01, R)); q.addColorStop(0, "#000509"); q.addColorStop(0.28, "#02131f"); q.addColorStop(0.75, "rgba(5,48,74,.85)"); q.addColorStop(1, "rgba(10,80,110,0)"); dot(x, 0, 0, R); x.fillStyle = q; x.fill(); x.lineCap = "round";
          for (let k = 0; k < 7; k++) { x.beginPath(); for (let i = 0; i <= 26; i++) { const v = i / 26, r = R * (0.16 + 0.8 * v), h = k / 7 * TAU + sp * 1.3 - v * 3.4 + 3; x[i ? "lineTo" : "moveTo"](cos(h) * r, sin(h) * r); } x.strokeStyle = `rgba(225,247,255,${(k % 2 ? 0.28 : 0.6) * g})`; x.lineWidth = k % 2 ? 0.018 : 0.034; x.stroke(); }
          x.globalAlpha = g * seg(t, 2, 3); for (let i = 0; i < 5; i++) { const h = i / 5 * TAU - t; arm(x, curl(cos(h) * 0.05, sin(h) * 0.05, h, 0.24, 1, c * 2, i, 14), 0.07, L, { lift: 0 }); } x.restore(); }
        const v = seg(t, 1.1, 4.3), r = hypot(B.x - C.x, B.y - C.y) * (1 - ease(v) ** 1.25), h = a + v * v * TAU * 2.2, tan = ease(seg(v, 0, 0.18));
        if (v < 1) boat(x, { ...B, x: C.x + cos(h) * r, y: C.y + sin(h) * r, rot: B.rot + (h - a) + tan * 0.4 }, { scale: 1 - 0.55 * v ** 4, sink: seg(v, 0.88, 1) * 0.9 });
        splash(x, C.x, C.y, t - 4.35, 0.6, 8); wreck(x, C.x, C.y, t - 4.6, B.color, seg(t, 4.6, 4.9) * (1 - seg(t, 5.4, 6)));
      } }) },
    { name: "Mokerslag", text: "Eén reusachtige arm rijst hoog boven het bord uit, blijft even hangen en slaat de boot aan stukken.",
      make: ({ C, B, L, a }) => ({ dur: 4.8, poster: 1.75, hits: [[2.05, 1]], body: () => 1, draw(x, t, c) {
        const rise = ease(seg(t, 0.2, 1.3)), slam = seg(t, 1.88, 2.05) ** 2, out = ease(seg(t, 2.8, 4)), D = hypot(B.x - C.x, B.y - C.y);
        if (t < 2.05) boat(x, B, { ...jitter(t, 0.004 * rise), rot: sin(t * 5) * 0.07 * rise }); else { wreck(x, B.x, B.y, t - 2.05, B.color, 1 - seg(t, 4.1, 4.8)); boat(x, B, { split: 1 + seg(t, 2.05, 2.5), sink: seg(t, 2.1, 3) }); }
        const back = (1 - slam) * rise, w = 0.2 + 0.2 * back, tip = { x: C.x + cos(a + 0.5 * back) * lerp(0.1 - 0.75 * back, D + 0.12, slam) * (1 - out), y: C.y + sin(a + 0.5 * back) * lerp(0.1 - 0.75 * back, D + 0.12, slam) * (1 - out) };
        const base = { x: C.x + cos(a) * 0.12, y: C.y + sin(a) * 0.12 }, bow = { x: (base.x + tip.x) / 2 + cos(a + PI / 2) * 0.42 * back, y: (base.y + tip.y) / 2 + sin(a + PI / 2) * 0.42 * back };
        if (rise > 0 && out < 1) { x.save(); x.globalAlpha = min(1, rise * 2) * (1 - out);
          if (back > 0.02) { x.save(); x.globalAlpha *= 0.4; const S = mix(tip, B, 0.75 * rise); arm(x, quad(base, mix(base, S, 0.5), S), w, { d: "rgba(0,8,18,.5)", m: "#000a14" }, { flat: true, lift: 0 }); x.restore(); }
          foam(x, base.x, base.y, 0.14, c); arm(x, quad(base, bow, tip), w * 1.1, L, { lift: 0.03 + 0.12 * back }); x.restore(); }
        const f = 1 - seg(t, 2.05, 2.3); if (t >= 2.05 && f > 0) { dot(x, B.x, B.y, 0.7 * (1.2 - f)); x.fillStyle = `rgba(240,252,255,${0.55 * f})`; x.fill(); }
        splash(x, B.x, B.y, t - 2.05, 1.25, 12); splash(x, B.x, B.y, t - 2.2, 0.8, 31); bubbles(x, B.x, B.y, 0.22, c, seg(t, 2.6, 2.9) * (1 - seg(t, 4, 4.6)));
      } }) },
    { name: "Opgeslokt", text: "Hij verdwijnt, zijn schaduw glijdt onder de boot en dan klapt een bek vol tanden eromheen dicht.",
      make: ({ C, B, L, a }) => { const Q = { x: B.x - cos(a) * 0.12, y: B.y - sin(a) * 0.12 }; return { dur: 5.4, poster: 2.62, hits: [[2.25, 0.35], [3.05, 0.7]], body: (t) => 1 - ease(seg(t, 0, 0.8)) + ease(seg(t, 4.4, 5.4)), draw(x, t, c) {
        const go = ease(seg(t, 0.6, 1.7)), S = mix(C, Q, go), sh = seg(t, 0.4, 0.9) * (1 - seg(t, 2.2, 2.4)), op = ease(seg(t, 2.1, 2.5)), sn = seg(t, 2.85, 3.05) ** 2, dn = ease(seg(t, 3.25, 4.2));
        if (sh > 0) { const r = 0.3 + 0.16 * seg(t, 1.6, 2.2), q = x.createRadialGradient(S.x, S.y, 0, S.x, S.y, r); q.addColorStop(0, `rgba(0,6,14,${0.9 * sh})`); q.addColorStop(0.6, `rgba(0,8,18,${0.65 * sh})`); q.addColorStop(1, "rgba(0,8,18,0)"); dot(x, S.x, S.y, r); x.fillStyle = q; x.fill(); }
        bubbles(x, S.x, S.y, 0.28, c, seg(t, 1, 1.6) * (1 - seg(t, 2.2, 2.5)), 24);
        x.save(); x.globalAlpha = 1 - dn; x.translate(Q.x, Q.y); x.scale(1 - dn * 0.35, 1 - dn * 0.35);
        if (op > 0) { const R = 0.44 * op; foam(x, 0, 0, R * 1.08, c); const q = x.createRadialGradient(0, 0, 0, 0, 0, R); q.addColorStop(0, "#050006"); q.addColorStop(0.6, "#430a1f"); q.addColorStop(0.86, "#b03a4e"); q.addColorStop(1, L.m); dot(x, 0, 0, R); x.fillStyle = q; x.fill(); x.strokeStyle = L.d; x.lineWidth = 0.03; x.stroke(); }
        x.restore(); const fall = seg(t, 2.35, 2.95); if (t < 3.05) boat(x, { ...B, x: lerp(B.x, Q.x, fall), y: lerp(B.y, Q.y, fall) }, { ...jitter(t, 0.01 * seg(t, 1.4, 2.2)), rot: fall * 1.3 + sin(t * 8) * 0.08 * seg(t, 1.2, 2), scale: 1 - 0.35 * fall });
        x.save(); x.globalAlpha = 1 - dn; x.translate(Q.x, Q.y); x.scale(1 - dn * 0.35, 1 - dn * 0.35);
        if (op > 0) for (let i = 0; i < 12; i++) { const h = i / 12 * TAU, R = 0.46 * op, e = lerp(R * 0.62, i % 2 ? 0.02 : -0.03, sn), w = TAU / 12 * 0.56 * R; x.save(); x.rotate(h); x.beginPath(); x.moveTo(R, -w); x.quadraticCurveTo(lerp(R, e, 0.5), -w * 0.85, e, 0); x.quadraticCurveTo(lerp(R, e, 0.5), w * 0.85, R, w); x.closePath(); const q = x.createLinearGradient(R, 0, e, 0); q.addColorStop(0, L.m); q.addColorStop(0.25 + 0.3 * sn, i % 2 ? L.m : L.l); q.addColorStop(0.35 + 0.35 * sn, "#fff3d6"); q.addColorStop(1, "#fffdf2"); x.fillStyle = q; x.fill(); x.strokeStyle = L.d; x.lineWidth = 0.012; x.stroke(); x.restore(); }
        x.restore(); splash(x, Q.x, Q.y, t - 2.2, 0.8, 5); splash(x, Q.x, Q.y, t - 3.05, 1, 17); wreck(x, Q.x, Q.y, t - 3.1, B.color, 1 - seg(t, 4.7, 5.4));
      } }; } },
    { name: "Meegesleurd", text: "Eén arm schiet uit, grijpt de boot en sleept hem met drie rukken naar het lijf. Daar gaat hij kopje-onder.",
      make: ({ C, B, L, a }) => ({ dur: 5.8, poster: 2.3, hits: [[1.75, 0.2], [2.45, 0.25], [3.15, 0.35]], body: (t) => 1 - 0.75 * ease(seg(t, 3.7, 4.5)) + 0.75 * ease(seg(t, 5, 5.8)), draw(x, t, c) {
        const shot = ease(seg(t, 0.35, 0.85)), v = 0.22 * ease(seg(t, 1.6, 1.95)) + 0.3 * ease(seg(t, 2.3, 2.65)) + 0.42 * ease(seg(t, 3, 3.5)), dn = ease(seg(t, 3.7, 4.5)), P = mix(B, C, v);
        if (v > 0.01 && dn < 1) { x.save(); x.globalAlpha = 1 - dn; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(P.x, P.y); x.quadraticCurveTo(lerp(P.x, B.x, 0.5) + cos(a + PI / 2) * s * 0.05, lerp(P.y, B.y, 0.5) + sin(a + PI / 2) * s * 0.05, B.x + cos(a + PI / 2) * s * 0.17, B.y + sin(a + PI / 2) * s * 0.17); x.strokeStyle = "rgba(230,248,255,.65)"; x.lineWidth = 0.025; x.stroke(); } x.restore(); }
        const tw = ((PI + a - B.rot + PI * 3) % TAU) - PI; boat(x, { ...B, x: P.x, y: P.y }, { rot: tw * ease(seg(t, 1.6, 2.6)) + sin(t * 11) * 0.07 * seg(t, 0.8, 1.2) * (1 - dn), sink: dn });
        if (shot > 0 && dn < 1) { x.save(); x.globalAlpha = 1 - dn; const base = { x: C.x - cos(a) * 0.1, y: C.y - sin(a) * 0.1 }; if (t < 0.85) arm(x, quad(base, { x: lerp(C.x, B.x, 0.4) + cos(a + PI / 2) * 0.3, y: lerp(C.y, B.y, 0.4) + sin(a + PI / 2) * 0.3 }, B, shot), 0.13, L, { lift: 0.08 }); else arm(x, wrap(base, P, 1, 0.17, 0.1, 1.1, lerp(0.42, 1, ease(seg(t, 0.85, 1.45)))), 0.13, L, { lift: 0.05 });
          const f = ease(seg(t, 3.3, 3.8)); if (f > 0) for (let i = 0; i < 6; i++) { const h = i / 6 * TAU + 0.3, b = { x: C.x + cos(h) * 0.42, y: C.y + sin(h) * 0.42 }; arm(x, quad(b, { x: C.x + cos(h + 0.8) * 0.3, y: C.y + sin(h + 0.8) * 0.3 }, C, f, 16), 0.13, L, { lift: 0.04 }); } x.restore(); }
        for (const [T, p] of [[1.7, 0.4], [2.4, 0.45], [3.1, 0.55], [4, 0.7]]) splash(x, P.x, P.y, t - T, p, T * 9); bubbles(x, C.x, C.y, 0.3, c, seg(t, 3.9, 4.2) * (1 - seg(t, 5, 5.6))); wreck(x, C.x + cos(a) * 0.45, C.y + sin(a) * 0.45, t - 4.1, B.color, 1 - seg(t, 5.1, 5.8));
      } }) },
    { name: "Inktwolk", text: "Zwarte inkt loopt over het vak. Je ziet alleen twee ogen en een lantaarntje, en dan gaat het licht uit.",
      make: ({ C, B, L, a }) => ({ dur: 6.2, poster: 2.7, hits: [[3.35, 0.5]], body: (t) => 1 - ease(seg(t, 0.7, 1.4)) + ease(seg(t, 4.9, 6)), draw(x, t, c) {
        const cv = 1 - ease(seg(t, 4.2, 5.8)); if (t < 3.35) boat(x, B, { rot: sin(t * 4) * 0.08, ...jitter(t, 0.012 * seg(t, 2.6, 3.2)) });
        const M = mix(C, B, 0.42); wreck(x, B.x, B.y, t - 3.4, B.color, 1 - seg(t, 5.6, 6.2));
        for (let i = 0; i < 26; i++) { const g = ease(seg(t, 0.2 + i * 0.045, 1.5 + i * 0.045)); if (!g || !cv) continue; const h = i * 2.4 + c * 0.05, d = (i / 26) ** 0.5 * 0.62 * g, O = mix(C, M, g), X = O.x + cos(h) * d, Y = O.y + sin(h) * d, r = (0.17 + 0.16 * rnd(i)) * g * (1.3 - 0.3 * cv); const q = x.createRadialGradient(X, Y, 0, X, Y, r * 1.35); q.addColorStop(0, `rgba(4,2,12,${0.93 * cv})`); q.addColorStop(0.55, `rgba(8,4,20,${0.75 * cv})`); q.addColorStop(1, "rgba(10,6,26,0)"); dot(x, X, Y, r * 1.35); x.fillStyle = q; x.fill(); }
        const e = seg(t, 1.7, 2) * (1 - seg(t, 3.9, 4.1)) * (abs(t - 2.5) < 0.07 ? 0.1 : 1); if (e > 0) for (const s of [-1, 1]) { const k = 0.12 + 0.1 * ease(seg(t, 2, 3.2)), X = lerp(C.x, B.x, k * 2) + cos(a + PI / 2) * s * 0.13, Y = lerp(C.y, B.y, k * 2) + sin(a + PI / 2) * s * 0.13; x.save(); x.globalCompositeOperation = "lighter"; const q = x.createRadialGradient(X, Y, 0, X, Y, 0.17); q.addColorStop(0, `rgba(255,190,60,${0.75 * e})`); q.addColorStop(1, "rgba(255,90,0,0)"); dot(x, X, Y, 0.17); x.fillStyle = q; x.fill(); x.restore(); x.save(); x.globalAlpha = e; eye(x, X, Y, 0.06, L.eye, a, 1); x.restore(); }
        const la = seg(t, 1.2, 1.6) * (1 - seg(t, 3.3, 3.4)) * (0.75 + 0.25 * sin(t * 23) * sin(t * 7)); if (la > 0) { x.save(); x.globalCompositeOperation = "lighter"; const q = x.createRadialGradient(B.x, B.y, 0, B.x, B.y, 0.3); q.addColorStop(0, `rgba(255,232,170,${la})`); q.addColorStop(0.25, `rgba(255,180,70,${0.5 * la})`); q.addColorStop(1, "rgba(255,130,20,0)"); dot(x, B.x, B.y, 0.3); x.fillStyle = q; x.fill(); x.restore(); }
        const g = ease(seg(t, 2.75, 3.3)), o = 1 - seg(t, 3.5, 4); if (g > 0 && o > 0) { x.save(); x.globalAlpha = o; for (const s of [-1, 1]) { const b = { x: B.x + cos(a + s * 1.9) * 0.5, y: B.y + sin(a + s * 1.9) * 0.5 }; arm(x, wrap(b, B, s, 0.2, 0.07, 0.8, g), 0.12, { ...L, m: "#160b24", l: "#3a2550", s: "#5d4a72", d: "#05020c", glow: L.glow }, { lift: 0 }); } x.restore(); }
        splash(x, B.x, B.y, t - 3.35, 0.6, 2); bubbles(x, B.x, B.y, 0.2, c, seg(t, 3.5, 3.8) * (1 - seg(t, 4.8, 5.4)));
      } }) },
  ];
  const MISS = ({ C, B, L, a }) => ({ dur: 3.4, poster: 1, hits: [[1.25, 0.3]], body: () => 1, draw(x, t, c) {
    const rise = ease(seg(t, 0.1, 0.9)), sl = seg(t, 1.05, 1.25) ** 2, out = ease(seg(t, 1.7, 2.6)), rock = max(0, t - 1.25), q = B.free ? 0.86 : 0.72, h = a + (B.off ?? 0.75), P = { x: C.x + cos(h) * q, y: C.y + sin(h) * q };
    if (!B.free) boat(x, B, { rot: sin(rock * 9) * 0.35 * Math.exp(-rock * 1.8) * (rock > 0), dx: cos(a) * 0.05 * sin(cl(rock / 1.6) * PI), dy: sin(a) * 0.05 * sin(cl(rock / 1.6) * PI) });
    if (rise > 0 && out < 1) { x.save(); x.globalAlpha = min(1, rise * 2) * (1 - out); const up = rise * (1 - sl), tip = mix({ x: C.x - cos(a) * 0.3, y: C.y - sin(a) * 0.3 }, P, sl); arm(x, quad(C, { x: (C.x + tip.x) / 2 + cos(a + PI / 2) * 0.35 * up, y: (C.y + tip.y) / 2 + sin(a + PI / 2) * 0.35 * up }, tip, rise), 0.17 + 0.1 * up, L, { lift: 0.02 + 0.09 * up }); x.restore(); }
    splash(x, P.x, P.y, t - 1.25, 0.8, 6);
  } });

  // Aanval op B = { x, y, rot, color } ten opzichte van zijn midden. Rondvarend bootje (Boats.grab): paint = eigen tekening,
  // glide = zoveel vaart heeft hij nog als hij gegrepen wordt; free = vaart zelf door (mis), off = klap zoveel radialen ernaast
  function plan(B, hit) {
    const a = atan2(B.y, B.x), A = (hit ? MOVES[nextMove()].make : MISS)({ C: { x: 0, y: 0 }, B, L, a });
    A.gaze = a;
    if (!B.glide) return A;
    const { x: X, y: Y } = B, draw = A.draw;
    A.draw = (x, t, c) => { const r = B.glide * Math.exp(-t / 0.5); B.x = X - cos(B.rot) * r; B.y = Y - sin(B.rot) * r; draw(x, t, c); };
    return A;
  }
  // Kijkrichting tijdens een aanval: draait rustig naar zijn prooi en daarna weer terug
  function aim(clock, A, t) {
    const idle = sin(clock * 0.17) * 0.5 - 0.5, d = ((A.gaze - idle + PI * 5) % TAU) - PI;
    return idle + d * ease(seg(t, 0, 0.7)) * (1 - ease(seg(t, A.dur - 0.7, A.dur)));
  }

  // ---------- Op het bord ----------
  // Twee kleine canvassen (alleen zo groot als het stuk bord dat ze nodig hebben): #krakenlaag met het beest (onder
  // rover en stukken) en #krakenfx met de aanval (erboven). Zonder Kraken op het bord zijn ze 0×0 en loopt er niets.
  // #krakendim verduistert de rest van het bord tijdens een aanval, #krakenkies vangt de tikken in de kiesmodus.
  const SWIM_S = 2.1;     // onderduiken en elders weer opduiken (s)
  let el = {}, model = null;
  let hex = null;         // "q,r" van zijn zeevak (null = nog niet op het bord)
  let act = null;         // lopende animatie: { kind: "zwem"|"val", t0, resolve, … }
  let raf = 0, calm = 0, onPick = null, lastBag = null, bag = [], audio = null;

  const hexOf = (k) => model?.seaHexes?.find((h) => `${h.q},${h.r}` === k) ?? null;
  const cornersOf = (h, r = 1) => [0, 1, 2, 3, 4, 5].map((i) => `${h.center.x + r * model.size * cos(i * PI / 3)},${h.center.y + r * model.size * sin(i * PI / 3)}`).join(" ");

  function init(o) { el = o; model = o.model; } // { board, low, fx, dim, pick, table, model }

  // Canvas over het vak (x0, y0, x1, y1 in bordeenheden) leggen; null = weg
  function ctxOf(c, box) {
    if (!box) { if (c.width) c.width = c.height = 0; return null; }
    const m = el.board.getScreenCTM(); if (!m) return null;
    const T = el.table.getBoundingClientRect(), d = min(1.5, devicePixelRatio || 1);
    const l = max(0, Math.floor(box[0] * m.a + m.e - T.left)), t = max(0, Math.floor(box[1] * m.d + m.f - T.top));
    const w = max(1, min(innerWidth, Math.ceil(box[2] * m.a + m.e - T.left)) - l), h = max(1, min(innerHeight, Math.ceil(box[3] * m.d + m.f - T.top)) - t);
    const k = [l, t, w, h, d].join();
    if (c.dataset.k !== k || !c.width) {
      c.dataset.k = k; c.style.left = `${l}px`; c.style.top = `${t}px`; c.style.width = `${w}px`; c.style.height = `${h}px`;
      c.width = Math.round(w * d); c.height = Math.round(h * d);
    }
    const x = c.getContext("2d");
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    x.setTransform(m.a * d, 0, 0, m.d * d, (m.e - T.left - l) * d, (m.f - T.top - t) * d);
    return x;
  }
  const around = (p, r, s = r) => [p.x - r, p.y - s, p.x + r, p.y + s];
  // Tekenen in eenheden van één tegelstraal rond (0,0) = midden van zijn vak
  function at(x, c, draw) { if (!x) return; x.save(); x.translate(c.x, c.y); x.scale(model.size, model.size); draw(x); x.restore(); }

  function frame(now) {
    raf = calm = 0;
    const clock = now / 1000, S = model.size;
    if (act?.kind === "zwem") {
      const t = (now - act.t0) / 1000, first = !act.from, up = ease(seg(t, first ? 0.1 : 1.0, first ? 1.2 : SWIM_S));
      const old = !first && t < 0.95;
      at(ctxOf(el.low, around(old ? act.from.center : act.to.center, 1.1 * S)), old ? act.from.center : act.to.center, (x) => rest(x, clock, { up: old ? 1 - ease(seg(t, 0, 0.85)) : up }));
      if (t >= (first ? 1.25 : SWIM_S)) finish(true);
    } else if (act?.kind === "val") {
      const t = (now - act.t0) / 1000, A = act.A, c = hexOf(hex).center;
      while (A.hits[act.n] && t >= A.hits[act.n][0]) { const p = A.hits[act.n++][1] * (act.ambient ? 0.5 : 1); shake(p); boom(p); }
      el.dim.style.opacity = (act.ambient ? 0.6 : 1) * ease(seg(t, 0, 0.6)) * (1 - ease(seg(t, A.dur - 0.8, A.dur)));
      at(ctxOf(el.low, around(c, 1.1 * S)), c, (x) => rest(x, clock, { gaze: aim(clock, A, t), up: A.body(t) }));
      if (t >= A.dur) finish(true);
      else at(ctxOf(el.fx, around(c, 2.4 * S, 2.3 * S)), c, (x) => A.draw(x, t, clock));
    } else {
      const h = hexOf(hex);
      if (!h) { ctxOf(el.low, null); return; }
      at(ctxOf(el.low, around(h.center, 1.1 * S)), h.center, (x) => rest(x, clock, {}));
    }
    run();
  }
  // In rust 30 beelden per seconde (samen met de andere sfeerlagen), tijdens een animatie elk beeld
  function run() {
    if (raf || calm) return;
    if (act) raf = requestAnimationFrame(frame); else if (hex) calm = CalmClock.next(frame, 1);
  }
  function wake() { CalmClock.cancel(calm); calm = 0; run(); }
  function finish(ok) {
    const a = act; act = null;
    ctxOf(el.fx, null); el.dim.style.opacity = 0;
    a?.resolve(ok);
  }

  function skip() { if (act) { finish(true); run(); } } // vangnet: within() in main.js

  // Naar een ander zeevak: duikt onder en komt daar boven (de eerste keer alleen bovenkomen). Promise: true = klaar
  function moveTo(key) {
    if (act?.ambient) finish(false); // het spel gaat voor
    const to = hexOf(key); if (!to || act) return Promise.resolve(false);
    unpick();
    const from = hexOf(hex); hex = key;
    return new Promise((resolve) => { act = { kind: "zwem", from, to, t0: performance.now(), resolve }; groan(); wake(); });
  }

  // Aanval op een boot: B = { x, y, rot, color } in bordeenheden. hit: om de beurt een van de zes aanvallen
  // (geschudde zak, nooit twee keer dezelfde achter elkaar), anders slaat hij mis.
  function nextMove() {
    if (api.debug.move != null) return api.debug.move;
    if (!bag.length) {
      bag = MOVES.map((_, i) => i).sort(() => Math.random() - 0.5);
      if (bag[bag.length - 1] === lastBag) bag.reverse();
    }
    return (lastBag = bag.pop());
  }
  function strike(B, hit, ambient = false) { // ambient = rondvarend bootje (js/ambush.js)
    if (act?.ambient && !ambient) finish(false);
    const h = hexOf(hex); if (!h || act) return Promise.resolve(false);
    const S = model.size, A = plan({ ...B, x: (B.x - h.center.x) / S, y: (B.y - h.center.y) / S }, hit);
    const m = el.board.getScreenCTM(), T = el.table.getBoundingClientRect();
    if (m) el.dim.style.background = `radial-gradient(circle at ${h.center.x * m.a + m.e - T.left}px ${h.center.y * m.d + m.f - T.top}px, rgba(0,6,16,0) ${m.a * S}px, rgba(0,6,16,.55) ${m.a * S * 4.2}px)`;
    return new Promise((resolve) => { act = { kind: "val", A, n: 0, ambient, t0: performance.now(), resolve }; groan(); wake(); });
  }

  // ---------- Kiezen op het bord (muis); de host doet hetzelfde op de telefoon ----------
  const svgEl = (name, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", name); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  function pickLayer(color, cb) {
    unpick(); onPick = cb;
    el.pick.setAttribute("viewBox", el.board.getAttribute("viewBox")); el.pick.style.setProperty("--c", color);
  }
  const tappable = (n, value) => { n.addEventListener("click", () => { const f = onPick; unpick(); f?.(value); }); el.pick.append(n); };
  // Zeevak kiezen: keys = waar hij heen mag, prey = de vakken waar een boot ligt die hij mag pakken (goud)
  function pickHex({ keys, prey, color, picked }) {
    pickLayer(color, picked);
    for (const k of keys) tappable(svgEl("polygon", { class: `kr-hit${prey.includes(k) ? " prey" : ""}`, points: cornersOf(hexOf(k), 0.86) }), k);
  }
  // Boot kiezen: boats = [{ id, x, y }]
  function pickBoat({ boats, color, picked }) {
    pickLayer(color, picked);
    for (const b of boats) tappable(svgEl("circle", { class: "kr-hit prey", cx: b.x, cy: b.y, r: 0.32 * model.size }), b.id);
  }
  function unpick() { onPick = null; el.pick?.replaceChildren(); }

  // Alles stil en van het bord af (begin van een potje, terug naar het menu)
  // savedHex: bewaard potje, dan ligt hij meteen weer op zijn zeevak
  function reset(savedHex = null) {
    unpick(); hex = null;
    cancelAnimationFrame(raf); CalmClock.cancel(calm); raf = calm = 0;
    if (act) finish(false);
    ctxOf(el.low, null); ctxOf(el.fx, null); el.dim.style.opacity = 0;
    if (hexOf(savedHex)) { hex = savedHex; run(); }
  }

  // ---------- Dreun en geluid (Web Audio, geen bestanden) ----------
  function shake(p) {
    const k = p * 9;
    el.table.animate([0, 1, -0.85, 0.65, -0.45, 0.25, -0.1, 0].map((v, i) => ({ transform: `translate(${v * k * (i % 2 ? 1 : -0.6)}px, ${v * k}px)` })), { duration: 380 + p * 180, easing: "ease-out" });
  }
  function sound(make) {
    if (!api.sound) return;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); make(audio, audio.currentTime); } catch { /* geen geluid */ }
  }
  // Diepe grom bij het bovenkomen en aanvallen
  function groan() {
    sound((a, t) => {
      const o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(46, t); o.frequency.linearRampToValueAtTime(70, t + 0.6); o.frequency.exponentialRampToValueAtTime(32, t + 1.7);
      f.type = "lowpass"; f.frequency.value = 190; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(f).connect(g).connect(a.destination); o.start(t); o.stop(t + 1.9);
    });
  }
  // Klap op het water: ruis die snel dof wordt
  function boom(p) {
    sound((a, t) => {
      const n = a.sampleRate * 1.1 | 0, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
      const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = buf; f.type = "lowpass";
      f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(180, t + 0.8); g.gain.value = 0.25 + 0.5 * p; s.connect(f).connect(g).connect(a.destination); s.start(t);
    });
  }

  const api = { init, reset, moveTo, strike, skip, pickHex, pickBoat, unpick, MOVES, sound: true,
    plan, aim, center: () => hexOf(hex)?.center ?? null, // voor js/ambush.js en js/sea-life.js
    art: rest, // ook achter het menu (js/sea-life.js)
    debug: { move: null, hit: null, always: false }, // move 0-5 = vaste aanval; hit true/false = vaste uitslag; always = bij elke worp
    get hex() { return hex; }, get busy() { return Boolean(act); }, get ambient() { return Boolean(act?.ambient); } };
  return api;
})();
