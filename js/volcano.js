// Vulkaan (eigen regel, gebruikerswens 2026-12-23):
//  - De vulkaan heeft een gewoon fiche (2-12 zonder 7) en geeft net als goud een grondstof naar keuze (geen handelsgoed).
//  - Op de zes hoeken liggen donkere steentjes met de cijfers 1-6: de 1 op een willekeurige hoek, dan met de klok mee
//    (t.vstart = hoek-index van de 1; hoek i = Hex.corners-volgorde, 0 = rechts, met de klok mee).
//  - Valt het getal van de vulkaan (en staat de struikrover er niet op), dan gooit het bord een lavasteen (D6):
//    de vulkaan barst uit, lava stroomt uit de krater, een explosie schiet een rots de lucht in en die landt op de
//    hoek met dat cijfer: grote dreun + vuurbal. main.js haalt dan het dorp weg / maakt van de stad een dorp
//    (metropool: beschermd), een ridder gaat terug naar de voorraad.
// Tekenen: steentjes in #layer-volcano (in de fiche-SVG #tokens), de uitbarsting op canvas #volcanofx (alleen groot
// zolang er iets loopt). Testen: Volcano.debug.corner = 3 (hoek afdwingen), Volcano.test() (uitbarsting zonder regels).
const Volcano = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const TAU = Math.PI * 2;
  const STONE_AT = 0.72;   // afstand steentje vanaf het tegelmidden (hoekpunt = 1): vrij van dorp/stad op de hoek
  const STONE_R = 0.088;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const win = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const easeOut = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
  const easeIn = (u) => clamp(u, 0, 1) ** 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const debug = { corner: null };

  // ---------- Model ----------
  const isVolcano = (t) => t && t.terrain === "vulkaan";
  function setup(model) {
    for (const t of model.tiles) if (isVolcano(t) && t.vstart == null) t.vstart = Math.floor(Math.random() * 6);
  }
  const cornerIndex = (t, n) => ((t.vstart ?? 0) + n - 1) % 6;
  const vertexOf = (t, n) => t.vertexIds[cornerIndex(t, n)];
  // Hoekpunten van alle vulkanen (opbouw: daar geen dorp of stad)
  const touches = (model, vertex) => vertex.tileIds.some((id) => isVolcano(model.tiles.find((t) => t.id === id)));

  // ---------- Steentjes met de cijfers ----------
  function el(name, attrs = {}) {
    const n = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }
  function ensureDefs(svg) {
    if (svg.querySelector("#vc-basalt")) return;
    const defs = el("defs");
    defs.innerHTML =
      `<radialGradient id="vc-basalt" cx="0.38" cy="0.32" r="0.75"><stop offset="0" stop-color="#5a4a42"/><stop offset="0.55" stop-color="#2c211d"/><stop offset="1" stop-color="#140e0c"/></radialGradient>` +
      `<radialGradient id="vc-ember" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ff8a2a" stop-opacity="0.55"/><stop offset="1" stop-color="#ff5a10" stop-opacity="0"/></radialGradient>`;
    svg.prepend(defs);
  }
  // Onregelmatig steentje (vast per cijfer, zodat het niet bij elke render anders is)
  function rockPath(n, r) {
    let d = "", seed = n * 97.13;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, rr = r * (0.86 + 0.22 * rnd());
      d += `${i ? "L" : "M"}${(Math.cos(a) * rr).toFixed(4)} ${(Math.sin(a) * rr).toFixed(4)}`;
    }
    return d + "Z";
  }
  function render(svg, model) {
    svg.querySelector("#layer-volcano")?.remove();
    const tiles = model.tiles.filter(isVolcano);
    if (!tiles.length) return;
    ensureDefs(svg);
    const layer = el("g", { id: "layer-volcano" });
    for (const t of tiles) {
      for (let n = 1; n <= 6; n++) {
        const c = t.corners[cornerIndex(t, n)];
        const x = t.center.x + (c.x - t.center.x) * STONE_AT, y = t.center.y + (c.y - t.center.y) * STONE_AT;
        const g = el("g", { class: "vc-stone", "data-tile": t.id, "data-n": n, transform: `translate(${x.toFixed(4)} ${y.toFixed(4)})` });
        const pulse = el("g", { class: "vc-pulse" });
        // Bovenste helft van het bord: cijfer op z'n kop (leesbaar voor de spelers aan die kant)
        const inner = el("g", { transform: `rotate(${y < 0 ? 180 : 0})` });
        inner.append(
          el("circle", { class: "vc-ring", r: STONE_R * 1.7 }),
          el("circle", { class: "vc-halo", r: STONE_R * 1.9, fill: "url(#vc-ember)" }),
          el("path", { class: "vc-shadow", d: rockPath(n, STONE_R), transform: "translate(0.012 0.02)" }),
          el("path", { class: "vc-rock", d: rockPath(n, STONE_R), fill: "url(#vc-basalt)" }),
        );
        const txt = el("text", { class: "vc-num", y: 0.004 });
        txt.textContent = n;
        inner.append(txt);
        pulse.append(inner);
        g.append(pulse);
        layer.append(g);
      }
    }
    const tokens = svg.querySelector("#layer-tokens");
    if (tokens) tokens.after(layer); else svg.append(layer);
  }
  // Steentje van de gegooide hoek laten gloeien (null = uit)
  function mark(tileId = null, n = null) {
    document.querySelectorAll("#layer-volcano .vc-stone").forEach((g) => g.classList.toggle("hit", g.dataset.tile === tileId && Number(g.dataset.n) === n));
  }

  // ---------- Plaatjes ----------
  // Elk kleurverloop wordt één keer getekend en daarna als plaatje neergezet; een nieuw verloop per rookpluim per beeld is
  // veel zwaarder. col = "r,g,b" (vervaagt naar de rand) of een rij [plek, "r,g,b", dekking]. Ook voor de supervulkaan.
  const spots = new Map(), sparks = new Map();
  function spot(store, col, size, stops) {
    let s = store.get(col);
    if (!s) {
      store.set(col, s = document.createElement("canvas")); s.width = s.height = size;
      const g = s.getContext("2d"), h = size / 2, f = g.createRadialGradient(h, h, 0, h, h, h);
      for (const [at, rgb, a] of stops) f.addColorStop(at, `rgba(${rgb},${a})`);
      g.fillStyle = f; g.fillRect(0, 0, size, size);
    }
    return s;
  }
  function glow(c, x, y, r, col, a) {
    if (r <= 0 || a <= 0) return;
    const s = spot(spots, col, 128, Array.isArray(col) ? col : [[0, col, 1], [1, col, 0]]), keep = c.globalAlpha;
    c.globalAlpha = keep * Math.min(1, a); c.drawImage(s, x - r, y - r, r * 2, r * 2); c.globalAlpha = keep;
  }
  // Vonk: gekleurde gloed met een lichte kern
  function ember(c, x, y, r, col, a) {
    c.globalAlpha = a; c.drawImage(spot(sparks, col, 32, [[0, "255,240,205", 1], [0.35, col, 0.9], [1, col, 0]]), x - r, y - r, r * 2, r * 2);
  }
  const soot = (v) => [[0, `${v + 10},${v},${v - 5}`, 0.9], [1, "40,34,32", 0]];
  const SMOKE = [70, 87, 104, 120].map(soot), DARK = [30, 38, 46, 55].map(soot), TRAIL = soot(61);
  const STEAM = [[0, "246,252,255", 0.95], [1, "235,246,250", 0]];
  const EMBER = ["255,118,30", "255,156,40", "255,200,70"];
  const HEAT = {
    krater: [[0, "255,190,80", 1], [0.5, "255,80,20", 0.53], [1, "160,20,0", 0]],  // tijdens het gerommel
    nagloei: [[0, "255,230,140", 1], [0.6, "255,90,20", 0.6], [1, "150,20,0", 0]], // krater na de uitbarsting
    flits: [[0, "255,230,160", 1], [1, "255,120,40", 0]],
    rots: [[0, "255,150,50", 1], [1, "255,60,10", 0]],
    vuur: [[0, "255,170,60", 1], [0.5, "230,70,20", 0.64], [1, "120,20,0", 0]],
    kern: [[0, "255,255,230", 1], [0.5, "255,220,120", 0.8], [1, "255,140,40", 0]],
    schroei: [[0, "20,10,6", 1], [0.6, "40,18,8", 0.6], [1, "40,18,8", 0]],
    koepel: [[0, "255,215,110", 0], [0.4, "255,215,110", 0], [0.91, "255,215,110", 1], [1, "255,240,190", 0]],
  };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  // ---------- Canvas ----------
  let canvas = null, ctx = null, W = 0, H = 0, dpr = 1, raf = 0, awake = false, last = 0;
  let pace = 1; // 2,5 = de uitbarsting is voorbij en het spel gaat door: de laatste rook trekt snel weg
  let items = [], parts = [], timers = [], shakeAnim = null;
  function init() {
    if (canvas) return true;
    canvas = document.getElementById("volcanofx");
    if (!canvas) return false;
    ctx = canvas.getContext("2d");
    sleep();
    addEventListener("resize", resize);
    return true;
  }
  function wake() { if (!awake) { awake = true; resize(); } }
  function sleep() { awake = false; if (canvas) canvas.width = canvas.height = 0; }
  function resize() {
    if (!canvas || !awake) return;
    W = canvas.clientWidth; H = canvas.clientHeight;
    dpr = Math.min(1.5, devicePixelRatio || 1, 1280 / W); // hoogstens 1280 breed: genoeg voor rook en vuur, en veel lichter
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  // Effect: { t0, dur, draw(c, p, age) } (p = 0..1)
  function add(dur, draw, delay = 0) { items.push({ t0: performance.now() + delay, dur, draw }); run(); }
  function run() { if (!raf && canvas) { wake(); raf = requestAnimationFrame(loop); } }
  function loop(now) {
    raf = 0;
    if (!canvas) return;
    if (pace > 1 && now - last < 30) { raf = requestAnimationFrame(loop); return; } // na afloop is 30 beelden per seconde genoeg
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Lagen in volgorde: effecten met laag "under" eerst (lava, schroeiplek), dan deeltjes, dan de rest
    const draw = (layer) => {
      items = items.filter((it) => {
        if ((it.layer || "over") !== layer) return true;
        const age = now - it.t0;
        if (age < 0) return true;
        const p = it.dur === Infinity ? 0 : age / it.dur;
        if (p >= 1) return false;
        ctx.save(); const keep = it.draw(ctx, p, age, now); ctx.restore();
        return keep !== false;
      });
    };
    draw("under");
    drawParts(dt);
    draw("over");
    // raf ||: onder het tekenen komen er deeltjes bij (rookspoor van de rots) en die roepen zelf run() aan. Zonder deze
    // controle kwam er bij elk wolkje een tekenlus bij: de uitbarsting werd zo 20 keer per beeld getekend
    if (items.length || parts.length) raf ||= requestAnimationFrame(loop);
    else sleep();
  }

  // Deeltjes: vonken, rook, puin (x, y op de grond, z = hoogte in px, vz/g = valt terug)
  function drawParts(dt) {
    parts = parts.filter((q) => {
      q.age += dt * pace;
      if (q.age >= q.life) return false;
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.g) { q.vz -= q.g * dt; q.z = Math.max(0, q.z + q.vz * dt); if (q.z === 0) { q.vx *= 0.8; q.vy *= 0.8; q.vz = Math.abs(q.vz) * 0.25; } }
      else q.z += (q.vz || 0) * dt;
      const k = q.age / q.life;
      if (q.kind === "smoke") glow(ctx, q.x, q.y - q.z, q.r0 + (q.r1 - q.r0) * easeOut(k), q.c, q.a * (1 - k) * Math.min(1, q.age * 4));
      else if (q.kind === "debris") {
        // Brokje: schaduw op de grond, steen erboven met gloeiende rand
        ctx.save();
        ctx.globalAlpha = 0.35 * (1 - k);
        ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r, q.r * 0.6, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1 - easeIn(k);
        ctx.translate(q.x, q.y - q.z); ctx.rotate(q.age * q.spin);
        ctx.fillStyle = "#2a1c16";
        ctx.fillRect(-q.r, -q.r * 0.7, q.r * 2, q.r * 1.4);
        ctx.strokeStyle = `rgba(255,${120 + 80 * (1 - k)},40,${0.9 * (1 - k)})`;
        ctx.lineWidth = Math.max(1, q.r * 0.35);
        ctx.strokeRect(-q.r, -q.r * 0.7, q.r * 2, q.r * 1.4);
        ctx.restore();
      }
      return true;
    });
    ctx.globalCompositeOperation = "lighter";
    for (const q of parts) if (q.kind === "ember") { const k = q.age / q.life; ember(ctx, q.x, q.y - q.z, q.r * (1.7 - 0.8 * k), q.c, 1 - k); }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
  }
  function smoke(x, y, u, { n = 1, r0 = 0.15, r1 = 0.6, life = 3, up = 0.35, spread = 0.1, a = 0.55, dark = false, z = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      parts.push({ kind: "smoke", x: x + rand(-spread, spread) * u, y: y + rand(-spread, spread) * u * 0.6, z, vx: rand(-0.06, 0.12) * u, vy: rand(-0.03, 0.03) * u, vz: up * u * rand(0.7, 1.3),
        r0: r0 * u, r1: r1 * u * rand(0.8, 1.2), life: life * rand(0.8, 1.2), age: 0, a, c: pick(dark ? DARK : SMOKE) });
    }
    run();
  }
  // Witte stoom (tsunami over de vulkaan)
  function steam(x, y, u, n = 1, up = 0.55) {
    for (let i = 0; i < n; i++) parts.push({ kind: "smoke", x: x + rand(-0.2, 0.2) * u, y: y + rand(-0.12, 0.12) * u, z: 0, vx: rand(-0.12, 0.18) * u, vy: 0, vz: up * u * rand(0.7, 1.4),
      r0: 0.1 * u, r1: rand(0.35, 0.6) * u, life: rand(1.3, 2.2), age: 0, a: 0.75, c: STEAM });
    run();
  }
  function embers(x, y, u, { n = 20, speed = 1.6, up = 2.2, g = 3.2, life = 1.3, r = 0.03, z = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = rand(0.3, 1) * speed * u;
      parts.push({ kind: "ember", x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rand(0.4, 1) * up * u, g: g * u, r: r * u * rand(0.6, 1.4), life: life * rand(0.6, 1.2), age: 0, c: pick(EMBER) });
    }
    run();
  }

  // ---------- Geluid (Web Audio, geen bestanden) ----------
  let audio = null;
  function ac() {
    if (!api.sound) return null;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      return audio;
    } catch { return null; }
  }
  // Ruis: één keer 4 seconden gemaakt, daarna telkens vanaf een andere plek (nieuwe ruis bij elke knal gaf een hapering)
  let hush = null;
  function noise(a, t, sec) {
    if (!hush) {
      hush = a.createBuffer(1, a.sampleRate * 4, a.sampleRate);
      const d = hush.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = a.createBufferSource();
    s.buffer = hush; s.loop = true;
    s.start(t, Math.random() * 4); s.stop(t + sec);
    return s;
  }
  // Gerommel dat aanzwelt (onder de grond)
  function rumble(sec) {
    const a = ac(); if (!a) return;
    const t = a.currentTime, src = noise(a, t, sec + 0.35), f = a.createBiquadFilter(), g = a.createGain();
    f.type = "lowpass"; f.frequency.value = 140;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + sec); g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.3);
    src.connect(f).connect(g).connect(a.destination);
  }
  // Knal: ruis door een zakkend laagdoorlaatfilter + een diepe zakkende toon
  function boom(size = 1) {
    const a = ac(); if (!a) return;
    const t = a.currentTime, len = 1 + 1.4 * size;
    const src = noise(a, t, len), f = a.createBiquadFilter(), g = a.createGain();
    f.type = "lowpass"; f.frequency.setValueAtTime(700 + 900 * size, t); f.frequency.exponentialRampToValueAtTime(60, t + len);
    g.gain.setValueAtTime(0.9 * size, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(a.destination);
    const o = a.createOscillator(), og = a.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + len * 0.8);
    og.gain.setValueAtTime(0.9 * size, t); og.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.8);
    o.connect(og).connect(a.destination); o.start(t); o.stop(t + len);
  }
  // Sissen: hoge ruis die langzaam wegsterft, met wat gepruttel
  function hissSound(sec) {
    const a = ac(); if (!a) return;
    const t = a.currentTime, src = noise(a, t, sec), f = a.createBiquadFilter(), g = a.createGain();
    f.type = "highpass"; f.frequency.setValueAtTime(2200, t); f.frequency.linearRampToValueAtTime(4800, t + sec);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.08);
    for (let k = 0.3; k < sec - 0.3; k += 0.16) g.gain.linearRampToValueAtTime(0.2 * (1 - k / sec) * rand(0.5, 1), t + k);
    g.gain.linearRampToValueAtTime(0.0001, t + sec);
    src.connect(f).connect(g).connect(a.destination);
  }
  // Fluitende rots in de lucht
  function whoosh(sec) {
    const a = ac(); if (!a) return;
    const t = a.currentTime, src = noise(a, t, sec), f = a.createBiquadFilter(), g = a.createGain();
    f.type = "bandpass"; f.Q.value = 3; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1400, t + sec * 0.5); f.frequency.linearRampToValueAtTime(350, t + sec);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + sec * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    src.connect(f).connect(g).connect(a.destination);
  }

  // ---------- Schudden ----------
  // De hele tafel: een klap die uitsterft, of (grow) gerommel dat steeds harder wordt
  function shakeTable(s, ms, grow = false) {
    const table = document.getElementById("table");
    if (!table) return;
    const a = Math.min(innerWidth, innerHeight) * 0.012 * s, kf = [], N = grow ? 26 : 14;
    for (let i = 0; i <= N; i++) {
      const f = i / N, k = grow ? f * f : (1 - f) ** 2;
      kf.push({ offset: f, transform: i === N ? "none" : `translate(${(i % 2 ? 1 : -1) * a * k}px, ${(Math.random() - 0.5) * 1.4 * a * k}px)` });
    }
    shakeAnim?.cancel();
    shakeAnim = table.animate(kf, { duration: ms, easing: "linear" });
  }

  // ---------- Uitbarsting ----------
  function screenOf(x, y) {
    const m = document.getElementById("board")?.getScreenCTM();
    const r = canvas.getBoundingClientRect();
    if (!m) return { x: W / 2, y: H / 2 };
    const p = new DOMPoint(x, y).matrixTransform(m);
    return { x: p.x - r.left, y: p.y - r.top };
  }

  // Lavastromen: kronkelende paden vanaf de krater naar de randen (één wijst naar de geraakte hoek)
  function lavaPaths(C, T, u) {
    const out = [];
    const toward = Math.atan2(T.y - C.y, T.x - C.x);
    const base = [toward, ...[1, 2, 3, 4].map((k) => toward + (k * TAU) / 5 + rand(-0.35, 0.35))];
    for (const a0 of base) {
      // Begint op de kraterrand, net buiten het fiche (r 0,3), zodat het getal leesbaar blijft
      let a = a0, x = C.x + Math.cos(a0) * 0.3 * u, y = C.y + Math.sin(a0) * 0.3 * u;
      const pts = [{ x, y }];
      const len = rand(0.3, 0.48) * u;
      for (let d = 0; d < len; d += 0.05 * u) {
        a += rand(-0.45, 0.45) * 0.6 + (a0 - a) * 0.25;
        x += Math.cos(a) * 0.05 * u; y += Math.sin(a) * 0.05 * u;
        pts.push({ x, y });
      }
      out.push({ pts, w: rand(0.07, 0.11) * u, speed: rand(0.8, 1.2) });
    }
    return out;
  }
  function drawLava(c, flows, age) {
    // Vloeien (0-2,4 s), heet blijven, dan afkoelen (rood -> donker) en verdwijnen
    const cool = win(age, 3200, 8500);
    c.lineCap = "round"; c.lineJoin = "round";
    for (const f of flows) {
      const n = Math.max(2, Math.floor(f.pts.length * easeOut(win(age * f.speed, 0, 2400))));
      c.beginPath();
      f.pts.slice(0, n).forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      const fade = 1 - win(age, 6500, 9000);
      c.globalAlpha = 0.55 * fade;
      c.strokeStyle = `rgb(${Math.round(60 + 140 * (1 - cool))},${Math.round(18 + 22 * (1 - cool))},10)`;
      c.lineWidth = f.w * 1.9; c.stroke();
      c.globalAlpha = 0.95 * fade;
      c.strokeStyle = `rgb(${Math.round(70 + 185 * (1 - cool))},${Math.round(25 + 95 * (1 - cool))},${Math.round(10 + 20 * (1 - cool))})`;
      c.lineWidth = f.w; c.stroke();
      if (cool < 0.95) {
        c.globalAlpha = (1 - cool) * fade * (0.75 + 0.25 * Math.sin(age / 140 + f.w));
        c.strokeStyle = "#ffe08a";
        c.lineWidth = f.w * 0.35; c.stroke();
      }
    }
  }

  // Vuurbal bij de inslag
  function fireball(c, P, u, p, age) {
    const grow = easeOut(win(age, 0, 650));
    const rise = easeOut(win(age, 200, 1800)) * u * 0.45;
    const fade = 1 - win(age, 700, 1800);
    if (fade <= 0) return;
    const R = u * (0.25 + 0.75 * grow);
    const blobs = 9;
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * TAU + age / 900, d = R * 0.42 * (0.6 + 0.4 * Math.sin(i * 2.3 + age / 200));
      glow(c, P.x + Math.cos(a) * d, P.y - rise * 0.7 + Math.sin(a) * d * 0.7, R * 0.62, HEAT.vuur, 0.55 * fade);
    }
    // Witgele kern die krimpt
    glow(c, P.x, P.y - rise * 0.5, R * 0.55 * (1 - win(age, 300, 1300)), HEAT.kern, fade);
  }

  // Rots in de lucht: van de krater (C) in een boog naar de hoek (T); hoogte = omhoog op het scherm + groter
  function rockShape(r) {
    const pts = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; pts.push([Math.cos(a) * r * rand(0.75, 1.1), Math.sin(a) * r * rand(0.75, 1.1)]); }
    return pts;
  }

  let busy = false;
  // opts: { tile, vertex: {x, y}, shield (metropool: beschermd), onImpact }. Promise klaar als het ergste voorbij is.
  function erupt({ tile, vertex, shield = false, onImpact = null }) {
    return new Promise((resolve) => {
      if (!init() || !tile || !vertex) { onImpact?.(); resolve(); return; }
      busy = true; pace = 1;
      wake();
      const at = (ms, fn) => timers.push(setTimeout(fn, ms));
      const m = document.getElementById("board").getScreenCTM();
      const u = (m ? Math.hypot(m.a, m.b) : 60) * (tile.size || 1);
      const C = screenOf(tile.center.x, tile.center.y), T = screenOf(vertex.x, vertex.y);
      const ERUPT = 1250, FLIGHT = 1650, HIT = ERUPT + 250 + FLIGHT;

      // Het steentje van de gegooide hoek klopt tot de rots er is (op het canvas, zie .vc-stone.hit in style.css)
      const S = { x: C.x + (T.x - C.x) * STONE_AT, y: C.y + (T.y - C.y) * STONE_AT };
      add(HIT, (c, p, age) => {
        const k = (age % 800) / 800;
        c.globalCompositeOperation = "lighter";
        glow(c, S.x, S.y, u * 0.26, HEAT.rots, 0.3 - 0.25 * Math.cos(k * TAU));
        c.globalAlpha = 0.9 * (1 - k); c.strokeStyle = "#ff8a3a"; c.lineWidth = u * (0.035 - 0.028 * k);
        c.beginPath(); c.arc(S.x, S.y, u * (0.13 + 0.13 * easeOut(k)), 0, TAU); c.stroke();
      });

      // 1. Gerommel: de tafel trilt, de tegel licht op, de krater gloeit, eerste rook
      shakeTable(0.2, ERUPT, true);
      document.querySelector(`#board .tile[data-tile="${tile.id}"] image`)?.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.35) saturate(1.3)", offset: 0.92 }, { filter: "brightness(1)" }], ERUPT);
      rumble(ERUPT / 1000);
      add(ERUPT + 600, (c, p, age) => {
        const k = win(age, 0, ERUPT), out = 1 - win(age, ERUPT, ERUPT + 600);
        c.globalCompositeOperation = "lighter";
        glow(c, C.x, C.y, u * (0.25 + 0.35 * k), HEAT.krater, 0.85 * k * out);
      });
      for (let t = 0; t < ERUPT; t += 180) at(t, () => smoke(C.x, C.y, u, { n: 1, r0: 0.08, r1: 0.35, life: 2.4, up: 0.45, a: 0.4 }));

      // 2. Uitbarsting: flits, schokgolf, vonkenregen, zwarte rookzuil, lava stroomt
      at(ERUPT, () => {
        boom(0.55);
        shakeTable(0.45, 500);
        add(380, (c, p) => {
          c.globalCompositeOperation = "lighter";
          glow(c, C.x, C.y, u * 2.2, HEAT.flits, 0.8 * (1 - p));
        });
        add(800, (c, p) => {
          c.globalAlpha = 1 - p; c.strokeStyle = "#ffcf7a"; c.lineWidth = Math.max(1.5, u * 0.06 * (1 - p));
          c.beginPath(); c.arc(C.x, C.y, u * (0.2 + 1.4 * easeOut(p)), 0, TAU); c.stroke();
        });
        embers(C.x, C.y, u, { n: 46, speed: 1.1, up: 3.2, g: 3.6, life: 1.6, r: 0.035 });
        smoke(C.x, C.y, u, { n: 7, r0: 0.18, r1: 0.75, life: 4.2, up: 0.75, spread: 0.12, a: 0.7, dark: true });
        for (let t = 200; t < 2600; t += 260) at(t, () => smoke(C.x, C.y, u, { n: 1, r0: 0.15, r1: 0.6, life: 3.4, up: 0.6, a: 0.5, dark: true }));
        const flows = lavaPaths(C, T, u);
        const lava = { t0: performance.now(), dur: 9000, layer: "under", draw: (c, p, age) => drawLava(c, flows, age) };
        items.push(lava);
        // Krater blijft na de uitbarsting even nagloeien en sputteren
        add(5200, (c, p, age) => {
          c.globalCompositeOperation = "lighter";
          glow(c, C.x, C.y, u * 0.32, HEAT.nagloei, (1 - p) * (0.7 + 0.3 * Math.sin(age / 90)));
        });
        for (let t = 300; t < 3000; t += 420) at(t, () => embers(C.x, C.y, u, { n: 6, speed: 0.5, up: 2.2, life: 1, r: 0.03 }));
      });

      // 3. De rots vliegt in een boog naar de hoek
      at(ERUPT + 250, () => {
        whoosh(FLIGHT / 1000);
        const shape = rockShape(u * 0.13), spin = rand(4, 7) * (Math.random() < 0.5 ? -1 : 1);
        const apex = u * rand(2.1, 2.6);
        let lastTrail = 0;
        add(FLIGHT, (c, p, age, now) => {
          const e = p; // gelijkmatig over de grond, hoogte als parabool
          const gx = C.x + (T.x - C.x) * e, gy = C.y + (T.y - C.y) * e;
          const h = 4 * apex * e * (1 - e);
          const s = 1 + 0.9 * (h / apex);
          // Schaduw op de grond: scherper naarmate de rots lager komt
          c.globalAlpha = 0.18 + 0.4 * (1 - h / apex);
          c.fillStyle = "#000";
          c.beginPath(); c.ellipse(gx, gy, u * 0.13 * (1.4 - 0.5 * (1 - h / apex)), u * 0.08 * (1.4 - 0.5 * (1 - h / apex)), 0, 0, TAU); c.fill();
          // Rookspoor en vonken achter de rots
          if (now - lastTrail > 45) {
            lastTrail = now;
            parts.push({ kind: "smoke", x: gx, y: gy, z: h, vx: 0, vy: 0, vz: u * 0.1, r0: u * 0.08 * s, r1: u * 0.28 * s, life: 1.4, age: 0, a: 0.45, c: TRAIL });
            embers(gx, gy, u, { n: 3, speed: 0.35, up: 0.5, g: 2.4, life: 0.6, r: 0.03, z: h });
          }
          // Gloed om de rots
          c.globalAlpha = 1;
          c.globalCompositeOperation = "lighter";
          glow(c, gx, gy - h, u * 0.35 * s, HEAT.rots, 0.7);
          c.globalCompositeOperation = "source-over";
          // De rots zelf: donker met gloeiende barsten
          c.translate(gx, gy - h); c.rotate((age / 1000) * spin); c.scale(s, s);
          c.beginPath(); shape.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
          c.fillStyle = "#2b1d17"; c.fill();
          c.strokeStyle = "rgba(255,120,40,0.95)"; c.lineWidth = u * 0.022; c.stroke();
          c.strokeStyle = "rgba(255,210,110,0.9)"; c.lineWidth = u * 0.012;
          c.beginPath(); c.moveTo(shape[0][0] * 0.6, shape[0][1] * 0.6); c.lineTo(shape[4][0] * 0.3, shape[4][1] * 0.3); c.lineTo(shape[6][0] * 0.7, shape[6][1] * 0.7); c.stroke();
        });
      });

      // 4. Inslag: grote dreun, vuurbal, schokgolven, puin, paddenstoelwolk, schroeiplek
      at(HIT, () => {
        boom(1.25);
        shakeTable(1.25, 900);
        onImpact?.();
        add(420, (c, p) => { c.fillStyle = `rgba(255,236,200,${0.55 * (1 - p) ** 2})`; c.fillRect(0, 0, W, H); });
        items.push({ t0: performance.now(), dur: 6500, layer: "under", draw: (c, p, age) => {
          glow(c, T.x, T.y, u * 0.5, HEAT.schroei, 0.6 * win(age, 0, 200) * (1 - win(age, 3500, 6500)));
          // nagloeiende kraterrand
          const e = 1 - win(age, 400, 3000);
          if (e > 0) { c.globalCompositeOperation = "lighter"; c.globalAlpha = e * 0.8; c.strokeStyle = "#ff7a2a"; c.lineWidth = u * 0.03; c.beginPath(); c.arc(T.x, T.y, u * 0.2, 0, TAU); c.stroke(); }
        } });
        add(1900, (c, p, age) => fireball(c, T, u, p, age));
        for (let i = 0; i < 3; i++) add(900, (c, p) => {
          c.globalAlpha = (1 - p) * 0.85; c.strokeStyle = i ? "#ffd9a0" : "#ffffff";
          c.lineWidth = Math.max(1.5, u * 0.09 * (1 - p));
          c.beginPath(); c.arc(T.x, T.y, u * (0.3 + 2.6 * easeOut(p)), 0, TAU); c.stroke();
        }, i * 150);
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * TAU, s = rand(0.6, 1.8) * u;
          parts.push({ kind: "debris", x: T.x, y: T.y, z: u * 0.1, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.65, vz: rand(1.2, 2.6) * u, g: 6 * u, r: rand(0.025, 0.055) * u, spin: rand(-12, 12), life: rand(1.6, 2.4), age: 0 });
        }
        embers(T.x, T.y, u, { n: 60, speed: 2, up: 3, g: 4, life: 1.5, r: 0.04 });
        smoke(T.x, T.y, u, { n: 10, r0: 0.25, r1: 0.95, life: 4.5, up: 0.55, spread: 0.25, a: 0.65, dark: true });
        at(500, () => smoke(T.x, T.y, u, { n: 6, r0: 0.3, r1: 1.1, life: 4.5, up: 0.85, spread: 0.12, a: 0.5, dark: true, z: u * 0.4 }));
        // Metropool: gouden koepel vangt de klap op
        if (shield) add(1800, (c, p, age) => {
          const k = easeOut(win(age, 0, 300)) * (1 - win(age, 1100, 1800));
          const R = u * 0.55;
          c.globalCompositeOperation = "lighter";
          glow(c, T.x, T.y, R, HEAT.koepel, 0.45 * k);
          c.globalAlpha = k; c.strokeStyle = "#ffe08a"; c.lineWidth = u * 0.03;
          c.beginPath(); c.arc(T.x, T.y, R * 0.9, 0, TAU); c.stroke();
        });
      });

      at(HIT + 2600, () => { busy = false; pace = 2.5; resolve(); });
    });
  }

  // Onder water (tsunami): geen uitbarsting maar een sissende stoomwolk. Houdt het spel niet op
  function hiss(tile, size = 1) {
    if (!init() || !tile) return;
    const m = document.getElementById("board").getScreenCTM(), u = (m ? Math.hypot(m.a, m.b) : 60) * size, MS = 2400;
    pace = 1;
    wake();
    const C = screenOf(tile.center.x, tile.center.y);
    add(900, (c, p) => { c.globalCompositeOperation = "lighter"; glow(c, C.x, C.y, u * 0.5, HEAT.krater, 0.7 * Math.sin(p * Math.PI)); }); // gloeit nog even op en dooft
    hissSound(MS / 1000 + 0.4);
    for (let t = 0; t < MS; t += 90) timers.push(setTimeout(() => steam(C.x, C.y, u, t < 700 ? 3 : 1, 0.75 - 0.35 * t / MS), t));
  }

  function stop() {
    timers.forEach(clearTimeout); timers = [];
    items = []; parts = [];
    shakeAnim?.cancel();
    busy = false;
    mark(null);
    if (canvas) sleep();
  }

  // Testen in de console: uitbarsting op de eerste vulkaan (geen regels, niets wordt vernietigd)
  function test(n = 1 + Math.floor(Math.random() * 6)) {
    // eslint-disable-next-line no-undef
    const m = typeof model !== "undefined" ? model : null; // const model uit main.js (gedeelde globale scope)
    if (!m || !m.tiles) return "geen bord";
    const t = m.tiles.find(isVolcano);
    if (!t) return "geen vulkaan op dit bord";
    const v = m.vertices.find((x) => x.id === vertexOf(t, n));
    mark(t.id, n);
    erupt({ tile: { ...t, size: m.size }, vertex: v }).then(() => mark(null));
    return `hoek ${n}`;
  }

  const api = { setup, render, mark, vertexOf, touches, erupt, hiss, stop, test, debug, fx: { boom, rumble, whoosh, shakeTable, glow, ember }, // fx: ook voor de supervulkaan
    sound: true, get busy() { return busy; } };
  return api;
})();
