// Honingboom (eigen regel, gebruikerskeuze 2027-01-01: tegel "Drie akkers", sparen in de raten én in de ring om het getal,
// oogst "Honingknal", uit https://claude.ai/artifact/3NAK6RhuoADpFxCLJoW6jN): geeft graan en spaart honingpotten.
// De tegel zelf (assets/tiles/land/honing_<1-6>.webp) heeft lege raten; per pot ligt er een plaatje op
// (assets/honing/raat_<1-3>.webp: één volle raat + een derde van de ring), in de groep van de tegel op #board.
//   sync(model, n)     potten laten zien, n = { tegel-id: 0-3 }
//   harvest({...})     de knal: tile, size, pots (hoeveel er lagen), left (hoeveel er blijven), to = [{x, y}] waar de potten
//                      landen, onBurst() bij de knal, onLand(i) als pot i er is. Promise: true = klaar, false = afgebroken
//   bees(ctx, t, n)    bijen rond de boom (js/tile-life.js), midden van de tegel = 0,0 en 1 = tegelstraal
// Hoe er gespaard en verdeeld wordt: main.js, sectie "Honingboom".
const Honing = (() => {
  const MAX = 3, SVGNS = "http://www.w3.org/2000/svg", HX = Math.sqrt(3) / 2, TAU = Math.PI * 2;
  const BURST = 1.45, FLY = 1.35, END = 4.7;       // seconden: knal, vlucht van een pot, alles weg
  const BOX_W = 5.6, BOX_H = 5;                    // vak van #honingfx rond de boom, in tegelstralen
  const isTree = (t) => t?.terrain === "honing";
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const ease = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

  // ---------- Plaatjes ----------
  const images = new Map();
  function image(src) {
    if (!images.has(src)) { const i = new Image(); i.src = src; images.set(src, i); }
    return images.get(src);
  }
  const part = (i) => `assets/honing/raat_${i + 1}.webp`;
  const SPRITES = ["pot", "druppel", "spat", "bij"].map((n) => `assets/honing/${n}.webp`);
  const tileSrc = (t) => `assets/tiles/land/honing_${t.variant}.webp`;
  const load = (t) => Promise.all([...SPRITES, part(0), part(1), part(2), ...(t ? [tileSrc(t)] : [])].map((s) => image(s).decode().catch(() => {})));
  let halo = null; // gloed: één keer getekend, niet elk beeld een nieuw kleurverloop
  function glow() {
    if (halo) return halo;
    halo = document.createElement("canvas");
    halo.width = halo.height = 128;
    const c = halo.getContext("2d"), g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,214,96,1)"); g.addColorStop(0.45, "rgba(255,186,50,0.45)"); g.addColorStop(1, "rgba(255,170,30,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    return halo;
  }

  // ---------- Gespaarde potten op de tegel ----------
  let svg = null, low, fx, lctx, fctx, now = null, audio = null;
  function init(els) {
    ({ board: svg, low, fx } = els);
    lctx = low.getContext("2d"); fctx = fx.getContext("2d");
    low.width = low.height = fx.width = fx.height = 0;
  }
  function sync(model, n = {}) {
    for (const t of model.tiles) {
      const g = svg.querySelector(`.tile[data-tile="${t.id}"]`);
      if (!g) continue;
      let parts = [...g.querySelectorAll(".honey-part")];
      if (!isTree(t)) { parts.forEach((p) => p.remove()); continue; }
      if (!parts.length) {
        const base = g.querySelector("image");
        parts = [0, 1, 2].map((i) => {
          const p = document.createElementNS(SVGNS, "image");
          for (const k of ["x", "y", "width", "height", "preserveAspectRatio"]) p.setAttribute(k, base.getAttribute(k));
          p.setAttribute("href", part(i));
          p.setAttribute("class", "honey-part");
          g.append(p);
          return p;
        });
        void g.getBoundingClientRect(); // anders geen overgang naar de eerste pot
      }
      parts.forEach((p, i) => p.classList.toggle("on", i < (n[t.id] ?? 0)));
    }
  }

  // ---------- Bijen (js/tile-life.js) ----------
  function bees(ctx, t, n = 0) {
    const im = image(SPRITES[3]);
    if (!im.complete || !im.naturalWidth) return;
    for (let i = 0; i < 2 + 2 * n; i++) {
      const dir = i % 2 ? 1 : -1, a = t * (0.5 + (i % 4) * 0.13) * dir + i * 2.4, r = 0.58 + 0.12 * Math.sin(t * 0.7 + i * 1.9);
      const x = Math.cos(a) * r, y = Math.sin(a) * r, h = a + (dir * Math.PI) / 2, s = 0.085;
      ctx.save(); ctx.translate(x, y); ctx.rotate(h);
      ctx.scale(1, 0.85 + 0.15 * Math.sin(t * 40 + i)); // vleugels
      ctx.drawImage(im, -s / 2, -s / 2, s, s);
      ctx.restore();
    }
  }

  // ---------- Geluid (Web Audio, geen bestanden) ----------
  function tone(type, f0, f1, vol, sec) {
    if (!api.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + sec);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.05, sec / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + sec);
    } catch { /* geen geluid */ }
  }

  // ---------- Honingknal ----------
  const swell = (t) => (t < BURST ? 0.11 * ease(0, BURST, t) * (1 + 0.35 * Math.sin(t * t * 16)) : 0.11 * Math.exp(-(t - BURST) * 4) * Math.cos((t - BURST) * 16));
  const makeDrops = () => Array.from({ length: 70 }, () => ({ a: Math.random() * TAU, d: 0.5 + Math.random() * 1.5, s: 0.014 + Math.random() * 0.036, h: 0.3 + Math.random() * 0.8, v: 0.8 + Math.random() * 0.5 }));

  // Canvas van w × h tegelstralen midden op de tegel leggen (elk beeld: het venster kan intussen van maat veranderen)
  function place(el, tile, size, w, h) {
    const m = svg.getScreenCTM();
    if (!m) return 0;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), r = size * m.a, W = Math.ceil(w * r), H = Math.ceil(h * r);
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (el.width !== pw || el.height !== ph) { el.width = pw; el.height = ph; el.style.width = `${W}px`; el.style.height = `${H}px`; }
    el.style.left = `${tile.center.x * m.a + m.e - W / 2}px`;
    el.style.top = `${tile.center.y * m.d + m.f - H / 2}px`;
    return r * dpr;
  }
  function begin(el, c, r) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, el.width, el.height);
    c.setTransform(r, 0, 0, r, el.width / 2, el.height / 2);
  }

  // De boom zelf zwelt op en deint na; ligt onder het fiche
  function drawTree(t, me) {
    const r = place(low, me.tile, me.size, 2, 2 * HX);
    if (!r) return;
    begin(low, lctx, r);
    const k = 1 + swell(t), lit = t < BURST ? me.pots : me.left, w = 2 * 1.004, h = 2 * HX * 1.004;
    lctx.beginPath(); lctx.arc(0, 0, 0.8, 0, TAU); lctx.clip();
    lctx.scale(k, k);
    lctx.drawImage(image(tileSrc(me.tile)), -w / 2, -h / 2, w, h);
    for (let i = 0; i < lit; i++) lctx.drawImage(image(part(i)), -w / 2, -h / 2, w, h);
  }

  const potAt = (x, y, s) => fctx.drawImage(image(SPRITES[0]), x - 1.227 * s, y - 1.667 * s, 2.667 * s, 3.2 * s); // pot.webp: 75 px = 1, midden op 92,125
  function shine(x, y, r, a) {
    if (a <= 0) return;
    fctx.globalAlpha = Math.min(1, a);
    fctx.drawImage(glow(), x - r, y - r, 2 * r, 2 * r);
    fctx.globalAlpha = 1;
  }
  function drawFx(t, me) {
    const r = place(fx, me.tile, me.size, BOX_W, BOX_H);
    if (!r) return;
    begin(fx, fctx, r);
    if (t < BURST) { shine(0, 0, 1.15, 0.6 * ease(0.2, BURST, t)); return; }
    const q = t - BURST, drop = image(SPRITES[1]), splat = image(SPRITES[2]);
    for (const s of me.drops) {
      const k = clamp(q / s.v), e = 1 - (1 - k) ** 2, x = Math.cos(s.a) * s.d * e, y = Math.sin(s.a) * s.d * 0.85 * e;
      fctx.globalAlpha = 1 - ease(2.6, 3.9, t + s.h * 0.4);
      if (fctx.globalAlpha <= 0.01) continue;
      if (k < 1) fctx.drawImage(drop, x - s.s * 1.75, y - Math.sin(k * Math.PI) * s.h * 0.7 - s.s * 3.2, s.s * 3.5, s.s * 5.2);
      else fctx.drawImage(splat, x - s.s * 2, y - s.s * 1.33, s.s * 4, s.s * 2.67);
    }
    fctx.globalAlpha = 1;
    if (q < 0.5) {
      shine(0, 0, 1 + q * 3, 1 - q * 2);
      fctx.strokeStyle = `rgba(255,226,130,${1 - q * 2})`; fctx.lineWidth = 0.07 * (1 - q * 2);
      fctx.beginPath(); fctx.arc(0, 0, 0.4 + q * 3, 0, TAU); fctx.stroke();
    }
    me.to.forEach((p, i) => {
      const k = clamp(q / (FLY + i * 0.15)), z = Math.sin(k * Math.PI) * 0.95, x = p.x * k, y = p.y * k, since = q - FLY - i * 0.15;
      if (since > 0) shine(x, y, 0.5, 0.8 * (1 - ease(0, 1.2, since)));
      const pop = since > 0 && since < 0.35 ? 0.3 * Math.sin((since / 0.35) * Math.PI) : 0;
      fctx.globalAlpha = 1 - ease(END - 0.6, END, t);
      potAt(x, y - z, 0.13 * (1 + z * 0.5 + pop));
      fctx.globalAlpha = 1;
    });
  }

  async function harvest({ tile, size = 1, pots, left = 0, to, onBurst, onLand }) {
    stop();
    const me = now = { raf: 0, resolve: null, tile, size, pots, left, drops: makeDrops(),
      to: to.map((p) => ({ x: (p.x - tile.center.x) / size, y: (p.y - tile.center.y) / size })) };
    await load(tile);
    if (now !== me) return false;
    return new Promise((resolve) => {
      me.resolve = resolve;
      me.onLand = onLand;
      me.landed = 0;
      const t0 = performance.now(); let boom = false;
      tone("sine", 90, 260, 0.16, BURST);
      const frame = (ms) => {
        if (now !== me) return;
        const t = Math.max(0, (ms - t0) / 1000);
        if (t >= BURST && !boom) { boom = true; onBurst?.(); tone("triangle", 320, 60, 0.4, 0.4); tone("sine", 700, 1400, 0.1, 0.25); }
        while (me.landed < me.to.length && t >= BURST + FLY + me.landed * 0.15) { tone("sine", 480 + me.landed * 120, 700 + me.landed * 120, 0.14, 0.18); me.onLand?.(me.landed++); }
        if (t < BURST + 1.3) drawTree(t, me);
        else if (low.width) low.width = low.height = 0; // uitgedeind: de tegel zelf ligt eronder
        if (t >= END) { finish(true); clear(); return; }
        drawFx(t, me);
        me.raf = requestAnimationFrame(frame);
      };
      me.raf = requestAnimationFrame(frame);
    });
  }
  function finish(ok) {
    const me = now; if (!me) return;
    now = null;
    cancelAnimationFrame(me.raf);
    if (ok) while (me.landed < me.to.length) me.onLand?.(me.landed++); // overgeslagen: de kaarten komen toch
    me.resolve?.(ok);
  }
  function clear() { if (low) low.width = low.height = fx.width = fx.height = 0; }
  const stop = () => { finish(false); clear(); };
  const skip = () => { finish(true); clear(); }; // vangnet: within() in main.js

  const api = { MAX, BURST, isTree, load, init, sync, bees, harvest, stop, skip, sound: true, get busy() { return Boolean(now); } };
  return api;
})();
