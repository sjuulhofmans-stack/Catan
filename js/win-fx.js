// Winnaarsanimatie "De telling" (variant 1 uit https://claude.ai/artifact/YE25hfsySnhhuUjgsejke2, gebruikerskeuze 2026-12-29).
// Volgorde: bord dimt rond het laatste punt, een gouden penning vliegt vandaar naar de punten van de speler, twee linten
// "Het laatste punt!" → alle punten vliegen een voor een van hun plek naar een kring in het midden en worden geteld →
// ze smelten samen tot een kroon, linten "<naam> wint!", confetti en vuurwerk → de kroon blijft in het licht draaien tot stop().
// Canvas #winfx boven het bord (0×0 als er niets is). Eigen maat: 9,3 eenheden = schermhoogte, midden van het scherm = (0,0),
// dus op een grote kaart even groot. Wanneer er gewonnen is en de knoppen: main.js, sectie "Einde van het spel".
// Testen in de console: Winner.test("bl")
const WinFx = (() => {
  const TAU = Math.PI * 2, VIEW = 9.3, RES = 150;
  const COUNT = 5100;                 // eerste punt ligt in de kring
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const P = (t, a, b) => cl((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const out = (k) => 1 - (1 - k) ** 3, io = (k) => k * k * (3 - 2 * k);
  const back = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
  const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const bump = (t, t0) => (t < t0 ? 0 : Math.sin(P(t, t0, t0 + 420) * Math.PI));
  const slam = (t, t0) => (t < t0 ? 0 : lerp(2.6, 1, back(P(t, t0, t0 + 380))));
  const arc = (a, b, k, h) => { const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1, m = Math.sin(k * Math.PI) * h; return [lerp(a[0], b[0], k) + nx / l * m, lerp(a[1], b[1], k) + ny / l * m]; };

  let cv = null, c = null, cur = null, raf = 0, calm = 0, timer = 0, W = 0, H = 0, AW = 0;

  // ---------- Plaatjes: één keer tekenen, weg bij stop() ----------
  const cache = new Map();
  function sprite(key, w, h, fn, res = RES) {
    let s = cache.get(key);
    if (!s) {
      const k = document.createElement("canvas"); k.width = Math.round(w * res); k.height = Math.round(h * res);
      const g = k.getContext("2d"); g.scale(res, res); g.translate(w / 2, h / 2); fn(g);
      s = { cv: k, w, h }; cache.set(key, s);
    }
    return s;
  }
  function put(s, x, y, o = {}) {
    const a = o.a ?? 1;
    if (a <= 0.003) return;
    c.save(); c.globalAlpha *= a;
    if (o.add) c.globalCompositeOperation = "lighter";
    c.translate(x, y); if (o.r) c.rotate(o.r); c.scale(o.s ?? 1, o.s ?? 1);
    c.drawImage(s.cv, -s.w / 2, -s.h / 2, s.w, s.h); c.restore();
  }
  function txt(g, s, size, fill, st, sw, max = 99) {
    g.save(); g.scale(size / 100, size / 100); // letters kleiner dan 1 px kan een canvas niet, dus op 100 px tekenen
    g.font = "900 100px Cinzel, Georgia, serif"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    const k = Math.min(1, (max * 100) / size / g.measureText(s).width); g.scale(k, k);
    g.lineWidth = sw; g.lineJoin = "round"; g.strokeStyle = st; g.strokeText(s, 0, 35);
    g.fillStyle = fill; g.fillText(s, 0, 35); g.restore();
  }
  const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  const hexa = (g, r) => poly(g, Array.from({ length: 6 }, (_, k) => [r * Math.cos(k * TAU / 6), r * Math.sin(k * TAU / 6)]));
  const goldLin = (g, h) => { const l = g.createLinearGradient(0, -h, 0, h); l.addColorStop(0, "#fff6c8"); l.addColorStop(0.42, "#ffd34d"); l.addColorStop(1, "#b9791a"); return l; };
  const glow = (col) => sprite(`g${col}`, 2, 2, (g) => { const l = g.createRadialGradient(0, 0, 0, 0, 0, 1); l.addColorStop(0, col); l.addColorStop(0.35, col + "88"); l.addColorStop(1, col + "00"); g.fillStyle = l; g.fillRect(-1, -1, 2, 2); }, 64);
  const star = () => sprite("star", 0.7, 0.7, (g) => { g.fillStyle = "#fff6cc"; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 0.035 : 0.33, q = i * TAU / 8; g.lineTo(Math.cos(q) * r, Math.sin(q) * r); } g.fill(); });
  const coin = () => sprite("coin", 0.8, 0.8, (g) => {
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 8; g.shadowOffsetY = 4;
    hexa(g, 0.34); g.fillStyle = goldLin(g, 0.3); g.fill(); g.shadowColor = "transparent"; g.lineWidth = 0.03; g.strokeStyle = "#6b4512"; g.stroke();
    hexa(g, 0.26); g.lineWidth = 0.018; g.strokeStyle = "rgba(107,69,18,.7)"; g.stroke();
    poly(g, [[-0.128, 0.14], [-0.16, -0.036], [-0.072, 0.048], [0, -0.08], [0.072, 0.048], [0.16, -0.036], [0.128, 0.14]]); g.fillStyle = "#6b4512"; g.fill();
  });
  const number = (n) => sprite(`n${n}`, 3.4, 2.4, (g) => txt(g, String(n), 1.75, goldLin(g, 42), "#3a0b06", 9));
  const crown = (col) => sprite("crown", 3.2, 2.7, (g) => {
    // voering in de spelerskleur, gouden wand met vijf punten, band met stenen
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 26; g.shadowOffsetY = 14;
    g.beginPath(); g.moveTo(-0.95, 0.55); g.bezierCurveTo(-1.15, -0.55, -0.5, -0.75, 0, -0.72); g.bezierCurveTo(0.5, -0.75, 1.15, -0.55, 0.95, 0.55); g.closePath(); g.fillStyle = col; g.fill(); g.shadowColor = "transparent";
    const sh = g.createLinearGradient(-1, 0, 1, 0); sh.addColorStop(0, "rgba(0,0,0,.45)"); sh.addColorStop(0.35, "rgba(255,255,255,.12)"); sh.addColorStop(1, "rgba(0,0,0,.6)"); g.fillStyle = sh; g.fill();
    const tips = [[-1.3, -0.5], [-0.68, -0.72], [0, -0.92], [0.68, -0.72], [1.3, -0.5]];
    g.beginPath(); g.moveTo(-1.02, 0.62);
    tips.forEach(([x, y], i) => { g.lineTo(x, y); if (i < 4) { const m = (x + tips[i + 1][0]) / 2 * 0.93; g.quadraticCurveTo(m, 0.36, m, 0.1); g.quadraticCurveTo(m, 0.36, tips[i + 1][0], tips[i + 1][1]); } });
    g.lineTo(1.02, 0.62); g.quadraticCurveTo(0, 0.86, -1.02, 0.62); g.closePath();
    const l = g.createLinearGradient(-1.2, -0.6, 1.2, 0.6); l.addColorStop(0, "#c88a1e"); l.addColorStop(0.25, "#ffe894"); l.addColorStop(0.45, "#e9ae33"); l.addColorStop(0.62, "#fff0ac"); l.addColorStop(1, "#8f5710");
    g.fillStyle = l; g.fill(); g.lineWidth = 0.035; g.lineJoin = "round"; g.strokeStyle = "#5a340a"; g.stroke();
    g.beginPath(); g.moveTo(-1.08, 0.56); g.quadraticCurveTo(0, 0.82, 1.08, 0.56); g.lineTo(1.04, 0.92); g.quadraticCurveTo(0, 1.2, -1.04, 0.92); g.closePath();
    const b = g.createLinearGradient(0, 0.55, 0, 1.15); b.addColorStop(0, "#fff0ac"); b.addColorStop(0.5, "#d99a28"); b.addColorStop(1, "#8f5710"); g.fillStyle = b; g.fill(); g.stroke();
    const gem = (x, y, r, cc) => { const q = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r); q.addColorStop(0, "#fff"); q.addColorStop(0.35, cc); q.addColorStop(1, "#1a0805"); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = q; g.fill(); g.lineWidth = 0.022; g.stroke(); };
    for (const [x, y] of tips) gem(x, y - 0.06, 0.12, "#ffd34d");
    for (const [cc, x] of [["#e8433a", 0], ["#3f8cff", 0.4], ["#46c06a", 0.76]]) { gem(x, 0.89 - x * x * 0.22, x ? 0.09 : 0.13, cc); if (x) gem(-x, 0.89 - x * x * 0.22, 0.09, cc); }
  });
  const ribbon = (s) => sprite(`r${s}`, 9, 1.5, (g) => {
    g.font = "900 100px Cinzel, Georgia, serif";
    const f = 0.66, w = Math.min(6.2, g.measureText(s).width / 100 * f) + 0.95, h = 0.94, n = h * 0.3; // lange naam: de letters krimpen
    g.fillStyle = "#5e0f0b";
    for (const q of [-1, 1]) { poly(g, [[q * (w / 2 - n), -h * 0.3], [q * (w / 2 + n * 1.5), -h * 0.3], [q * (w / 2 + n * 0.9), h * 0.13], [q * (w / 2 + n * 1.5), h * 0.6], [q * (w / 2 - n), h * 0.6]]); g.fill(); }
    g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 22; g.shadowOffsetY = 8;
    const l = g.createLinearGradient(0, -h / 2, 0, h / 2); l.addColorStop(0, "#d6372c"); l.addColorStop(0.5, "#a8231f"); l.addColorStop(1, "#7a1410");
    g.fillStyle = l; g.fillRect(-w / 2, -h / 2, w, h); g.shadowColor = "transparent";
    g.strokeStyle = "#e2c06c"; g.lineWidth = 0.03;
    for (const y of [-1, 1]) { g.beginPath(); g.moveTo(-w / 2 + 0.06, y * (h / 2 - 0.08)); g.lineTo(w / 2 - 0.06, y * (h / 2 - 0.08)); g.stroke(); }
    txt(g, s, f, "#ffd96a", "#3a0b06", 14, 6.2);
  });
  const both = (s, y, k, a) => { put(ribbon(s), 0, y, { s: k, a }); put(ribbon(s), 0, -y, { s: k, a, r: Math.PI }); }; // naar beide kanten van de tafel

  // ---------- Licht, ringen, confetti ----------
  const fill = (style) => { c.fillStyle = style; c.fillRect(-AW, -VIEW, AW * 2, VIEW * 2); };
  function dim(a, x = 0, y = 0, hole = 0) {
    if (a <= 0.003) return;
    const g = c.createRadialGradient(x, y, hole || 0.1, x, y, hole ? hole + 1.4 : 11);
    g.addColorStop(0, `rgba(8,3,10,${hole ? 0 : a})`); g.addColorStop(1, `rgba(8,3,10,${a})`); fill(g);
  }
  function wave(t, t0, x, y, R, col, dur = 1100, w = 0.35) {
    const k = P(t, t0, t0 + dur);
    if (k <= 0 || k >= 1) return;
    c.save(); c.globalAlpha *= (1 - k) ** 1.4; c.strokeStyle = col; c.lineWidth = w * (1 - k); c.beginPath(); c.arc(x, y, R * out(k), 0, TAU); c.stroke(); c.restore();
  }
  function rays(t, a, r) {
    c.save(); c.globalAlpha *= a; c.globalCompositeOperation = "lighter";
    const g = c.createRadialGradient(0, 0, 0.3, 0, 0, r); g.addColorStop(0, "rgba(255,205,90,.75)"); g.addColorStop(1, "rgba(255,205,90,0)"); c.fillStyle = g;
    for (const [n, sp, w] of [[9, 0.00012, 0.17], [7, -0.00009, 0.12]]) {
      c.beginPath();
      for (let i = 0; i < n; i++) { const q = i * TAU / n + t * sp; c.moveTo(0, 0); c.lineTo(Math.cos(q - w) * r, Math.sin(q - w) * r); c.lineTo(Math.cos(q + w) * r, Math.sin(q + w) * r); }
      c.fill();
    }
    c.restore();
  }
  function confetti(t, t0, n, cols) {
    const age = (t - t0) / 1000;
    if (age < 0 || age > 4) return;
    for (let i = 0; i < n; i++) {
      const h = (j) => hash(1000 + i * 7 + j), life = 2.2 + h(0) * 1.8;
      if (age > life) continue;
      const q = h(1) * TAU, v = 13 * (0.25 + 0.75 * h(2)), m = (1 - Math.exp(-2 * age)) / 2, f = Math.abs(Math.cos(h(3) * 6 + age * (5 + h(4) * 8))), w = 0.09 + h(0) * 0.09;
      c.save(); c.globalAlpha *= cl((life - age) * 2); c.translate(Math.cos(q) * v * m + Math.sin(age * 2 + i) * 0.1, Math.sin(q) * v * m); c.rotate(h(5) * 6 + age * (h(6) - 0.5) * 9);
      c.fillStyle = cols[i % cols.length]; c.fillRect(-w / 2, -0.035 * f, w, 0.07 * f + 0.006); c.restore();
    }
  }
  function firework(t, t0, x, y, r, col, n = 44) {
    const k = (t - t0) / 1300;
    if (k < 0 || k > 1) return;
    c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round"; c.globalAlpha *= (1 - k) ** 0.8;
    const e = 1 - Math.exp(-4 * k), e0 = 1 - Math.exp(-4 * Math.max(0, k - 0.09));
    for (let i = 0; i < n; i++) {
      const q = i * TAU / n + hash(i + t0) * 0.2, v = r * (i % 3 ? 1 : 0.62) * (0.85 + 0.3 * hash(i * 3 + t0));
      c.strokeStyle = i % 4 ? col : "#fff6d8"; c.lineWidth = 0.05 * (1 - k * 0.6);
      c.beginPath(); c.moveTo(x + Math.cos(q) * v * e0, y + Math.sin(q) * v * e0); c.lineTo(x + Math.cos(q) * v * e, y + Math.sin(q) * v * e); c.stroke();
    }
    c.restore();
    put(glow("#ffffff"), x, y, { s: 1.4, a: cl(1 - k * 4), add: true });
  }

  // ---------- Tekenen ----------
  function draw(t) {
    const o = cur, { T, M, X, f, src, last, score } = o, n = src.length, small = Math.min(1, 14 / n);
    const d = 0.72 * P(t, 0, 600) * (1 - P(t, 3600, 4100));
    if (d) dim(d, ...last, 0.55);
    dim(0.74 * P(t, 4300, 5000));
    for (const [t0, col] of [[100, "#ffffff"], [600, "#ffe08a"]]) wave(t, t0, ...last, 1.6, col);

    // Het laatste punt: penning komt eruit, hangt stil, vliegt naar de punten van de speler
    if (t > 100 && t < 3350) {
      const up = back(P(t, 100, 600)), k = io(P(t, 2650, 3350)), [x, y] = arc(last, score, k, 1.2);
      put(glow("#ffd34d"), x, y, { s: 1.1, a: 0.8, add: true });
      put(coin(), x, y, { s: lerp(0.2, 1.7, up) * (1 - 0.55 * k), r: f + Math.sin(t / 160) * 0.08 });
    }
    wave(t, 3350, ...score, 1.6, "#ffe08a", 900);
    const r1 = P(t, 500, 600) * (1 - P(t, 3500, 3850));
    if (r1) both("Het laatste punt!", 2.6, slam(t, 500), r1);

    // Tellen: elk punt van zijn plek naar de kring
    if (t > 4500 && t < X + 100) {
      const got = T.filter((q) => t >= q).length, z = io(P(t, M, X)), R = 2.05 * (1 - z), spin = z * z * 5 + (t - 5000) * 0.00012;
      c.save(); c.globalAlpha = 0.5 * P(t, 4500, 5000); c.strokeStyle = "#d9b25a"; c.lineWidth = 0.02; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke(); c.restore();
      const wait = P(t, 4500, 5000);
      src.forEach((p, i) => {
        const k = P(t, T[i] - 620, T[i]);
        if (k <= 0) { put(glow(o.color), ...p, { s: 0.55, a: 0.75 * wait, add: true }); return; } // zijn stukken gloeien tot ze geteld zijn
        const q = i * TAU / n - Math.PI / 2 + f + spin, [x, y] = arc(p, [Math.cos(q) * R, Math.sin(q) * R], io(k), 0.5);
        if (k < 1) { put(glow("#ffd34d"), x, y, { s: 0.8, a: 0.8, add: true }); wave(t, T[i] - 620, ...p, 0.7, "#ffe08a", 600, 0.12); }
        put(coin(), x, y, { s: small * (0.7 + 0.45 * k) * (1 + 0.3 * bump(t, T[i])), r: f });
      });
      if (got) { put(glow("#ffb02e"), 0, 0, { s: 1.6, a: 0.35, add: true }); put(number(got), 0, 0, { r: f, s: (1 + 0.35 * bump(t, T[got - 1])) * (1 - z * 0.7), a: 1 - z }); }
    }

    // De kroon
    if (t > X) {
      const k = P(t, X, X + 600);
      rays(t, k * 0.75, 7.5);
      put(glow("#ffb84a"), 0, 0, { s: 3.6, a: 0.65 * k, add: true });
      ["#ffffff", "#ffd34d", o.color].forEach((col, i) => wave(t, X + i * 150, 0, 0, 8, col, 1300, 0.6));
      confetti(t, X, 190, [o.color, "#ffd34d", "#fff6d8", o.color, "#ffb02e"]);
      for (let i = 0; i < 5; i++) firework(t, X + 700 + i * 420, (i % 2 ? 1 : -1) * (4.6 + hash(i) * 1.6), (hash(i + 5) - 0.5) * 4.2, 1.5, i % 2 ? "#ffd34d" : o.color);
      put(crown(o.color), 0, 0, { r: f, s: lerp(0.1, 1.08, back(P(t, X, X + 520))) * (1 + 0.012 * Math.sin(t / 700)) });
      both(`${o.name} wint!`, 2.35, slam(t, X + 650), P(t, X + 650, X + 740));
      for (let i = 0; i < 6; i++) { // fonkelingen op de kroon
        const u = t / 2600 + hash(i), m = Math.floor(u) + i * 31, q = hash(m) * TAU, r = 2.2 * Math.sqrt(hash(m + 9));
        put(star(), Math.cos(q) * r, Math.sin(q) * r, { a: k * Math.sin((u % 1) * Math.PI) ** 2, s: 0.6 + hash(m + 4) * 0.7, add: true });
      }
      const w = P(t, X, X + 450);
      if (w < 1) fill(`rgba(255,248,225,${0.85 * (1 - w) ** 2})`);
    }
  }

  function size() {
    W = cv.clientWidth; H = cv.clientHeight;
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
  }
  function loop(now) {
    raf = calm = 0;
    if (!cur) return;
    if (cv.clientWidth !== W || cv.clientHeight !== H) { size(); place(); }
    const t = now - cur.t0;
    if (api.sound) while (cur.snd.length && t >= cur.snd[0][0]) { const [at, fn] = cur.snd.shift(); if (t - at < 400) try { fn(); } catch { /* geen geluid */ } }
    const u = Math.min(W, H) / VIEW * cv.width / W; AW = W / Math.min(W, H) * VIEW;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(u, 0, 0, u, cv.width / 2, cv.height / 2); c.globalAlpha = 1; c.imageSmoothingQuality = "low"; // "high" is 10x zo traag
    draw(t);
    // De kroon staat: rustig verder op 30 beelden per seconde
    if (t > cur.X + 4500) calm = CalmClock.next(loop, 0); else raf = requestAnimationFrame(loop);
  }
  // Schermpunten (px) → eigen eenheden
  function place() {
    const r = cv.getBoundingClientRect(), k = VIEW / Math.min(r.width, r.height), at = (p) => [(p.x - r.left - r.width / 2) * k, (p.y - r.top - r.height / 2) * k];
    const p = cur.where();
    cur.src = p.sources.map(at); cur.last = cur.src[cur.src.length - 1]; cur.score = at(p.score);
  }

  // o = { name, color, top (speler zit boven), where: () => ({ sources: [{x,y}] één per punt, laatste achteraan; score: {x,y} }), onScore, onDone }
  function play(o) {
    stop();
    cv = cv || document.getElementById("winfx"); c = c || cv?.getContext("2d");
    cur = { ...o, f: o.top ? Math.PI : 0, t0: performance.now() };
    size(); place();
    // Steeds sneller tellen; het laatste punt laat even op zich wachten. Veel punten (tot 30) = kortere stappen
    const n = cur.src.length, k = Math.min(1, 10 / n);
    cur.T = []; for (let i = 0, t = COUNT; i < n; i++) { cur.T.push(t); t += (470 - 235 * i / Math.max(1, n - 1)) * k + (i === n - 2 ? 380 : 0); }
    cur.M = cur.T[n - 1] + 700; cur.X = cur.M + 620;
    const { T, X } = cur;
    cur.snd = [[100, ping(4)], [500, bell], [2650, whoosh], [3350, bell], ...T.map((t, i) => [t, ping(Math.round(i * 14 / Math.max(1, n - 1)))]), [X - 650, whoosh], [X, boom], [X + 100, fanfare], ...[0, 1, 2, 3, 4].map((i) => [X + 700 + i * 420, crackle])].sort((a, b) => a[0] - b[0]);
    // Het vervolg hangt aan de klok en niet aan het tekenen: het spel kan niet blijven hangen
    const mine = cur;
    setTimeout(() => { if (cur === mine) o.onScore?.(); }, 3350);
    timer = setTimeout(() => { if (cur === mine) o.onDone?.(); }, X + 3000);
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    cancelAnimationFrame(raf); CalmClock.cancel(calm); clearTimeout(timer);
    cur = null; cache.clear();
    if (cv) cv.width = cv.height = 0; // leeg en geheugen vrij
  }

  // ---------- Geluid (Web Audio, zonder bestanden) ----------
  let ac = null;
  const audio = () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); return ac; };
  function tone(f, d, v = 0.2, type = "triangle", at = 0, f2 = 0) {
    const a = audio(), q = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, q); if (f2) o.frequency.exponentialRampToValueAtTime(f2, q + d);
    g.gain.setValueAtTime(0.0001, q); g.gain.exponentialRampToValueAtTime(v, q + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, q + d);
    o.connect(g).connect(a.destination); o.start(q); o.stop(q + d);
  }
  function noise(d, v, f, f2) {
    const a = audio(), n = a.createBufferSource(), b = a.createBuffer(1, Math.round(a.sampleRate * d), a.sampleRate), x = b.getChannelData(0), l = a.createBiquadFilter(), g = a.createGain();
    for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 2.5;
    n.buffer = b; l.type = "lowpass"; l.frequency.setValueAtTime(f, a.currentTime); l.frequency.exponentialRampToValueAtTime(f2, a.currentTime + d); g.gain.value = v;
    n.connect(l).connect(g).connect(a.destination); n.start();
  }
  const bell = () => [1, 2.01, 2.76, 4.1].forEach((m, i) => tone(330 * m, 2.4 / (i + 1), 0.16 / (i + 1), "sine"));
  const boom = () => { tone(110, 1.5, 0.7, "sine", 0, 30); noise(1.2, 0.5, 3500, 150); };
  const whoosh = () => noise(1, 0.25, 300, 2400);
  const crackle = () => noise(0.4, 0.22, 5000, 900);
  const ping = (i) => () => { const f = 392 * 2 ** ([0, 2, 4, 5, 7, 9, 11][i % 7] / 12 + Math.floor(i / 7)); tone(f, 0.7, 0.16); tone(f * 2, 0.5, 0.06, "sine"); };
  const fanfare = () => [[392, 0], [392, 0.16], [392, 0.32], [523, 0.48], [659, 0.8], [784, 1.12]].forEach(([f, at], i) => {
    const d = i === 5 ? 1.7 : 0.34;
    for (const m of [1, 1.26, 1.5]) tone(f * m, d, 0.055, "sawtooth", at);
    tone(f / 2, d, 0.1, "triangle", at);
  });

  const api = { play, stop, sound: true, get busy() { return Boolean(cur); }, debug: { at: (ms) => { if (cur) cur.t0 = performance.now() - ms; } } };
  return api;
})();
