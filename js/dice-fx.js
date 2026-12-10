// Effecten rond de 3D-worp (js/dice-roller.js), gekozen uit de kiespagina
// https://claude.ai/artifact/BWMcZwN3PLWNMNzUMhvBNS (nummers tussen haakjes).
// Per worp wordt uit elke groep willekeurig één effect gekozen (nooit twee keer achter elkaar hetzelfde):
//   aanloop:    komeetstaart (1), uit de wolken (2), windvlaag (4)
//   landing:    schokgolf (7), stofwolkjes (8), vonken (9), tegelrimpel (10), cameraschok (30)
//   verdwijnen: wegzinken (20), rookwolk (21), lichtlijnen (22)
// Altijd: getal rijst op (13); bij 2 of 12 de zeldzame worp (29); af en toe slow motion (25).
// Twee canvassen: #dicefx-under (onder de stenen) en #dicefx-over (erboven), beide in #table.
// Testen in de console: DiceFx.debug.force = { aanloop: "wind", landing: "vonken", exit: "rook", slow: true }
const DiceFx = (() => {
  const POOLS = {
    aanloop: ["komeet", "wolken", "wind"],
    landing: ["schokgolf", "stof", "vonken", "rimpel", "schok"],
    exit: ["zinken", "rook", "lijnen"],
  };
  const SLOW_CHANCE = 0.2;
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const win = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const easeOut = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

  const debug = { force: {} };
  const last = {};
  let under, over, cu, co, W = 0, H = 0, dpr = 1;
  let roller = null, tileSource = null;
  let raf = 0, plan = null, throwing = false, color = "#ffffff", flip = false, unit = 40;
  let hist = [], items = [], slowV = 0, wind = null, lastRipple = 0, lastShake = 0, shakeAnim = null;

  function pick(kind) {
    if (debug.force[kind]) return debug.force[kind];
    const opts = POOLS[kind].filter((x) => x !== last[kind]);
    const p = opts[Math.floor(Math.random() * opts.length)];
    last[kind] = p;
    return p;
  }

  function init() {
    under = document.getElementById("dicefx-under");
    over = document.getElementById("dicefx-over");
    if (!under || !over) return false;
    cu = under.getContext("2d");
    co = over.getContext("2d");
    resize();
    addEventListener("resize", resize);
    return true;
  }
  function resize() {
    if (!under) return;
    dpr = Math.min(1.5, devicePixelRatio || 1);
    W = under.clientWidth; H = under.clientHeight;
    for (const c of [under, over]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  }

  // Effect = { t0, dur, layer: "under"|"over", draw(ctx, p, age) }; p = 0..1 (dur Infinity: p = 0)
  function add(layer, dur, draw, delay = 0) {
    items.push({ t0: performance.now() + delay, dur, layer, draw });
    run();
  }
  function run() { if (!raf && under) raf = requestAnimationFrame(loop); }

  function loop(now) {
    raf = 0;
    if (!under) return;
    if (under.clientWidth !== W || under.clientHeight !== H) resize();
    for (const c of [cu, co]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.setTransform(dpr, 0, 0, dpr, 0, 0); }
    if (plan && plan.aanloop === "komeet") drawTrail(cu, now);
    if (wind) drawWind(cu, now);
    items = items.filter((it) => {
      const age = now - it.t0;
      if (age < 0) return true;
      const p = it.dur === Infinity ? 0 : age / it.dur;
      if (p >= 1) return false;
      const c = it.layer === "under" ? cu : co;
      c.save(); const keep = it.draw(c, p, age, now); c.restore();
      return keep !== false; // draw() geeft false terug als een effect zonder vaste duur klaar is
    });
    if (slowV > 0) drawVignette(co, slowV);
    const trailLeft = hist.length && now - hist[hist.length - 1].t < 400;
    if (items.length || throwing || wind || slowV > 0 || trailLeft) raf = requestAnimationFrame(loop);
    else for (const c of [cu, co]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); }
  }

  // ---------- Aanloop ----------
  function drawTrail(c, now) {
    c.save(); c.globalCompositeOperation = "lighter";
    const n = hist.length;
    for (let i = 0; i < n; i++) {
      const hEntry = hist[i], age = now - hEntry.t;
      if (age > 300) continue;
      const k = 1 - age / 300;
      for (const d of hEntry.dice) {
        c.globalAlpha = 0.45 * k * k;
        c.fillStyle = color;
        c.beginPath(); c.arc(d.tx, d.ty, unit * 0.42 * (0.4 + 0.6 * k) * (1 + d.h / 12), 0, TAU); c.fill();
      }
    }
    c.restore();
  }
  function startWind(seat) {
    const dir = seat === "tl" || seat === "bl" ? 1 : -1;
    const streaks = Array.from({ length: 30 }, () => ({ y: Math.random(), sp: 0.7 + Math.random() * 0.5, len: 0.05 + Math.random() * 0.08, ph: Math.random(), a: 0.2 + Math.random() * 0.45, w: Math.random() * TAU }));
    wind = { dir, streaks, t0: performance.now(), end: Infinity };
  }
  function drawWind(c, now) {
    const t = (now - wind.t0) / 1000;
    const a = win(t, 0, 0.3) * (1 - win(now, wind.end - 600, wind.end));
    if (now >= wind.end) { wind = null; return; }
    c.save(); c.strokeStyle = "#e6f5ff"; c.lineCap = "round"; c.lineWidth = Math.max(1.2, unit * 0.04);
    for (const s of wind.streaks) {
      const span = W * 1.3, pos = ((t * s.sp * W + s.ph * span) % span) - W * 0.15;
      const x = wind.dir > 0 ? pos : W - pos, y = s.y * H, len = s.len * W;
      c.globalAlpha = a * s.a;
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x - wind.dir * len * 0.5, y - unit * 0.15 * Math.sin(t * 5 + s.w), x - wind.dir * len, y);
      c.stroke();
    }
    c.restore();
  }

  // ---------- Landing ----------
  function onImpact(e) {
    if (!plan) return;
    unit = e.unit;
    const u = e.unit, s = e.s, now = performance.now();
    switch (plan.landing) {
      case "schokgolf":
        if (s < 0.3) return;
        add("under", 700, (c, p) => {
          const r = easeOut(p) * u * 3.4 * s;
          c.globalAlpha = (1 - p) * 0.9 * s; c.strokeStyle = "#ffffff"; c.lineWidth = u * 0.1 * (1 - p) + 1;
          c.beginPath(); c.arc(e.x, e.y, r, 0, TAU); c.stroke();
          c.strokeStyle = color; c.lineWidth = u * 0.28 * (1 - p);
          c.beginPath(); c.arc(e.x, e.y, r * 0.8, 0, TAU); c.stroke();
        });
        break;
      case "stof": {
        if (s < 0.1) return;
        const puffs = Array.from({ length: 9 }, (_, j) => ({ a: j / 9 * TAU + Math.random() * 0.5, d: 0.5 + Math.random() * 1.1 }));
        add("under", 900, (c, p) => {
          const e2 = easeOut(p);
          c.fillStyle = "#dccdaa"; c.globalAlpha = (1 - p) * 0.45 * Math.min(1, s * 2);
          for (const f of puffs) {
            const d = f.d * u * e2 * s + u * 0.25;
            c.beginPath(); c.arc(e.x + Math.cos(f.a) * d, e.y + Math.sin(f.a) * d, (0.2 + 0.35 * p) * u * Math.sqrt(s) * 1.2, 0, TAU); c.fill();
          }
        });
        break;
      }
      case "vonken": {
        if (s < 0.1) return;
        const sparks = Array.from({ length: 16 }, () => ({ a: Math.random() * TAU, sp: (2 + 3.5 * Math.random()) * s, hue: 32 + 20 * Math.random() }));
        add("over", 600, (c, p) => {
          c.globalCompositeOperation = "lighter"; c.lineCap = "round"; c.lineWidth = Math.max(1.5, u * 0.07);
          for (const f of sparks) {
            const d = f.sp * u * (1 - (1 - p) ** 2) * 0.7, x = e.x + Math.cos(f.a) * d, y = e.y + Math.sin(f.a) * d, tail = u * 0.35 * (1 - p);
            c.globalAlpha = 1 - p; c.strokeStyle = `hsl(${f.hue},100%,${60 + 20 * (1 - p)}%)`;
            c.beginPath(); c.moveTo(x - Math.cos(f.a) * tail, y - Math.sin(f.a) * tail); c.lineTo(x, y); c.stroke();
          }
        });
        break;
      }
      case "rimpel":
        if (s < 0.35 || now - lastRipple < 300) return;
        lastRipple = now;
        rippleTiles(e);
        break;
      case "schok":
        if (s < 0.5 || now - lastShake < 400) return;
        lastShake = now;
        shake(s);
        add("over", 150, (c, p) => { c.fillStyle = `rgba(255,255,255,${0.2 * (1 - p)})`; c.fillRect(0, 0, W, H); });
        break;
    }
  }
  // De klap gaat als een golf door het eiland: tegels veren op en lichten op, van dichtbij naar ver weg
  function rippleTiles(e) {
    const tiles = tileSource ? tileSource() : [];
    for (const t of tiles) {
      const d = Math.hypot(t.x - e.x, t.y - e.y) / e.unit;
      const amp = e.s * Math.exp(-d / 9);
      if (amp < 0.05) continue;
      const opts = { duration: 560, delay: d * 45, easing: "ease-out" };
      const lift = (k) => `translateY(${-0.05 * t.size * amp * k}px) scale(${1 + 0.06 * amp * k})`;
      for (const el of t.els) {
        if (!el) continue;
        el.style.transformBox = "fill-box";
        el.style.transformOrigin = "center";
        const kf = [{ transform: lift(0) }, { offset: 0.35, transform: lift(1) }, { transform: lift(0) }];
        if (el.tagName.toLowerCase() === "image") { kf[0].filter = "brightness(1)"; kf[1].filter = `brightness(${1 + 0.35 * amp})`; kf[2].filter = "brightness(1)"; }
        el.animate(kf, opts);
      }
    }
  }
  function shake(s) {
    const table = document.getElementById("table");
    if (!table) return;
    const a = Math.min(innerWidth, innerHeight) * 0.008 * s, kf = [], N = 10;
    for (let i = 0; i <= N; i++) {
      const f = i / N, k = (1 - f) ** 2;
      kf.push({ offset: f, transform: i === N ? "none" : `translate(${(i % 2 ? 1 : -1) * a * k}px, ${(Math.random() - 0.5) * a * k}px) scale(${1 + 0.012 * s * k})` });
    }
    shakeAnim?.cancel();
    shakeAnim = table.animate(kf, { duration: 450, easing: "linear" });
  }

  // ---------- Slow motion ----------
  function drawVignette(c, v) {
    const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${0.7 * v})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = `rgba(30,40,60,${0.18 * v})`; c.fillRect(0, 0, W, H);
  }

  // ---------- Uitslag ----------
  // Tekst rond het midden tussen de stenen; voor de bovenste spelers op z'n kop
  function label(c, text, mx, my, dy, size, fill, alpha) {
    if (alpha <= 0.01) return;
    c.translate(mx, my); if (flip) c.rotate(Math.PI);
    c.globalAlpha = alpha; c.font = `700 ${size}px Cinzel, Georgia, serif`; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = size * 0.16; c.strokeStyle = "#1a1208"; c.strokeText(text, 0, dy);
    c.shadowColor = "rgba(255,200,80,.8)"; c.shadowBlur = size * 0.5; c.fillStyle = fill; c.fillText(text, 0, dy);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  let numberItem = null;
  function showNumber(sum, mx, my) {
    const u = unit;
    numberItem = { fade: null };
    const me = numberItem;
    items.push({ t0: performance.now(), dur: Infinity, layer: "over", draw: (c, _p, age, now) => {
      const p = win(age, 200, 700);
      const out = me.fade ? 1 - win(now, me.fade, me.fade + 300) : 1;
      if (out <= 0) return false;
      const sc = 0.4 + 0.8 * easeOut(p) - 0.2 * ease(win(age, 650, 950));
      label(c, String(sum), mx, my, -(0.6 + 0.9 * easeOut(p)) * u, 1.5 * u * sc, "#ffd76a", Math.min(1, p * 2) * out);
      if (plan && plan.rare) {
        const q = win(age, 350, 700);
        label(c, sum === 2 ? "Twee!" : "Twaalf!", mx, my, -2.6 * u, 0.95 * u * (0.6 + 0.4 * easeOut(q)), "#fff1c2", q * out);
      }
    } });
    run();
  }
  function fadeNumber() {
    if (numberItem && !numberItem.fade) numberItem.fade = performance.now();
  }
  function fireworks() {
    const u = unit;
    for (let b = 0; b < 7; b++) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * u * 6;
      const bx = W / 2 + Math.cos(a) * r, by = H / 2 + Math.sin(a) * r, hue = (b * 67 + Math.random() * 40) % 360;
      const parts = Array.from({ length: 22 }, (_, j) => ({ a: j / 22 * TAU + Math.random() * 0.2, d: 1.6 + 0.6 * Math.random() }));
      add("over", 1000, (c, p) => {
        c.globalCompositeOperation = "lighter"; c.globalAlpha = 1 - p;
        c.fillStyle = `hsl(${hue},100%,${65 + 15 * (1 - p)}%)`;
        for (const f of parts) { const d = easeOut(p) * f.d * u; c.beginPath(); c.arc(bx + Math.cos(f.a) * d, by + Math.sin(f.a) * d + u * 0.5 * p * p, Math.max(1.5, u * 0.07), 0, TAU); c.fill(); }
      }, 150 + b * 280);
    }
  }

  // ---------- Verdwijnen ----------
  // Geeft de duur in ms terug; daarna verbergt main.js de stenen en start de lichtdans
  function vanish(targets) {
    if (!plan || !plan.exit || !roller) return 0;
    fadeNumber();
    const pos = roller.positions(), u = pos.unit, dice = pos.dice.filter((d) => d.visible);
    if (!dice.length) return 0;
    const mx = dice.reduce((s, d) => s + d.gx, 0) / dice.length, my = dice.reduce((s, d) => s + d.gy, 0) / dice.length;
    if (plan.exit === "zinken") {
      roller.exitAnim("sink", 800);
      for (const d of dice) for (let m = 0; m < 3; m++) add("under", 900, (c, p) => {
        c.globalAlpha = (1 - p) * 0.6; c.strokeStyle = "#aee6ff"; c.lineWidth = Math.max(1.2, u * 0.05);
        c.beginPath(); c.arc(d.gx, d.gy, (0.4 + 1.6 * p) * u, 0, TAU); c.stroke();
      }, m * 200);
      return 950;
    }
    if (plan.exit === "rook") {
      setTimeout(() => roller?.exitAnim("fade", 60), 120);
      for (const d of dice) {
        const puffs = Array.from({ length: 11 }, (_, j) => ({ a: Math.random() * TAU, st: Math.random() * 150, r: 0.7 + 0.6 * Math.random(), g: j % 2 }));
        add("over", 1100, (c, _p, age) => {
          for (const f of puffs) {
            const p = win(age, f.st, f.st + 950); if (p <= 0 || p >= 1) continue;
            const e2 = easeOut(p);
            c.globalAlpha = 0.75 * (1 - p); c.fillStyle = f.g ? "#d7d7dc" : "#bfc0c7";
            c.beginPath(); c.arc(d.tx + Math.cos(f.a) * 0.9 * u * e2, d.ty + Math.sin(f.a) * 0.9 * u * e2, (0.3 + 0.8 * e2) * u * f.r, 0, TAU); c.fill();
          }
          const fl = Math.exp(-(((age - 120) / 50) ** 2));
          if (fl > 0.02) { c.globalAlpha = fl * 0.8; c.fillStyle = "#ffffff"; c.beginPath(); c.arc(d.tx, d.ty, u * 0.9, 0, TAU); c.fill(); }
        });
      }
      return 1000;
    }
    // Lichtlijnen: gouden lijnen naar de tegels met het gegooide getal, zeshoek van licht bij aankomst
    setTimeout(() => roller?.exitAnim("fade", 600), 250);
    add("over", 1100, (c, _p, age) => {
      const p = easeOut(win(age, 0, 350)), fade = 1 - win(age, 850, 1100);
      c.globalCompositeOperation = "lighter"; c.strokeStyle = "#ffd76a"; c.shadowColor = "#ffb030"; c.shadowBlur = u * 0.3; c.lineCap = "round";
      for (const t of targets) {
        const x = mx + (t.x - mx) * p, y = my + (t.y - my) * p;
        c.globalAlpha = fade * 0.85; c.lineWidth = Math.max(2, u * 0.08);
        c.beginPath(); c.moveTo(mx, my); c.lineTo(x, y); c.stroke();
        c.fillStyle = "#fff6d0"; c.beginPath(); c.arc(x, y, Math.max(2.5, u * 0.1), 0, TAU); c.fill();
        const q = win(age, 350, 900);
        if (q > 0 && q < 1) {
          c.globalAlpha = (1 - q) * fade; c.lineWidth = Math.max(2, u * 0.08);
          const R = t.r * (0.9 + 0.6 * easeOut(q));
          c.beginPath(); for (let k = 0; k < 6; k++) { const an = k * Math.PI / 3; c.lineTo(t.x + R * Math.cos(an), t.y + R * Math.sin(an)); } c.closePath(); c.stroke();
        }
      }
    });
    return 1100;
  }

  // ---------- Aansturing vanuit main.js ----------
  return {
    debug,
    // De dobbelaar meldt elke frame de posities en elke klap op het bord
    attach(r) {
      roller = r;
      if (!under && !init()) return;
      r.onImpact = onImpact;
      r.onFrame = (pos) => {
        if (!plan) return;
        unit = pos.unit; slowV = pos.slow || 0;
        hist.push({ t: performance.now(), dice: pos.dice });
        if (hist.length > 24) hist.shift();
        run();
      };
    },
    // Functie die de landtegels geeft: [{x, y (px in #table), size (SVG-eenheden), els: [image, token-inner]}]
    setTileSource(fn) { tileSource = fn; },
    // Kies de effecten voor deze worp; geeft de extra opties voor DiceRoller.roll terug
    plan(sum, { exit = true } = {}) {
      const p = { aanloop: pick("aanloop"), landing: pick("landing"), exit: exit ? pick("exit") : null, sum, rare: sum === 2 || sum === 12 };
      p.slow = debug.force.slow ?? Math.random() < SLOW_CHANCE;
      p.style = p.aanloop === "wolken" ? "drop" : p.aanloop === "wind" ? (Math.random() < 0.5 ? "rol" : "schuif") : undefined;
      p.sideways = p.aanloop === "wind";
      return p;
    },
    begin(p, { color: col, seat }) {
      if (!under && !init()) return;
      this.clear();
      plan = p; throwing = true;
      color = /^#[0-9a-f]{6}$/i.test(col || "") ? col : "#ffffff";
      flip = seat === "tl" || seat === "tr";
      if (p.aanloop === "wind") startWind(seat);
      run();
    },
    // Stenen liggen stil: getal tonen (en bij 2/12 vuurwerk)
    landed(sum) {
      throwing = false; slowV = 0;
      if (wind) wind.end = performance.now() + 600;
      if (!plan || !roller) return;
      const pos = roller.positions(), d = pos.dice.filter((x) => x.visible);
      if (!d.length) return;
      unit = pos.unit;
      const mx = d.reduce((s, x) => s + x.tx, 0) / d.length, my = d.reduce((s, x) => s + x.ty, 0) / d.length;
      showNumber(sum, mx, my);
      if (plan.rare) fireworks();
    },
    get exit() { return plan ? plan.exit : null; },
    vanish,
    // Getal laten vervagen (bij het gewone wegvagen)
    fadeNumber,
    clear() {
      items = []; hist = []; plan = null; throwing = false; wind = null; slowV = 0; numberItem = null;
      shakeAnim?.cancel(); shakeAnim = null;
      if (cu) for (const c of [cu, co]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); }
    },
  };
})();
