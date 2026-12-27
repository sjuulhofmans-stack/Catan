// Leven in de open zee, links en rechts van het eiland (2D-canvas #sealife boven de bootjes, onder het bord; eigen code).
//  - walvis die bovenkomt, twee keer spuit en weer onderduikt
//  - walvis die bovenkomt, zijn staart optilt, een flinke plons maakt en wegzakt
//  - school vissen onder water, groepje springende dolfijnen, zwerm zeemeeuwen
// Bewust rustig: hoogstens twee dingen tegelijk, nooit twee aan dezelfde kant, nooit walvis en dolfijnen samen.
// Alles blijft ver van de tegels, uit de buurt van spelershoeken, zeerover en schatten, en wijkt voor bootjes.
// Bordcoördinaten (1 = tegelstraal). Is er niets te zien, dan staat het canvas op 0×0 en loopt er geen frame.
const SeaLife = (() => {
  const TAU = Math.PI * 2;
  const WHALE = 1.55, DOLPHIN = 0.46;      // lengte
  // seconden: eerste keer, en daarna steeds na afloop
  const PLAN = {
    vissen:    { first: [7, 14],  every: [25, 50] },
    meeuwen:   { first: [16, 30], every: [45, 85] },
    walvis:    { first: [25, 45], every: [45, 85] },
    dolfijnen: { first: [55, 90], every: [60, 110] },
  };
  const BIG = ["walvis", "dolfijnen"];

  let canvas, ctx, svg, model, tmp, tctx, puffImg;
  let running = false, awake = false, raf = 0, timer = 0, last = 0;
  let groups = [], rings = [], drops = [], puffs = [];
  let due = {}, whaleBag = [], lastSide = 1;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  function init(el, boardSvg, boardModel) {
    canvas = el;
    ctx = canvas.getContext("2d");
    svg = boardSvg;
    model = boardModel;
    canvas.width = canvas.height = 0;
    window.addEventListener("resize", resize);
  }

  function resize() {
    if (!awake) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  }

  function start() {
    if (!canvas) return;
    if (running) stop();
    if (!tmp) makeBuffers();
    running = true;
    due = {};
    for (const k of Object.keys(PLAN)) due[k] = performance.now() + rand(...PLAN[k].first) * 1000;
    timer = setInterval(schedule, 1000);
  }

  function stop() {
    running = false;
    clearInterval(timer);
    groups = []; rings = []; drops = []; puffs = [];
    sleep();
  }

  function wake() {
    if (awake) return;
    awake = true;
    resize();
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function sleep() {
    awake = false;
    cancelAnimationFrame(raf);
    if (canvas) canvas.width = canvas.height = 0; // geheugen vrij
  }

  function makeBuffers() {
    tmp = document.createElement("canvas"); // de walvis wordt hierin half ondergedompeld
    tmp.width = 480; tmp.height = 300;
    tctx = tmp.getContext("2d");
    puffImg = document.createElement("canvas");
    puffImg.width = puffImg.height = 64;
    const g = puffImg.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(240,250,255,0.9)");
    gr.addColorStop(0.5, "rgba(232,246,252,0.4)");
    gr.addColorStop(1, "rgba(232,246,252,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }

  // ---------- Planning ----------
  function schedule() {
    if (!running || document.hidden) return;
    const now = performance.now();
    if (groups.length >= 2) return;
    // wie het langst wacht, gaat eerst
    const kinds = Object.keys(due).filter((k) => due[k] <= now).sort((a, b) => due[a] - due[b]);
    for (const k of kinds) {
      if (groups.some((g) => g.kind === k || (BIG.includes(k) && BIG.includes(g.kind)))) continue;
      if (spawn(k)) return;
      due[k] = now + 6000; // geen plek (bootje, klein scherm): straks nog eens
    }
  }

  function spawn(kind, variant) {
    const free = [-1, 1].filter((s) => !groups.some((g) => g.side === s));
    if (!free.length) return false;
    // meestal om en om links en rechts
    free.sort((a, b) => (a === lastSide) - (b === lastSide));
    if (Math.random() < 0.25) free.reverse();
    for (const side of free) {
      const g = MAKE[kind](side, variant);
      if (!g) continue;
      groups.push(Object.assign(g, { kind, side, t: 0 }));
      lastSide = side;
      due[kind] = Infinity; // pas na afloop opnieuw plannen
      wake();
      return true;
    }
    return false;
  }

  // ---------- Plek zoeken ----------
  function box() {
    const m = svg.getScreenCTM();
    if (!m || !m.a) return null;
    const bx = (x) => (x - m.e) / m.a, by = (y) => (y - m.f) / m.d;
    return { x0: bx(0), x1: bx(innerWidth), y0: by(0), y1: by(innerHeight), bx, by };
  }

  // Strook open zee aan één kant: inner = kant van het eiland, outer = schermrand
  function zone(side, gap, pad, avoid = "") {
    const b = box();
    if (!b || !model.tiles?.length) return null;
    const S = model.size || 1;
    const far = Math.max(...model.tiles.map((t) => t.center.x * side + S));
    let edge = side > 0 ? b.x1 : -b.x0;
    const solid = [];
    for (const el of document.querySelectorAll("#table .player-panel, #bb-overview" + avoid)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) solid.push({ x0: b.bx(r.left), x1: b.bx(r.right), y0: b.by(r.top), y1: b.by(r.bottom) });
    }
    const ov = document.getElementById("bb-overview")?.getBoundingClientRect();
    if (side < 0 && ov?.width) edge = Math.min(edge, -b.bx(ov.right));
    const inner = far + gap, outer = edge - pad;
    return outer > inner ? { b, inner, outer, edge, solid, side } : null;
  }

  // Dingen die stilliggen in zee: zeerover en schatten
  function obstacles() {
    const out = [];
    const hex = typeof Pirate !== "undefined" && Pirate.hex && model.seaHexes?.find((h) => `${h.q},${h.r}` === Pirate.hex);
    if (hex) out.push({ x: hex.center.x, y: hex.center.y, r: 0.9 });
    if (typeof Treasures !== "undefined") for (const t of Treasures.list || []) out.push({ x: t.x, y: t.y, r: 0.3 });
    return out;
  }

  function clear(z, p, m, obs) {
    if (p.y < z.b.y0 + m || p.y > z.b.y1 - m) return false;
    if (z.solid.some((s) => p.x > s.x0 - m && p.x < s.x1 + m && p.y > s.y0 - m && p.y < s.y1 + m)) return false;
    return !obs.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < o.r + m);
  }

  // Recht stuk van lengte len, ongeveer evenwijdig aan de zijkant, waar niets ligt en geen boot langskomt
  function findTrack(side, { gap, pad, len, m, secs, tilt = 0.35, avoid }) {
    const z = zone(side, gap, pad, avoid);
    if (!z) return null;
    const obs = obstacles();
    for (let i = 0; i < 60; i++) {
      const h = (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2 + rand(-tilt, tilt);
      const c = { x: side * rand(z.inner, z.outer), y: rand(z.b.y0, z.b.y1) };
      const pts = [-0.5, -0.25, 0, 0.25, 0.5].map((f) => ({ x: c.x + Math.cos(h) * len * f, y: c.y + Math.sin(h) * len * f }));
      if (pts.some((p) => p.x * side < z.inner || p.x * side > z.outer || !clear(z, p, m, obs))) continue;
      if (secs && pts.some((p) => boatComing(p, m + 0.4, secs))) continue;
      return { x: pts[0].x, y: pts[0].y, h, len };
    }
    return null;
  }

  const boatList = () => (typeof Boats !== "undefined" ? Boats.list : []);
  const boatNear = (x, y, r) => boatList().some((b) => Math.hypot(b.x - x, b.y - y) < r + b.len / 2);

  // Komt er binnen secs seconden een boot langs p?
  function boatComing(p, r, secs) {
    if (boatNear(p.x, p.y, r)) return true;
    return boatList().some((b) => {
      const leg = b.legs[0];
      if (!leg?.path) return false;
      const s0 = leg.s || 0, s1 = s0 + leg.speed * secs;
      return leg.path.pts.some((q) => q.s >= s0 && q.s <= s1 && Math.hypot(q.x - p.x, q.y - p.y) < r + b.len / 2);
    });
  }

  // Bootjes komen niet op waar net een walvis of dolfijnen zwemmen (js/boats.js)
  const near = (p, r) => groups.some((g) => BIG.includes(g.kind) && Math.hypot(g.x - p.x, g.y - p.y) < r);

  // ---------- Water: kringen, druppels, nevel ----------
  const ring = (x, y, r1, life, a = 0.5, delay = 0) => rings.push({ x, y, r1, life, a, age: -delay });
  const puff = (x, y, vx, vy, s0, s1, life, a) => puffs.push({ x, y, vx, vy, s0, s1, life, a, age: 0 });

  function splash(x, y, n, power, size) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = power * Math.sqrt(Math.random());
      drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 0, vz: rand(0.5, 1) * (0.5 + power), s: size * rand(0.5, 1.2) });
    }
  }

  function updateWater(dt) {
    rings = rings.filter((r) => (r.age += dt) < r.life);
    puffs = puffs.filter((p) => { p.x += p.vx * dt; p.y += p.vy * dt; const k = 1 - 1.4 * dt; p.vx *= k; p.vy *= k; return (p.age += dt) < p.life; });
    drops = drops.filter((d) => { d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.vz -= 2.2 * dt; return d.z > 0; });
  }

  function drawRings() {
    for (const r of rings) {
      if (r.age <= 0) continue;
      const u = r.age / r.life;
      ctx.strokeStyle = `rgba(232,246,252,${(r.a * (1 - u) * (1 - u)).toFixed(3)})`;
      ctx.lineWidth = 0.035 * (1 - u) + 0.008;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r1 * (1 - (1 - u) * (1 - u)) + 0.02, 0, TAU);
      ctx.stroke();
    }
  }

  function drawPuffs() {
    for (const p of puffs) {
      const u = p.age / p.life, s = p.s0 + (p.s1 - p.s0) * Math.sqrt(u);
      ctx.globalAlpha = p.a * smooth(0, 0.12, u) * (1 - u);
      ctx.drawImage(puffImg, p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // Druppels: hoger = groter, met een schaduwstipje op het water
  function drawDrops() {
    ctx.fillStyle = "rgba(4,24,40,0.2)";
    for (const d of drops) dot(d.x + d.z * 0.25, d.y + d.z * 0.3, d.s);
    ctx.fillStyle = "rgba(240,250,255,0.9)";
    for (const d of drops) dot(d.x, d.y, d.s * (1 + d.z * 1.3));
  }
  const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };

  // ---------- Walvis ----------
  // Getekend met lengte 1, neus naar +x
  function whaleBody(g) {
    g.beginPath();
    g.moveTo(0.5, 0);
    g.bezierCurveTo(0.49, 0.075, 0.36, 0.115, 0.2, 0.115);
    g.bezierCurveTo(0.0, 0.115, -0.18, 0.055, -0.42, 0.016);
    g.lineTo(-0.42, -0.016);
    g.bezierCurveTo(-0.18, -0.055, 0.0, -0.115, 0.2, -0.115);
    g.bezierCurveTo(0.36, -0.115, 0.49, -0.075, 0.5, 0);
    g.closePath();
  }
  function whaleFin(g, s, sweep) {
    g.beginPath();
    g.moveTo(0.21, s * 0.09);
    g.quadraticCurveTo(0.17, s * (0.2 + sweep), 0.02 - sweep, s * (0.27 + sweep));
    g.quadraticCurveTo(0.03, s * 0.17, 0.1, s * 0.09);
    g.closePath();
  }
  // Staartvin met de aanhechting op (0,0), wijst naar -x
  function fluke(g) {
    g.beginPath();
    g.moveTo(0.05, 0.016);
    g.bezierCurveTo(-0.01, 0.03, -0.05, 0.12, -0.13, 0.17);
    g.bezierCurveTo(-0.125, 0.1, -0.12, 0.045, -0.085, 0);
    g.bezierCurveTo(-0.12, -0.045, -0.125, -0.1, -0.13, -0.17);
    g.bezierCurveTo(-0.05, -0.12, -0.01, -0.03, 0.05, -0.016);
    g.closePath();
  }

  // Onder water: blauwgrijs silhouet (de open zee is bijna zwart, donkerder zou je niet zien) met een zachte rand (een paar brede, vage lijnen)
  function whaleDeep(w, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.fillStyle = "rgb(74,120,146)";
    ctx.strokeStyle = "rgb(74,120,146)";
    ctx.lineJoin = "round";
    const sweep = Math.sin(w.t * 1.1) * 0.02, beat = 0.85 + 0.15 * Math.sin(w.t * 2);
    const part = (path) => {
      for (const [lw, a] of [[0.07, 0.1], [0.035, 0.18]]) { ctx.globalAlpha = alpha * a; ctx.lineWidth = lw; path(); ctx.stroke(); }
      ctx.globalAlpha = alpha * 0.75;
      path(); ctx.fill();
    };
    part(() => whaleFin(ctx, 1, sweep));
    part(() => whaleFin(ctx, -1, sweep));
    part(() => whaleBody(ctx));
    if (!w.tailUp) { ctx.translate(-0.42, 0); ctx.scale(beat, 1); part(() => fluke(ctx)); }
    ctx.restore();
  }

  // Boven water: head/rear = hoe ver kop en staart boven zijn (0-1); ertussen loopt het geleidelijk over
  function whaleTop(w, head, rear) {
    if (head <= 0.01 && rear <= 0.01) return;
    const K = 440, g = tctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, tmp.width, tmp.height);
    g.setTransform(K, 0, 0, K, tmp.width / 2 + 10, tmp.height / 2);
    // schuimrand langs de rug
    g.setLineDash([0.05, 0.018, 0.09, 0.03]);
    g.lineDashOffset = w.t * 0.05;
    g.strokeStyle = "rgba(236,248,252,0.6)";
    g.lineWidth = 0.034;
    whaleBody(g); g.stroke();
    g.setLineDash([]);
    const skin = g.createLinearGradient(0, -0.115, 0, 0.115);
    skin.addColorStop(0, "#1c3345"); skin.addColorStop(0.32, "#3f5f74");
    skin.addColorStop(0.5, "#5c7f94"); skin.addColorStop(0.68, "#3f5f74"); skin.addColorStop(1, "#182c3c");
    g.fillStyle = skin;
    whaleBody(g); g.fill();
    if (!w.tailUp) {
      g.save(); g.translate(-0.42, 0); g.scale(0.85 + 0.15 * Math.sin(w.t * 2), 1);
      g.fillStyle = "#2c495c"; fluke(g); g.fill(); g.restore();
    }
    // rugkam, rugvin, spuitgat, kaaklijn en wat zeepokken
    g.strokeStyle = "rgba(180,208,220,0.4)"; g.lineWidth = 0.01; g.lineCap = "round";
    g.beginPath(); g.moveTo(0.22, 0); g.lineTo(-0.36, 0); g.stroke();
    g.strokeStyle = "rgba(14,30,42,0.45)"; g.lineWidth = 0.006;
    for (const s of [1, -1]) { g.beginPath(); g.moveTo(0.485, s * 0.02); g.quadraticCurveTo(0.4, s * 0.075, 0.26, s * 0.085); g.stroke(); }
    g.fillStyle = "#16293a";
    g.beginPath(); g.moveTo(-0.08, 0); g.quadraticCurveTo(-0.13, 0.017, -0.19, 0); g.quadraticCurveTo(-0.13, -0.017, -0.08, 0); g.fill();
    for (const s of [1, -1]) { g.beginPath(); g.ellipse(0.272, s * 0.011, 0.018, 0.005, s * 0.25, 0, TAU); g.fill(); }
    g.fillStyle = "rgba(214,228,232,0.6)";
    for (const [x, y, r] of [[0.44, 0.02, 0.006], [0.42, -0.03, 0.005], [0.38, 0.045, 0.004], [0.36, -0.05, 0.006], [0.455, -0.012, 0.004]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    // onderdompelen
    const mask = g.createLinearGradient(-0.5, 0, 0.5, 0);
    mask.addColorStop(0, `rgba(0,0,0,${rear.toFixed(3)})`);
    mask.addColorStop(0.35, `rgba(0,0,0,${(rear * 0.65 + head * 0.35).toFixed(3)})`);
    mask.addColorStop(0.7, `rgba(0,0,0,${head.toFixed(3)})`);
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = mask;
    g.fillRect(-0.6, -0.4, 1.2, 0.8);
    ctx.drawImage(tmp, -(tmp.width / 2 + 10) / K, -tmp.height / 2 / K, tmp.width / K, tmp.height / K);
  }

  // Punt op de walvis (lengte 1) in bordcoördinaten
  const onWhale = (w, lx, ly = 0) => {
    const c = Math.cos(w.h), s = Math.sin(w.h);
    return { x: w.x + (lx * c - ly * s) * WHALE, y: w.y + (lx * s + ly * c) * WHALE };
  };

  function makeWhale(side, variant) {
    const want = { gap: 1.1, pad: 0.45, len: 1.7, m: 0.55, secs: 14 };
    // liefst ook niet onder de kaarten in de hand of de dobbelknop op het bord
    const tr = findTrack(side, { ...want, m: 0.45, avoid: ", .card-hand, .dev-pile, #test-controls" }) || findTrack(side, want);
    if (!tr) return null;
    if (!whaleBag.length) whaleBag = ["spuit", "staart"].sort(() => Math.random() - 0.5);
    const type = variant || whaleBag.pop();
    return { ...tr, type, done: {}, spout: 0, tailUp: false, update: type === "spuit" ? spoutWhale : tailWhale, draw: drawWhale, deep: 0, head: 0, rear: 0, lift: 0 };
  }

  const once = (w, key, at) => w.t >= at && !w.done[key] && (w.done[key] = true);

  function swim(w, dt, v) {
    w.h += Math.sin(w.t * 0.5) * 0.02 * dt;
    w.x += Math.cos(w.h) * v * dt;
    w.y += Math.sin(w.h) * v * dt;
  }

  // Bovenkomen (0-6 s), spuiten op 6,2 en 9,4 s, kop eerst onder vanaf 11,6 s, weg op 17 s
  function spoutWhale(w, dt) {
    if (w.t > 3 && w.t < 11.6 && boatNear(w.x, w.y, 1.0)) w.t = 11.6; // bootje in aantocht: eerder duiken
    const t = w.t;
    swim(w, dt, 0.12);
    w.deep = 0.75 * smooth(0, 4, t) * (1 - smooth(13, 17, t));
    w.head = smooth(4, 6, t) * (1 - smooth(11.6, 13.2, t));
    w.rear = 0.8 * smooth(4.8, 7, t) * (1 - smooth(12.6, 14.6, t));
    if (once(w, "up", 4.6)) { const p = onWhale(w, 0.2); ring(p.x, p.y, 0.8, 3.5, 0.45); ring(p.x, p.y, 0.6, 3, 0.35, 0.6); }
    if (t < 11 && (once(w, "s1", 6.2) || once(w, "s2", 9.4))) w.spout = 1.1;
    if (w.spout > 0) {
      w.spout -= dt;
      // waaier: druppels en nevel schuin naar achteren, zoals de wind hem meeneemt
      const p = onWhale(w, 0.27), pow = clamp(w.spout / 0.7);
      for (let i = 0; i < 2; i++) {
        const a = w.h + Math.PI + rand(-0.75, 0.75), v = rand(0.15, 0.85) * pow;
        drops.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 0.02, vz: rand(0.9, 1.7) * pow + 0.1, s: rand(0.008, 0.017) });
      }
      if (Math.random() < dt * 28) {
        const a = w.h + Math.PI + rand(-0.8, 0.8), v = rand(0.2, 0.9) * pow;
        puff(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, 0.1, rand(0.4, 0.75), rand(1.6, 2.8), 0.6);
      }
    }
    if (once(w, "dive", 12.2)) { const p = onWhale(w, 0.3); ring(p.x, p.y, 0.7, 3, 0.5); ring(p.x, p.y, 0.5, 2.6, 0.4, 0.5); foam(p, 8, 0.3); }
    if (once(w, "gone", 14)) { const p = onWhale(w, -0.4); ring(p.x, p.y, 0.55, 3, 0.4); }
    return t < 17;
  }

  // Rug boven (4-6 s), kop duikt, staart komt omhoog (7-8,6 s), hangt even, klap op 9,2 s, wegzakken tot 14,5 s
  const SLAP = 9.2;
  function tailWhale(w, dt) {
    if (w.t > 3 && w.t < 7 && boatNear(w.x, w.y, 1.0)) { w.t = SLAP + 0.6; w.done.slap = w.done.drip = true; }
    const t = w.t;
    swim(w, dt, t < 7 ? 0.12 : 0.03);
    w.tailUp = t > 6.9 && t < SLAP + 0.05;
    w.deep = 0.75 * smooth(0, 4, t) * (1 - 0.45 * smooth(6.5, 8, t)) * (1 - smooth(11, 14.5, t));
    w.head = 0.9 * smooth(4, 5.6, t) * (1 - smooth(6, 7.4, t));
    w.rear = 0.85 * smooth(4.8, 6.2, t) * (1 - smooth(SLAP + 0.1, SLAP + 1.4, t));
    w.lift = smooth(6.9, 8.5, t) * (1 - Math.pow(clamp((t - (SLAP - 0.32)) / 0.32), 2));
    if (once(w, "up", 4.6)) { const p = onWhale(w, 0.2); ring(p.x, p.y, 0.8, 3.5, 0.45); }
    if (once(w, "dive", 6.6)) { const p = onWhale(w, 0.25); ring(p.x, p.y, 0.6, 3, 0.45); foam(p, 6, 0.25); }
    if (w.tailUp && w.lift > 0.3 && t < SLAP - 0.4 && Math.random() < dt * 22) { // water druipt van de staart
      const p = onWhale(w, -0.42 - 0.13 * w.lift * 1.5, rand(-0.22, 0.22));
      drops.push({ x: p.x, y: p.y, vx: 0, vy: 0, z: 0.25 * w.lift, vz: 0, s: rand(0.007, 0.013) });
    }
    if (once(w, "slap", SLAP)) {
      const p = onWhale(w, -0.52);
      splash(p.x, p.y, 110, 0.95, 0.021);
      splash(p.x, p.y, 40, 0.4, 0.028);
      foam(p, 26, 0.75);
      ring(p.x, p.y, 1.25, 3.2, 0.8); ring(p.x, p.y, 1.0, 3.2, 0.6, 0.25); ring(p.x, p.y, 0.8, 3.4, 0.5, 0.6);
    }
    return t < 14.5;
  }

  function foam(p, n, v0) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = v0 * Math.sqrt(Math.random());
      puff(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, 0.12, rand(0.3, 0.55), rand(1.8, 3.6), 0.65);
    }
  }

  function drawWhale(w) {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.h);
    const sc = WHALE * (0.86 + 0.14 * smooth(0, 5, w.t));
    ctx.scale(sc, sc);
    whaleDeep(w, w.deep);
    whaleTop(w, w.head, w.rear);
    if (w.tailUp) {
      const k = 1 + 0.65 * w.lift;
      // schaduw op het water, verder weg naarmate de staart hoger is
      const c = Math.cos(-w.h), s = Math.sin(-w.h), o = 0.1 * w.lift;
      ctx.save();
      ctx.translate(-0.42 + (0.7 * c - s) * o, (0.7 * s + c) * o);
      ctx.fillStyle = `rgba(3,20,34,${(0.32 * w.lift).toFixed(3)})`;
      fluke(ctx); ctx.fill();
      ctx.restore();
      ctx.translate(-0.42, 0);
      ctx.scale(k, k);
      ctx.fillStyle = "#2c495c";
      fluke(ctx); ctx.fill();
      ctx.save(); // lichte tekening op de staart, zoals bij een bultrug
      fluke(ctx); ctx.clip();
      ctx.globalAlpha = 0.75 * w.lift;
      ctx.fillStyle = "#d5e3e8";
      for (const e of [1, -1]) { ctx.beginPath(); ctx.ellipse(-0.075, e * 0.085, 0.022, 0.06, e * 0.65, 0, TAU); ctx.fill(); }
      ctx.restore();
      ctx.strokeStyle = "rgba(190,215,226,0.55)";
      ctx.lineWidth = 0.006;
      fluke(ctx); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- Dolfijnen ----------
  function dolphinShape(g) {
    g.beginPath();
    g.moveTo(0.5, 0);
    g.quadraticCurveTo(0.43, 0.022, 0.37, 0.026);                 // snuit
    g.bezierCurveTo(0.3, 0.08, 0.18, 0.088, 0.12, 0.085);
    g.lineTo(0.0, 0.17); g.lineTo(0.03, 0.075);                   // borstvin
    g.bezierCurveTo(-0.12, 0.055, -0.28, 0.025, -0.38, 0.014);
    g.quadraticCurveTo(-0.45, 0.05, -0.5, 0.12); g.quadraticCurveTo(-0.485, 0.04, -0.45, 0);
    g.quadraticCurveTo(-0.485, -0.04, -0.5, -0.12); g.quadraticCurveTo(-0.45, -0.05, -0.38, -0.014);
    g.bezierCurveTo(-0.28, -0.025, -0.12, -0.055, 0.03, -0.075);
    g.lineTo(0.0, -0.17); g.lineTo(0.12, -0.085);
    g.bezierCurveTo(0.18, -0.088, 0.3, -0.08, 0.37, -0.026);
    g.quadraticCurveTo(0.43, -0.022, 0.5, 0);
    g.closePath();
  }

  function makeDolphins(side) {
    const tr = findTrack(side, { gap: 0.9, pad: 0.4, len: 4.2, m: 0.3, secs: 9, tilt: 0.2 })
      || findTrack(side, { gap: 0.8, pad: 0.35, len: 2.8, m: 0.3, secs: 7, tilt: 0.3 });
    if (!tr) return null;
    const n = 3 + Math.floor(Math.random() * 2), speed = 0.5;
    const pod = [];
    for (let i = 0; i < n; i++) pod.push({ along: -i * 0.3 + rand(-0.06, 0.06), off: (i % 2 ? 1 : -1) * rand(0.1, 0.2), phase: 1.3 + i * 0.32, jump: -1, size: rand(0.88, 1.08), dive: 0 });
    return { ...tr, x0: tr.x, y0: tr.y, pod, speed, dur: tr.len / speed, update: updateDolphins, draw: drawDolphins };
  }

  const AIR = 0.95, CYCLE = 2.15; // sprong en hele ronde in seconden
  function updateDolphins(g, dt) {
    const c = Math.cos(g.h), s = Math.sin(g.h);
    g.x = g.x0 + c * g.speed * g.t;
    g.y = g.y0 + s * g.speed * g.t;
    g.vis = smooth(0, 1.4, g.t) * (1 - smooth(g.dur - 1.2, g.dur, g.t));
    for (const d of g.pod) {
      const off = d.off + Math.sin(g.t * 0.7 + d.phase * 3) * 0.04;
      d.x = g.x + c * d.along - s * off;
      d.y = g.y + s * d.along + c * off;
      d.dive += ((boatNear(d.x, d.y, 0.4) ? 1 : 0) - d.dive) * Math.min(1, dt * 4);
      if (d.jump < 0) {
        d.phase -= dt;
        // alleen springen als de sprong af is vóór de groep wegduikt, en niet over een bootje
        if (d.phase <= 0) {
          if (g.t < g.dur - 1.2 - AIR && !boatNear(d.x + c * 0.3, d.y + s * 0.3, 0.55)) { d.jump = 0; wet(d, c, s, 9); }
          else d.phase = 0.4;
        }
      } else if ((d.jump += dt) >= AIR) {
        d.jump = -1;
        d.phase = CYCLE - AIR + rand(-0.15, 0.25);
        wet(d, c, s, 16);
      }
    }
    return g.t < g.dur;
  }
  function wet(d, c, s, n) {
    const x = d.x + c * 0.16, y = d.y + s * 0.16;
    splash(x, y, n, 0.32, 0.012);
    ring(x, y, 0.32, 1.7, 0.6);
    puff(x, y, 0, 0, 0.1, 0.34, 1.4, 0.7);
  }

  function drawDolphins(g) {
    for (const d of g.pod) {
      const u = d.jump < 0 ? 0 : d.jump / AIR;
      const z = Math.sin(Math.PI * u), L = DOLPHIN * d.size;
      if (d.jump < 0) {
        const a = 0.5 * g.vis * (1 - d.dive);
        if (a < 0.01) continue;
        ctx.save();
        ctx.translate(d.x, d.y); ctx.rotate(g.h + Math.sin(g.t * 5 + d.off * 20) * 0.03); ctx.scale(L * 0.95, L * 0.95);
        ctx.fillStyle = `rgba(104,152,178,${a.toFixed(3)})`;
        dolphinShape(ctx); ctx.fill();
        ctx.restore();
        continue;
      }
      // schaduw op het water
      ctx.save();
      ctx.translate(d.x + 0.13 * z, d.y + 0.17 * z); ctx.rotate(g.h); ctx.scale(L, L);
      ctx.fillStyle = "rgba(3,22,36,0.28)";
      dolphinShape(ctx); ctx.fill();
      ctx.restore();
      // in de lucht: groter, bij het op- en induiken korter (hij staat dan schuin)
      ctx.save();
      ctx.translate(d.x, d.y); ctx.rotate(g.h);
      const k = L * (1 + 0.38 * z);
      ctx.scale(k * (0.78 + 0.22 * z), k);
      const skin = ctx.createLinearGradient(0, -0.09, 0, 0.09);
      skin.addColorStop(0, "#5d7688"); skin.addColorStop(0.5, "#a9c0cd"); skin.addColorStop(1, "#546c7d");
      ctx.fillStyle = skin;
      dolphinShape(ctx); ctx.fill();
      ctx.fillStyle = "#3d5464"; // rugvin
      ctx.beginPath(); ctx.moveTo(0.08, 0); ctx.quadraticCurveTo(0, 0.02, -0.09, 0); ctx.quadraticCurveTo(0, -0.02, 0.08, 0); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = 0.014; ctx.lineCap = "round"; // natte glans
      ctx.beginPath(); ctx.moveTo(0.3, -0.03); ctx.quadraticCurveTo(0.1, -0.055, -0.12, -0.028); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- School vissen ----------
  function makeFish(side) {
    const tr = findTrack(side, { gap: 0.9, pad: 0.55, len: 4, m: 0.25, secs: 0, tilt: 0.2 })
      || findTrack(side, { gap: 0.75, pad: 0.4, len: 2.4, m: 0.25, secs: 0, tilt: 0.3 });
    if (!tr) return null;
    const fish = [];
    const n = 24 + Math.floor(Math.random() * 10);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), r = Math.sqrt(Math.random());
      fish.push({ along: Math.cos(a) * r * 0.55, off: Math.sin(a) * r * 0.26, p: rand(0, TAU), w: rand(0.4, 0.9), size: rand(0.085, 0.125), flee: 0 });
    }
    const speed = 0.19;
    return { ...tr, x0: tr.x, y0: tr.y, fish, speed, dur: tr.len / speed, amp: 0.2, wave: rand(1.6, 2.2), ph: rand(0, TAU), update: updateFish, draw: drawFish };
  }

  function updateFish(g, dt) {
    const c = Math.cos(g.h), s = Math.sin(g.h);
    g.vis = smooth(0, 3, g.t) * (1 - smooth(g.dur - 3, g.dur, g.t));
    const boats = boatList();
    for (const f of g.fish) {
      // elke vis volgt dezelfde slingerende baan, met zijn eigen plek in de school
      const a = g.speed * g.t + f.along + Math.sin(g.t * f.w + f.p) * 0.07;
      const lat = g.amp * Math.sin(a * g.wave + g.ph) + f.off * (0.85 + 0.25 * Math.sin(g.t * 0.35)) + Math.cos(g.t * f.w * 1.3 + f.p) * 0.03;
      const slope = g.amp * g.wave * Math.cos(a * g.wave + g.ph);
      f.x = g.x0 + c * a - s * lat;
      f.y = g.y0 + s * a + c * lat;
      f.h = g.h + Math.atan(slope) + Math.sin(g.t * f.w * 1.7 + f.p) * 0.12;
      // een bootje dichtbij: de vis schiet de diepte in
      const scared = boats.some((b) => Math.hypot(b.x - f.x, b.y - f.y) < 0.3 + b.len / 2);
      f.flee += ((scared ? 1 : 0) - f.flee) * Math.min(1, dt * (scared ? 4 : 0.8));
    }
    g.x = g.x0 + c * g.speed * g.t;
    g.y = g.y0 + s * g.speed * g.t;
    return g.t < g.dur;
  }

  function drawFish(g) {
    for (const f of g.fish) {
      const a = g.vis * (1 - f.flee);
      if (a < 0.02) continue;
      const wag = Math.sin(g.t * 7 + f.p * 5) * 0.09;
      const flash = Math.pow(Math.max(0, Math.sin(g.t * 0.9 - f.along * 4 + f.p * 0.25)), 10); // zilveren flits golft door de school
      ctx.save();
      ctx.translate(f.x, f.y); ctx.rotate(f.h); ctx.scale(f.size, f.size);
      ctx.beginPath();
      ctx.moveTo(0.5, 0);
      ctx.quadraticCurveTo(0.15, 0.2, -0.28, 0.03 + wag);
      ctx.lineTo(-0.52, 0.16 + wag * 2); ctx.lineTo(-0.44, wag * 2); ctx.lineTo(-0.52, -0.16 + wag * 2);
      ctx.lineTo(-0.28, -0.03 + wag);
      ctx.quadraticCurveTo(0.15, -0.2, 0.5, 0);
      ctx.fillStyle = `rgba(138,184,206,${(0.6 * a).toFixed(3)})`;
      ctx.fill();
      if (flash > 0.05) { ctx.fillStyle = `rgba(235,248,252,${(0.9 * flash * a).toFixed(3)})`; ctx.fill(); }
      ctx.restore();
    }
  }

  // ---------- Zeemeeuwen ----------
  // Komen van opzij in beeld, vliegen in een boog over het water en verdwijnen weer opzij
  function makeGulls(side) {
    const z = zone(side, 0.7, 0.5);
    if (!z) return null;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const mid = (z.b.y0 + z.b.y1) / 2, half = (z.b.y1 - z.b.y0) / 2;
    const out = (side > 0 ? z.b.x1 : -z.b.x0) + 1.3;
    const reach = z.inner + rand(0, 0.4) * (z.outer - z.inner);
    const A = { x: side * out, y: mid - dir * half * rand(0.4, 0.6) };
    const B = { x: side * out, y: mid + dir * half * rand(0.4, 0.6) };
    const C = { x: side * (2 * reach - out), y: mid + rand(-0.15, 0.15) * half };
    const n = 5 + Math.floor(Math.random() * 4);
    const gulls = [];
    for (let i = 0; i < n; i++) { // losse V-vorm
      const row = Math.ceil(i / 2), s = i % 2 ? 1 : -1;
      gulls.push({ along: -row * 0.27 + rand(-0.07, 0.07), off: s * row * 0.21 + rand(-0.06, 0.06), p: rand(0, TAU), rate: rand(7.5, 9), size: rand(0.9, 1.1), w: rand(0.4, 0.8) });
    }
    const len = Math.hypot(C.x - A.x, C.y - A.y) * 0.5 + Math.hypot(B.x - C.x, B.y - C.y) * 0.5 + Math.abs(B.y - A.y) * 0.5;
    return { x: A.x, y: A.y, A, B, C, gulls, dur: len / 0.55, update: updateGulls, draw: drawGulls };
  }

  function updateGulls(g) {
    const u = clamp(g.t / g.dur), v = 1 - u, { A, B, C } = g;
    g.x = v * v * A.x + 2 * v * u * C.x + u * u * B.x;
    g.y = v * v * A.y + 2 * v * u * C.y + u * u * B.y;
    g.h = Math.atan2(v * (C.y - A.y) + u * (B.y - C.y), v * (C.x - A.x) + u * (B.x - C.x));
    return g.t < g.dur;
  }

  function gullWings(k) {
    ctx.beginPath();
    for (const s of [1, -1]) {
      ctx.moveTo(0.055, 0);
      ctx.quadraticCurveTo(0.09, s * 0.12 * k, 0.05, s * 0.19 * k);
      ctx.quadraticCurveTo(-0.01, s * 0.3 * k, -0.08, s * 0.36 * k);
      ctx.quadraticCurveTo(-0.04, s * 0.2 * k, -0.045, 0);
    }
  }

  function drawGulls(g) {
    const c = Math.cos(g.h), s = Math.sin(g.h);
    for (const pass of [0, 1]) { // eerst alle schaduwen, dan de vogels
      for (const b of g.gulls) {
        const al = b.along + Math.sin(g.t * b.w + b.p) * 0.05, of = b.off + Math.cos(g.t * b.w * 0.8 + b.p) * 0.05;
        const x = g.x + c * al - s * of, y = g.y + s * al + c * of;
        const beat = smooth(-0.25, 0.25, Math.sin(g.t * 0.8 + b.p)); // 0 = zweven, 1 = klapwieken
        const k = 1 - beat * (0.22 + 0.22 * Math.sin(g.t * b.rate + b.p));
        const h = g.h + Math.sin(g.t * b.w + b.p) * 0.08;
        ctx.save();
        ctx.translate(x + (pass ? 0 : 0.2), y + (pass ? 0 : 0.28));
        ctx.rotate(h);
        ctx.scale(0.62 * b.size, 0.62 * b.size);
        if (!pass) {
          ctx.fillStyle = "rgba(3,22,36,0.2)";
          gullWings(k); ctx.fill();
          ctx.beginPath(); ctx.ellipse(0, 0, 0.13, 0.035, 0, 0, TAU); ctx.fill();
        } else {
          ctx.fillStyle = "#dfe7ec";
          gullWings(k); ctx.fill();
          ctx.fillStyle = "#2b333a"; // donkere vleugelpunten
          for (const e of [1, -1]) {
            ctx.beginPath(); ctx.moveTo(-0.08, e * 0.36 * k); ctx.lineTo(0.0, e * 0.275 * k); ctx.lineTo(-0.055, e * 0.265 * k); ctx.fill();
          }
          ctx.fillStyle = "#ffffff";
          ctx.beginPath(); ctx.moveTo(-0.08, 0); ctx.lineTo(-0.18, 0.045); ctx.lineTo(-0.18, -0.045); ctx.fill();
          ctx.beginPath(); ctx.ellipse(0, 0, 0.125, 0.036, 0, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(0.125, 0, 0.03, 0, TAU); ctx.fill();
          ctx.fillStyle = "#eda727";
          ctx.beginPath(); ctx.moveTo(0.15, 0.012); ctx.lineTo(0.195, 0); ctx.lineTo(0.15, -0.012); ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  const MAKE = { walvis: makeWhale, dolfijnen: makeDolphins, vissen: makeFish, meeuwen: makeGulls };

  // ---------- Per frame ----------
  function step(dt) {
    updateWater(dt);
    groups = groups.filter((g) => {
      g.t += dt;
      if (g.update(g, dt)) return true;
      due[g.kind] = performance.now() + rand(...PLAN[g.kind].every) * 1000;
      return false;
    });
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const m = svg.getScreenCTM();
    if (!m) return;
    const k = canvas.width / Math.max(1, innerWidth);
    ctx.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);
    const layer = (kind) => { for (const g of groups) if (g.kind === kind) g.draw(g); };
    layer("vissen");
    drawRings();
    layer("walvis");
    layer("dolfijnen");
    drawPuffs();
    drawDrops();
    layer("meeuwen");
  }

  function frame(now) {
    if (!awake) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt);
    if (!groups.length && !rings.length && !puffs.length && !drops.length) { sleep(); return; }
    draw();
    raf = requestAnimationFrame(frame);
  }

  // Testen in de console: SeaLife.show("walvis", "spuit" | "staart"), SeaLife.show("dolfijnen" | "vissen" | "meeuwen")
  return {
    init, start, stop, near, show: spawn,
    debug: { groups: () => groups, step, draw, info: () => ({ awake, groups: groups.map((g) => g.kind), rings: rings.length, puffs: puffs.length, drops: drops.length }) },
  };
})();
