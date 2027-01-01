// Leven in de open zee, links en rechts van het eiland (2D-canvas #sealife boven de bootjes, onder het bord; eigen code).
//  - walvis die bovenkomt, twee keer spuit en weer onderduikt
//  - walvis die bovenkomt, zijn staart optilt, een flinke plons maakt en wegzakt
//  - school vissen onder water, groepje springende dolfijnen, overtrekkende vogels (vijf soorten)
// Bewust rustig: hoogstens twee dingen tegelijk, nooit twee aan dezelfde kant, nooit walvis en dolfijnen samen.
// Alles blijft ver van de tegels, uit de buurt van spelershoeken, zeerover en schatten, en wijkt voor bootjes.
// Bordcoördinaten (1 = tegelstraal). Is er niets te zien, dan staat het canvas op 0×0 en loopt er geen frame.
const SeaLife = (() => {
  const TAU = Math.PI * 2;
  const WHALE = 0.8, DOLPHIN = 0.33;       // lengte
  const WS = WHALE / 1.25, WV = Math.sqrt(WS); // kringen, nevel en druppels van de walvis zijn getekend bij lengte 1,25
  const DS = DOLPHIN / 0.46;                // idem voor de dolfijnen, getekend bij lengte 0,46
  const BIRD = 0.48;                       // maat van alle vogels samen (ook afstand in de vlucht en schaduw)
  // seconden: eerste keer, en daarna steeds na afloop
  const PLAN = {
    vissen:    { first: [7, 14],  every: [25, 50] },
    vogels:    { first: [16, 30], every: [45, 85] },
    walvis:    { first: [25, 45], every: [45, 85] },
    dolfijnen: { first: [55, 90], every: [60, 110] },
    kraken:    { first: [18, 35], every: [35, 65], menu: true }, // alleen achter het menu; op het bord heeft hij zijn eigen rol
  };
  const BIG = ["walvis", "dolfijnen", "kraken"];

  let game, menu = false; // game = canvas, svg en model van het bord; menu = achter het menu (js/menu-sea.js)
  let canvas, ctx, svg, model, tmp, tctx, puffImg;
  let running = false, awake = false, raf = 0, timer = 0, last = 0;
  let groups = [], rings = [], drops = [], puffs = [];
  let due = {}, whaleBag = [], lastSide = 1;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  function init(el, boardSvg, boardModel) {
    game = { canvas: el, svg: boardSvg, model: boardModel };
    use(game);
    canvas.width = canvas.height = 0;
    window.addEventListener("resize", resize);
  }

  function use(scene) {
    ({ canvas, svg, model } = scene);
    ctx = canvas.getContext("2d");
    menu = scene !== game;
  }

  function resize() {
    if (!awake) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  }

  function start(scene = game) {
    if (!canvas) return;
    if (running) stop();
    use(scene);
    if (!tmp) makeBuffers();
    running = true;
    due = {};
    for (const k of Object.keys(PLAN)) if (menu || !PLAN[k].menu) due[k] = performance.now() + rand(...PLAN[k].first) * (menu ? 400 : 1000); // in het menu is er sneller iets te zien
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
    raf = CalmClock.next(frame, 1);
  }

  function sleep() {
    awake = false;
    CalmClock.cancel(raf);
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

  // Testconsole: nu laten zien. Eerst zoals altijd (een vrije kant, geen bootje in aantocht); lukt dat niet, dan ook aan een kant
  // waar al iets zwemt en met een bootje in de verte. false = er is geen open zee genoeg in beeld
  let force = false;
  function showNow(kind, variant) {
    if (spawn(kind, variant)) return true;
    force = true;
    try { return spawn(kind, variant); } finally { force = false; }
  }

  function spawn(kind, variant) {
    const free = [-1, 1].filter((s) => force || !groups.some((g) => g.side === s));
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

  // Achter het menu: de hele helft van het scherm, om de panelen en knoppen heen
  function menuZone(b, side, gap, pad) {
    const solid = [];
    for (const el of document.querySelectorAll(".screen:not(.hidden) :is(.logo, .mm-panel, .mm-btn, .mm-icon)")) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) solid.push({ x0: b.bx(r.left), x1: b.bx(r.right), y0: b.by(r.top), y1: b.by(r.bottom) });
    }
    const edge = side > 0 ? b.x1 : -b.x0;
    return edge - pad > gap ? { b, inner: gap, outer: edge - pad, edge, solid, side } : null;
  }

  // Strook open zee aan één kant: inner = kant van het eiland, outer = schermrand
  function zone(side, gap, pad, avoid = "") {
    const b = box();
    if (b && menu) return menuZone(b, side, gap, pad);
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

  // Dingen die stilliggen in zee: zeerover, Kraken en schatten
  function obstacles() {
    if (menu) return model.tiles.map((t) => ({ x: t.center.x, y: t.center.y, r: 0.95 })); // eilandjes achter het menu
    const out = [];
    for (const key of [Pirate.hex, Kraken.hex]) {
      const hex = key && model.seaHexes?.find((h) => `${h.q},${h.r}` === key);
      if (hex) out.push({ x: hex.center.x, y: hex.center.y, r: 0.9 });
    }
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
      if (secs && pts.some((p) => boatComing(p, m + 0.4, force ? 4 : secs))) continue;
      return { x: pts[0].x, y: pts[0].y, h, len };
    }
    return null;
  }

  const boatList = () => (typeof Boats !== "undefined" ? Boats.list : []);
  const boatNear = (x, y, r, skip) => boatList().some((b) => b !== skip && Math.hypot(b.x - x, b.y - y) < r + b.len / 2);

  // Komt er binnen secs seconden een boot langs p?
  function boatComing(p, r, secs, skip) {
    if (boatNear(p.x, p.y, r, skip)) return true;
    return boatList().some((b) => {
      if (b === skip) return false;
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

  function splash(x, y, n, power, size, k = 1) { // k = tempo van de druppels (kleiner dier, lagere plons)
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = k * power * Math.sqrt(Math.random());
      drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 0, vz: k * rand(0.5, 1) * (0.5 + power), s: size * rand(0.5, 1.2) });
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
  // Heel zelden is het een witte (gebruikerswens): 1 op de 100, dus lang niet elk potje
  const WHITE_CHANCE = 0.01;
  const SKIN = {
    gewoon: { deep: "rgb(74,120,146)", edge0: "#1c3345", mid: "#3f5f74", back: "#5c7f94", edge1: "#182c3c", fluke: "#2c495c", fin: "#16293a", ridge: "rgba(180,208,220,0.4)", jaw: "rgba(14,30,42,0.45)", mark: "#d5e3e8" },
    wit:    { deep: "rgb(158,196,212)", edge0: "#a9bfca", mid: "#dbe6ea", back: "#ffffff", edge1: "#9fb6c2", fluke: "#dde8ec", fin: "#a3b8c3", ridge: "rgba(150,178,192,0.5)", jaw: "rgba(96,126,142,0.5)", mark: "#ffffff" },
  };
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
    ctx.fillStyle = ctx.strokeStyle = w.skin.deep;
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
    skin.addColorStop(0, w.skin.edge0); skin.addColorStop(0.32, w.skin.mid);
    skin.addColorStop(0.5, w.skin.back); skin.addColorStop(0.68, w.skin.mid); skin.addColorStop(1, w.skin.edge1);
    g.fillStyle = skin;
    whaleBody(g); g.fill();
    if (!w.tailUp) {
      g.save(); g.translate(-0.42, 0); g.scale(0.85 + 0.15 * Math.sin(w.t * 2), 1);
      g.fillStyle = w.skin.fluke; fluke(g); g.fill(); g.restore();
    }
    // rugkam, rugvin, spuitgat, kaaklijn en wat zeepokken
    g.strokeStyle = w.skin.ridge; g.lineWidth = 0.01; g.lineCap = "round";
    g.beginPath(); g.moveTo(0.22, 0); g.lineTo(-0.36, 0); g.stroke();
    g.strokeStyle = w.skin.jaw; g.lineWidth = 0.006;
    for (const s of [1, -1]) { g.beginPath(); g.moveTo(0.485, s * 0.02); g.quadraticCurveTo(0.4, s * 0.075, 0.26, s * 0.085); g.stroke(); }
    g.fillStyle = w.skin.fin;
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
    const white = variant === "wit" || (!variant && Math.random() < WHITE_CHANCE);
    const type = variant && variant !== "wit" ? variant : whaleBag.pop();
    return { ...tr, type, skin: white ? SKIN.wit : SKIN.gewoon, done: {}, spout: 0, tailUp: false, update: type === "spuit" ? spoutWhale : tailWhale, draw: drawWhale, deep: 0, head: 0, rear: 0, lift: 0 };
  }

  const once = (w, key, at) => w.t >= at && !(w.done ??= {})[key] && (w.done[key] = true);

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
    if (once(w, "up", 4.6)) { const p = onWhale(w, 0.2); ring(p.x, p.y, 0.8 * WS, 3.5, 0.45); ring(p.x, p.y, 0.6 * WS, 3, 0.35, 0.6); }
    if (t < 11 && (once(w, "s1", 6.2) || once(w, "s2", 9.4))) w.spout = 1.1;
    if (w.spout > 0) {
      w.spout -= dt;
      // waaier: druppels en nevel schuin naar achteren, zoals de wind hem meeneemt
      const p = onWhale(w, 0.27), pow = clamp(w.spout / 0.7);
      for (let i = 0; i < 2; i++) {
        const a = w.h + Math.PI + rand(-0.75, 0.75), v = rand(0.15, 0.85) * pow;
        drops.push({ x: p.x, y: p.y, vx: Math.cos(a) * v * WV, vy: Math.sin(a) * v * WV, z: 0.02, vz: (rand(0.9, 1.7) * pow + 0.1) * WV, s: rand(0.008, 0.017) * WV });
      }
      if (Math.random() < dt * 28) {
        const a = w.h + Math.PI + rand(-0.8, 0.8), v = rand(0.2, 0.9) * pow;
        puff(p.x, p.y, Math.cos(a) * v * WS, Math.sin(a) * v * WS, 0.1 * WS, rand(0.4, 0.75) * WS, rand(1.6, 2.8), 0.6);
      }
    }
    if (once(w, "dive", 12.2)) { const p = onWhale(w, 0.3); ring(p.x, p.y, 0.7 * WS, 3, 0.5); ring(p.x, p.y, 0.5 * WS, 2.6, 0.4, 0.5); foam(p, 8, 0.3); }
    if (once(w, "gone", 14)) { const p = onWhale(w, -0.4); ring(p.x, p.y, 0.55 * WS, 3, 0.4); }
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
    if (once(w, "up", 4.6)) { const p = onWhale(w, 0.2); ring(p.x, p.y, 0.8 * WS, 3.5, 0.45); }
    if (once(w, "dive", 6.6)) { const p = onWhale(w, 0.25); ring(p.x, p.y, 0.6 * WS, 3, 0.45); foam(p, 6, 0.25); }
    if (w.tailUp && w.lift > 0.3 && t < SLAP - 0.4 && Math.random() < dt * 22) { // water druipt van de staart
      const p = onWhale(w, -0.42 - 0.13 * w.lift * 1.5, rand(-0.22, 0.22));
      drops.push({ x: p.x, y: p.y, vx: 0, vy: 0, z: 0.25 * w.lift * WS, vz: 0, s: rand(0.007, 0.013) * WV });
    }
    if (once(w, "slap", SLAP)) {
      const p = onWhale(w, -0.52);
      splash(p.x, p.y, 110, 0.95, 0.021 * WV, WV);
      splash(p.x, p.y, 40, 0.4, 0.028 * WV, WV);
      foam(p, 26, 0.75);
      ring(p.x, p.y, 1.25 * WS, 3.2, 0.8); ring(p.x, p.y, 1.0 * WS, 3.2, 0.6, 0.25); ring(p.x, p.y, 0.8 * WS, 3.4, 0.5, 0.6);
    }
    return t < 14.5;
  }

  function foam(p, n, v0) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = v0 * Math.sqrt(Math.random());
      puff(p.x, p.y, Math.cos(a) * v * WS, Math.sin(a) * v * WS, 0.12 * WS, rand(0.3, 0.55) * WS, rand(1.8, 3.6), 0.65);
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
      ctx.fillStyle = w.skin.fluke;
      fluke(ctx); ctx.fill();
      ctx.save(); // lichte tekening op de staart, zoals bij een bultrug
      fluke(ctx); ctx.clip();
      ctx.globalAlpha = 0.75 * w.lift;
      ctx.fillStyle = w.skin.mark;
      for (const e of [1, -1]) { ctx.beginPath(); ctx.ellipse(-0.075, e * 0.085, 0.022, 0.06, e * 0.65, 0, TAU); ctx.fill(); }
      ctx.restore();
      ctx.strokeStyle = "rgba(190,215,226,0.55)";
      ctx.lineWidth = 0.006;
      fluke(ctx); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- Kraken (alleen achter het menu) ----------
  // Dezelfde tekening als op het bord (Kraken.art, straal 0,84): borrelt omhoog, blijft even kronkelen en zakt weer weg
  // Meestal komt hij boven naast de route van een bootje: dat vaart er rakelings langs en hij grijpt, 50/50 raak of net mis
  const KRAKEN_S = 17, LURE_CHANCE = 0.85;
  function makeKraken(side, variant) { // variant "raak" / "mis" = testen
    const g = { seed: rand(0, 100), life: KRAKEN_S, up: 0, update: updateKraken, draw: drawKraken };
    if (variant || Math.random() < LURE_CHANCE) {
      const z = zone(side, 1, 0.95);
      const prey = z && Boats.passing((C, boat) => C.x * side > z.inner && C.x * side < z.outer && clear(z, C, 0.9, obstacles()) && !boatComing(C, 1.2, KRAKEN_S + 3, boat));
      if (prey) return { ...g, x: prey.C.x, y: prey.C.y, prey, hit: variant ? variant === "raak" : Math.random() < 0.5 };
      if (variant) return null;
    }
    const tr = findTrack(side, { gap: 1, pad: 0.95, len: 0.2, m: 0.9, secs: KRAKEN_S });
    return tr && { ...tr, ...g };
  }
  function updateKraken(g) {
    if (g.prey && !g.A) {
      const r = Boats.ready(g.prey, g.hit);
      if (r === "weg") g.prey = null;
      if (r === "nu") {
        const B = Boats.grab(g.prey, g.hit, g);
        g.A = Kraken.plan({ ...B, x: B.x - g.x, y: B.y - g.y }, g.hit);
        g.at = g.t;
        g.life = Math.max(g.life, g.t + g.A.dur + 4);
      }
    }
    if (!g.A && g.t > 2.5 && g.t < g.life - 3 && boatNear(g.x, g.y, 0.9, g.prey?.boat)) g.t = g.life - 3; // bootje in aantocht: eerder onderduiken
    const ta = g.A ? g.t - g.at : 0;
    g.up = smooth(0.8, 3.4, g.t) * (1 - smooth(g.life - 3, g.life - 0.7, g.t)) * (g.A && ta < g.A.dur ? g.A.body(ta) : 1);
    if (once(g, "up", 2.4)) { ring(g.x, g.y, 1.2, 3.2, 0.5); ring(g.x, g.y, 0.9, 3, 0.4, 0.5); }
    if (once(g, "gone", g.life - 1.4)) ring(g.x, g.y, 0.9, 3, 0.4);
    return g.t < g.life;
  }
  function drawKraken(g) {
    const sc = smooth(0, 1.2, g.t) * (1 - smooth(g.life - 1, g.life, g.t));
    if (sc < 0.01) return;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.scale(sc, sc);
    const clock = g.seed + g.t, ta = g.A ? g.t - g.at : 0, busy = g.A && ta < g.A.dur;
    Kraken.art(ctx, clock, { up: g.up, gaze: busy ? Kraken.aim(clock, g.A, ta) : null });
    if (busy) g.A.draw(ctx, ta, clock);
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
    for (let i = 0; i < n; i++) pod.push({ along: (-i * 0.3 + rand(-0.06, 0.06)) * DS, off: (i % 2 ? 1 : -1) * rand(0.1, 0.2) * DS, phase: 1.3 + i * 0.32, jump: -1, size: rand(0.88, 1.08), dive: 0 });
    return { ...tr, x0: tr.x, y0: tr.y, pod, speed, dur: tr.len / speed, update: updateDolphins, draw: drawDolphins };
  }

  const AIR = 0.95, CYCLE = 2.15; // sprong en hele ronde in seconden
  function updateDolphins(g, dt) {
    const c = Math.cos(g.h), s = Math.sin(g.h);
    g.x = g.x0 + c * g.speed * g.t;
    g.y = g.y0 + s * g.speed * g.t;
    g.vis = smooth(0, 1.4, g.t) * (1 - smooth(g.dur - 1.2, g.dur, g.t));
    for (const d of g.pod) {
      const off = d.off + Math.sin(g.t * 0.7 + d.phase * 3) * 0.04 * DS;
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
    const x = d.x + c * 0.16 * DS, y = d.y + s * 0.16 * DS;
    splash(x, y, n, 0.32, 0.012 * DS, Math.sqrt(DS));
    ring(x, y, 0.32 * DS, 1.7, 0.6);
    puff(x, y, 0, 0, 0.1 * DS, 0.34 * DS, 1.4, 0.7);
  }

  function drawDolphins(g) {
    for (const d of g.pod) {
      const u = d.jump < 0 ? 0 : d.jump / AIR;
      const z = Math.sin(Math.PI * u), L = DOLPHIN * d.size;
      if (d.jump < 0) {
        const a = 0.5 * g.vis * (1 - d.dive);
        if (a < 0.01) continue;
        ctx.save();
        ctx.translate(d.x, d.y); ctx.rotate(g.h + Math.sin(g.t * 5 + d.off / DS * 20) * 0.03); ctx.scale(L * 0.95, L * 0.95);
        ctx.fillStyle = `rgba(104,152,178,${a.toFixed(3)})`;
        dolphinShape(ctx); ctx.fill();
        ctx.restore();
        continue;
      }
      // schaduw op het water
      ctx.save();
      ctx.translate(d.x + 0.13 * DS * z, d.y + 0.17 * DS * z); ctx.rotate(g.h); ctx.scale(L, L);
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

  // ---------- Vogels ----------
  // Per vlucht één soort, om de beurt uit een geschudde zak; samen even vaak als eerst de meeuwen, nooit meer dan 8 vogels.
  // Vliegen in een kaarsrechte lijn langs het eiland, van de ene lange kant van het beeld naar de andere
  // (gebruikerswens: niet draaien); onder de spelershoeken door.
  // n = aantal, form = v | lint (achter elkaar) | schuin (naast en achter elkaar), gap = [achter, opzij], loose = rommeligheid,
  // rate = vleugelslag, glide = hoe vaak hij zweeft (-1 nooit, 1 altijd), wing = [voorkant, achterkant, spanwijdte, punt-x, puntbreedte]
  const BIRDS = {
    meeuw:       { n: [5, 8], form: "v", gap: [0.27, 0.21], loose: 0.065, speed: 0.55, rate: 8.2, glide: 0, size: 0.62, shape: gullShape },
    gans:        { n: [6, 8], form: "v", gap: [0.3, 0.24], loose: 0.02, speed: 0.62, rate: 6.5, glide: -1, size: 0.72,
      wing: [0.07, -0.07, 0.36, -0.05, 0.03], flight: "#5d564e", cover: "#a9a59c", body: [0.15, 0.052, "#8d8376"], tail: ["#f1efe9", 0.07],
      neck: [0.14, 0.026, "#8a7f72"], head: 0.027, bill: [0.045, "#e88a3c"] },
    zwaan:       { n: [2, 3], form: "schuin", gap: [0.52, 0.5], loose: 0.03, speed: 0.5, rate: 4.8, glide: -1, size: 0.95,
      wing: [0.08, -0.08, 0.4, -0.05, 0.035], flight: "#dbe3e8", cover: "#ffffff", body: [0.16, 0.058, "#ffffff"], tail: ["#eef3f5", 0.06],
      neck: [0.24, 0.024, "#ffffff"], head: 0.028, bill: [0.05, "#e9862f"] },
    aalscholver: { n: [3, 5], form: "lint", gap: [0.52, 0], loose: 0.04, speed: 0.68, rate: 7.4, glide: -0.6, size: 0.7,
      wing: [0.06, -0.07, 0.33, -0.05, 0.035], flight: "#5b6d78", cover: "#8f7f6c", body: [0.15, 0.042, "#70838e"], tail: ["#5b6d78", 0.13],
      neck: [0.15, 0.024, "#70838e"], head: 0.025, bill: [0.055, "#e3c15a"] },
    ooievaar:    { n: [1, 2], form: "schuin", gap: [0.5, 0.45], loose: 0.08, speed: 0.44, rate: 3.6, glide: 0.75, size: 0.95,
      wing: [0.08, -0.09, 0.42, -0.02, 0.07], flight: "#454e55", cover: "#ffffff", body: [0.14, 0.045, "#ffffff"], tail: ["#ffffff", 0.05],
      neck: [0.14, 0.02, "#ffffff"], head: 0.024, bill: [0.1, "#e2492f"], legs: "#e2492f" },
  };
  let birdBag = [], lastBird = "";

  function nextBird() {
    if (!birdBag.length) {
      birdBag = Object.keys(BIRDS).map((k) => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
      if (birdBag[birdBag.length - 1] === lastBird) birdBag.reverse(); // nooit twee keer dezelfde na elkaar
    }
    return (lastBird = birdBag.pop());
  }

  function makeBirds(side, variant) {
    const z = zone(side, 0.7, 0.5);
    if (!z) return null;
    const type = BIRDS[variant] ? variant : nextBird(), sp = BIRDS[type];
    const n = sp.n[0] + Math.floor(Math.random() * (sp.n[1] - sp.n[0] + 1));
    const flip = Math.random() < 0.5 ? 1 : -1, j = () => rand(-sp.loose, sp.loose);
    const birds = [];
    for (let i = 0; i < n; i++) {
      const row = sp.form === "v" ? Math.ceil(i / 2) : i;
      const off = sp.form === "v" ? (i % 2 ? 1 : -1) * row : sp.form === "schuin" ? flip * (i - (n - 1) / 2) : 0;
      birds.push({ along: (-row * sp.gap[0] + j()) * BIRD, off: (off * sp.gap[1] + j()) * BIRD, p: rand(0, TAU), rate: sp.rate * rand(0.92, 1.08), size: sp.size * BIRD * rand(0.92, 1.08), w: rand(0.4, 0.8) });
    }
    // ver genoeg buiten beeld beginnen en eindigen, ook voor de achterste
    const down = Math.random() < 0.5, out = 0.9, tail = out - Math.min(...birds.map((b) => b.along));
    const x = () => side * rand(z.inner, z.outer);
    const A = { x: x(), y: down ? z.b.y0 - out : z.b.y1 + out }, B = { x: x(), y: down ? z.b.y1 + tail : z.b.y0 - tail };
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    return { x: A.x, y: A.y, h: Math.atan2(B.y - A.y, B.x - A.x), A, B, type, sp, birds, dur: len / sp.speed, update: updateBirds, draw: drawBirds };
  }

  function updateBirds(g) {
    const u = clamp(g.t / g.dur);
    g.x = g.A.x + (g.B.x - g.A.x) * u;
    g.y = g.A.y + (g.B.y - g.A.y) * u;
    return g.t < g.dur;
  }

  function drawBirds(g) {
    const c = Math.cos(g.h), s = Math.sin(g.h), sp = g.sp;
    for (const shadow of [true, false]) { // eerst alle schaduwen, dan de vogels
      for (const b of g.birds) {
        const al = b.along + Math.sin(g.t * b.w + b.p) * 0.04 * BIRD, of = b.off;
        const x = g.x + c * al - s * of, y = g.y + s * al + c * of;
        const beat = smooth(sp.glide - 0.25, sp.glide + 0.25, sp.glide <= -1 ? 1 : Math.sin(g.t * 0.8 + b.p)); // 0 = zweven, 1 = klapwieken
        const k = 1 - beat * (0.22 + 0.22 * Math.sin(g.t * b.rate + b.p));
        ctx.save();
        ctx.translate(x + (shadow ? 0.2 * BIRD : 0), y + (shadow ? 0.28 * BIRD : 0));
        ctx.rotate(g.h);
        ctx.scale(b.size, b.size);
        (sp.shape || birdShape)(k, shadow, sp);
        ctx.restore();
      }
    }
  }

  // Meeuw: smalle geknikte vleugels met donkere punten
  function gullWings(k) {
    ctx.beginPath();
    for (const s of [1, -1]) {
      ctx.moveTo(0.055, 0);
      ctx.quadraticCurveTo(0.09, s * 0.12 * k, 0.05, s * 0.19 * k);
      ctx.quadraticCurveTo(-0.01, s * 0.3 * k, -0.08, s * 0.36 * k);
      ctx.quadraticCurveTo(-0.04, s * 0.2 * k, -0.045, 0);
    }
  }
  function gullShape(k, shadow) {
    if (shadow) {
      ctx.fillStyle = "rgba(3,22,36,0.2)";
      gullWings(k); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.13, 0.035, 0, 0, TAU); ctx.fill();
      return;
    }
    ctx.fillStyle = "#dfe7ec";
    gullWings(k); ctx.fill();
    ctx.fillStyle = "#2b333a"; // donkere vleugelpunten
    for (const e of [1, -1]) {
      ctx.beginPath(); ctx.moveTo(-0.08, e * 0.36 * k); ctx.lineTo(0.0, e * 0.275 * k); ctx.lineTo(-0.055, e * 0.265 * k); ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(-0.08, 0); ctx.lineTo(-0.18, 0.045); ctx.lineTo(-0.18, -0.045); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.125, 0.036, 0, 0, TAU); ctx.fill();
    dot(0.125, 0, 0.03);
    ctx.fillStyle = "#eda727";
    ctx.beginPath(); ctx.moveTo(0.15, 0.012); ctx.lineTo(0.195, 0); ctx.lineTo(0.15, -0.012); ctx.fill();
  }

  // De andere soorten: brede vleugels (slagpennen + lichtere voorkant), gestrekte hals, neus naar +x
  function birdWings(front, back, span, tipX, tipW) {
    ctx.beginPath();
    for (const s of [1, -1]) {
      ctx.moveTo(front, 0);
      ctx.quadraticCurveTo(front + 0.04, s * span * 0.35, front - 0.01, s * span * 0.55);
      ctx.quadraticCurveTo(tipX + 0.05, s * span * 0.85, tipX, s * span);
      ctx.quadraticCurveTo(tipX - tipW, s * span * 1.02, tipX - tipW, s * span * 0.9);
      ctx.quadraticCurveTo(back - 0.01, s * span * 0.5, back, 0);
    }
  }
  function birdShape(k, shadow, sp) {
    const [front, back, span, tipX, tipW] = sp.wing, [bl, bw, bodyCol] = sp.body, [nl, nw, neckCol] = sp.neck;
    const headX = bl * 0.7 + nl;
    const paint = (col) => { ctx.fillStyle = ctx.strokeStyle = shadow ? "rgba(3,22,36,0.2)" : col; };
    ctx.lineCap = "round";
    if (sp.legs && !shadow) {
      paint(sp.legs); ctx.lineWidth = 0.012;
      for (const e of [1, -1]) { ctx.beginPath(); ctx.moveTo(-bl * 0.8, e * 0.012); ctx.lineTo(-bl - 0.14, e * 0.01); ctx.stroke(); }
    }
    paint(sp.tail[0]);
    ctx.beginPath(); ctx.moveTo(-bl * 0.6, bw * 0.6); ctx.lineTo(-bl - sp.tail[1], bw * 0.8); ctx.lineTo(-bl - sp.tail[1], -bw * 0.8); ctx.lineTo(-bl * 0.6, -bw * 0.6); ctx.fill();
    paint(sp.flight);
    birdWings(front, back, span * k, tipX, tipW); ctx.fill();
    if (!shadow) { paint(sp.cover); birdWings(front, front - (front - back) * 0.45, span * 0.72 * k, front - 0.05, 0.02); ctx.fill(); }
    paint(bodyCol);
    ctx.beginPath(); ctx.ellipse(0, 0, bl, bw, 0, 0, TAU); ctx.fill();
    paint(neckCol); ctx.lineWidth = nw * 1.5;
    ctx.beginPath(); ctx.moveTo(bl * 0.7, 0); ctx.lineTo(headX, 0); ctx.stroke();
    if (shadow) return;
    dot(headX, 0, sp.head);
    paint(sp.bill[1]);
    ctx.beginPath(); ctx.moveTo(headX + sp.head * 0.7, 0.014); ctx.lineTo(headX + sp.head + sp.bill[0], 0); ctx.lineTo(headX + sp.head * 0.7, -0.014); ctx.fill();
  }

  const MAKE = { walvis: makeWhale, kraken: makeKraken, dolfijnen: makeDolphins, vissen: makeFish, vogels: makeBirds };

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
    layer("kraken");
    layer("walvis");
    layer("dolfijnen");
    drawPuffs();
    drawDrops();
    layer("vogels");
  }

  function frame(now) {
    if (!awake) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt);
    if (!groups.length && !rings.length && !puffs.length && !drops.length) { sleep(); return; }
    draw();
    raf = CalmClock.next(frame, 1);
  }

  // Testen in de console: SeaLife.show("walvis", "spuit" | "staart" | "wit"), SeaLife.show("dolfijnen" | "vissen"),
  // SeaLife.show("kraken", "raak" | "mis") (alleen in het menu), SeaLife.show("vogels", "meeuw" | "gans" | "zwaan" | "aalscholver" | "ooievaar")
  return {
    init, start, stop, near, show: spawn, showNow,
    get blocks() { return groups.filter((g) => g.kind === "kraken").map((g) => ({ x: g.x, y: g.y, r: 0.9 })); }, // daar varen de bootjes omheen
    debug: { groups: () => groups, step, draw, info: () => ({ awake, groups: groups.map((g) => g.kind), rings: rings.length, puffs: puffs.length, drops: drops.length }) },
  };
})();
