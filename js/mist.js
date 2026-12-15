// Mist op het speelbord (2D-canvas #mist net boven de tegels; eigen code).
// Alle misttegels samen vormen één mistbank: één gezamenlijk, zacht masker (iets over de rand van de tegels),
// daarbinnen per tegel een wolkig mistveld, twee kolkende wolkenlagen en twee drijvende slierten.
// Op een canvas i.p.v. in de SVG: grote bewegende SVG-plaatjes onder een masker kostten te veel fps.
// Halve resolutie (mist is toch zacht) en ~30 beelden per seconde (alles beweegt traag).
// Klikken gaat via het bord (transparante tegelvlakken in #board); main.js roept Mist.lift(id) aan.
const Mist = (() => {
  const SCALE = 0.5;          // canvasresolutie t.o.v. het scherm
  const FRAME_MS = 33;        // ~30 fps is genoeg voor trage mist
  const REACH = 1.16;         // maskervorm t.o.v. de tegel: tot ~0,14 tegelstraal over de rand
  const SOFT = 0.1;           // zachtheid van de mistrand (bordeenheden)
  const LIFT_S = 2.6;         // optrekken (gelijk aan Board.MIST_LIFT_MS)
  const FILL = "#b3bec7";     // effen mist onder de textuur
  const SRC = { veld: "assets/tiles/mist-veld.svg", wolken: "assets/tiles/mist-wolken.svg", sliert: "assets/tiles/mist-sliert.svg" };
  const SPRITE_PX = { veld: [512, 512], wolken: [512, 512], sliert: [512, 256] };

  let canvas, ctx, maskCanvas, maskCtx, svg, model;
  let running = false, raf = 0, lastDraw = 0, clock = 0;
  let tilesRef = null, mists = [];
  let sprites = {};
  let maskKey = "";

  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const swing = (period, phase) => -Math.cos((Math.PI * (clock + phase)) / period); // -1..1, heen en weer

  function init(el, boardSvg, boardModel) {
    canvas = el;
    ctx = canvas.getContext("2d");
    maskCanvas = document.createElement("canvas");
    maskCtx = maskCanvas.getContext("2d");
    svg = boardSvg;
    model = boardModel;
    loadSprites();
    window.addEventListener("resize", resize);
    release(); // pas groot als er mist te tekenen is: 0×0 geeft het (GPU-)geheugen vrij
  }

  function release() {
    if (!canvas) return;
    canvas.width = canvas.height = maskCanvas.width = maskCanvas.height = 0;
    maskKey = "";
  }

  // SVG-plaatjes één keer naar een canvas tekenen (een SVG elk frame schalen is duur)
  function loadSprites() {
    for (const [key, src] of Object.entries(SRC)) {
      const img = new Image();
      img.onload = () => {
        const [w, h] = SPRITE_PX[key];
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        sprites[key] = c;
      };
      img.src = src;
    }
  }

  function resize() {
    if (!canvas || !running || !mists.length) return;
    canvas.width = maskCanvas.width = Math.max(1, Math.round(innerWidth * SCALE));
    canvas.height = maskCanvas.height = Math.max(1, Math.round(innerHeight * SCALE));
    maskKey = "";
  }

  // Misttegels van het huidige bord (bij een andere kaart opnieuw)
  function build() {
    tilesRef = model.tiles;
    mists = (model.tiles || []).filter((t) => t.terrain === Board.MIST).map((t) => ({
      t, x: t.center.x, y: t.center.y, ring: t.ring || 0, lift: null,
      ph: [Math.random() * 100, Math.random() * 100, Math.random() * 100, Math.random() * 100, Math.random() * 100],
    }));
    maskKey = "";
  }

  function start() {
    if (!canvas) return;
    build();
    clock = 0;
    if (running) return;
    running = true;
    lastDraw = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    release();
  }

  // De mist van deze tegel trekt op
  function lift(id) {
    const m = mists.find((x) => x.t.id === id);
    if (m && m.lift == null) m.lift = clock;
  }

  // Zichtbaarheid per tegel: infaden met de tegels mee (ring voor ring), uitfaden bij optrekken
  function state(m) {
    const fadeIn = ease((clock - (0.6 + m.ring * 0.5)) / 1.6);
    if (m.lift == null) return { a: fadeIn, grow: 1 };
    const k = Math.min(1, (clock - m.lift) / LIFT_S);
    return { a: fadeIn * (1 - ease(k)), grow: 1 + 0.3 * ease(k) };
  }

  function hexPath(c, x, y, r) {
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i; // flat-top: hoekpunt op 0°
      const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
      if (i) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath();
  }

  // Masker: alle mistvormen samen, zacht gemaakt. Alleen opnieuw als er iets verandert.
  function drawMask(m, k, states) {
    const key = [m.a, m.e, m.f, canvas.width, canvas.height, ...states.map((s) => `${s.a.toFixed(3)}/${s.grow.toFixed(3)}`)].join(",");
    if (key === maskKey) return;
    maskKey = key;
    const s = model.size || 1;
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    maskCtx.filter = `blur(${Math.max(0.5, SOFT * s * m.a * k)}px)`;
    maskCtx.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);
    maskCtx.fillStyle = "#fff";
    mists.forEach((mt, i) => {
      const st = states[i];
      if (st.a <= 0.001) return;
      maskCtx.globalAlpha = st.a;
      hexPath(maskCtx, mt.x, mt.y, REACH * s * st.grow);
      maskCtx.fill();
    });
    maskCtx.globalAlpha = 1;
    maskCtx.filter = "none";
  }

  function sprite(key, x, y, w, h, angle = 0, alpha = 1) {
    const img = sprites[key];
    if (!img || alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (lastDraw && now - lastDraw < FRAME_MS) return;
    const dt = lastDraw ? Math.min(0.2, (now - lastDraw) / 1000) : 0;
    lastDraw = now;
    clock += dt;
    if (model.tiles !== tilesRef) build(); // andere kaart

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    mists = mists.filter((mt) => mt.lift == null || clock - mt.lift < LIFT_S + 0.1);
    if (!mists.length) { if (canvas.width) release(); return; } // geen (mist meer): canvas weg
    if (!canvas.width) resize();
    const m = svg.getScreenCTM();
    if (!m) return;
    const k = canvas.width / Math.max(1, innerWidth);
    const s = model.size || 1, w = 2 * s;
    const states = mists.map(state);

    // Inhoud: effen mist + wolkig veld + kolkende wolken + slierten, per tegel (overlappen de buren)
    ctx.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);
    mists.forEach((mt, i) => {
      const { a, grow } = states[i];
      if (a <= 0.001) return;
      const [p0, p1, p2, p3, p4] = mt.ph;
      ctx.globalAlpha = a;
      ctx.fillStyle = FILL;
      hexPath(ctx, mt.x, mt.y, REACH * 1.05 * s * grow);
      ctx.fill();
      const breathe = 0.86 + 0.14 * (0.5 + 0.5 * swing(11, p0));                 // licht ademen
      sprite("veld", mt.x, mt.y, 2.6 * w * grow, 2.6 * w * grow, 0, breathe);
      const r1 = swing(48, p1), r2 = swing(37, p2);                               // kolken, tegen elkaar in
      sprite("wolken", mt.x + 0.18 * s * r1, mt.y - 0.06 * s * r1, 2.2 * w, 2.2 * w, (14 * Math.PI / 180) * r1, 0.75);
      sprite("wolken", mt.x - 0.15 * s * r2, mt.y - 0.1 * s * r2, 2.2 * w, 2.2 * w, (-12 * Math.PI / 180) * r2, 0.55);
      const d1 = swing(26, p3), d2 = swing(34, p4);                               // slierten drijven
      sprite("sliert", mt.x + 0.9 * s * d1, mt.y + 0.09 * s * d1, 2.6 * w, 1.12 * w, 0, 0.7);
      sprite("sliert", mt.x - 0.85 * s * d2, mt.y - 0.09 * s * d2, 2.6 * w, 1.12 * w, 0, 0.5);
    });
    ctx.globalAlpha = 1;

    // Alles buiten de gezamenlijke mistvorm weg
    drawMask(m, k, states);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(maskCanvas, 0, 0);
    ctx.globalCompositeOperation = "source-over";
  }

  return { init, start, stop, lift };
})();
