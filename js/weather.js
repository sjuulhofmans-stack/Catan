// Weer boven het eiland (2D-canvas tussen het bord en de lichtlaag, eigen code).
// Rustig, zonder flikkering: wolkenschaduwen die langzaam met de wind meedrijven, af en toe een bui
// (donkere wolk met zachte regenstreepjes) en soms mist boven zee (dunner boven het eiland).
// Weerbeelden wisselen elke 1,5–3 minuten met lange overgangen: helder, bewolkt, bui, mist.
// Alles in bordcoördinaten (1 = tegelstraal), per frame omgezet via de schermmatrix van het bord.
// Tekent op halve resolutie: schaduw en mist zijn zacht, dus dat scheelt veel zonder zichtbaar verschil.
const Weather = (() => {
  const RENDER_SCALE = 0.5;
  const WIND_SPEED = 0.13;            // bordeenheden per seconde
  const STATES = {
    //          wolken  dekking  mist  bui
    helder:   { clouds: 2, shade: 0.16, fog: 0,    rain: false },
    bewolkt:  { clouds: 6, shade: 0.22, fog: 0,    rain: false },
    bui:      { clouds: 4, shade: 0.2,  fog: 0,    rain: true },
    mist:     { clouds: 2, shade: 0.12, fog: 0.42, rain: false },
  };
  const WEIGHTS = { helder: 4, bewolkt: 3, bui: 2, mist: 1.5 };

  let canvas, ctx, svg, model;
  let running = false, raf = 0, last = 0, clock = 0;
  let wind = { a: 0, x: 1, y: 0 };
  let state = "helder", nextChange = 0;
  let quick = 0; // tot dit moment (clock) gaan de overgangen 12x zo snel (debug.now)
  let fogLevel = 0, shadeLevel = 0.16;
  let clouds = [], fogs = [], drops = [];
  let islandR = 4;
  const sprites = { cloud: [], fog: [] };

  const rand = (a, b) => a + Math.random() * (b - a);
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ---------- Voorgetekende plaatjes ----------
  // Een wolk = een handvol zachte bollen; eenmalig getekend, daarna alleen nog verschoven.
  function makeSprite(color, puffs) {
    const S = 256;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    for (let i = 0; i < puffs; i++) {
      // Binnen het plaatje blijven (anders een harde rand): midden + afstand + straal < S/2
      const a = Math.random() * Math.PI * 2, d = Math.random() * S * 0.14;
      const x = S / 2 + Math.cos(a) * d * 1.3, y = S / 2 + Math.sin(a) * d * 0.8;
      const r = S * rand(0.12, 0.2);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${color},0.5)`);
      grad.addColorStop(0.6, `rgba(${color},0.22)`);
      grad.addColorStop(1, `rgba(${color},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  function init(el, boardSvg, boardModel) {
    canvas = el;
    ctx = canvas.getContext("2d");
    svg = boardSvg;
    model = boardModel;
    for (let i = 0; i < 6; i++) sprites.cloud.push(makeSprite("4,10,24", 9));
    for (let i = 0; i < 4; i++) sprites.fog.push(makeSprite("225,235,240", 7));
    window.addEventListener("resize", resize);
    canvas.width = canvas.height = 0; // pas groot bij start(): 0×0 geeft het (GPU-)geheugen vrij
  }

  function resize() {
    if (!canvas || !running) return;
    canvas.width = Math.max(1, Math.round(innerWidth * RENDER_SCALE));
    canvas.height = Math.max(1, Math.round(innerHeight * RENDER_SCALE));
  }

  // ---------- Beeld en wind ----------
  function viewBox() {
    const m = svg.getScreenCTM();
    if (!m || !m.a) return { x0: -9, x1: 9, y0: -5, y1: 5 };
    return { x0: -m.e / m.a, x1: (innerWidth - m.e) / m.a, y0: -m.f / m.d, y1: (innerHeight - m.f) / m.d };
  }

  // Startpunt bovenwinds, net buiten beeld, verspreid over de breedte
  function upwind(margin) {
    const b = viewBox();
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const R = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + margin;
    const side = rand(-1, 1) * R * 0.9;
    return { x: cx - wind.x * R - wind.y * side, y: cy - wind.y * R + wind.x * side };
  }

  function outOfView(o, margin) {
    const b = viewBox();
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const R = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + margin;
    // voorbij het beeld aan de benedenwindse kant
    return (o.x - cx) * wind.x + (o.y - cy) * wind.y > R;
  }

  // Ergens in beeld (voor de start: niet alles hoeft van de rand te komen)
  function inView() {
    const b = viewBox();
    return { x: rand(b.x0, b.x1), y: rand(b.y0, b.y1) };
  }

  function newCloud(p, { rain = false } = {}) {
    return {
      ...p,
      size: rain ? rand(5.5, 7) : rand(3, 6.5),
      sprite: sprites.cloud[Math.floor(Math.random() * sprites.cloud.length)],
      rot: rand(0, Math.PI * 2),
      speed: rand(0.85, 1.15),
      fade: 0,              // in- en uitfaden: nooit plots verschijnen
      rain,
      dying: false,
    };
  }

  function newFog(p) {
    return { ...p, size: rand(6, 10), sprite: sprites.fog[Math.floor(Math.random() * sprites.fog.length)], rot: rand(0, Math.PI * 2), speed: rand(0.5, 0.8), fade: 0, dying: false };
  }

  // ---------- Weerbeelden ----------
  function pickState() {
    const opts = Object.keys(WEIGHTS).filter((s) => s !== state);
    let r = Math.random() * opts.reduce((a, s) => a + WEIGHTS[s], 0);
    for (const s of opts) if ((r -= WEIGHTS[s]) <= 0) return s;
    return "helder";
  }

  function setState(s) {
    state = s;
    nextChange = clock + rand(90, 180);
    // De wind draait langzaam mee, nooit plots
    wind.target = wind.a + rand(-0.6, 0.6);
    if (STATES[s].rain && !clouds.some((c) => c.rain && !c.dying)) clouds.push(newCloud(upwind(4), { rain: true }));
  }

  function start() {
    if (running || !canvas) return;
    running = true;
    resize();
    islandR = Math.max(3, ...(model.tiles || []).map((t) => Math.hypot(t.center.x, t.center.y) / model.size + 1));
    wind.a = rand(0, Math.PI * 2);
    wind.target = wind.a;
    clouds = [];
    fogs = [];
    drops = [];
    quick = 0;
    setState("helder");
    shadeLevel = STATES.helder.shade;
    fogLevel = 0;
    // Een paar wolken staan al in beeld en faden rustig in
    for (let i = 0; i < STATES.helder.clouds; i++) clouds.push(newCloud(inView()));
    last = performance.now();
    raf = CalmClock.next(frame, 0);
  }

  function stop() {
    running = false;
    CalmClock.cancel(raf);
    if (canvas) canvas.width = canvas.height = 0; // leeg en geheugen vrij
  }

  // ---------- Per frame ----------
  function update(dt) {
    clock += dt;
    if (clock >= nextChange) setState(pickState());
    const want = STATES[state], fast = clock < quick ? 12 : 1;

    // Wind draait heel langzaam naar zijn nieuwe richting
    wind.a += (wind.target - wind.a) * Math.min(1, dt * 0.02);
    wind.x = Math.cos(wind.a);
    wind.y = Math.sin(wind.a);

    shadeLevel += (want.shade - shadeLevel) * Math.min(1, dt * 0.05 * fast);
    fogLevel += (want.fog - fogLevel) * Math.min(1, dt * 0.04 * fast);

    // Wolken: aanvullen tot het gewenste aantal, overtollige laten uitfaden
    const normal = clouds.filter((c) => !c.rain && !c.dying);
    if (normal.length < want.clouds && Math.random() < dt * 0.15 * fast) clouds.push(newCloud(fast > 1 ? inView() : upwind(4)));
    if (normal.length > want.clouds && Math.random() < dt * 0.05 * fast) normal[0].dying = true;
    if (!want.rain) clouds.filter((c) => c.rain).forEach((c) => (c.dying = true));

    for (const c of clouds) {
      c.x += wind.x * WIND_SPEED * c.speed * dt;
      c.y += wind.y * WIND_SPEED * c.speed * dt;
      c.fade = c.dying ? Math.max(0, c.fade - (dt / 12) * fast) : Math.min(1, c.fade + (dt / 10) * fast);
    }
    clouds = clouds.filter((c) => !(c.dying && c.fade <= 0) && !outOfView(c, c.size));

    // Mist: slierten die nog trager drijven
    const wantFogs = fogLevel > 0.02 ? 16 : 0;
    const liveFogs = fogs.filter((f) => !f.dying);
    if (liveFogs.length < wantFogs && Math.random() < dt * 0.8 * fast) fogs.push(newFog(fogs.length < 8 || fast > 1 ? inView() : upwind(5)));
    if (liveFogs.length > wantFogs) liveFogs.forEach((f) => (f.dying = true));
    for (const f of fogs) {
      f.x += wind.x * WIND_SPEED * f.speed * dt;
      f.y += wind.y * WIND_SPEED * f.speed * dt;
      f.fade = f.dying ? Math.max(0, f.fade - (dt / 15) * fast) : Math.min(1, f.fade + (dt / 12) * fast);
    }
    fogs = fogs.filter((f) => !(f.dying && f.fade <= 0) && !outOfView(f, f.size));

    // Regen: streepjes onder de buiwolk, vallen schuin met de wind mee
    for (const c of clouds) {
      if (!c.rain || c.fade < 0.2) continue;
      const n = dt * 90 * c.fade;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * c.size * 0.32;
        drops.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d * 0.8, age: 0, life: rand(0.35, 0.6), cloud: c });
      }
    }
    drops = drops.filter((d) => (d.age += dt) < d.life);
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const m = svg.getScreenCTM();
    if (!m) return;
    const k = canvas.width / Math.max(1, innerWidth);
    ctx.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);

    // Wolkenschaduwen
    for (const c of clouds) {
      ctx.globalAlpha = Math.min(1, (c.rain ? shadeLevel * 1.5 : shadeLevel) * 3 * c.fade);
      sprite(c);
    }

    // Regenstreepjes: kort, dun en zacht (geen flikkering: elk streepje fadet in en uit)
    if (drops.length) {
      ctx.globalAlpha = 1;
      ctx.lineCap = "round";
      ctx.lineWidth = 0.022;
      const fall = { x: wind.x * 0.07, y: 0.13 + wind.y * 0.07 };
      for (const d of drops) {
        const t = d.age / d.life;
        const a = Math.sin(Math.PI * t) * 0.5 * d.cloud.fade;
        ctx.strokeStyle = `rgba(200,220,235,${a.toFixed(3)})`;
        const x = d.x + fall.x * t * 2, y = d.y + fall.y * t * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - fall.x, y - fall.y);
        ctx.stroke();
      }
    }

    // Mist: boven zee volle sterkte, boven het eiland dunner
    for (const f of fogs) {
      const overIsland = 1 - smooth(islandR - 1.5, islandR + 1.5, Math.hypot(f.x, f.y));
      ctx.globalAlpha = Math.min(1, fogLevel * f.fade * (1 - overIsland * 0.7) * 1.6);
      sprite(f);
    }
    ctx.globalAlpha = 1;
  }

  function sprite(o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot);
    ctx.drawImage(o.sprite, -o.size / 2, -o.size / 2, o.size, o.size);
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    raf = CalmClock.next(frame, 0);
  }

  // debug: in de console bijv. Weather.debug.set("bui") of Weather.debug.set("mist")
  return {
    init, start, stop,
    get state() { return state; },
    debug: {
      set: (s) => STATES[s] && setState(s),
      // Testconsole: binnen een paar tellen helemaal dit weer; een bui begint boven het eiland. Daarna wisselt het weer gewoon verder
      now(s) {
        if (!STATES[s]) return;
        setState(s);
        quick = clock + 8;
        for (const c of clouds) if (c.rain && !c.dying) Object.assign(c, { x: -wind.x * 2, y: -wind.y * 2, fade: 0 });
      },
      // meteen een bui boven het bord (zonder te wachten tot hij binnendrijft)
      rainHere: () => { setState("bui"); clouds.forEach((c) => { if (c.rain) { c.x = -wind.x * 2; c.y = -wind.y * 2; c.fade = 1; } }); },
      info: () => ({ state, clouds: clouds.length, fogs: fogs.length, drops: drops.length, shadeLevel, fogLevel }) },
  };
})();
