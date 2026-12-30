// Schatten (eigen mechaniek): op kruisingen in zee, een rand van de kust af. Zichtbaar als dichte kist
// onder water die zachtjes fonkelt (renderSunk, in #seabed: onder de bootjes).
// Komt er een boot (bouwen of verzetten) tegen zo'n kruising te liggen, dan duikt de schat op:
// belletjes, de kist komt boven, gaat open, en de beloning zweeft naar het midden en dan naar de speler.
// Beloningen (uit een geschudde zak, zodat ze eerlijk verdeeld zijn):
//   straten:      meteen 2 straten bouwen (van de eigen voorraad; 1 over = die ene, 0 = helaas)
//   ontwikkeling: 1 ontwikkelingskaart (de speler pakt er zelf een van de stapel);
//                 bij Burchten en Barbaren (info.bb) 1 voortgangskaart van een stapel naar keuze
//   grondstoffen: 3 grondstofkaarten naar keuze (kaarten met de achterkant in de hand)
// Na het opduiken blijft een kleine open kist op de kruising liggen (laag #layer-treasures in #seabed).
const Treasures = (() => {
  const REWARDS = ["straten", "ontwikkeling", "grondstoffen"];
  let list = [];   // [{ id (hoekpunt), x, y, found, reward, seat }]
  let bag = [];
  let stage = null;
  let timers = [];
  let busy = false;

  const NS = "http://www.w3.org/2000/svg";

  // ---------- Leggen ----------
  // Kandidaten: hoekpunten in zee (model.seaVertices) die met een rand aan de kust vastzitten of iets verder
  // (max. 2 randen); gespreid met verste-punt-keuze, nooit twee schatten naast elkaar.
  // view = zichtbaar stuk in bordeenheden ({x, y, w, h}, de viewBox van #board): schatten daarbuiten zou
  // niemand zien (het bord vult de hoogte van het scherm), dus alleen kruisingen ruim binnen dat vlak.
  // covered(x, y, r) = ligt die plek onder een spelersvak of de kaarten ernaast? (freeCorners in main.js): daar ook niets
  // map.treasures = [{ q, r, c }] uit de editor (hoek c van vak q,r): dan precies die plekken
  function build(model, view = null, map = null, covered = null) {
    list = [];
    bag = [];
    clearStage();
    const sea = model.seaVertices ?? [];
    if (!sea.length) return list;
    if (Array.isArray(map?.treasures) && map.treasures.length && model.tiles.length) {
      // Editorcoördinaten -> bord: het eiland is verschoven naar (0,0); verschil afleiden uit een tegel
      const t0 = model.tiles[0], c0 = Hex.toPixel(t0, model.size);
      const off = { x: c0.x - t0.center.x, y: c0.y - t0.center.y };
      for (const t of map.treasures) {
        const raw = Hex.corners(Hex.toPixel(t, model.size), model.size)[t.c];
        if (!raw) continue;
        const p = { x: raw.x - off.x, y: raw.y - off.y };
        const v = sea.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < 0.01);
        if (v && !list.some((x) => x.id === v.id)) list.push({ id: v.id, x: v.x, y: v.y, found: false, reward: null, seat: null });
      }
      return list;
    }
    const land = new Set(model.vertices.map((v) => v.id));
    const edges = [...model.edges, ...(model.seaEdges ?? [])];
    const nb = new Map();
    for (const e of edges) {
      (nb.get(e.a) ?? nb.set(e.a, []).get(e.a)).push(e.b);
      (nb.get(e.b) ?? nb.set(e.b, []).get(e.b)).push(e.a);
    }
    // Afstand (in randen) vanaf het land
    const dist = new Map([...land].map((id) => [id, 0]));
    let front = [...land];
    while (front.length) {
      const next = [];
      for (const id of front) for (const n of nb.get(id) ?? []) if (!dist.has(n)) { dist.set(n, dist.get(id) + 1); next.push(n); }
      front = next;
    }
    const M = 0.35; // marge: het kistje moet helemaal in beeld liggen
    const inView = (v) => (!view || (v.x > view.x + M && v.x < view.x + view.w - M && v.y > view.y + M && v.y < view.y + view.h - M))
      && !covered?.(v.x, v.y, 0.25);
    const cands = sea.filter((v) => { const d = dist.get(v.id); return d >= 1 && d <= 2 && inView(v); });
    if (!cands.length) return list;
    const landTiles = model.tiles.filter((t) => Board.LAND.has(t.terrain)).length;
    const want = Math.max(1, Math.min(6, Math.round(landTiles / 6), Math.floor(cands.length / 4)));
    const pick = [];
    const near = (a, b) => (nb.get(a.id) ?? []).some((n) => (nb.get(n) ?? []).includes(b.id) || n === b.id);
    // Eerste willekeurig (liefst vlak aan de kust), daarna steeds de verste (met een beetje toeval)
    const first = cands.filter((v) => dist.get(v.id) === 1);
    pick.push((first.length ? first : cands)[Math.floor(Math.random() * (first.length ? first.length : cands.length))]);
    while (pick.length < want) {
      let best = null, bs = -1;
      for (const v of cands) {
        if (pick.includes(v) || pick.some((p) => near(p, v))) continue;
        const d = Math.min(...pick.map((p) => Math.hypot(p.x - v.x, p.y - v.y)));
        const s = d * (0.85 + Math.random() * 0.3) - (dist.get(v.id) - 1) * 0.6; // liever dicht bij de kust
        if (s > bs) { bs = s; best = v; }
      }
      if (!best) break;
      pick.push(best);
    }
    list = pick.map((v) => ({ id: v.id, x: v.x, y: v.y, found: false, reward: null, seat: null }));
    return list;
  }

  // ---------- Verzonken kist (nog niet gevonden): onder water, fonkelt zachtjes ----------
  // In #seabed (onder #boats: de bootjes varen eroverheen), met dezelfde viewBox als #board, dus na Board.render.
  // De zeerandjes verhuizen mee, anders lopen die lijntjes over de kisten. De vondst haalt de kist weg.
  function renderSunk() {
    const svg = $("seabed"), board = $("board");
    if (!svg || !board) return;
    const grid = board.querySelector("#layer-sea-grid") || svg.querySelector("#layer-sea-grid"); // nieuw bord, of al verhuisd
    svg.replaceChildren(...(grid ? [grid] : [])); // ook de open kistjes van het vorige potje weg
    svg.setAttribute("viewBox", board.getAttribute("viewBox") || "");
    const layer = document.createElementNS(NS, "g");
    layer.id = "layer-treasures-sunk";
    layer.innerHTML = `
      <defs>
        <filter id="tr-underwater" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="0.9"/>
          <feColorMatrix type="matrix" values="
            0.62 0.10 0.04 0 0
            0.12 0.66 0.12 0 0.05
            0.08 0.22 0.60 0 0.10
            0    0    0    0.82 0"/>
        </filter>
        <radialGradient id="tr-glow-grad">
          <stop offset="0" stop-color="#ffe08a" stop-opacity="0.32"/>
          <stop offset="1" stop-color="#ffe08a" stop-opacity="0"/>
        </radialGradient>
      </defs>`;
    svg.append(layer);
    list.forEach((t, i) => {
      if (t.found) return;
      t.sunkRot ??= Math.round(Math.random() * 360);
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "treasure-sunk");
      g.dataset.id = t.id;
      g.setAttribute("transform", `translate(${t.x} ${t.y})`);
      // Fonkels: kleine sterretjes op willekeurige plekken boven de kist, elk op een eigen ritme
      const sparks = [0, 1, 2].map((k) => {
        const a = (t.sunkRot + k * 137) * Math.PI / 180, r = 0.06 + 0.06 * k;
        const x = Math.cos(a) * r * 1.3, y = Math.sin(a) * r;
        const dur = 3.4 + ((i * 7 + k * 3) % 5) * 0.55, delay = -((i * 1.3 + k * 1.9) % dur);
        return `<g transform="translate(${x.toFixed(3)} ${y.toFixed(3)})"><path class="tr-spark" style="animation-duration:${dur.toFixed(2)}s;animation-delay:${delay.toFixed(2)}s"
          d="M0 -0.07 Q0.008 -0.008 0.07 0 Q0.008 0.008 0 0.07 Q-0.008 0.008 -0.07 0 Q-0.008 -0.008 0 -0.07 Z"/></g>`;
      }).join("");
      g.innerHTML = `
        <g class="tr-sunk-sway"><g transform="rotate(${t.sunkRot}) scale(0.0046)" filter="url(#tr-underwater)">${chestSvgInner(false)}</g></g>
        <circle class="tr-sunk-glow" r="0.3"/>
        ${sparks}`;
      layer.append(g);
    });
  }

  // Onontdekte schatten op deze hoekpunten
  function at(vertexIds) {
    return list.filter((t) => !t.found && vertexIds.includes(t.id));
  }

  const debug = { force: null }; // testen: Treasures.debug.force = "straten" | "ontwikkeling" | "grondstoffen"
  // setup: in de opbouw geen gratis straten (daar mag je er maar een per dorp), die blijven dan in de zak
  function draw(setup) {
    if (debug.force) return debug.force;
    const fits = (r) => !setup || r !== "straten";
    if (!bag.some(fits)) bag.push(...[...REWARDS].sort(() => Math.random() - 0.5));
    return bag.splice(bag.findIndex(fits), 1)[0];
  }

  // ---------- Open kist die blijft liggen (ook in #seabed) ----------
  function renderMarkers() {
    const svg = $("seabed");
    let layer = svg.querySelector("#layer-treasures");
    if (!layer) {
      layer = document.createElementNS(NS, "g");
      layer.id = "layer-treasures";
      svg.append(layer);
    }
    layer.replaceChildren();
    for (const t of list) {
      if (!t.found || !t.shown) continue;
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "treasure-mark");
      g.setAttribute("transform", `translate(${t.x} ${t.y}) rotate(${t.rot || 0}) scale(0.0035)`);
      g.innerHTML = chestSvgInner(true);
      layer.append(g);
    }
  }

  // ---------- Animatie ----------
  // Kist van voren gezien, iets van boven; midden (0,0), ±60 breed. open = deksel omhoog + goud zichtbaar
  function chestSvgInner(open = false) {
    return `
      <ellipse cx="0" cy="44" rx="54" ry="9" fill="rgba(0,0,0,0.35)"/>
      <g class="tr-inside" ${open ? "" : 'opacity="0"'}>
        <ellipse cx="0" cy="-6" rx="45" ry="10" fill="#ffe27a"/>
        <circle cx="-22" cy="-10" r="6" fill="#f7c83c" stroke="#9a6a12" stroke-width="1.5"/>
        <circle cx="-8" cy="-13" r="6" fill="#ffd95a" stroke="#9a6a12" stroke-width="1.5"/>
        <circle cx="10" cy="-11" r="6" fill="#f7c83c" stroke="#9a6a12" stroke-width="1.5"/>
        <circle cx="25" cy="-8" r="5.5" fill="#ffd95a" stroke="#9a6a12" stroke-width="1.5"/>
        <path d="M-2 -20 l3 -9 l3 9 z" fill="#7fe3ff" stroke="#2a7f9a" stroke-width="1"/>
      </g>
      <g class="tr-body">
        <path d="M-48 -6 H48 V38 Q48 42 44 42 H-44 Q-48 42 -48 38 Z" fill="#7a4a22" stroke="#3a210d" stroke-width="3"/>
        <path d="M-46 10 H46 M-46 26 H46" stroke="#5a3416" stroke-width="2"/>
        <rect x="-36" y="-6" width="9" height="48" fill="#c9a245" stroke="#6e5214" stroke-width="1.5"/>
        <rect x="27" y="-6" width="9" height="48" fill="#c9a245" stroke="#6e5214" stroke-width="1.5"/>
        <rect x="-9" y="-3" width="18" height="20" rx="3" fill="#f0c95a" stroke="#7a5a14" stroke-width="2"/>
        <circle cx="0" cy="5" r="3" fill="#3a210d"/><rect x="-1.2" y="5" width="2.4" height="7" fill="#3a210d"/>
      </g>
      <g class="tr-lid" ${open ? 'transform="translate(0 -6) scale(1 -0.55) translate(0 6)"' : ""}>
        <path d="M-50 -6 V-18 Q-50 -38 0 -40 Q50 -38 50 -18 V-6 Z" fill="#8a5428" stroke="#3a210d" stroke-width="3"/>
        <path d="M-48 -20 Q0 -26 48 -20" stroke="#5a3416" stroke-width="2" fill="none"/>
        <path d="M-36 -6 V-33 H-27 V-6 Z M27 -6 V-33 H36 V-6 Z" fill="#c9a245" stroke="#6e5214" stroke-width="1.5"/>
      </g>`;
  }

  const isTop = (seat) => seat === "tl" || seat === "tr";
  const vmin = () => Math.min(innerWidth, innerHeight) / 100;

  function ensureStage() {
    if (stage) return stage;
    stage = document.createElement("div");
    stage.id = "treasure-stage";
    $("table").appendChild(stage);
    return stage;
  }
  function clearStage() {
    timers.forEach(clearTimeout);
    timers = [];
    stage?.replaceChildren();
    busy = false;
  }
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));

  function islandCenter(model) {
    const ctm = $("board").getScreenCTM();
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const tile of model.tiles) for (const c of tile.corners) {
      const p = new DOMPoint(c.x, c.y).matrixTransform(ctm);
      l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y);
    }
    return { x: (l + r) / 2, y: (t + b) / 2, h: b - t };
  }

  // Tekst + plaatjes per beloning. info: { roads } = straten die de speler nog heeft
  function rewardContent(reward, player, info) {
    const c = player.color;
    if (reward === "straten") {
      const n = Math.min(2, info.roads ?? 2);
      const road = `<span class="tr-road" style="--c:${c}"></span>`;
      return {
        icons: n ? road.repeat(n) : `${road}<span class="tr-none">✕</span>`,
        text: n === 2 ? "Bouw meteen 2 straten" : n === 1 ? "Bouw meteen je laatste straat" : "2 straten… maar er zijn er geen meer. Helaas!",
      };
    }
    // Burchten en Barbaren (info.bb): geen ontwikkelingskaarten, dus een voortgangskaart van een stapel naar keuze
    if (reward === "ontwikkeling" && info.bb) {
      return {
        icons: ["geel", "blauw", "groen"].map((k) => `<img class="tr-res" src="assets/cards/vg-${k}.svg" alt="">`).join(""),
        text: "Pak 1 voortgangskaart naar keuze",
      };
    }
    if (reward === "ontwikkeling") {
      return { icons: `<span class="tr-devback"><span class="dev-back-hex"></span></span>`, text: "Pak 1 ontwikkelingskaart" };
    }
    return {
      icons: `<img class="tr-res" src="assets/cards/achterkant.webp" alt="">`.repeat(3),
      text: "Kies 3 grondstoffen",
    };
  }

  // De schat duikt op. onReward(reward) als de beloning naar de speler gaat, onDone() aan het eind.
  function reveal(model, t, player, { info = {}, onReward, onDone } = {}) {
    t.found = true;
    $("seabed")?.querySelector(`.treasure-sunk[data-id="${t.id}"]`)?.remove(); // de verzonken kist duikt nu op
    t.seat = player.seat;
    t.reward = draw(info.setup);
    t.rot = isTop(player.seat) ? 180 : 0;
    busy = true;
    ensureStage();
    const ctm = $("board").getScreenCTM();
    const p = new DOMPoint(t.x, t.y).matrixTransform(ctm);
    const unit = Math.hypot(ctm.a, ctm.b); // px per bordeenheid
    const rot = t.rot;
    const v = vmin();

    // 1. Belletjes en kringen in het water (0–1,2 s)
    const spot = document.createElement("div");
    spot.className = "tr-spot";
    Object.assign(spot.style, { left: `${p.x}px`, top: `${p.y}px` });
    spot.style.setProperty("--u", `${unit}px`);
    stage.append(spot);
    for (let i = 0; i < 3; i++) {
      const ring = document.createElement("span");
      ring.className = "tr-ring";
      ring.style.animationDelay = `${i * 380}ms`;
      spot.append(ring);
    }
    const bubble = () => {
      const b = document.createElement("span");
      b.className = "tr-bubble";
      const s = (0.04 + Math.random() * 0.07) * unit;
      Object.assign(b.style, { width: `${s}px`, height: `${s}px`, left: `${(Math.random() - 0.5) * 0.5 * unit}px`, top: `${(Math.random() - 0.5) * 0.5 * unit}px` });
      b.addEventListener("animationend", () => b.remove());
      spot.append(b);
    };
    for (let i = 0; i < 26; i++) later(i * 45, bubble);

    // 2. Plons + de kist komt boven (1,2 s)
    const chest = document.createElementNS(NS, "svg");
    chest.setAttribute("viewBox", "-60 -60 120 120");
    chest.setAttribute("class", "tr-chest");
    chest.innerHTML = chestSvgInner(false);
    const size = Math.max(9 * v, 1.1 * unit);
    Object.assign(chest.style, { width: `${size}px`, height: `${size}px`, left: `${p.x - size / 2}px`, top: `${p.y - size / 2}px` });
    later(1150, () => {
      spot.classList.add("splash");
      for (let i = 0; i < 14; i++) {
        const d = document.createElement("span");
        d.className = "tr-drop";
        const a = (i / 14) * Math.PI * 2, r = (0.35 + Math.random() * 0.35) * size;
        d.style.setProperty("--dx", `${Math.cos(a) * r}px`);
        d.style.setProperty("--dy", `${Math.sin(a) * r * 0.7 - 0.2 * size}px`);
        spot.append(d);
      }
      stage.append(chest);
      chest.animate([
        { transform: `rotate(${rot}deg) translateY(${0.25 * size}px) scale(0.35)`, opacity: 0, filter: "brightness(0.5) saturate(0.4)" },
        { transform: `rotate(${rot}deg) translateY(${-0.12 * size}px) scale(1.08)`, opacity: 1, filter: "brightness(1) saturate(1)", offset: 0.6 },
        { transform: `rotate(${rot}deg) translateY(0) scale(1)`, opacity: 1, filter: "brightness(1) saturate(1)" },
      ], { duration: 750, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)", fill: "forwards" });
    });

    // 3. Deksel open, stralen, munten (2,1 s)
    const rays = document.createElement("div");
    rays.className = "tr-rays";
    Object.assign(rays.style, { left: `${p.x}px`, top: `${p.y}px` });
    rays.style.setProperty("--size", `${size * 3.2}px`);
    later(2050, () => {
      stage.insertBefore(rays, chest);
      requestAnimationFrame(() => rays.classList.add("on"));
      const lid = chest.querySelector(".tr-lid");
      lid.animate([
        { transform: "translate(0px, -6px) scale(1, 1) translate(0px, 6px)" },
        { transform: "translate(0px, -6px) scale(1, -0.7) translate(0px, 6px)", offset: 0.7 },
        { transform: "translate(0px, -6px) scale(1, -0.55) translate(0px, 6px)" },
      ], { duration: 520, easing: "cubic-bezier(0.3, 0, 0.3, 1.4)", fill: "forwards" });
      chest.querySelector(".tr-inside").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: "forwards" });
      for (let i = 0; i < 16; i++) {
        const c = document.createElement("span");
        c.className = "tr-coin";
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
        const r = (0.6 + Math.random() * 0.9) * size;
        const s = (0.07 + Math.random() * 0.05) * size;
        Object.assign(c.style, { left: `${p.x}px`, top: `${p.y - 0.1 * size}px`, width: `${s}px`, height: `${s}px` });
        stage.append(c);
        const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
        const sg = rot ? -1 : 1;
        c.animate([
          { transform: "translate(-50%, -50%) scale(0.3)", opacity: 1 },
          { transform: `translate(calc(-50% + ${sg * dx * 0.6}px), calc(-50% + ${sg * dy}px)) scale(1) rotateY(360deg)`, opacity: 1, offset: 0.5 },
          { transform: `translate(calc(-50% + ${sg * dx}px), calc(-50% + ${sg * (dy + 0.9 * size)}px)) scale(0.6) rotateY(720deg)`, opacity: 0 },
        ], { duration: 1100 + Math.random() * 500, easing: "cubic-bezier(0.2, 0.6, 0.4, 1)", fill: "forwards" }).onfinish = () => c.remove();
      }
    });

    // 4. Beloning zweeft van de kist naar het midden van het eiland (2,6 s), blijft even staan
    const mid = islandCenter(model);
    const card = document.createElement("div");
    card.className = "tr-reward";
    card.style.setProperty("--c", player.color);
    const content = rewardContent(t.reward, player, info);
    card.innerHTML = `
      <div class="tr-title">Schat!</div>
      <div class="tr-icons">${content.icons}</div>
      <div class="tr-text"></div>
      <div class="tr-who"></div>`;
    card.querySelector(".tr-text").textContent = content.text;
    card.querySelector(".tr-who").textContent = `${player.name} vindt een schat`;
    const W = Math.min(46 * v, mid.h * 0.9);
    card.style.width = `${W}px`;
    card.style.fontSize = `${W / 22}px`;
    const at = (q, s) => `translate(${q.x}px, ${q.y}px) translate(-50%, -50%) rotate(${rot}deg) scale(${s})`;
    later(2600, () => {
      stage.append(card);
      card.animate([
        { transform: at(p, 0.12), opacity: 0 },
        { transform: at({ x: (p.x + mid.x) / 2, y: (p.y + mid.y) / 2 - 4 * v }, 0.7), opacity: 1, offset: 0.55 },
        { transform: at(mid, 1.06), opacity: 1, offset: 0.85 },
        { transform: at(mid, 1), opacity: 1 },
      ], { duration: 800, easing: "cubic-bezier(0.3, 0.1, 0.3, 1)", fill: "forwards" });
      later(800, () => card.classList.add("shining"));
    });

    // 5. Naar de speler (5,2 s): kaarten via onReward (Cards), ontwikkelingskaart en straten vliegen naar het vak
    later(5200, () => {
      card.classList.remove("shining");
      const panel = (document.querySelector(`.player-panel[data-seat="${player.seat}"] .pc-score`)
        || document.querySelector(`.player-panel[data-seat="${player.seat}"]`))?.getBoundingClientRect();
      const to = panel ? { x: panel.left + panel.width / 2, y: panel.top + panel.height / 2 } : mid;
      card.animate([
        { transform: at(mid, 1), opacity: 1 },
        { transform: at(mid, 1.08), opacity: 1, offset: 0.15 },
        { transform: at(t.reward === "grondstoffen" ? mid : to, 0.12), opacity: 0 },
      ], { duration: 900, easing: "cubic-bezier(0.5, 0, 0.25, 1)", fill: "forwards" }).onfinish = () => card.remove();
      onReward?.(t.reward, { x: t.x, y: t.y });
    });

    // 6. Kist zakt een stukje weg en wordt klein: blijft als open kistje op de kruising liggen
    later(5600, () => {
      rays.classList.remove("on");
      chest.animate([
        { transform: `rotate(${rot}deg) scale(1)`, opacity: 1 },
        { transform: `rotate(${rot}deg) scale(${(0.42 * unit) / size})`, opacity: 0.9 },
      ], { duration: 900, easing: "cubic-bezier(0.4, 0, 0.3, 1)", fill: "forwards" });
    });
    later(6500, () => {
      t.shown = true;
      renderMarkers();
      chest.remove();
      rays.remove();
      spot.remove();
      busy = false;
      onDone?.(t.reward);
    });
    return t.reward;
  }

  // Bewaard potje (js/autosave.js): dezelfde kisten, gevonden of niet, en wat er nog in de zak zit
  const save = () => ({ list: list.map((t) => ({ ...t })), bag: [...bag] });
  function restore(s) {
    clearStage();
    list = s.list.map((t) => ({ ...t, shown: t.found }));
    bag = [...s.bag];
  }

  // Menu / nieuw potje
  function clear() {
    clearStage();
  }

  return {
    build, save, restore, at, reveal, renderMarkers, renderSunk, clear,
    chestSvg: chestSvgInner, // ook voor de editor (gereedschap Schat)
    get busy() { return busy; },
    get list() { return list; },
    found: () => list.filter((t) => t.found && t.shown).map((t) => ({ id: t.id, x: t.x, y: t.y, reward: t.reward })),
    debug,
  };
})();
