// Het Dwaalbos (eigen regel): een bos met een eigen fiche dat na de opbrengst van zijn getal wegloopt.
// Tegel "Wortelwiel" (assets/tiles/land/dwaalbos_<1-6>.webp), verhuizing "Op wortelpoten"; gekozen uit
// https://claude.ai/artifact/9N7YhFZVYU2p2eoHnXquQj (daar staan de andere vijf tegels en animaties nog).
//   alive(ctx, t)  sap dat gloeiend door de wortels loopt (js/tile-life.js, tegel-eigen coördinaten)
//   wander({...})  aanloop (bos ontwaakt, lichtrand springt langs de buren) + de wandeling, dan draait het fiche om; Promise
//   next(tiles, from, to)  nieuw getal voor het bos op zijn nieuwe plek
// Het omwisselen van terrein, variant en fiche doet main.js (sectie "Dwaalbos") als wander() klaar is.
// Canvas #dwaalfx ligt boven de fiches en onder de struikrover en de stukken; 0x0 als er niets loopt.
const Dwaalbos = (() => {
  const TAU = Math.PI * 2, HX = Math.sqrt(3) / 2, W = 2.008, H = 2 * HX * 1.004;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const io = (x) => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const mix = (a, b, k) => a + (b - a) * k;
  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  const GLOW = "255,170,80"; // kleur van de magie (r,g,b)

  // ---------- Bouwstenen ----------
  const hexPath = (c, x = 0, y = 0, r = 1) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)); c.closePath(); };
  const puffs = new Map();
  function puff(rgb) { // zacht bolletje, één keer getekend per kleur
    if (!puffs.has(rgb)) {
      const p = document.createElement("canvas"); p.width = p.height = 96;
      const c = p.getContext("2d"), g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.35, `rgba(${rgb},.62)`); g.addColorStop(0.7, `rgba(${rgb},.18)`); g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g; c.fillRect(0, 0, 96, 96); puffs.set(rgb, p);
    }
    return puffs.get(rgb);
  }
  function blob(c, x, y, r, rgb, a, add) {
    if (a <= 0.004 || r <= 0) return;
    const ga = c.globalAlpha, op = c.globalCompositeOperation;
    c.globalAlpha = ga * Math.min(1, a); if (add) c.globalCompositeOperation = "lighter";
    c.drawImage(puff(rgb), x - r, y - r, 2 * r, 2 * r);
    c.globalAlpha = ga; c.globalCompositeOperation = op;
  }
  function leafAt(c, x, y, r, rot, flip, col, a) {
    if (a <= 0.01) return;
    c.save(); c.globalAlpha *= a; c.translate(x, y); c.rotate(rot); c.scale(1, 0.25 + 0.75 * Math.abs(flip));
    c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(r * 0.4, r * 0.7, r, r * 0.5, 0, 0, TAU); c.fill();
    c.fillStyle = col; c.beginPath(); c.moveTo(-r, 0); c.quadraticCurveTo(0, -r * 0.85, r, 0); c.quadraticCurveTo(0, r * 0.85, -r, 0); c.fill();
    c.restore();
  }
  function token(c, n, x, y, s = 1, a = 1, flip = 1) { // zelfde fiche als renderToken in board.js
    if (!n || a <= 0.01) return;
    const hot = n === 6 || n === 8, p = 6 - Math.abs(7 - n);
    c.save(); c.globalAlpha *= a; c.translate(x, y); c.scale(s * flip, s);
    c.fillStyle = "rgba(0,0,0,.38)"; c.beginPath(); c.arc(0.025, 0.04, 0.3, 0, TAU); c.fill();
    c.fillStyle = "#efe0bd"; c.strokeStyle = "#6b4a26"; c.lineWidth = 0.024; c.beginPath(); c.arc(0, 0, 0.3, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = hot ? "#a3261c" : "#2b2116";
    for (let k = 0; k < p; k++) { c.beginPath(); c.arc((k - (p - 1) / 2) * 0.05, 0.165, 0.017, 0, TAU); c.fill(); }
    c.scale(0.01, 0.01); c.font = `700 ${hot ? 30 : 27}px Georgia, "Times New Roman", serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(n, 0, -2.2);
    c.restore();
  }
  function pit(c, x, y, a) { // kuil van donkere aarde waar een tegel lag
    if (a <= 0.01) return;
    c.save(); c.globalAlpha *= a; const g = c.createRadialGradient(x, y, 0.1, x, y, 1);
    g.addColorStop(0, "#2c1c10"); g.addColorStop(0.75, "#1c1109"); g.addColorStop(1, "#0d0704");
    hexPath(c, x, y, 1); c.fillStyle = g; c.fill(); c.clip();
    c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 0.22; hexPath(c, x - 0.05, y - 0.07, 1.02); c.stroke();
    c.strokeStyle = "#6b4a2b"; c.lineWidth = 0.035; hexPath(c, x, y, 0.995); c.stroke();
    c.restore();
  }
  // Tegel met alles erop. T = { img, num, wood }
  function tile(c, T, x, y, o = {}) {
    const s = o.s ?? 1, a = o.a ?? 1, lift = o.lift ?? 0;
    if (a <= 0.01 || s <= 0.01) return;
    c.save(); c.globalAlpha *= a;
    if (lift > 0) for (let i = 0; i < 4; i++) { hexPath(c, x + lift * 0.3, y + lift * 0.45, s * (0.94 + i * 0.045)); c.fillStyle = "rgba(0,0,0,.13)"; c.fill(); }
    c.save(); c.translate(x, y); c.rotate(o.rot ?? 0); c.scale(s * (o.sx ?? 1), s * (o.sy ?? 1));
    c.drawImage(T.img, -W / 2, -H / 2, W, H);
    if (T.wood) alive(c, o.t ?? 0, o.ex ?? 0);
    if (o.dark) { hexPath(c); c.fillStyle = `rgba(12,7,3,${o.dark})`; c.fill(); }
    c.restore();
    token(c, o.num ?? T.num, x, y, s * (o.tok ?? 1), o.tokA ?? 1, o.flip ?? 1);
    c.restore();
  }
  function rootLine(c, pts, w0, w1, dark = "#1f1208", mid = "#76532f", light = "#c79a62") { // wortel: omtrek, bast, glans
    c.lineCap = "round"; const n = pts.length;
    for (const [col, mul, add, o] of [["rgba(0,0,0,.35)", 1.1, 0.02, 0.05], [dark, 1, 0.022, 0], [mid, 1, 0, 0], [light, 0.24, 0, -0.18]]) {
      c.strokeStyle = col;
      for (let i = 1; i < n; i++) { const w = mix(w0, w1, i / n), d = o > 0 ? o : o * w; c.lineWidth = Math.max(0.004, w * mul + add); c.beginPath(); c.moveTo(pts[i - 1][0] + d, pts[i - 1][1] + d); c.lineTo(pts[i][0] + d, pts[i][1] + d); c.stroke(); }
    }
  }

  // ---------- Leven: sap loopt gloeiend door de zes wortels; ex 0..1 = het bos ontwaakt ----------
  // Zelfde wortelbaan als waarmee de tegel getekend is
  function alive(c, t, ex = 0) {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) {
      const f = (t * (0.13 + ex * 0.5) + i * 0.37) % 1 - j * 0.028; if (f < 0) continue;
      const r = 0.4 + f * 0.48, a = i * Math.PI / 3 + 0.2 + (r - 0.2) / 0.68 * 1.55 + Math.sin(r * 22 + i) * 0.02;
      blob(c, Math.cos(a) * r, Math.sin(a) * r, 0.055 - j * 0.004, "255,190,90", (0.75 - j * 0.1) * Math.sin(Math.PI * cl(f)) * (0.8 + ex), true);
    }
    if (ex) blob(c, 0, 0, 0.62, GLOW, ex * 0.5, true);
  }

  // ---------- De wandeling (tijden in s) ----------
  const geo = (A, B) => { const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy), u = { x: dx / L, y: dy / L }; return { L, u, n: { x: -u.y, y: u.x }, M: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 } }; };
  const along = (P, Q, k, n, s) => ({ x: mix(P.x, Q.x, k) + n.x * s, y: mix(P.y, Q.y, k) + n.y * s });
  function burst(R, n, x, y, cols, v0 = 0.7, v1 = 2) { return Array.from({ length: n }, () => { const a = R() * TAU; return { x: x + Math.cos(a) * 0.6, y: y + Math.sin(a) * 0.55, a, v: mix(v0, v1, R()), r: 0.03 + R() * 0.035, rot: R() * TAU, w: (R() - 0.5) * 9, col: cols[Math.floor(R() * cols.length)], life: 0.9 + R() * 0.9 }; }); }
  function drawBurst(c, list, t) { if (t < 0) return; for (const p of list) { const k = t / p.life; if (k > 1) continue; const d = p.v * (1 - Math.pow(1 - k, 2.4)) * 0.75; leafAt(c, p.x + Math.cos(p.a) * d, p.y + Math.sin(p.a) * d + k * k * 0.15, p.r, p.rot + p.w * t, Math.cos(t * 7 + p.rot), p.col, 1 - k * k); } }
  function dust(c, x, y, t, dur = 1.1, pow = 1) { if (t < 0 || t > dur) return; const k = t / dur, e = 1 - (1 - k) ** 3; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU + Math.sin(i * 5) * 0.12, r = 0.85 + e * (0.5 + 0.18 * Math.sin(i * 7)) * pow; blob(c, x + Math.cos(a) * r, y + Math.sin(a) * r, (0.16 + e * 0.24) * pow, "196,170,128", 0.55 * (1 - k)); } }
  function shock(c, x, y, t, rgb = "255,240,200") { if (t < 0 || t > 0.7) return; const k = t / 0.7; c.strokeStyle = `rgba(${rgb},${0.75 * (1 - k)})`; c.lineWidth = 0.1 * (1 - k) + 0.01; c.beginPath(); c.arc(x, y, 0.8 + 1.5 * (1 - (1 - k) ** 2), 0, TAU); c.stroke(); }


  // A/B = plek van bos en buur, F/N = tegel van bos en buur. Het bos trekt zijn wortels uit de grond en loopt
  // als een spin naar B; de buurtegel schuift onder hem door naar A. Staat het bos, dan draait zijn fiche om naar F.next.
  function walk(A, B, F, N, seed) {
    const { u, n } = geo(A, B), R = rng(seed), t1 = 1.3, t2 = 5, rest = 6.2, f1 = 5.9, f2 = 6.8, dur = 7.2;
    const body = (t) => { const k = io((t - t1) / (t2 - t1)); const p = along(A, B, k, n, Math.sin(Math.PI * k) * 0.42); const walk = sm(t1, t1 + 0.3, t) * (1 - sm(t2 - 0.3, t2, t)); return { x: p.x, y: p.y + Math.sin(t * 13) * 0.018 * walk, rot: Math.sin(t * 6.5) * 0.045 * walk, k }; };
    const lifted = (t) => sm(0.35, t1, t) * (1 - sm(t2 + 0.15, t2 + 0.6, t));
    const under = (t) => along(B, A, io((t - t1 - 0.3) / (t2 - t1 - 0.6)), n, 0);
    const legs = Array.from({ length: 10 }, (_, i) => ({ a: (i + 0.5) / 10 * TAU, r: 1.34 + (i % 2) * 0.12, bend: i % 2 ? 1 : -1, f: null, from: null, to: null, s: -1 }));
    legs.forEach((l) => { l.f = { x: A.x + Math.cos(l.a) * l.r, y: A.y + Math.sin(l.a) * l.r }; });
    let sim = 0; const crumbs = burst(R, 34, A.x, A.y, ["#5d4024", "#3b2614", "#7a5530"], 0.3, 1);
    function step(to) { // poten: voet blijft staan tot hij te ver achter is, dan een stap
      for (; sim < to; sim += 1 / 60) { const b = body(sim), b2 = body(sim + 0.22); let busy = legs.filter((l) => l.s >= 0).length;
        legs.forEach((l) => { const hx = b2.x + Math.cos(l.a) * l.r, hy = b2.y + Math.sin(l.a) * l.r;
          if (l.s >= 0) { l.s += 1 / 60 / 0.2; const k = Math.min(1, l.s); l.f = { x: mix(l.from.x, l.to.x, k), y: mix(l.from.y, l.to.y, k) - Math.sin(Math.PI * k) * 0.12 }; if (l.s >= 1) l.s = -1; }
          else if (busy < 5 && Math.hypot(hx - l.f.x, hy - l.f.y) > (sim > t2 - 0.2 ? 0.04 : 0.24)) { l.from = l.f; l.to = { x: hx, y: hy }; l.s = 0; busy++; } }); }
    }
    return { dur, hits: [[t1 - 0.9, A.x, A.y, 0.35], [t2 + 0.55, B.x, B.y, 0.7]],
      pos(t) { // plek en schaal van bos (F) en buur (N): de struikrover lift mee
        const up = lifted(t), b = body(t), q = under(t);
        return { F: { x: b.x, y: b.y, s: 1 + 0.1 * up }, N: { x: q.x, y: q.y, s: 1 - 0.05 * up } };
      },
      draw(c, t, clock) {
        if (t < sim) { sim = 0; legs.forEach((l) => { l.s = -1; l.f = { x: A.x + Math.cos(l.a) * l.r, y: A.y + Math.sin(l.a) * l.r }; }); } step(t);
        const up = lifted(t), grow = sm(0, t1 - 0.2, t) * (1 - sm(t2 + 0.45, rest - 0.1, t)), b = body(t);
        const q = under(t), turn = F.next ? io((t - f1) / (f2 - f1)) : 0; // fiche draait om
        pit(c, A.x, A.y, 1); pit(c, B.x, B.y, 1);
        tile(c, N, q.x, q.y, { s: 1 - 0.05 * up, dark: 0.18 * up, rot: Math.sin(t * 20) * 0.012 * up, t: clock });
        c.save(); c.globalAlpha = 1;
        if (grow > 0.02) for (const l of legs) { const ca = Math.cos(l.a), sa = Math.sin(l.a), h = { x: b.x + ca * 0.72, y: b.y + sa * 0.68 }, f = { x: mix(h.x, l.f.x, grow), y: mix(h.y, l.f.y, grow) };
          const kx = (h.x + f.x) / 2 - sa * 0.17 * l.bend, ky = (h.y + f.y) / 2 + ca * 0.17 * l.bend - 0.1 * up, P = [];
          for (let i = 0; i <= 9; i++) { const k = i / 9, m = 1 - k; P.push([m * m * h.x + 2 * m * k * kx + k * k * f.x, m * m * h.y + 2 * m * k * ky + k * k * f.y]); }
          for (const s of [-0.7, 0, 0.7]) { const g = l.a + s, z = 0.15 * grow; rootLine(c, [[f.x, f.y], [f.x + Math.cos(g) * z * 0.6, f.y + Math.sin(g) * z * 0.6], [f.x + Math.cos(g + s * 0.4) * z, f.y + Math.sin(g + s * 0.4) * z]], 0.035, 0.008); }
          rootLine(c, P, 0.15, 0.05); }
        c.restore();
        tile(c, F, b.x, b.y, { s: 1 + 0.1 * up, lift: 0.3 * up, rot: b.rot, t: clock, ex: up, num: turn > 0.5 ? F.next ?? F.num : F.num, flip: Math.max(0.03, Math.abs(Math.cos(Math.PI * turn))), tok: 1 + 0.3 * Math.sin(Math.PI * turn) });
        drawBurst(c, crumbs, t - 0.35); dust(c, A.x, A.y, t - 0.4, 1.1, 0.8); dust(c, B.x, B.y, t - t2 - 0.55); shock(c, B.x, B.y, t - t2 - 0.55);
      } };
  }

  // ---------- Aanloop: het bos ontwaakt, een lichtrand springt langs de buren en kiest er een ----------
  const PRE = 2.7;
  function prelude(c, t, F, A, cands, pickIx, clock) {
    const ex = sm(0, 0.7, t);
    tile(c, F, A.x + Math.sin(t * 46) * 0.013 * ex, A.y + Math.cos(t * 39) * 0.01 * ex, { t: clock, ex });
    const L = cands.length, steps = 9 + (((pickIx - 9) % L) + L) % L; // minstens 9 sprongen, eindigt op de gekozen buur
    const k = cl((t - 0.5) / 1.5), i = Math.min(steps, Math.floor((1 - (1 - k) ** 1.9) * (steps + 0.999)));
    if (t <= 0.5) return;
    const P = cands[i % L], done = t > 2, a = done ? 0.55 + 0.45 * Math.cos((t - 2) * 18) : 0.9;
    c.save(); c.lineJoin = "round"; hexPath(c, P.x, P.y, 0.95);
    c.fillStyle = `rgba(${GLOW},${done ? 0.3 * a : 0.16})`; c.fill();
    c.strokeStyle = `rgba(${GLOW},${0.4 * a})`; c.lineWidth = 0.2; c.stroke();
    c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 0.06; c.stroke(); c.restore();
  }

  // ---------- Geluid (Web Audio, geen bestanden): krakende wortels en doffe stappen ----------
  let audio = null;
  function thud(freq, vol, sec, noisy = 0) {
    if (!api.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.4, t + sec);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + sec);
      if (!noisy) return;
      const b = audio.createBuffer(1, Math.floor(audio.sampleRate * noisy), audio.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.06 ? 1 : 0.12) * (1 - i / d.length); // knappend hout
      const s = audio.createBufferSource(), f = audio.createBiquadFilter(), h = audio.createGain();
      s.buffer = b; f.type = "bandpass"; f.frequency.value = 420; f.Q.value = 0.8; h.gain.value = vol * 0.9;
      s.connect(f).connect(h).connect(audio.destination); s.start(t);
    } catch { /* geen geluid */ }
  }

  function shake(power) {
    const table = document.getElementById("table");
    if (!table) return;
    const a = Math.min(innerWidth, innerHeight) * 0.011 * power;
    table.animate([0, 1, -0.8, 0.6, -0.4, 0.2, 0].map((v, i) => ({ transform: i === 6 ? "none" : `translate(${v * a * (i % 2 ? 1 : -0.6)}px, ${v * a}px)` })), { duration: 480, easing: "ease-out" });
  }

  // ---------- Afspelen op het bord ----------
  let canvas, ctx, svg, now = null; // now = { raf, resolve, hidden: [elementen] }
  const images = new Map();
  function image(src) {
    if (!images.has(src)) { const i = new Image(); i.src = src; images.set(src, i); }
    return images.get(src);
  }
  const srcOf = (t) => `assets/tiles/land/${t.terrain}_${t.variant}.webp`;

  function init(el, boardSvg) {
    canvas = el; ctx = canvas.getContext("2d"); svg = boardSvg;
    canvas.width = canvas.height = 0;
    window.addEventListener("resize", () => { if (now) size(); });
  }
  function size() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  }

  function hide(t) { // de echte tegel en het fiche verdwijnen zolang het canvas ze tekent
    now.ids.add(t.id);
    for (const n of document.querySelectorAll(`#board .tile[data-tile="${t.id}"], #tokens .token[data-tile="${t.id}"]`)) { n.style.visibility = "hidden"; now.hidden.push(n); }
  }

  // Nieuw getal als het bos van from naar to loopt: nooit hetzelfde, en geen 6 of 8 naast een andere 6 of 8. De buurtegel
  // neemt zijn eigen getal mee naar de plek van het bos.
  const NUMBERS = [4, 5, 6, 8, 9, 10];
  function next(tiles, from, to) {
    const hot = (n) => n === 6 || n === 8;
    const near = hot(to.number) || tiles.some((o) => o !== from && o !== to && hot(o.number) && Hex.distance(o, to) === 1);
    const list = NUMBERS.filter((n) => n !== from.number && !(near && hot(n)));
    return list[Math.floor(Math.random() * list.length)];
  }

  // number = nieuw getal van het bos; from = tegel van het bos, to = gekozen buur, cands = alle buren die mochten; onPos({ F, N }) per beeld
  // (null zolang het bos nog stilstaat). Geeft true als de wandeling is afgemaakt, false bij stop().
  async function wander({ from, to, cands, number = null, onStart, onPos }) {
    stop();
    const F = { img: image(srcOf(from)), num: from.number, next: number, wood: true }, N = { img: image(srcOf(to)), num: to.number };
    const me = now = { raf: 0, hidden: [], ids: new Set(), resolve: null };
    await Promise.all([F, N].map((T) => T.img.decode().catch(() => {})));
    if (now !== me) return false;
    const mv = walk(from.center, to.center, F, N, (Math.random() * 1e9) | 0), spots = cands.map((t) => t.center), ix = cands.indexOf(to);
    size(); hide(from);
    thud(70, 0.35, 1.2, 1.1);
    return new Promise((resolve) => {
      me.resolve = resolve;
      const t0 = performance.now(); let hit = 0, step = 0, second = false;
      const frame = (ms) => {
        if (now !== me) return;
        const t = Math.max(0, (ms - t0) / 1000), w = t - PRE, k = canvas.width / Math.max(1, innerWidth), m = svg.getScreenCTM();
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (w >= mv.dur) { finish(true); return; }
        if (w >= 0 && !second) { second = true; hide(to); onStart?.(); thud(60, 0.5, 1, 1.2); }
        while (mv.hits[hit] && w >= mv.hits[hit][0]) { const p = mv.hits[hit++][3]; shake(p); thud(75, 0.5 * p + 0.2, 0.6, 0.4); }
        if (w > 1.5 && w < 4.9 && w > step) { step = w + 0.24; thud(95 + Math.random() * 30, 0.12, 0.16, 0.09); }
        if (m) {
          ctx.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);
          if (w < 0) prelude(ctx, t, F, from.center, spots, ix, ms / 1000);
          else { mv.draw(ctx, w, ms / 1000); onPos?.(mv.pos(w)); }
        }
        me.raf = requestAnimationFrame(frame);
      };
      me.raf = requestAnimationFrame(frame);
    });
  }
  // Canvas leeg en tegels weer zichtbaar; main.js wisselt ze om in dezelfde beurt van de event loop (microtask), dus geen flits
  function finish(ok) {
    const me = now; if (!me) return;
    now = null;
    cancelAnimationFrame(me.raf);
    me.hidden.forEach((n) => { n.style.visibility = ""; });
    canvas.width = canvas.height = 0; // geheugen vrij
    me.resolve?.(ok);
  }
  const stop = () => finish(false);
  const skip = () => finish(true); // vangnet: within() in main.js

  const api = { init, next, wander, stop, skip, alive, sound: true, debug: { to: null }, hides: (id) => Boolean(now?.ids.has(id)), get busy() { return Boolean(now); } };
  return api;
})();
