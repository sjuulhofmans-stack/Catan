// Voortgangskaarten (uitbreiding Burchten en Barbaren). De spelers hebben de echte kaarten aan tafel
// (gebruikerskeuze 2026-12-21); het bord laat alleen zien wie er mag trekken en speelt de kaarten die het bord
// veranderen (main.js, sectie "Voortgangskaarten"). Hier de beelden:
// - draw(): na een poort op de gebeurtenissteen verschijnen kaartruggen (geel/blauw/groen, gouden poort) in
//   het midden van het eiland, precies één per speler die mag trekken, en vliegen ze elk naar een hand.
//   Die kaartrug blijft in de hand liggen tot het einde van de beurt (js/cards.js, keep).
// - renderMerchant(): het koopmanfiche (kraampje in de spelerskleur) op een tegel, in #tokens.
// - swapTokens(): de Uitvinder wisselt twee getalfiches; ze vliegen in een boog naar elkaars plek.
const Progress = (() => {
  const COLORS = { geel: "#e0a91b", blauw: "#2d63c8", groen: "#2f8f46" };
  const NAMES = { geel: "Handel", blauw: "Politiek", groen: "Wetenschap" };
  const TRACK = { geel: 0, blauw: 1, groen: 2 }; // index in improvements (main.js): [handel, politiek, wetenschap]
  const FLY_MS = 1300, GAP_MS = 520, START_MS = 900;
  const SVG_NS = "http://www.w3.org/2000/svg";
  let stage = null;
  let timers = [];
  const vmin = () => Math.min(innerWidth, innerHeight) / 100;
  const isTop = (seat) => seat === "tl" || seat === "tr";
  Object.keys(COLORS).forEach((c) => { new Image().src = `assets/cards/vg-${c}.svg`; });

  function ensureStage() {
    if (stage) return stage;
    stage = document.createElement("div");
    stage.id = "pg-stage";
    $("table").appendChild(stage);
    return stage;
  }

  // Midden en maat van het eiland op het scherm
  function islandBox(model) {
    const ctm = $("board").getScreenCTM();
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const tile of model.tiles) {
      for (const c of tile.corners) {
        const p = new DOMPoint(c.x, c.y).matrixTransform(ctm);
        l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y);
      }
    }
    return { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t };
  }

  // Wie mag trekken: in die kleur minstens niveau 1, en de rode steen niet hoger dan het niveau + 1
  function winners(players, improvements, color, red) {
    const t = TRACK[color];
    return players.filter((p) => { const lv = improvements.get(p.seat)?.[t] ?? 0; return lv >= 1 && red <= lv + 1; });
  }

  // Kaarten in het midden (één per speler), elk naar een speler. onDone als de laatste kaart vertrokken is.
  function draw({ model, color, players, onDone }) {
    stop();
    if (!players.length) { onDone?.(); return; }
    ensureStage();
    const mid = islandBox(model);
    const H = Math.min(30 * vmin(), mid.h * 0.42), W = H / 1.4;
    const src = `assets/cards/vg-${color}.svg`;
    const col = COLORS[color];

    // Gloed en ringen in de kleur van de stapel
    const fx = document.createElement("div");
    fx.className = "pg-burst";
    Object.assign(fx.style, { left: `${mid.x}px`, top: `${mid.y}px`, width: `${H * 2.2}px`, height: `${H * 2.2}px` });
    fx.style.setProperty("--c", col);
    fx.innerHTML = `<i></i><i></i><i></i><b></b>`;
    stage.append(fx);

    // Precies één kaartrug per speler, zo ver uit elkaar dat je ziet hoeveel het er zijn; de bovenste gaat eerst
    const shift = (i) => ((players.length - 1) / 2 - i) * 0.3 * W;
    const backs = [];
    const stack = document.createElement("div");
    stack.className = "pg-stack";
    Object.assign(stack.style, { left: `${mid.x - W / 2}px`, top: `${mid.y - H / 2}px`, width: `${W}px`, height: `${H}px` });
    for (let i = players.length - 1; i >= 0; i--) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      img.style.transform = `translateX(${shift(i)}px)`;
      stack.append(img);
      backs[i] = img;
    }
    stage.append(stack);
    stack.animate([
      { transform: "scale(0.2) rotate(-12deg)", opacity: 0 },
      { transform: "scale(1.08) rotate(2deg)", opacity: 1, offset: 0.7 },
      { transform: "scale(1) rotate(0deg)", opacity: 1 },
    ], { duration: 650, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)", fill: "forwards" });

    players.forEach((p, i) => timers.push(setTimeout(() => {
      flyOne(model, p, color, { x: mid.x + shift(i), y: mid.y }, W, H, src);
      backs[i].remove(); // deze kaart is nu onderweg
    }, START_MS + i * GAP_MS)));
    const end = START_MS + (players.length - 1) * GAP_MS + FLY_MS;
    timers.push(setTimeout(() => fx.classList.add("off"), end - FLY_MS + 200));
    timers.push(setTimeout(() => { stack.remove(); fx.remove(); }, end + 700));
    timers.push(setTimeout(() => onDone?.(), end - 300));
  }

  // Eén kaartrug vanaf zijn plek in het midden (mid) naar de hand van speler p (plek in de hand via Cards.add, zonder eigen vlucht)
  function flyOne(model, p, color, mid, W, H, src) {
    const [g] = Cards.add(model, [{ seat: p.seat, type: `vg-${color}`, keep: true }], null, { fly: false });
    const r = g?.slot?.getBoundingClientRect();
    if (!r || !r.width) { if (g) Cards.land(g); return; }
    const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const s = r.height / H, rot = isTop(p.seat) ? 180 : 0;
    const card = document.createElement("img");
    card.className = "pg-fly";
    card.src = src;
    card.alt = "";
    Object.assign(card.style, { width: `${W}px`, height: `${H}px` });
    stage.append(card);
    const at = (x, y, sc, a) => `translate(${x - W / 2}px, ${y - H / 2}px) rotate(${a}deg) scale(${sc})`;
    // Boog: eerst omhoog van de stapel, dan in een bocht naar de hoek
    const lift = { x: mid.x, y: mid.y - 0.18 * H };
    const ctrl = { x: (mid.x + to.x) / 2 + (to.y - mid.y) * 0.18, y: (mid.y + to.y) / 2 - (to.x - mid.x) * 0.1 };
    const anim = card.animate([
      { transform: at(mid.x, mid.y, 1, 0) },
      { transform: at(lift.x, lift.y, 1.12, rot / 2 - 6), offset: 0.18 },
      { transform: at(ctrl.x, ctrl.y, 0.6, rot * 0.75 + (to.x < mid.x ? -12 : 12)), offset: 0.6 },
      { transform: at(to.x, to.y, s, rot) },
    ], { duration: FLY_MS, easing: "cubic-bezier(0.45, 0, 0.3, 1)", fill: "forwards" });
    anim.onfinish = () => {
      card.remove();
      Cards.land(g);
      arrive(to, p.color, COLORS[color], r.height);
      // Het zeshoekje van de speler veert even op
      document.querySelector(`.player-panel[data-seat="${p.seat}"] .pc-hex`)?.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 600, easing: "ease-out" });
    };
  }

  // Aankomst in de hand: ring in de spelerskleur + vonken (goud en de kleur van de stapel)
  function arrive(p, playerColor, deckColor, size) {
    const ring = document.createElement("div");
    ring.className = "pg-ring";
    Object.assign(ring.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${size * 1.3}px`, height: `${size * 1.3}px` });
    ring.style.setProperty("--c", playerColor);
    ring.addEventListener("animationend", () => ring.remove());
    stage.append(ring);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, d = size * (0.7 + Math.random() * 0.5);
      const sp = document.createElement("span");
      sp.className = "pg-spark";
      sp.style.background = i % 2 ? "#f6d77e" : deckColor;
      Object.assign(sp.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${1.6 * vmin()}px`, height: `${1.6 * vmin()}px` });
      stage.append(sp);
      sp.animate([
        { transform: "translate(-50%, -50%) scale(0.4)", opacity: 1 },
        { transform: `translate(calc(-50% + ${(Math.cos(a) * d).toFixed(1)}px), calc(-50% + ${(Math.sin(a) * d).toFixed(1)}px)) rotate(90deg) scale(1.2)`, opacity: 0 },
      ], { duration: 850, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "forwards" }).onfinish = () => sp.remove();
    }
  }

  // ---------- Koopman ----------
  // Fiche boven het getal op de tegel: donkere houten schijf met gouden rand en een ring in de spelerskleur,
  // erop een kraampje met een gestreepte luifel (spelerskleur en crème). merchant = { tile, seat } of null.
  function merchantMarkup(color) {
    const stripes = [-0.15, -0.09, -0.03, 0.03, 0.09].map((x, i) =>
      `<path d="M${x} -0.07h0.06v0.045a0.03 0.03 0 0 1 -0.06 0Z" fill="${i % 2 ? "#fbf6ea" : color}" stroke="#2a1208" stroke-width="0.01"/>`).join("");
    return `<circle class="mc-shadow" cx="0.02" cy="0.03" r="0.2"/>
      <circle r="0.2" fill="#4a2810" stroke="#d9a93f" stroke-width="0.025"/>
      <circle r="0.165" fill="none" stroke="${color}" stroke-width="0.03"/>
      <path d="M-0.13 -0.03V0.08M0.13 -0.03V0.08" stroke="#c9a46a" stroke-width="0.02"/>
      <path d="M-0.17 -0.11H0.17L0.155 -0.07H-0.155Z" fill="#8a5a2a" stroke="#2a1208" stroke-width="0.012"/>
      ${stripes}
      <rect x="-0.15" y="0.04" width="0.3" height="0.065" rx="0.012" fill="#a8743a" stroke="#2a1208" stroke-width="0.012"/>
      <circle cx="-0.07" cy="0.02" r="0.03" fill="#d23a32" stroke="#2a1208" stroke-width="0.008"/>
      <circle cx="0" cy="0.02" r="0.03" fill="#f2c94c" stroke="#2a1208" stroke-width="0.008"/>
      <rect x="0.04" y="-0.005" width="0.08" height="0.045" rx="0.006" fill="#e6d3a8" stroke="#2a1208" stroke-width="0.008"/>`;
  }

  function renderMerchant(model, merchant, color, { pop = false } = {}) {
    const svg = $("tokens");
    let layer = svg.querySelector("#layer-merchant");
    if (!layer) { layer = document.createElementNS(SVG_NS, "g"); layer.id = "layer-merchant"; svg.append(layer); }
    const old = layer.querySelector(".merchant:not(.out)");
    const tile = merchant && model.tiles.find((t) => t.id === merchant.tile);
    const key = tile ? `${tile.id}|${merchant.seat}` : null;
    if (old && old.dataset.key === key) return;
    if (old) { old.classList.add("out"); setTimeout(() => old.remove(), 700); }
    if (!tile) return;
    const s = model.size;
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "merchant");
    g.dataset.key = key;
    g.setAttribute("transform", `translate(${tile.center.x} ${tile.center.y - 0.56 * s}) scale(${s})`);
    const inner = document.createElementNS(SVG_NS, "g");
    inner.setAttribute("class", pop ? "merchant-inner pop" : "merchant-inner");
    inner.innerHTML = (pop ? `<circle class="merchant-ring" r="0.2" stroke="${color}"/>` : "") + merchantMarkup(color);
    g.append(inner);
    layer.append(g);
  }

  // ---------- Uitvinder: twee fiches wisselen van plek ----------
  // De getallen in het model zijn al gewisseld; hier vliegen de fiches (#layer-tokens in #tokens) naar elkaars
  // plek, met een boog en even groter. Daarna krijgen ze hun nieuwe tegel (data-tile + transform).
  function swapTokens(model, a, b, onDone) {
    const ta = model.tiles.find((t) => t.id === a), tb = model.tiles.find((t) => t.id === b);
    const ga = $("tokens").querySelector(`.token[data-tile="${a}"]`), gb = $("tokens").querySelector(`.token[data-tile="${b}"]`);
    if (!ta || !tb || !ga || !gb) { onDone?.(); return; }
    const MS = 1500;
    const move = (g, from, to, side) => {
      const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
      const bx = (-dy / len) * 0.35 * len * side, by = (dx / len) * 0.35 * len * side;
      g.parentNode.append(g); // boven de andere fiches
      g.style.transformOrigin = "0 0"; // schalen rond het midden van het fiche (de translate gaat eerst)
      return g.animate([
        { transform: `translate(${from.x}px, ${from.y}px) scale(1)` },
        { transform: `translate(${from.x + dx / 2 + bx}px, ${from.y + dy / 2 + by}px) scale(1.5)`, offset: 0.5 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(1)` },
      ], { duration: MS, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "forwards" });
    };
    const anim = move(ga, ta.center, tb.center, 1);
    move(gb, tb.center, ta.center, 1);
    anim.onfinish = () => {
      for (const [g, t, id] of [[ga, tb, b], [gb, ta, a]]) {
        g.setAttribute("transform", `translate(${t.center.x} ${t.center.y})`);
        g.getAnimations().forEach((x) => x.cancel());
        g.style.transformOrigin = "";
        g.dataset.tile = id;
        // Gloed als het fiche neerkomt
        g.querySelector(".token-disc")?.animate([{ filter: "brightness(1.8)" }, { filter: "brightness(1)" }], { duration: 700 });
      }
      onDone?.();
    };
  }

  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
    stage?.replaceChildren();
  }

  return { COLORS, NAMES, TRACK, winners, draw, renderMerchant, swapTokens, stop };
})();
