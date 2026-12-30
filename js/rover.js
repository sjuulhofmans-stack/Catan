// De rover: een donkere gestalte die op een landtegel staat en die tegel verduistert
// (ook het nummerfiche wordt gedimd). Eigen SVG-laag boven de fiches, met dezelfde viewBox als het bord.
// - Begin van het spel: op de woestijn (als die er is).
// - Na een 7 (of met toets R): kiesmodus; landtegels lichten op. De host kiest de tegel op de telefoon
//   en bevestigt (place), of klik op het bord. De rover springt hoog op en komt met een klap neer:
//   flits, schokgolven, puin en een aardbeving op de tegel (de buren beven zachter mee).
// Het bord dwingt niets af: de spelers handelen de rest (stelen, kaarten inleveren) zelf af.
const Rover = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const LEAP_MS = 1500;                // sprong: op, hangen, neerkomen
  const QUAKE_MS = 1400;               // aardbeving na de klap
  const FIGURE_SCALE = 0.9;            // hoogte van de gestalte t.o.v. de tegelstraal
  const FIGURE_OFFSET = { x: -0.48, y: 0.5 }; // links naast het fiche, binnen de tegel

  let svg, boardSvg, model;
  let layerShade, layerHit, figure, hint;
  let tileId = null;                   // tegel waar de rover nu staat
  let choosing = false, onPlaced = null, onCancel = null, onPicked = null;
  let anim = 0, moving = false;

  function el(name, attrs = {}) {
    const n = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  const isLand = (t) => (typeof Board !== "undefined" && Board.LAND ? Board.LAND.has(t.terrain) && t.terrain !== "burcht" : Boolean(t.terrain)); // niet op de Piratenburcht
  const tileById = (id) => model.tiles?.find((t) => t.id === id);
  const pts = (corners) => corners.map((c) => `${c.x},${c.y}`).join(" ");
  const spot = (t) => ({ x: t.center.x + FIGURE_OFFSET.x * model.size, y: t.center.y + FIGURE_OFFSET.y * model.size });

  function init(roverSvg, board, boardModel, hintEl) {
    svg = roverSvg;
    boardSvg = board;
    model = boardModel;
    hint = hintEl;
    build();
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && choosing) cancel(); });
  }

  // ---------- Opbouw van de laag ----------
  function build() {
    svg.replaceChildren();
    const defs = el("defs");
    defs.innerHTML = `
      <radialGradient id="rover-shade" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="#05030a" stop-opacity="0.72"/>
        <stop offset="70%" stop-color="#0b0614" stop-opacity="0.6"/>
        <stop offset="100%" stop-color="#140a1e" stop-opacity="0.45"/>
      </radialGradient>
      <linearGradient id="rover-cloak" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#3a2f4a"/>
        <stop offset="100%" stop-color="#0c0912"/>
      </linearGradient>
      <radialGradient id="rover-mist" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#1a1024" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#1a1024" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="rover-eyeglow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffcf5a" stop-opacity="0.9"/>
        <stop offset="100%" stop-color="#ff7a1a" stop-opacity="0"/>
      </radialGradient>`;
    layerShade = el("g", { class: "rover-shades" });
    layerHit = el("g", { class: "rover-hits" });
    figure = makeFigure();
    svg.append(defs, layerShade, layerHit, figure);
    figure.style.display = "none";
  }

  // Gestalte in eigen coördinaten: voeten op (0,0), hoogte ±1
  function makeFigure() {
    const outer = el("g", { class: "rover" });
    const body = el("g", { class: "rover-body" });
    body.innerHTML = `
      <ellipse class="rover-shadow" cx="0.04" cy="0.01" rx="0.3" ry="0.085"/>
      <g class="rover-mist">
        <circle cx="-0.28" cy="-0.08" r="0.22" fill="url(#rover-mist)"/>
        <circle cx="0.3" cy="-0.16" r="0.2" fill="url(#rover-mist)"/>
        <circle cx="0.02" cy="0.02" r="0.26" fill="url(#rover-mist)"/>
      </g>
      <g class="rover-breathe">
        <path class="rover-cloak" d="M -0.25 0 C -0.23 -0.34 -0.19 -0.55 -0.1 -0.67 L 0.1 -0.67 C 0.19 -0.55 0.23 -0.34 0.25 0 Q 0 0.06 -0.25 0 Z"/>
        <path class="rover-fold" d="M -0.06 -0.6 C -0.07 -0.4 -0.1 -0.2 -0.12 0.02 M 0.07 -0.58 C 0.08 -0.38 0.1 -0.2 0.13 0.02"/>
        <path class="rover-sash" d="M -0.21 -0.3 Q 0 -0.36 0.21 -0.4"/>
        <g class="rover-sack">
          <path d="M 0.2 -0.31 C 0.36 -0.3 0.38 -0.07 0.24 -0.05 C 0.1 -0.05 0.08 -0.3 0.2 -0.31 Z"/>
          <path class="rover-sack-tie" d="M 0.17 -0.3 L 0.24 -0.27 L 0.2 -0.36"/>
        </g>
        <path class="rover-hood" d="M -0.16 -0.6 C -0.18 -0.81 -0.08 -0.97 0 -0.98 C 0.08 -0.97 0.18 -0.81 0.16 -0.6 Q 0 -0.54 -0.16 -0.6 Z"/>
        <ellipse class="rover-face" cx="0" cy="-0.73" rx="0.088" ry="0.072"/>
        <g class="rover-eyes">
          <circle cx="0" cy="-0.73" r="0.09" fill="url(#rover-eyeglow)" class="rover-eyeglow"/>
          <circle cx="-0.034" cy="-0.735" r="0.014" class="rover-eye"/>
          <circle cx="0.034" cy="-0.735" r="0.014" class="rover-eye"/>
        </g>
      </g>`;
    // Tsunami: op een overspoelde tegel dobbert hij op een ton (class afloat, zie float())
    const raft = el("g", { class: "rover-raft" }), barrel = el("g", { class: "rover-barrel" }), lift = el("g", { class: "rover-lift" });
    barrel.innerHTML = `
      <path d="M -0.36 -0.21 Q 0 -0.32 0.36 -0.21 Q 0.43 -0.08 0.36 0.05 Q 0 0.16 -0.36 0.05 Q -0.43 -0.08 -0.36 -0.21 Z" fill="#8a5a2e" stroke="#2e1a0b" stroke-width="0.022"/>
      <path d="M -0.35 -0.15 Q 0 -0.25 0.35 -0.15" fill="none" stroke="#c08a50" stroke-width="0.035"/>
      <path d="M -0.39 -0.09 Q 0 -0.15 0.39 -0.09 M -0.38 -0.01 Q 0 0.03 0.38 -0.01" fill="none" stroke="#553417" stroke-width="0.014"/>
      <path d="M -0.2 -0.25 Q -0.25 -0.08 -0.2 0.1 M 0.2 -0.25 Q 0.25 -0.08 0.2 0.1" fill="none" stroke="#4b4f57" stroke-width="0.045"/>
      <path d="M -0.52 0.05 Q -0.4 -0.03 -0.27 0.05 T -0.02 0.05 T 0.24 0.05 T 0.52 0.05 Q 0.34 0.21 0 0.21 Q -0.34 0.21 -0.52 0.05 Z" fill="#4db3bd" fill-opacity="0.88"/>
      <path d="M -0.52 0.05 Q -0.4 -0.03 -0.27 0.05 T -0.02 0.05 T 0.24 0.05 T 0.52 0.05" fill="none" stroke="#effcff" stroke-width="0.03" stroke-linecap="round"/>`;
    lift.append(body);
    raft.append(barrel, lift);
    outer.append(raft);
    return outer;
  }

  const isWet = (id) => typeof Tsunami !== "undefined" && id != null && Tsunami.hides(id);
  // Ligt zijn tegel onder water, dan op de ton. Tsunami roept dit aan als het water komt of gaat
  function float() {
    if (figure && !moving) figure.classList.toggle("afloat", isWet(tileId));
  }

  function syncViewBox() {
    const vb = boardSvg.getAttribute("viewBox");
    if (vb) svg.setAttribute("viewBox", vb);
  }

  function placeFigure(p, scale = 1, lift = 0) {
    const s = FIGURE_SCALE * model.size * scale;
    figure.setAttribute("transform", `translate(${p.x} ${p.y - lift}) scale(${s})`);
    figure.style.setProperty("--lift", lift);
  }

  function drawShade(t, { fadeIn = true } = {}) {
    const poly = el("polygon", { class: "rover-shade" + (fadeIn ? " in" : ""), points: pts(t.corners), "data-tile": t.id });
    layerShade.append(poly);
    return poly;
  }

  function clearShade(animated = true) {
    if (!animated) layerShade.removeAttribute("transform"); // rit op het Dwaalbos afgebroken
    layerShade.querySelectorAll(".rover-shade").forEach((p) => {
      if (!animated) { p.remove(); return; }
      p.classList.remove("in");
      p.classList.add("out");
      setTimeout(() => p.remove(), 700);
    });
  }

  // ---------- Openbaar ----------
  // Begin van een spel: rover op de woestijn (of nergens als er geen woestijn is)
  // savedId: bewaard potje, dan de tegel waar hij stond
  function reset(savedId = null) {
    cancel();
    cancelAnimationFrame(anim);
    moving = false;
    syncViewBox();
    clearShade(false);
    const desert = tileById(savedId) ?? model.tiles?.find((t) => t.terrain === "woestijn");
    tileId = desert ? desert.id : null;
    if (!desert) { figure.style.display = "none"; return; }
    float();
    drawShade(desert);
    placeFigure(spot(desert));
    figure.style.display = "";
    figure.classList.remove("land");
    void figure.getBBox();
    figure.classList.add("appear");
  }

  function hide() {
    cancel();
    cancelAnimationFrame(anim);
    moving = false;
    clearShade(false);
    figure.style.display = "none";
    figure.classList.remove("appear", "afloat");
    tileId = null;
  }

  // Kiesmodus: klik op een landtegel (of de host kiest hem op de telefoon, zie place()).
  // color = kleur van de speler die de rover verzet. picked(tegel) meteen bij de keuze, done(tegel) na de landing,
  // cancelled() bij annuleren.
  function choose({ color = "#ff5a5a", picked, done, cancelled } = {}) {
    if (!model.tiles) return;
    cancel();
    syncViewBox();
    choosing = true;
    onPlaced = done || null;
    onCancel = cancelled || null;
    onPicked = picked || null;
    svg.classList.add("choosing");
    svg.style.setProperty("--c", color);
    for (const t of model.tiles) {
      if (!isLand(t) || t.id === tileId) continue;
      const hit = el("polygon", { class: "rover-hit", points: pts(t.corners), "data-tile": t.id });
      hit.style.setProperty("--d", `${Math.random() * 600}ms`);
      hit.addEventListener("click", () => moveTo(t.id));
      layerHit.append(hit);
    }
    if (hint) {
      hint.style.setProperty("--c", color);
      hint.classList.add("show");
    }
  }

  // silent: geen cancelled()-melding (bij verzetten zelf)
  function cancel(silent = false) {
    if (!choosing) return;
    const cb = onCancel;
    choosing = false;
    onPlaced = null;
    onCancel = null;
    onPicked = null;
    svg.classList.remove("choosing");
    layerHit.replaceChildren();
    hint?.classList.remove("show");
    if (!silent) cb?.();
  }

  // Van buitenaf (hosttelefoon): alleen in kiesmodus, op een andere landtegel
  function place(id) {
    const t = tileById(id);
    if (!choosing || !t || !isLand(t) || id === tileId) return false;
    moveTo(id);
    return true;
  }

  function moveTo(id) {
    const to = tileById(id);
    if (!to || moving) return;
    const done = onPlaced, picked = onPicked;
    cancel(true);
    const from = tileById(tileId);
    tileId = id;
    picked?.(to);
    if (!from || figure.style.display === "none") {
      clearShade(true);
      drawShade(to);
      placeFigure(spot(to));
      float();
      figure.style.display = "";
      figure.classList.remove("appear");
      void figure.getBBox();
      figure.classList.add("appear");
      done?.(to);
      return;
    }
    // Grote sprong: hoog opstijgen (komt naar je toe), even hangen, dan met een klap neerkomen
    const a = spot(from), b = spot(to);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const peak = (1.6 + dist * 0.15) * model.size;
    const t0 = performance.now();
    moving = true;
    clearShade(true); // de oude tegel klaart op zodra hij weg is
    figure.classList.remove("appear", "land", "slam", "afloat");
    cancelAnimationFrame(anim);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / LEAP_MS);
      // Horizontaal: rustig erheen, zodat hij boven de tegel hangt voor de val
      const e = Math.min(1, k / 0.78);
      const h = 1 - Math.pow(1 - e, 3);
      // Verticaal: snel op (0–0,4), hangen (0,4–0,72), dan steeds harder omlaag (0,72–1)
      let lift;
      if (k < 0.4) lift = peak * Math.sin((k / 0.4) * Math.PI / 2);
      else if (k < 0.72) lift = peak * (1 + 0.05 * Math.sin(((k - 0.4) / 0.32) * Math.PI));
      else lift = peak * (1 - Math.pow((k - 0.72) / 0.28, 2.4));
      const grow = 1 + (lift / peak) * 0.45;
      placeFigure({ x: a.x + (b.x - a.x) * h, y: a.y + (b.y - a.y) * h }, grow, lift);
      if (k < 1) { anim = requestAnimationFrame(step); return; }
      placeFigure(b);
      moving = false;
      float();
      void figure.getBBox();
      figure.classList.add("slam");
      impact(to);
      done?.(to);
    };
    anim = requestAnimationFrame(step);
  }

  // ---------- De klap: flits, schokgolven, puin en een aardbeving op de tegel ----------
  function impact(t) {
    const c = t.center, s = model.size, splash = isWet(t.id) ? " wet" : ""; // op het water: spetters in plaats van puin
    drawShade(t);
    // Tegel, fiche en verduistering schudden samen; de buren beven zachter mee
    const quake = (els, amp, delay = 0) => {
      const kf = [];
      const N = 16;
      for (let i = 0; i <= N; i++) {
        const f = i / N;
        const decay = Math.pow(1 - f, 1.6);
        // Pulsen: de tegel wordt in golven omlaag gedrukt (kleiner) en veert terug
        const pulse = 1 - amp * 0.09 * decay * Math.abs(Math.cos(f * Math.PI * 3.5));
        const dx = (i % 2 ? 1 : -1) * amp * 0.06 * s * decay * (0.6 + Math.random() * 0.4);
        const dy = (Math.random() - 0.5) * amp * 0.08 * s * decay;
        kf.push({ offset: f, transform: `translate(${dx}px, ${dy}px) scale(${pulse})` });
      }
      kf[N].transform = "translate(0px, 0px) scale(1)";
      for (const n of els) {
        if (!n) continue;
        n.style.transformBox = "fill-box";
        n.style.transformOrigin = "center";
        n.animate(kf, { duration: QUAKE_MS, delay, easing: "linear" });
      }
    };
    const parts = (id) => [
      boardSvg.querySelector(`.tile[data-tile="${id}"] image`),
      document.querySelector(`#tokens .token[data-tile="${id}"] .token-inner`),
      layerShade.querySelector(`.rover-shade[data-tile="${id}"]:not(.out)`),
    ];
    quake(parts(t.id), 1);
    for (const n of model.tiles) {
      if (n.id === t.id || !isLand(n)) continue;
      const d = Math.hypot(n.center.x - c.x, n.center.y - c.y) / s;
      if (d < 1.9) quake(parts(n.id), 0.45, 60);       // directe buren
      else if (d < 3.6) quake(parts(n.id), 0.18, 140);  // de ring daarachter
    }

    // Schokgolven: drie ringen die over het bord uitwaaieren
    for (let i = 0; i < 3; i++) {
      const ring = el("polygon", { class: "rover-shock", points: pts(t.corners) });
      ring.style.animationDelay = `${i * 260}ms`;
      ring.addEventListener("animationend", () => ring.remove());
      svg.insertBefore(ring, figure);
    }
    // Flits en stofwolk op de landingsplek
    const flash = el("polygon", { class: "rover-flash", points: pts(t.corners) });
    flash.addEventListener("animationend", () => flash.remove());
    svg.insertBefore(flash, figure);
    dust(spot(t));
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
      const r = (0.5 + Math.random() * 0.45) * s;
      const p = spot(t);
      const chip = el("circle", { class: "rover-debris" + splash, cx: p.x, cy: p.y, r: (0.025 + Math.random() * 0.03) * s });
      chip.style.setProperty("--dx", `${Math.cos(ang) * r}px`);
      chip.style.setProperty("--dy", `${Math.sin(ang) * r * 0.6 - 0.25 * s}px`);
      chip.style.animationDelay = `${Math.random() * 80}ms`;
      chip.addEventListener("animationend", () => chip.remove());
      svg.append(chip);
    }
  }

  function dust(p) {
    for (let i = 0; i < 2; i++) {
      const ring = el("ellipse", { class: "rover-dust", cx: p.x, cy: p.y, rx: 0.3 * model.size, ry: 0.1 * model.size });
      ring.style.animationDelay = `${i * 120}ms`;
      ring.addEventListener("animationend", () => ring.remove());
      svg.append(ring);
    }
  }

  // Dwaalbos: de tegel onder de rover verhuist, hij lift mee. p = { x, y, s } midden en schaal van de tegel nu
  function ride(p) {
    const t = tileById(tileId);
    if (!t || moving) return;
    figure.classList.remove("appear", "slam", "land");
    layerShade.setAttribute("transform", `translate(${p.x} ${p.y}) scale(${p.s}) translate(${-t.center.x} ${-t.center.y})`);
    placeFigure({ x: p.x + FIGURE_OFFSET.x * model.size * p.s, y: p.y + FIGURE_OFFSET.y * model.size * p.s }, p.s);
  }
  // Rit klaar (id = de nieuwe plek) of afgebroken (geen id: terug op zijn tegel)
  function settle(id = tileId) {
    layerShade.removeAttribute("transform");
    const t = tileById(id);
    if (!t) return;
    tileId = id;
    clearShade(false);
    drawShade(t, { fadeIn: false });
    placeFigure(spot(t));
  }

  return {
    init, reset, hide, choose, cancel, place, ride, settle, float,
    get choosing() { return choosing; },
    get busy() { return choosing || moving; },
    get tile() { return tileId; },
  };
})();
