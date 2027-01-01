// Roulettetegel (eigen regel, gebruikerskeuze 2027-01-01: ontwerp "Zes landjes" uit https://claude.ai/artifact/EmMyiT5FB6w54YH68HFzQM):
// zes punten, op elke hoek een andere grondstof of goud. Valt zijn getal, dan krijgt elk dorp en elke stad de grondstof van
// de eigen hoek. Daarna draait het rad onder de houten rand door naar een andere stand en komt er een nieuw getal op.
//   De stand zit in t.variant: assets/tiles/land/roulette_<1-6>.webp, variant v = v - 1 hoeken met de klok mee gedraaid.
//   Zo bewaren autosave, host en editor hem vanzelf goed.
//   typeAt(t, vid)  wat hoekpunt vid nu krijgt      touches(model, v)  ligt het hoekpunt aan een roulettetegel?
//   next(t)         nieuwe stand en nieuw getal (nooit dezelfde)
//   spin({...})     het draaien op canvas #roulettefx (alleen zo groot als de tegel, 0x0 in rust); Promise
// Wanneer hij draait en wat er dan verandert: main.js, sectie "Roulettetegel".
const Roulette = (() => {
  const RES = ["hout", "graan", "steen", "wol", "goud", "erts"]; // stand 1: hoek 0 (rechts), dan met de klok mee
  const NUMBERS = [4, 5, 6, 8, 9, 10];
  const STEP = Math.PI / 3, HX = Math.sqrt(3) / 2;
  const SPIN_MS = 3600, ROUNDS = 3, ICON_AT = 0.54, ICON_R = 0.17, WHEEL = 1.02;
  const isRoulette = (t) => t?.terrain === "roulette";
  const turnOf = (t) => t.variant - 1;
  const typeAt = (t, vid) => RES[(t.vertexIds.indexOf(vid) - turnOf(t) + 6) % 6];
  const touches = (model, v) => Boolean(v?.tileIds?.some((id) => isRoulette(model.tiles.find((t) => t.id === id))));
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function next(t) {
    const step = 1 + Math.floor(Math.random() * 5);
    return { step, variant: ((turnOf(t) + step) % 6) + 1, number: pick(NUMBERS.filter((n) => n !== t.number)) };
  }

  // ---------- Plaatjes ----------
  const images = new Map();
  function image(src) {
    if (!images.has(src)) { const i = new Image(); i.src = src; images.set(src, i); }
    return images.get(src);
  }
  const PARTS = ["rad", "rand", "symbolen"].map((n) => `assets/roulette/${n}.webp`);
  const TILES = [1, 2, 3, 4, 5, 6].map((v) => `assets/tiles/land/roulette_${v}.webp`);
  const load = () => Promise.all([...PARTS, ...TILES].map((s) => image(s).decode().catch(() => {})));

  // ---------- Geluid (Web Audio, geen bestanden): een tik bij elke punt die langskomt ----------
  let audio = null;
  function tick(freq, vol, sec) {
    if (!api.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + sec);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + sec);
    } catch { /* geen geluid */ }
  }

  // ---------- Draaien ----------
  let canvas, ctx, svg, tokens, now = null; // now = { raf, resolve }
  function init(el, boardSvg, tokenSvg) {
    canvas = el; ctx = canvas.getContext("2d"); svg = boardSvg; tokens = tokenSvg;
    canvas.width = canvas.height = 0;
  }

  // Canvas precies op de tegel leggen (elk beeld: het venster kan intussen van maat veranderen)
  function place(tile, size) {
    const m = svg.getScreenCTM();
    if (!m) return 0;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), r = size * m.a * 1.004;
    const w = Math.ceil(2 * r), h = Math.ceil(2 * r * HX), W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W; canvas.height = H;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    }
    canvas.style.left = `${tile.center.x * m.a + m.e - w / 2}px`;
    canvas.style.top = `${tile.center.y * m.d + m.f - h / 2}px`;
    return r * dpr;
  }

  function draw(r, angle) {
    const [wheel, rim, icons] = PARTS.map(image);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(r, 0, 0, r, canvas.width / 2, canvas.height / 2);
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) ctx.lineTo(0.98 * Math.cos(i * STEP), 0.98 * Math.sin(i * STEP));
    ctx.closePath(); ctx.clip();
    ctx.rotate(angle);
    ctx.drawImage(wheel, -WHEEL, -WHEEL, 2 * WHEEL, 2 * WHEEL);
    ctx.restore();
    ctx.drawImage(rim, -1, -HX, 2, 2 * HX);
    const s = icons.naturalHeight || icons.height;
    for (let i = 0; i < 6; i++) { // de symbolen blijven rechtop
      const a = angle + i * STEP;
      ctx.drawImage(icons, i * s, 0, s, s, ICON_AT * Math.cos(a) - ICON_R, ICON_AT * Math.sin(a) - ICON_R, 2 * ICON_R, 2 * ICON_R);
    }
  }

  // Fiche omgedraaid zolang het rad draait; Board.refreshTile legt daarna het nieuwe neer
  function hideNumber(id) {
    const g = tokens.querySelector(`.token[data-tile="${id}"] .token-inner`);
    if (!g) return;
    g.querySelectorAll(".token-pip").forEach((p) => p.remove());
    const num = g.querySelector(".token-num");
    num.classList.remove("hot");
    num.textContent = "?";
    num.setAttribute("y", 0);
    num.style.fill = "#efe0bd";
    g.querySelector(".token-disc").style.fill = "#6b4a26";
  }

  // tile = de tegel (nog in de oude stand), step = hoeveel hoeken hij verder uitkomt. Geeft true als hij klaar is, false bij
  // stop(). Het laatste beeld blijft liggen tot clear(): main.js legt er eerst de tegel in zijn nieuwe stand onder.
  async function spin({ tile, step, size = 1 }) {
    stop();
    const me = now = { raf: 0, resolve: null };
    await load();
    if (now !== me) return false;
    hideNumber(tile.id);
    const from = turnOf(tile) * STEP, way = ROUNDS * 2 * Math.PI + step * STEP;
    return new Promise((resolve) => {
      me.resolve = resolve;
      const t0 = performance.now(); let last = 0;
      const frame = (ms) => {
        if (now !== me) return;
        const p = Math.min(1, Math.max(0, (ms - t0) / SPIN_MS));
        // Eerst een tikje terug, dan op gang en lang uitrollen
        const k = p < 0.08 ? -0.008 * Math.sin((p / 0.08) * Math.PI) : 1 - Math.pow(1 - (p - 0.08) / 0.92, 3.2);
        const r = place(tile, size);
        if (r) draw(r, from + way * k);
        const n = Math.floor((way * k) / STEP + 0.5);
        if (n > last) { last = n; tick(520 + 260 * (1 - p), 0.1 + 0.1 * p, 0.06); }
        if (p >= 1) { tick(190, 0.3, 0.22); finish(true); return; }
        me.raf = requestAnimationFrame(frame);
      };
      me.raf = requestAnimationFrame(frame);
    });
  }
  function finish(ok) {
    const me = now; if (!me) return;
    now = null;
    cancelAnimationFrame(me.raf);
    me.resolve?.(ok);
  }
  function clear() { if (canvas && !now) canvas.width = canvas.height = 0; }
  const stop = () => { finish(false); clear(); };
  const skip = () => { finish(true); clear(); }; // vangnet: within() in main.js

  const api = { RES, NUMBERS, typeAt, touches, next, load, init, spin, clear, stop, skip, sound: true, get busy() { return Boolean(now); } };
  return api;
})();
