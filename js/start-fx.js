// "Start het spel!": feestelijke dreun als de laatste speler zijn opbouwbeurt eindigt (main.js, endSetupTurn).
// Volgorde: aanloop (licht wordt naar het midden gezogen, tegels rommelen, donker) → DREUN (flits, schokgolven,
// bord schudt, lage knal) → twee rode linten met "Start het spel!" (onder leesbaar + boven op z'n kop) knallen erin
// → tegels springen in een golf op, kleuren fel en wisselen van tint, fiches draaien, confetti, vuurwerk in de
// spelerskleuren → tekst vliegt weg (onDone: de eerste beurt begint) → confetti dooft uit.
// Canvas #startfx (boven alles in #table). Geluid via Web Audio, zonder bestanden (StartFx.sound = false = stil).
// Testen in de console: StartFx.play()
const StartFx = (() => {
  const BANG = 900;       // aanloop tot de dreun
  const TEXT_OUT = 3900;  // tekst vliegt weg
  const DONE = 4350;      // onDone: de eerste beurt begint
  const END = 6200;       // laatste confetti weg
  const TEXT = "Start het spel!";
  const FESTIVE = ["#ffd34d", "#ff5a5a", "#4fc3ff", "#7dff8a", "#ff8ce6", "#ffffff", "#ff9d2e"];

  let cv = null, c = null, raf = 0, cur = null, dpr = 1, ac = null;
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const easeOut = (t) => 1 - (1 - t) ** 3;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function init() {
    if (cv) return true;
    cv = document.getElementById("startfx");
    if (!cv) return false;
    c = cv.getContext("2d");
    cv.width = cv.height = 0; // pas groot tijdens play(): 0×0 geeft het (GPU-)geheugen vrij
    return true;
  }

  function geometry() {
    const svg = document.getElementById("board"), m = svg && svg.getScreenCTM();
    const r = cv.getBoundingClientRect();
    if (!m || !r.width) return null;
    return { x: m.e - r.left, y: m.f - r.top, R: Math.abs(m.a) };
  }

  // o.tiles() = [{x, y, size, els}] (fxTiles in main.js), o.colors = spelerskleuren, o.onDone
  function play(o = {}) {
    stop();
    if (!init()) { o.onDone && o.onDone(); return; }
    dpr = Math.min(1.5, devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = geometry();
    if (!g) { o.onDone && o.onDone(); return; }
    const tiles = (o.tiles ? o.tiles() : []).map((t) => ({ ...t, d: Math.hypot(t.x - g.x, t.y - g.y) / g.R, col: pick(FESTIVE) }));
    const colors = [...(o.colors || []), "#ffd34d", "#ffffff"];
    cur = { g, W, H, tiles, colors, onDone: o.onDone, done: false, t0: null, last: 0, banged: false, parts: [], inflow: [], fireworks: [], nextFw: BANG + 350 };
    rumbleTiles(tiles);
    if (StartFx.sound) charge();
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (cur && !cur.done) { cur.done = true; cur.onDone && cur.onDone(); } // nooit een spel laten hangen
    cur = null;
    if (cv) cv.width = cv.height = 0; // leeg en geheugen vrij
  }

  // ---------- Tegels (WAAPI op tegelplaatje en fiche) ----------
  function prep(el) { el.style.transformBox = "fill-box"; el.style.transformOrigin = "center"; }

  // Aanloop: steeds harder rommelen tot de dreun
  function rumbleTiles(tiles) {
    for (const t of tiles) {
      const el = t.els[0];
      if (!el) continue;
      prep(el);
      const kf = [], N = 12;
      for (let i = 0; i <= N; i++) {
        const a = t.size * 0.03 * (i / N) ** 2;
        kf.push({ offset: i / N, transform: i === N ? "none" : `translate(${rnd(-a, a)}px, ${rnd(-a, a)}px)` });
      }
      el.animate(kf, { duration: BANG, easing: "linear" });
    }
  }

  // Na de dreun: golf vanuit het midden; tegels springen op, kleuren fel, tint wisselt; fiches draaien rond
  function partyTiles(tiles) {
    for (const t of tiles) {
      const [img, tok] = t.els, up = -0.2 * t.size, delay = t.d * 70;
      if (img) {
        prep(img);
        img.animate([
          { transform: "none", filter: "brightness(1) saturate(1) hue-rotate(0deg)" },
          { offset: 0.1, transform: `translateY(${up}px) scale(1.16)`, filter: "brightness(2.1) saturate(2.3) hue-rotate(0deg)" },
          { offset: 0.22, transform: "translateY(0) scale(0.97)", filter: "brightness(1.5) saturate(2) hue-rotate(35deg)" },
          { offset: 0.4, transform: `translateY(${up * 0.45}px) scale(1.07)`, filter: "brightness(1.7) saturate(2) hue-rotate(-40deg)" },
          { offset: 0.55, transform: "translateY(0) scale(1)", filter: "brightness(1.4) saturate(1.9) hue-rotate(25deg)" },
          { offset: 0.72, transform: `translateY(${up * 0.2}px) scale(1.03)`, filter: "brightness(1.5) saturate(1.7) hue-rotate(-20deg)" },
          { transform: "none", filter: "brightness(1) saturate(1) hue-rotate(0deg)" },
        ], { duration: 3000, delay, easing: "ease-out" });
      }
      if (tok) {
        prep(tok);
        tok.animate([
          { transform: "none" },
          { offset: 0.18, transform: `translateY(${up * 1.4}px) scale(1.35) rotate(200deg)` },
          { offset: 0.4, transform: "translateY(0) scale(0.95) rotate(360deg)" },
          { offset: 0.55, transform: `translateY(${up * 0.4}px) scale(1.08) rotate(360deg)` },
          { transform: "rotate(360deg)" },
        ], { duration: 1500, delay: delay + 80, easing: "ease-out" });
      }
    }
  }

  function shakeTable(W, H) {
    const table = document.getElementById("table");
    if (!table) return;
    const a = Math.min(W, H) * 0.028, kf = [], N = 16;
    for (let i = 0; i <= N; i++) {
      const f = i / N, k = (1 - f) ** 2;
      kf.push({ offset: f, transform: i === N ? "none" : `translate(${(i % 2 ? 1 : -1) * a * k}px, ${rnd(-1, 1) * a * k}px) scale(${1 + 0.03 * k})` });
    }
    table.animate(kf, { duration: 800, easing: "linear" });
  }

  // ---------- Deeltjes ----------
  function burst(a, x, y, n, speed, colors, kind) {
    for (let i = 0; i < n; i++) {
      const ang = rnd(0, Math.PI * 2), v = speed * rnd(0.35, 1);
      a.parts.push({
        kind, x, y, px: x, py: y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v,
        life: kind === "confetti" ? rnd(2200, 3600) : rnd(700, 1300), age: 0,
        col: pick(colors), w: rnd(0.08, 0.16) * a.g.R, h: rnd(0.04, 0.08) * a.g.R,
        rot: rnd(0, 6.28), vr: rnd(-12, 12), flip: rnd(0, 6.28), vf: rnd(6, 14),
      });
    }
  }

  function step(a, dt) {
    const R = a.g.R;
    for (const p of a.parts) {
      p.age += dt * 1000;
      p.px = p.x; p.py = p.y;
      const drag = p.kind === "confetti" ? 2.2 : 1.6;
      p.vx *= Math.exp(-drag * dt); p.vy *= Math.exp(-drag * dt);
      if (p.kind === "confetti") { p.vx += Math.sin(p.age / 300 + p.flip) * R * 0.4 * dt; p.rot += p.vr * dt; p.flip += p.vf * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    a.parts = a.parts.filter((p) => p.age < p.life);
  }

  function drawParts(a) {
    for (const p of a.parts) {
      const k = p.age / p.life, alpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
      if (p.kind === "confetti") {
        c.save();
        c.translate(p.x, p.y); c.rotate(p.rot);
        c.globalAlpha = alpha;
        c.fillStyle = p.col;
        c.fillRect(-p.w / 2, (-p.h / 2) * Math.abs(Math.cos(p.flip)), p.w, p.h * Math.abs(Math.cos(p.flip)) + 0.5);
        c.restore();
      } else { // vonk met staart
        c.globalAlpha = alpha;
        c.strokeStyle = p.col;
        c.lineWidth = a.g.R * 0.035 * (1 - k * 0.6);
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - (p.x - p.px) * 4, p.y - (p.y - p.py) * 4);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  // ---------- Lint met tekst ----------
  function banner(a, cx, cy, flip, s, alpha, scale) {
    c.save();
    c.translate(cx, cy);
    if (flip) c.rotate(Math.PI);
    c.scale(scale, scale);
    c.globalAlpha = alpha;
    c.font = `900 ${s}px Cinzel, Georgia, serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const tw = c.measureText(TEXT).width, w = tw + s * 1.5, h = s * 1.45, n = h * 0.32;
    // gevouwen staarten achter het lint
    c.fillStyle = "#5e0f0b";
    for (const sx of [-1, 1]) {
      c.beginPath();
      c.moveTo(sx * (w / 2 - n), -h * 0.32);
      c.lineTo(sx * (w / 2 + n * 1.6), -h * 0.32);
      c.lineTo(sx * (w / 2 + n * 0.9), h * 0.1);
      c.lineTo(sx * (w / 2 + n * 1.6), h * 0.62);
      c.lineTo(sx * (w / 2 - n), h * 0.62);
      c.closePath();
      c.fill();
    }
    // lint met gezwaluwstaarte uiteinden
    const grad = c.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, "#d6372c"); grad.addColorStop(0.5, "#a8231f"); grad.addColorStop(1, "#7a1410");
    c.shadowColor = "rgba(0,0,0,0.6)"; c.shadowBlur = s * 0.4; c.shadowOffsetY = s * 0.12;
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-w / 2, -h / 2); c.lineTo(w / 2, -h / 2); c.lineTo(w / 2 - n, 0); c.lineTo(w / 2, h / 2);
    c.lineTo(-w / 2, h / 2); c.lineTo(-w / 2 + n, 0); c.closePath();
    c.fill();
    c.shadowColor = "transparent";
    c.strokeStyle = "#e2c06c"; c.lineWidth = s * 0.05;
    c.beginPath(); c.moveTo(-w / 2 + n * 0.4, -h / 2 + s * 0.12); c.lineTo(w / 2 - n * 0.4, -h / 2 + s * 0.12); c.stroke();
    c.beginPath(); c.moveTo(-w / 2 + n * 0.4, h / 2 - s * 0.12); c.lineTo(w / 2 - n * 0.4, h / 2 - s * 0.12); c.stroke();
    // gouden letters met donkere rand en gloed
    const tg = c.createLinearGradient(0, -s / 2, 0, s / 2);
    tg.addColorStop(0, "#fff6c8"); tg.addColorStop(0.45, "#ffd34d"); tg.addColorStop(1, "#c98a1a");
    c.lineWidth = s * 0.12; c.strokeStyle = "#3a0b06"; c.lineJoin = "round";
    c.strokeText(TEXT, 0, s * 0.05);
    c.shadowColor = "rgba(255,210,80,0.9)"; c.shadowBlur = s * 0.35;
    c.fillStyle = tg;
    c.fillText(TEXT, 0, s * 0.05);
    c.restore();
  }

  // ---------- Hoofdlus ----------
  function loop(now) {
    const a = cur;
    if (!a) return;
    if (a.t0 == null) { a.t0 = now; a.last = now; }
    const t = now - a.t0, dt = Math.min(0.05, (now - a.last) / 1000);
    a.last = now;
    const { g, W, H } = a, R = g.R, far = Math.hypot(W, H);

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // donker: loopt op tot de dreun, daarna zakt het terug
    const dark = t < BANG ? 0.55 * cl(t / BANG) : 0.55 * (1 - cl((t - BANG) / 900)) + 0.2 * (1 - cl((t - TEXT_OUT) / 500));
    if (dark > 0.005) {
      const vg = c.createRadialGradient(g.x, g.y, R, g.x, g.y, far * 0.6);
      vg.addColorStop(0, `rgba(0,0,0,${dark * 0.5})`);
      vg.addColorStop(1, `rgba(0,0,0,${dark})`);
      c.fillStyle = vg;
      c.fillRect(0, 0, W, H);
    }

    // aanloop: lichtstrepen worden naar het midden gezogen, gloeiende kern groeit
    if (t < BANG) {
      const k = t / BANG;
      for (let i = 0; i < 5 + k * 10; i++) {
        const ang = rnd(0, Math.PI * 2), r0 = far * rnd(0.35, 0.6);
        a.inflow.push({ ang, r: r0, v: r0 * rnd(1.4, 2.2) });
      }
      c.strokeStyle = "#ffe08a";
      c.lineWidth = R * 0.04;
      for (const p of a.inflow) {
        p.v *= 1 + dt * 2.5;
        p.r -= p.v * dt;
        if (p.r < R * 0.3) continue;
        c.globalAlpha = cl(1 - p.r / (far * 0.6)) * 0.9;
        c.beginPath();
        c.moveTo(g.x + Math.cos(p.ang) * p.r, g.y + Math.sin(p.ang) * p.r);
        c.lineTo(g.x + Math.cos(p.ang) * (p.r + p.v * 0.06), g.y + Math.sin(p.ang) * (p.r + p.v * 0.06));
        c.stroke();
      }
      a.inflow = a.inflow.filter((p) => p.r >= R * 0.3);
      c.globalAlpha = 1;
      const cr = R * (0.25 + 1.3 * k ** 2) * (1 + 0.08 * Math.sin(t / 30));
      const core = c.createRadialGradient(g.x, g.y, 0, g.x, g.y, cr);
      core.addColorStop(0, "rgba(255,255,255,1)");
      core.addColorStop(0.35, `rgba(255,220,120,${0.6 + 0.4 * k})`);
      core.addColorStop(1, "rgba(255,170,40,0)");
      c.fillStyle = core;
      c.beginPath(); c.arc(g.x, g.y, cr, 0, Math.PI * 2); c.fill();
    }

    // DE DREUN
    if (!a.banged && t >= BANG) {
      a.banged = true;
      shakeTable(W, H);
      partyTiles(a.tiles);
      burst(a, g.x, g.y, 260, R * 9, FESTIVE.concat(a.colors), "confetti");
      burst(a, g.x, g.y, 120, R * 14, ["#fff6c8", "#ffd34d", "#ffffff"], "spark");
      if (StartFx.sound) boom();
    }

    if (t >= BANG) {
      const tb = t - BANG;
      // schokgolven
      for (const [delay, col, wmul] of [[0, "#ffffff", 1], [110, "#ffd34d", 0.8], [260, "#ff8a3d", 0.6]]) {
        const q = cl((tb - delay) / 1100);
        if (q <= 0 || q >= 1) continue;
        c.globalAlpha = (1 - q) ** 1.5;
        c.strokeStyle = col;
        c.lineWidth = R * 0.5 * wmul * (1 - q);
        c.beginPath(); c.arc(g.x, g.y, R * 0.5 + far * 0.75 * easeOut(q), 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = 1;
      // gekleurde lichtring per tegel, in de golf vanuit het midden
      for (const tl of a.tiles) {
        const q = cl((tb - tl.d * 70) / 900);
        if (q <= 0 || q >= 1) continue;
        c.globalAlpha = (1 - q) * 0.9;
        c.strokeStyle = tl.col;
        c.lineWidth = R * 0.12 * (1 - q);
        c.beginPath(); c.arc(tl.x, tl.y, R * (0.5 + 0.9 * easeOut(q)), 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = 1;
      // vuurwerk rond het bord
      if (t >= a.nextFw && t < TEXT_OUT - 200) {
        a.nextFw = t + rnd(280, 480);
        const ang = rnd(0, Math.PI * 2), dist = R * rnd(3.2, 5.5);
        const x = Math.min(W * 0.95, Math.max(W * 0.05, g.x + Math.cos(ang) * dist));
        const y = Math.min(H * 0.95, Math.max(H * 0.05, g.y + Math.sin(ang) * dist));
        const col = pick(a.colors.concat(FESTIVE));
        burst(a, x, y, 55, R * 5, [col, col, "#ffffff"], "spark");
        a.fireworks.push({ x, y, t, col });
        if (StartFx.sound) crackle();
      }
      for (const f of a.fireworks) {
        const q = cl((t - f.t) / 380);
        if (q >= 1) continue;
        const fl = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, R * 1.4);
        fl.addColorStop(0, `rgba(255,255,255,${0.8 * (1 - q)})`);
        fl.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = fl;
        c.fillRect(f.x - R * 1.4, f.y - R * 1.4, R * 2.8, R * 2.8);
      }
    }

    step(a, dt);
    drawParts(a);

    // tekst: twee linten knallen erin (onder leesbaar, boven op z'n kop), staan, vliegen weg
    if (t >= BANG) {
      const tb = t - BANG;
      const s = Math.min(R * 0.78, (W * 0.8) / 11);
      const off = s * 1.05;
      let scale, alpha;
      if (tb < 260) { const k = tb / 260; scale = 3.4 - 2.4 * k * k; alpha = cl(tb / 90); }
      else { scale = 1 + 0.07 * Math.sin((tb - 260) / 70) * Math.exp(-(tb - 260) / 260); alpha = 1; }
      const out = cl((t - TEXT_OUT) / 450);
      scale *= 1 + 0.5 * out * out; alpha *= 1 - out;
      if (alpha > 0.01) {
        banner(a, g.x, g.y + off, false, s, alpha, scale);
        banner(a, g.x, g.y - off, true, s, alpha, scale);
      }
    }

    // flits bij de dreun (over alles heen)
    if (t >= BANG && t < BANG + 450) {
      c.fillStyle = `rgba(255,250,235,${0.92 * (1 - (t - BANG) / 450) ** 2})`;
      c.fillRect(0, 0, W, H);
    }

    if (!a.done && t >= DONE) { a.done = true; a.onDone && a.onDone(); }
    if (t >= END && !a.parts.length) { cur = null; stop(); return; }
    raf = requestAnimationFrame(loop);
  }

  // ---------- Geluid (Web Audio, zonder bestanden) ----------
  function audio() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") ac.resume();
      return ac;
    } catch { return null; }
  }
  function noiseBuf(ctx, sec, power) {
    const len = Math.round(ctx.sampleRate * sec), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** power;
    return buf;
  }
  // aanloop: aanzwellend gerommel tot de dreun
  function charge() {
    const ctx = audio(); if (!ctx) return;
    const t = ctx.currentTime, dur = BANG / 1000;
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, dur, 0);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass";
    lp.frequency.setValueAtTime(80, t); lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    const gn = ctx.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.5, t + dur);
    n.connect(lp).connect(gn).connect(ctx.destination); n.start(t);
  }
  // de dreun: diepe dreun + knal
  function boom() {
    const ctx = audio(); if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.1);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(1, t + 0.012); og.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 1.9);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 1.4, 3);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass";
    lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(150, t + 1.2);
    const ng = ctx.createGain(); ng.gain.value = 0.9;
    n.connect(lp).connect(ng).connect(ctx.destination); n.start(t);
  }
  // vuurwerk: korte knetter
  function crackle() {
    const ctx = audio(); if (!ctx) return;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.35, 4);
    const hp = ctx.createBiquadFilter(); hp.type = "bandpass"; hp.frequency.value = rnd(900, 2200); hp.Q.value = 0.8;
    const gn = ctx.createGain(); gn.gain.value = 0.35;
    n.connect(hp).connect(gn).connect(ctx.destination); n.start(t);
  }

  return { play, stop, sound: true };
})();
