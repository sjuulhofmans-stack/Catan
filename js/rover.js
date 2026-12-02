// De rover: een donkere gestalte die op een landtegel staat en die tegel verduistert
// (ook het nummerfiche wordt gedimd). Eigen SVG-laag boven de fiches, met dezelfde viewBox als het bord.
// - Begin van het spel: op de woestijn (als die er is).
// - Na een 7 (of met toets R): kiesmodus; landtegels lichten op, klik = rover springt erheen.
// Het bord dwingt niets af: de spelers handelen de rest (stelen, kaarten inleveren) zelf af.
const Rover = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const JUMP_MS = 950;
  const FIGURE_SCALE = 0.9;            // hoogte van de gestalte t.o.v. de tegelstraal
  const FIGURE_OFFSET = { x: -0.48, y: 0.5 }; // links naast het fiche, binnen de tegel

  let svg, boardSvg, model;
  let layerShade, layerHit, figure, hint;
  let tileId = null;                   // tegel waar de rover nu staat
  let choosing = false, onPlaced = null;
  let anim = 0;

  function el(name, attrs = {}) {
    const n = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  const isLand = (t) => (typeof Board !== "undefined" && Board.LAND ? Board.LAND.has(t.terrain) : Boolean(t.terrain));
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
    outer.append(body);
    return outer;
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
    layerShade.querySelectorAll(".rover-shade").forEach((p) => {
      if (!animated) { p.remove(); return; }
      p.classList.remove("in");
      p.classList.add("out");
      setTimeout(() => p.remove(), 700);
    });
  }

  // ---------- Openbaar ----------
  // Begin van een spel: rover op de woestijn (of nergens als er geen woestijn is)
  function reset() {
    cancel();
    cancelAnimationFrame(anim);
    syncViewBox();
    clearShade(false);
    const desert = model.tiles?.find((t) => t.terrain === "woestijn");
    tileId = desert ? desert.id : null;
    if (!desert) { figure.style.display = "none"; return; }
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
    clearShade(false);
    figure.style.display = "none";
    figure.classList.remove("appear");
    tileId = null;
  }

  // Kiesmodus: klik op een landtegel. color = kleur van de speler die de rover verzet.
  function choose({ color = "#ff5a5a", done } = {}) {
    if (!model.tiles) return;
    cancel();
    syncViewBox();
    choosing = true;
    onPlaced = done || null;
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

  function cancel() {
    if (!choosing) return;
    choosing = false;
    onPlaced = null;
    svg.classList.remove("choosing");
    layerHit.replaceChildren();
    hint?.classList.remove("show");
  }

  function moveTo(id) {
    const to = tileById(id);
    if (!to) return;
    const done = onPlaced;
    cancel();
    const from = tileById(tileId);
    tileId = id;
    clearShade(true);
    drawShade(to);
    if (!from || figure.style.display === "none") {
      placeFigure(spot(to));
      figure.style.display = "";
      figure.classList.remove("appear");
      void figure.getBBox();
      figure.classList.add("appear");
      done?.(to);
      return;
    }
    // Sprong in een boog: optillen, vliegen, neerkomen met een stofwolk
    const a = spot(from), b = spot(to);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const t0 = performance.now();
    figure.classList.remove("appear", "land");
    cancelAnimationFrame(anim);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / JUMP_MS);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const lift = Math.sin(Math.PI * k) * (0.5 + dist * 0.12) * model.size;
      placeFigure({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }, 1 + Math.sin(Math.PI * k) * 0.25, lift);
      if (k < 1) { anim = requestAnimationFrame(step); return; }
      placeFigure(b);
      figure.classList.add("land");
      dust(b);
      done?.(to);
    };
    anim = requestAnimationFrame(step);
  }

  function dust(p) {
    for (let i = 0; i < 2; i++) {
      const ring = el("ellipse", { class: "rover-dust", cx: p.x, cy: p.y, rx: 0.3 * model.size, ry: 0.1 * model.size });
      ring.style.animationDelay = `${i * 120}ms`;
      ring.addEventListener("animationend", () => ring.remove());
      svg.append(ring);
    }
  }

  return {
    init, reset, hide, choose, cancel,
    get choosing() { return choosing; },
    get tile() { return tileId; },
  };
})();
