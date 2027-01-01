// Leven op de tegels (2D-canvas net boven het bord, onder het weer; eigen code).
// Rustig en klein, zodat de tegels en getallen leesbaar blijven:
//   vulkaan: rookpluimen die langzaam opstijgen + een zacht ademende gloed rond de krater
//   meer:    af en toe kringen in het water
//   goud:    sterretjes die zacht oplichten en weer doven
//   graan:   windvlagen die als lichte golf over de akkers strijken
//   wol:     een paar schaapjes die grazen en af en toe een stukje lopen
//   dwaalbos: gloeiend sap dat door de wortels loopt (js/dwaalbos.js)
//   honing:  bijen rond de boom, meer bij meer potten (js/honing.js)
//   hout:    bij sommige bossen een zwermpje vogels dat rondjes vliegt
// Alles in bordcoördinaten (1 = tegelstraal). Het midden van een tegel (fiche) blijft vrij.
const TileLife = (() => {
  const TOKEN_R = 0.38;   // rond het fiche geen schapen, kringen of glinsteringen
  const EDGE_R = 0.72;    // binnen de tegel blijven

  let game; // canvas, svg en model van het bord; start(scene) kan ook ergens anders (achter het menu, js/menu-sea.js)
  let canvas, ctx, svg, model;
  let running = false, raf = 0, last = 0, clock = 0;
  let tilesRef = null, life = [];
  let fishRef = null, schools = [];
  let excluded = () => false; // (tegel-id) => true: daar moet niets leven (de rover, een tegel die verhuist)

  let potsOf = () => 0; // (tegel-id) => gespaarde potten van een Honingboom

  const rand = (a, b) => a + Math.random() * (b - a);

  function init(el, boardSvg, boardModel, { skipTile, pots } = {}) {
    game = { canvas: el, svg: boardSvg, model: boardModel, skipTile: skipTile || (() => false) };
    if (!running) use(game);
    if (pots) potsOf = pots;
    window.addEventListener("resize", resize);
    el.width = el.height = 0; // pas groot bij start(): 0×0 geeft het (GPU-)geheugen vrij
  }

  function use(scene) {
    ({ canvas, svg, model, skipTile: excluded } = scene);
    ctx = canvas.getContext("2d");
  }

  function resize() {
    if (!canvas || !running) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  }

  // Willekeurig punt in de ring rond het fiche, binnen de tegel
  function ringPoint(t, r0 = TOKEN_R + 0.04, r1 = EDGE_R) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(rand(r0 * r0, r1 * r1));
    return { x: t.center.x + Math.cos(a) * d * model.size, y: t.center.y + Math.sin(a) * d * model.size * 0.92 };
  }

  // ---------- Opbouw per tegel ----------
  function build() {
    tilesRef = model.tiles;
    life = (model.tiles || []).map((t) => {
      const L = { t, kind: t.terrain, timer: rand(0, 2), items: [] };
      if (L.kind === "wol") {
        const n = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < n; i++) {
          const p = ringPoint(t);
          L.items.push({ ...p, h: rand(0, Math.PI * 2), walk: 0, wait: rand(1, 6), bob: rand(0, 10), size: rand(0.9, 1.1) });
        }
      }
      if (L.kind === "hout" && Math.random() < 0.45) {
        // Zwermpje boven het bos (niet boven elk bos)
        L.flock = {
          cx: t.center.x + rand(-0.25, 0.25) * model.size,
          cy: t.center.y + rand(-0.25, 0.25) * model.size,
          r: rand(0.45, 0.7) * model.size,
          a: rand(0, Math.PI * 2),
          w: rand(0.18, 0.28) * (Math.random() < 0.5 ? -1 : 1),
          birds: Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => ({ da: rand(-0.5, 0.5), dr: rand(-0.12, 0.12), ph: rand(0, 10) })),
        };
      }
      if (L.kind === "graan") L.phase = rand(0, 10);
      return L;
    });
    // Visgronden: een schooltje vissen per stuk (js/fishgrounds.js)
    fishRef = model.fishgrounds;
    schools = typeof FishGrounds === "undefined" ? [] : (model.fishgrounds || []).map((f) => ({ f, fish: FishGrounds.school(f) }));
  }

  function start(scene = game) {
    if (!scene || (running && canvas === scene.canvas)) return;
    if (running) stop();
    use(scene);
    running = true;
    resize();
    build();
    last = performance.now();
    raf = CalmClock.next(frame, 1);
  }

  function stop() {
    running = false;
    CalmClock.cancel(raf);
    if (canvas) canvas.width = canvas.height = 0; // leeg en geheugen vrij
  }

  // ---------- Per frame ----------
  function update(L, dt) {
    const t = L.t, s = model.size;
    L.timer -= dt;
    if (L.kind === "vulkaan" && L.timer <= 0) {
      L.timer = rand(0.3, 0.55);
      L.items.push({ x: t.center.x + rand(-0.12, 0.12) * s, y: t.center.y + rand(-0.05, 0.08) * s, age: 0, life: rand(5, 7), r0: rand(0.07, 0.11), drift: rand(-0.02, 0.05) });
    }
    if (L.kind === "meer" && L.timer <= 0) {
      L.timer = rand(1.2, 3);
      L.items.push({ ...ringPoint(t, TOKEN_R + 0.06, 0.58), age: 0, life: rand(2.6, 3.4) });
    }
    if (L.kind === "goud" && L.timer <= 0) {
      L.timer = rand(0.5, 1.1);
      L.items.push({ ...ringPoint(t), age: 0, life: rand(1.4, 2.2), size: rand(0.05, 0.09) * s, rot: rand(0, 0.8) });
    }
    if (L.kind === "vulkaan" || L.kind === "meer" || L.kind === "goud") {
      for (const it of L.items) it.age += dt;
      L.items = L.items.filter((it) => it.age < it.life);
    }
    if (L.kind === "vulkaan") {
      for (const p of L.items) { p.y -= 0.1 * s * dt; p.x += p.drift * s * dt; }
    }
    if (L.kind === "wol") for (const sh of L.items) updateSheep(sh, t, dt);
    if (L.flock) L.flock.a += L.flock.w * dt;
  }

  // Schaap: grazen (stilstaan, kopje op en neer), dan een paar seconden rustig lopen
  function updateSheep(sh, t, dt) {
    if (sh.walk > 0) {
      sh.walk -= dt;
      const nx = sh.x + Math.cos(sh.h) * 0.035 * model.size * dt;
      const ny = sh.y + Math.sin(sh.h) * 0.035 * model.size * dt;
      const d = Math.hypot(nx - t.center.x, ny - t.center.y) / model.size;
      if (d < TOKEN_R + 0.03 || d > EDGE_R) sh.h += Math.PI * rand(0.6, 1.4) * dt * 3; // omdraaien
      else { sh.x = nx; sh.y = ny; }
      if (sh.walk <= 0) sh.wait = rand(3, 8);
    } else {
      sh.wait -= dt;
      if (sh.wait <= 0) { sh.walk = rand(1.5, 3.5); sh.h += rand(-1.2, 1.2); }
    }
  }

  // ---------- Tekenen ----------
  function drawVolcano(L) {
    const t = L.t, s = model.size;
    // Gloed rond de krater: langzaam ademen, geen flikkering
    const g = 0.18 + 0.08 * Math.sin(clock * 0.9 + t.center.x);
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(t.center.x, t.center.y, 0, t.center.x, t.center.y, 0.55 * s);
    glow.addColorStop(0, `rgba(255,120,40,${g.toFixed(3)})`);
    glow.addColorStop(1, "rgba(255,90,20,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(t.center.x, t.center.y, 0.55 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // Rook
    for (const p of L.items) {
      const k = p.age / p.life;
      const r = (p.r0 + k * 0.36) * s;
      const a = Math.sin(Math.PI * Math.min(1, k * 1.6)) * 0.62 * (1 - k * 0.8);
      // Aswitte rook (donkergrijs valt weg tegen de kegel), naar boven toe iets grijzer
      const c = Math.round(200 - k * 50);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, `rgba(${c},${c - 4},${c - 8},${a.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${c},${c - 4},${c - 8},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawLake(L) {
    ctx.lineWidth = 0.012 * model.size;
    for (const it of L.items) {
      const k = it.age / it.life;
      for (const off of [0, 0.35]) {
        const kk = k - off;
        if (kk <= 0) continue;
        const a = (1 - kk) * 0.5;
        ctx.strokeStyle = `rgba(235,248,255,${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(it.x, it.y, kk * 0.17 * model.size, kk * 0.12 * model.size, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawGold(L) {
    ctx.globalCompositeOperation = "lighter";
    for (const it of L.items) {
      const a = Math.sin(Math.PI * (it.age / it.life));
      const sz = it.size * (0.6 + 0.4 * a);
      ctx.fillStyle = `rgba(255,244,190,${(a * 0.9).toFixed(3)})`;
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.rot);
      ctx.beginPath(); // vierpuntige ster
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? sz * 0.22 : sz;
        const ang = (i * Math.PI) / 4;
        ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath();
      ctx.fill();
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, sz * 1.4);
      glow.addColorStop(0, `rgba(255,220,120,${(a * 0.35).toFixed(3)})`);
      glow.addColorStop(1, "rgba(255,220,120,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, sz * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // Graan: lichte band die schuin over de tegel strijkt (binnen de zeshoek)
  function drawGrain(L) {
    const t = L.t, s = model.size;
    const p = ((clock * 0.22 + L.phase) % 2.6) - 1.3; // -1,3 .. 1,3 over de tegel
    const dx = 0.94, dy = 0.34;
    const cx = t.center.x + dx * p * s, cy = t.center.y + dy * p * s;
    ctx.save();
    ctx.beginPath();
    t.corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath();
    ctx.clip();
    const w = 0.35 * s;
    const grad = ctx.createLinearGradient(cx - dx * w, cy - dy * w, cx + dx * w, cy + dy * w);
    grad.addColorStop(0, "rgba(255,248,210,0)");
    grad.addColorStop(0.5, "rgba(255,248,210,0.16)");
    grad.addColorStop(1, "rgba(255,248,210,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = grad;
    ctx.fillRect(t.center.x - s, t.center.y - s, 2 * s, 2 * s);
    ctx.restore();
  }

  function drawSheep(L) {
    const s = model.size;
    for (const sh of L.items) {
      const grazing = sh.walk <= 0;
      const bob = grazing ? Math.sin(clock * 1.6 + sh.bob) * 0.006 : Math.sin(clock * 9 + sh.bob) * 0.003;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.h);
      ctx.scale(sh.size * s, sh.size * s);
      // schaduw
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath(); ctx.ellipse(0.006, 0.01, 0.05, 0.032, 0, 0, Math.PI * 2); ctx.fill();
      // wollige romp
      ctx.fillStyle = "#f4f1e8";
      ctx.beginPath(); ctx.ellipse(0, 0, 0.045, 0.03, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.ellipse(-0.008, -0.006, 0.026, 0.016, 0, 0, Math.PI * 2); ctx.fill();
      // kopje (zakt bij grazen een beetje)
      ctx.fillStyle = "#2b2622";
      ctx.beginPath(); ctx.ellipse(0.05 + bob, 0, 0.016, 0.012, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function drawBirds(L) {
    const f = L.flock, s = model.size;
    ctx.strokeStyle = "rgba(25,25,28,0.75)";
    ctx.lineWidth = 0.012 * s;
    ctx.lineCap = "round";
    for (const b of f.birds) {
      const a = f.a + b.da;
      const r = f.r + b.dr * s;
      const x = f.cx + Math.cos(a) * r, y = f.cy + Math.sin(a) * r * 0.85;
      const dir = a + (f.w > 0 ? Math.PI / 2 : -Math.PI / 2); // vliegrichting langs de cirkel
      const flap = Math.sin(clock * 6 + b.ph) * 0.45;          // rustige vleugelslag
      const span = 0.05 * s;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(dir);
      ctx.beginPath();
      ctx.moveTo(-span * 0.5, -span * (0.9 + flap));
      ctx.quadraticCurveTo(-span * 0.1, -span * 0.2, 0.012 * s, 0);
      ctx.quadraticCurveTo(-span * 0.1, span * 0.2, -span * 0.5, span * (0.9 + flap));
      ctx.stroke();
      ctx.restore();
    }
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += dt;
    if (model.tiles !== tilesRef || model.fishgrounds !== fishRef) build(); // andere kaart

    const k = canvas.width / Math.max(1, innerWidth);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const m = svg.getScreenCTM();
    if (m) {
      ctx.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);
      for (const S of schools) FishGrounds.drawSchool(ctx, S.f, S.fish, clock, dt, model.size);
      for (const L of life) {
        update(L, dt);
        if (excluded(L.t.id)) continue;
        if (L.kind === "vulkaan") drawVolcano(L);
        else if (L.kind === "meer") drawLake(L);
        else if (L.kind === "goud") drawGold(L);
        else if (L.kind === "graan") drawGrain(L);
        else if (L.kind === "wol") drawSheep(L);
        else if (L.kind === "honing") { ctx.save(); ctx.translate(L.t.center.x, L.t.center.y); ctx.scale(model.size, model.size); Honing.bees(ctx, clock, potsOf(L.t.id)); ctx.restore(); }
        else if (L.kind === "dwaalbos") { ctx.save(); ctx.translate(L.t.center.x, L.t.center.y); ctx.scale(model.size, model.size); Dwaalbos.alive(ctx, clock); ctx.restore(); }
      }
      // Vogels als laatste: ze vliegen boven alles uit
      for (const L of life) if (L.flock && !excluded(L.t.id)) drawBirds(L);
    }
    raf = CalmClock.next(frame, 1);
  }

  // Een tegel is veranderd (bijv. mist opgetrokken): leven opnieuw opbouwen
  function refresh() { if (running) build(); }

  return { init, start, stop, refresh };
})();
