// Bordmodel + rendering.
// Tegels, hoekpunten (voor dorpen/steden) en randen (voor wegen) krijgen elk een id,
// zodat latere features (camera-detectie, bouwen) ernaar kunnen verwijzen.
const Board = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";

  // Landtypen (alles wat geen zee/kust is). Alleen landtegels krijgen hoekpunten en randen.
  const LAND = new Set(["hout", "wol", "graan", "steen", "erts", "goud", "woestijn", "meer", "vulkaan", "dwaalbos", "reus", "burcht", "roulette", "honing"]);
  // Misttegel: verborgen; bij het onthullen wordt het een van deze typen
  const MIST = "mist";
  const MIST_REVEALS = ["hout", "wol", "graan", "steen", "erts", "goud"];
  // Buurrichtingen (flat-top), zelfde volgorde als in de kaarteditor: boven, rechtsboven, rechtsonder, onder, linksonder, linksboven
  const DIRS = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];

  // map (optioneel): kaart uit de kaarteditor ({ tiles: [{q, r, terrain, variant}], harbors: [{q, r, dir, type}] }).
  // Zonder map: het standaardbord 3-4-5-4-3 (terrein volgt via assignRandomTerrain).
  function createModel({ radius = 2, size = 1, map = null } = {}) {
    const tiles = [];
    const vertices = new Map(); // pixelsleutel -> { id, x, y, tileIds }
    const edges = new Map();    // "vA|vB"      -> { id, a, b, tileIds }

    // Sleutel op 0,001 nauwkeurig. Niet met toFixed: een rekenrestje als -1e-16 werd "-0.000" naast "0.000",
    // dan lag er op één plek twee keer een hoekpunt en sloten straten daar niet op elkaar aan.
    const vKey = (p) => `${Math.round(p.x * 1000) + 0},${Math.round(p.y * 1000) + 0}`;

    // Misttegels horen bij het spelbord (hoekpunten/randen), maar zijn nog geen land: in het spel trekt de mist op
    const mapTiles = map ? map.tiles.filter((t) => LAND.has(t.terrain) || t.terrain === MIST) : null;
    const hexes = mapTiles ? mapTiles.map((t) => ({ q: t.q, r: t.r, s: -t.q - t.r, terrain: t.terrain, variant: t.variant })) : Hex.generateHexagon(radius);
    // Piratenburcht: de poort moet echt naar zee wijzen
    const solid = new Set(hexes.map((h) => `${h.q},${h.r}`));
    for (const h of hexes) if (h.terrain === "burcht") h.variant = Math.max(0, burchtDir(h.q, h.r, (q, r) => solid.has(`${q},${r}`), h.variant - 1)) + 1;

    // Een kaart uit de editor ligt niet per se rond (0,0): verschuif zodat het eiland in het midden ligt
    // (bootjes, lichtdans en dobbelstenen rekenen vanaf het midden).
    let off = { x: 0, y: 0 };
    if (mapTiles && hexes.length) {
      const cs = hexes.map((h) => Hex.toPixel(h, size));
      const xs = cs.map((c) => c.x), ys = cs.map((c) => c.y);
      off = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    }
    const pixel = (h) => { const p = Hex.toPixel(h, size); return { x: p.x - off.x, y: p.y - off.y }; };

    for (const hex of hexes) {
      const id = Hex.key(hex);
      const center = pixel(hex);
      const pts = Hex.corners(center, size);

      const vertexIds = pts.map((p) => {
        const k = vKey(p);
        if (!vertices.has(k)) vertices.set(k, { id: `v${vertices.size}`, x: p.x, y: p.y, tileIds: [] });
        const v = vertices.get(k);
        v.tileIds.push(id);
        return v.id;
      });

      const edgeIds = vertexIds.map((a, i) => {
        const b = vertexIds[(i + 1) % 6];
        const k = [a, b].sort().join("|");
        if (!edges.has(k)) edges.set(k, { id: `e${edges.size}`, a, b, tileIds: [] });
        const e = edges.get(k);
        e.tileIds.push(id);
        return e.id;
      });

      const ring = Math.round(Math.hypot(center.x, center.y) / (Math.sqrt(3) * size));
      tiles.push({ id, ...hex, ring, center, corners: pts, vertexIds, edgeIds });
    }

    // Kusttegels uit de editor: alleen decor (geen hoekpunten/randen)
    const decor = (map?.tiles ?? [])
      .filter((t) => t.terrain === "kust")
      .map((t) => ({ center: pixel(t), src: t.variant <= 6 ? `assets/tiles/zee/kust1_${t.variant}.webp` : `assets/tiles/zee/kust2_${t.variant - 6}.webp` }));

    // Omhullende van het bord (voor de viewBox)
    const all = tiles.flatMap((t) => t.corners);
    const bounds = {
      minX: Math.min(...all.map((p) => p.x)),
      maxX: Math.max(...all.map((p) => p.x)),
      minY: Math.min(...all.map((p) => p.y)),
      maxY: Math.max(...all.map((p) => p.y)),
    };

    const model = { size, tiles, decor, vertices: [...vertices.values()], edges: [...edges.values()], bounds, fromMap: Boolean(map) };
    model.harbors = map ? mapHarbors(map, pixel, size) : placeHarbors(model);
    Object.assign(model, seaGrid(model, hexes, map, pixel, vertices, vKey));
    return model;
  }

  // ---------- Zee voor boten ----------
  // Boten liggen op randen aan of in zee. Kustranden (rand met één landtegel) zitten al in model.edges;
  // randen in open zee staan apart in model.seaEdges (met eigen hoekpunten model.seaVertices), zodat
  // de rest van het spel (havens, kust, opbouw) alleen het land ziet.
  //   Editorkaart: alle zeevakken van de kaart (dus ook tussen eilanden).
  //   Standaardbord: de zeerand eromheen, alleen randen die aan de kust vastzitten.
  function seaGrid(model, hexes, map, pixel, landVertices, vKey) {
    const solid = new Set(hexes.map((h) => `${h.q},${h.r}`));
    const mapSea = new Set((map?.tiles ?? []).filter((t) => !LAND.has(t.terrain) && t.terrain !== MIST).map((t) => `${t.q},${t.r}`));
    const sea = new Map(); // "q,r" -> { q, r, full }
    for (const k of mapSea) { const [q, r] = k.split(",").map(Number); sea.set(k, { q, r, full: true }); }
    // Rand eromheen: om het land én (editorkaart) om de zeevakken van de kaart, zodat het randje
    // een volledige ring om de hele kaart is (geen gaten waar de kaart met zee eindigt)
    const ringOf = [...hexes, ...[...sea.values()]];
    for (const h of ringOf) {
      for (const [dq, dr] of DIRS) {
        const k = `${h.q + dq},${h.r + dr}`;
        if (!solid.has(k) && !sea.has(k)) sea.set(k, { q: h.q + dq, r: h.r + dr, full: false });
      }
    }
    const seaVertices = new Map(); // pixelsleutel -> vertex (alleen hoekpunten die niet aan land liggen)
    const vertexOf = (p) => {
      const k = vKey(p);
      if (landVertices.has(k)) return landVertices.get(k);
      if (!seaVertices.has(k)) seaVertices.set(k, { id: `v${landVertices.size + seaVertices.size}`, x: p.x, y: p.y, tileIds: [], sea: true });
      return seaVertices.get(k);
    };
    const landEdge = new Set(model.edges.map((e) => [e.a, e.b].sort().join("|")));
    const seaEdges = new Map();
    for (const h of sea.values()) {
      const pts = Hex.corners(pixel(h), model.size);
      for (let i = 0; i < 6; i++) {
        const p = pts[i], q = pts[(i + 1) % 6];
        const landP = landVertices.has(vKey(p)), landQ = landVertices.has(vKey(q));
        if (!h.full && !landP && !landQ) continue; // standaardbord: alleen randen vanaf de kust
        const a = vertexOf(p), b = vertexOf(q);
        const k = [a.id, b.id].sort().join("|");
        if (landEdge.has(k) || seaEdges.has(k)) continue; // kustrand: zit al in model.edges
        seaEdges.set(k, { id: `s${seaEdges.size}`, a: a.id, b: b.id, tileIds: [], sea: true });
      }
    }
    // Zeevakken (voor het lichte randje in render): editorkaart = de zeevakken + de rand rond het land,
    // standaardbord = de ring zee om het eiland
    const seaHexes = [...sea.values()].map((h) => ({ q: h.q, r: h.r, center: pixel(h) }));
    return { seaVertices: [...seaVertices.values()], seaEdges: [...seaEdges.values()], seaHexes };
  }

  // Havens uit de editor: op rand `dir` van landtegel (q, r), richting zee
  function mapHarbors(map, pixel, size) {
    const land = new Set((map.tiles ?? []).filter((t) => LAND.has(t.terrain)).map((t) => `${t.q},${t.r}`));
    const fort = new Set((map.tiles ?? []).filter((t) => t.terrain === "burcht").map((t) => `${t.q},${t.r}`));
    return (map.harbors ?? [])
      .filter((h) => land.has(`${h.q},${h.r}`) && DIRS[h.dir] && !touchesBurcht(h, (q, r) => fort.has(`${q},${r}`)))
      .map((h, i) => {
        const c = pixel(h);
        const n = pixel({ q: h.q + DIRS[h.dir][0], r: h.r + DIRS[h.dir][1] });
        const len = Math.hypot(n.x - c.x, n.y - c.y);
        const x = (c.x + n.x) / 2, y = (c.y + n.y) / 2;
        return { id: `h${i}`, tileId: `${h.q},${h.r}`, type: h.type, x, y, nx: (n.x - c.x) / len, ny: (n.y - c.y) / len, angle: Math.atan2(y, x), size };
      });
  }

  // ---------- Piratenburcht (js/burcht.js) ----------
  // Variant 1-6 = de havenpoort naar DIRS[variant - 1]. Ligt daar geen zee, dan de kant met de meeste vrije zee ervoor.
  // solid(q, r) = land of mist; geeft de richting, of -1 als de tegel nergens aan zee ligt.
  function burchtDir(q, r, solid, want = -1) {
    const open = (d, n) => !solid(q + DIRS[d][0] * n, r + DIRS[d][1] * n);
    if (want >= 0 && open(want, 1)) return want;
    let best = -1, top = 0;
    for (let d = 0; d < 6; d++) {
      if (!open(d, 1)) continue;
      const s = 1 + (open(d, 2) ? 1 + (open(d, 3) ? 0.5 : 0) : 0) + (open((d + 1) % 6, 1) ? 0.3 : 0) + (open((d + 5) % 6, 1) ? 0.3 : 0);
      if (s > top) { top = s; best = d; }
    }
    return best;
  }
  // Raakt de kustrand (q, r, dir) een burcht? Dan mag er geen haven of visgrond liggen. isFort(q, r) = daar ligt er een.
  const touchesBurcht = (e, isFort) => isFort(e.q, e.r) || [5, 1].some((k) => { const [dq, dr] = DIRS[(e.dir + k) % 6]; return isFort(e.q + dq, e.r + dr); });

  // ---------- Havens ----------
  // Kustranden (rand met maar één tegel), op hoek gesorteerd; daarvan worden er HARBOR_COUNT
  // gelijkmatig rond het eiland gekozen. Elke haven: midden van de rand + normaal naar zee.
  const HARBOR_COUNT = 9;

  function placeHarbors(model) {
    const vById = new Map(model.vertices.map((v) => [v.id, v]));
    const tById = new Map(model.tiles.map((t) => [t.id, t]));
    const coast = model.edges.filter((e) => e.tileIds.length === 1).map((e) => {
      const a = vById.get(e.a), b = vById.get(e.b), t = tById.get(e.tileIds[0]);
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      const len = Math.hypot(x - t.center.x, y - t.center.y);
      return { edgeId: e.id, tileId: t.id, x, y, nx: (x - t.center.x) / len, ny: (y - t.center.y) / len, angle: Math.atan2(y, x) };
    }).sort((p, q) => p.angle - q.angle);
    const step = coast.length / HARBOR_COUNT;
    const types = shuffle(["algemeen", "algemeen", "algemeen", "algemeen", "hout", "wol", "graan", "steen", "erts"]);
    // Twee havens mogen geen hoekpunt delen (er zit altijd minstens één kustrand tussen)
    const eById = new Map(model.edges.map((e) => [e.id, e]));
    const usedV = new Set();
    const out = [];
    for (let i = 0; i < HARBOR_COUNT; i++) {
      let idx = Math.floor(i * step + step / 2) % coast.length;
      for (let k = 0; k < coast.length; k++) {
        const e = eById.get(coast[(idx + k) % coast.length].edgeId);
        if (!usedV.has(e.a) && !usedV.has(e.b)) { idx = (idx + k) % coast.length; break; }
      }
      const c = coast[idx], e = eById.get(c.edgeId);
      usedV.add(e.a).add(e.b);
      out.push({ id: `h${i}`, type: types[i], ...c });
    }
    return out;
  }

  // Haven tekenen: houten steiger vanaf de rand (x, y) in richting (nx, ny), plus een rond bordje
  // op het land met het soort haven (3:1 of een plaatje van de grondstof). Gedeeld met de kaarteditor.
  // Geeft { pier, badge } terug, zodat de steiger onder en het bordje boven de tegels kan liggen.
  const HARBOR_TYPES = ["algemeen", "hout", "wol", "graan", "steen", "erts"];

  function ensureHarborDefs(svg) {
    if (svg.querySelector("#harbor-clip")) return;
    const defs = el("defs");
    const clip = el("clipPath", { id: "harbor-clip", clipPathUnits: "objectBoundingBox" });
    clip.append(el("circle", { cx: 0.5, cy: 0.5, r: 0.5 }));
    defs.append(clip);
    svg.prepend(defs);
  }

  // Twee steigers: vanaf beide hoekpunten van de rand (waar dorpen staan) recht de zee in.
  // PIER_T = afstand van het randmidden tot de hartlijn van een steiger (hoekpunt ligt op 0,5; 0,34 houdt de steiger op het rechte stuk van de rand, anders snijdt de schuine tegelrand hem scheef af).
  const PIER_T = 0.34;

  function drawHarbor({ x, y, nx, ny, type }, { size = 1, cls = "harbor" } = {}) {
    const s = size;
    const deg = (Math.atan2(ny, nx) * 180) / Math.PI;
    const pier = el("g", { class: `${cls} harbor-pier`, transform: `translate(${x} ${y}) rotate(${deg})` });
    for (const side of [-1, 1]) {
      const cy = side * PIER_T * s;
      pier.append(el("rect", { class: "pier-post", x: 0.30 * s, y: cy - 0.07 * s, width: 0.05 * s, height: 0.14 * s, rx: 0.01 * s }));
      pier.append(el("rect", { class: "pier", x: -0.04 * s, y: cy - 0.045 * s, width: 0.40 * s, height: 0.09 * s, rx: 0.01 * s }));
      for (let i = 0; i < 6; i++) {
        const px = (-0.01 + i * 0.06) * s;
        pier.append(el("line", { class: "pier-plank", x1: px, y1: cy - 0.045 * s, x2: px, y2: cy + 0.045 * s }));
      }
    }
    if (!type) return { pier, badge: null };

    // Bordje midden op de rand, tussen de steigers, rechtop (niet meegedraaid)
    const R = 0.17 * s;
    const bx = x + nx * 0.03 * s, by = y + ny * 0.03 * s;
    const badge = el("g", { class: `${cls} harbor-badge`, "data-type": type, transform: `translate(${bx} ${by})` });
    badge.append(el("circle", { class: "harbor-badge-shadow", cx: 0.015 * s, cy: 0.025 * s, r: R }));
    if (type === "algemeen") {
      badge.append(el("circle", { class: "harbor-badge-disc", r: R }));
      const t = el("text", { class: "harbor-badge-text", y: 0.004 * s });
      t.textContent = "3:1";
      badge.append(t);
    } else {
      badge.append(el("image", {
        href: `${TILE_PATH}${type}_1.webp`, x: -R, y: -R, width: 2 * R, height: 2 * R,
        preserveAspectRatio: "xMidYMid slice", "clip-path": "url(#harbor-clip)",
      }));
      badge.append(el("circle", { class: "harbor-badge-ring", r: R }));
      const t = el("text", { class: "harbor-badge-ratio", y: R + 0.06 * s });
      t.textContent = "2:1";
      badge.append(t);
    }
    return { pier, badge };
  }

  // ---------- Terrein ----------
  // Tegelafbeeldingen: assets/tiles/land/<type>_<variant>.webp (flat-top, bijgesneden op de zeshoek).
  // Goud, meer en vulkaan zijn er al als afbeelding; die zet de mapgenerator later in.
  const TILE_PATH = "assets/tiles/land/";
  const VARIANTS = 6;
  const BASE_MIX = { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 }; // 19 tegels

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Tijdelijk: willekeurige verdeling (de gebalanceerde mapgenerator komt later)
  function assignRandomTerrain(model, mix = BASE_MIX) {
    const bag = shuffle(Object.entries(mix).flatMap(([type, n]) => Array(n).fill(type)));
    model.tiles.forEach((t, i) => {
      t.terrain = bag[i % bag.length];
      t.variant = 1 + Math.floor(Math.random() * VARIANTS);
    });
  }

  // Nummerfiches: 2–12 zonder 7, elk getal twee keer behalve 2 en 12. Geen 6 en 8 naast elkaar.
  // Tegels zonder opbrengst (woestijn, meer) krijgen geen fiche. De vulkaan wel: hij geeft een grondstof naar
  // keuze en barst uit als zijn getal valt (js/volcano.js).
  const NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  const NO_NUMBER = new Set(["woestijn", "meer", "burcht", MIST]); // mist krijgt pas een fiche bij het onthullen

  function assignNumbers(model) {
    const hot = (t) => t.number === 6 || t.number === 8;
    const neighbours = (t) => model.tiles.filter((o) => o !== t && Hex.distance(o, t) === 1);
    for (let attempt = 0; attempt < 500; attempt++) {
      const bag = shuffle([...NUMBERS]);
      let k = 0;
      model.tiles.forEach((t) => { t.number = NO_NUMBER.has(t.terrain) ? null : bag[k++ % bag.length]; });
      if (!model.tiles.some((t) => hot(t) && neighbours(t).some(hot))) return;
    }
  }

  // Waarschijnlijkheid als stipjes: 2/12 = 1 … 6/8 = 5
  const pips = (n) => 6 - Math.abs(7 - n);

  function renderToken(t) {
    const g = el("g", { class: "token", "data-tile": t.id, transform: `translate(${t.center.x} ${t.center.y})` });
    const inner = el("g", { class: "token-inner" });
    const hot = t.number === 6 || t.number === 8;
    inner.append(el("circle", { class: "token-shadow", cx: 0.025, cy: 0.04, r: 0.3 }));
    inner.append(el("circle", { class: "token-disc", r: 0.3 }));
    const num = el("text", { class: `token-num${hot ? " hot" : ""}`, x: 0, y: -0.035 });
    num.textContent = t.number;
    inner.append(num);
    const n = pips(t.number);
    for (let k = 0; k < n; k++) {
      inner.append(el("circle", { class: `token-pip${hot ? " hot" : ""}`, cx: (k - (n - 1) / 2) * 0.05, cy: 0.165, r: 0.017 }));
    }
    g.append(inner);
    return g;
  }

  // Terrein, variant en fiche van een tegel opnieuw neerleggen (Dwaalbos: twee tegels omgewisseld; Slapende Reus: fiches gehusseld)
  function refreshTile(svg, tokenSvg, t) {
    const g = svg.querySelector(`.tile[data-tile="${t.id}"]`);
    if (g) { g.dataset.terrain = t.terrain; g.querySelector("image")?.setAttribute("href", `${TILE_PATH}${t.terrain}_${t.variant}.webp`); }
    const old = tokenSvg.querySelector(`.token[data-tile="${t.id}"]`);
    if (!old || t.number == null) return;
    const inner = renderToken(t).querySelector(".token-inner"); // de groep zelf blijft (anders faden de fiches opnieuw in)
    old.querySelector(".token-inner").replaceWith(inner);
    inner.animate([{ transform: "scale(1)" }, { transform: "scale(1.22)" }, { transform: "scale(1)" }], { duration: 500, easing: "ease-out" });
  }

  // Tegel van soort veranderd (testconsole): ook de plek van het plaatje (de burcht zet er zijn eigen grond onder) en
  // een fiche dat erbij komt of juist weggaat
  function layTile(svg, tokenSvg, model, t) {
    const w = 2 * model.size * 1.004, h = Math.sqrt(3) * model.size * 1.004;
    const img = svg.querySelector(`.tile[data-tile="${t.id}"] image`);
    if (img) for (const [k, v] of [["x", t.center.x - w / 2], ["y", t.center.y - h / 2], ["width", w], ["height", h]]) img.setAttribute(k, v);
    tokenSvg.querySelector(`.token[data-tile="${t.id}"]`)?.remove();
    if (t.number != null || t.terrain === LAKE) {
      const tok = t.number != null ? renderToken(t) : renderLakeToken(t);
      tok.style.setProperty("--ring", t.ring);
      tokenSvg.querySelector("#layer-tokens").append(tok);
    }
    refreshTile(svg, tokenSvg, t);
  }

  // ---------- Meer: vier kleine fiches (2, 3, 12, 11) ----------
  // Gooit iemand een van die getallen, dan krijgt elk dorp aan het meer 1 viskaart en elke stad 2
  // (js/cards.js). Het meer telt dan mee als "gegooide tegel" (lichtdans, markering).
  const LAKE = "meer";
  const LAKE_NUMBERS = [2, 3, 12, 11];
  const LAKE_SPOTS = [[-0.235, -0.2], [0.235, -0.2], [-0.235, 0.2], [0.235, 0.2]]; // 2 3 boven, 12 11 onder
  const hits = (t, sum) => t.number === sum || (t.terrain === LAKE && LAKE_NUMBERS.includes(sum));

  function renderLakeToken(t) {
    const g = el("g", { class: "token token-lake", "data-tile": t.id, transform: `translate(${t.center.x} ${t.center.y})` });
    const inner = el("g", { class: "token-inner" });
    LAKE_NUMBERS.forEach((n, i) => {
      const [x, y] = LAKE_SPOTS[i];
      const m = el("g", { class: "lake-num", "data-n": n, transform: `translate(${x} ${y})` });
      m.append(el("circle", { class: "token-shadow", cx: 0.016, cy: 0.026, r: 0.15 }));
      m.append(el("circle", { class: "lake-ring", r: 0.19 }));
      m.append(el("circle", { class: "token-disc lake-disc", r: 0.15 }));
      const num = el("text", { class: "token-num lake-text", x: 0, y: -0.02 });
      num.textContent = n;
      m.append(num);
      const p = pips(n);
      for (let k = 0; k < p; k++) m.append(el("circle", { class: "token-pip", cx: (k - (p - 1) / 2) * 0.035, cy: 0.09, r: 0.011 }));
      inner.append(m);
    });
    g.append(inner);
    return g;
  }

  // ---------- Mist ----------
  // De mist zelf tekent js/mist.js (canvas #mist boven de tegels); hier alleen model, klikvlak en onthullen.

  // Fiche voor een onthulde misttegel: willekeurig uit de gewone reeks, geen 6/8 naast een 6/8
  function revealNumber(model, t) {
    const hotNext = model.tiles.some((o) => o !== t && Hex.distance(o, t) === 1 && (o.number === 6 || o.number === 8));
    const pool = NUMBERS.filter((n) => !hotNext || (n !== 6 && n !== 8));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Misttegel onthullen: terrein (basistegel of goud) + variant + fiche kiezen, de mist laten optrekken
  // en het fiche laten verschijnen. Geeft de onthulde tegel terug (of null).
  const MIST_LIFT_MS = 2600;

  function revealMist(svg, tokenSvg, model, tileId) {
    const t = model.tiles.find((x) => x.id === tileId);
    if (!t || t.terrain !== MIST) return null;
    t.terrain = MIST_REVEALS[Math.floor(Math.random() * MIST_REVEALS.length)];
    t.variant = 1 + Math.floor(Math.random() * VARIANTS);
    t.number = revealNumber(model, t);

    const g = svg.querySelector(`.tile[data-tile="${tileId}"]`);
    if (g) {
      const s = model.size, w = 2 * s * 1.004, h = Math.sqrt(3) * s * 1.004;
      g.dataset.terrain = t.terrain;
      const img = el("image", {
        class: "mist-revealed", href: `${TILE_PATH}${t.terrain}_${t.variant}.webp`,
        x: t.center.x - w / 2, y: t.center.y - h / 2, width: w, height: h, preserveAspectRatio: "none",
      });
      // Daarna een gewone tegel: de animatie hield anders filter: none vast en dan dimt de lichtdans hem nooit
      img.addEventListener("animationend", () => img.classList.remove("mist-revealed"), { once: true });
      g.append(img);
    }
    // De mist zelf trekt op in js/mist.js (Mist.lift, vanuit main.js)
    const layer = (tokenSvg || svg).querySelector("#layer-tokens");
    if (layer && t.number != null) {
      const tok = renderToken(t);
      tok.style.setProperty("--ring", t.ring);
      tok.classList.add("token-reveal");
      layer.append(tok);
      // Daarna een gewoon fiche (de lichtdans moet het weer kunnen laten opspringen)
      setTimeout(() => {
        tok.style.animation = "none";
        tok.style.opacity = "1";
        tok.classList.remove("token-reveal");
      }, MIST_LIFT_MS + 200);
    }
    return t;
  }

  // ---------- Gegooide tegels ----------
  // Na de lichtdans blijven de tegels met het gegooide getal gemarkeerd: een rustige lichte rand die
  // langzaam een beetje in en uit fadet (CSS .rolled-ring). Leeg (ids = []) = markering vervaagt.
  function setRolled(svg, model, ids = [], sum = null) {
    // Op het meer licht alleen het kleine fiche met het gegooide getal op
    svg.querySelectorAll(".lake-num").forEach((m) => m.classList.toggle("hit", ids.length > 0 && Number(m.dataset.n) === sum));
    let layer = svg.querySelector("#layer-rolled");
    if (!layer) {
      // In de fiche-SVG (boven tegels, mist, weer en lichtlaag), net onder de fiches
      layer = el("g", { id: "layer-rolled" });
      const tokens = svg.querySelector("#layer-tokens");
      if (tokens) tokens.before(layer); else svg.append(layer);
    }
    layer.querySelectorAll(".rolled-ring:not(.out)").forEach((r) => {
      r.classList.add("out");
      setTimeout(() => r.remove(), 900);
    });
    for (const id of ids) {
      const t = model.tiles.find((x) => x.id === id);
      if (!t) continue;
      const points = Hex.corners(t.center, 0.94 * model.size).map((c) => `${c.x},${c.y}`).join(" ");
      const ring = el("g", { class: "rolled-ring", "data-tile": id });
      ring.append(
        el("polygon", { class: "rolled-fill", points }),  // zacht licht over de hele tegel
        el("polygon", { class: "rolled-glow", points }),  // brede gloed langs de rand
        el("polygon", { class: "rolled-line", points }),  // heldere rand
      );
      layer.append(ring);
    }
  }

  function el(name, attrs = {}) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }

  // Randje om de zeevakken als SVG-pad (ook naar de hosttelefoon): elke rand één keer, niet de randen
  // aan land/mist (die zijn al de rand van de tegel)
  function seaGridPath(model) {
    if (!model.seaHexes?.length) return "";
    const key = (p) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
    const landEdges = new Set();
    for (const t of model.tiles) {
      for (let i = 0; i < 6; i++) landEdges.add([key(t.corners[i]), key(t.corners[(i + 1) % 6])].sort().join("|"));
    }
    const seen = new Set();
    let d = "";
    for (const hx of model.seaHexes) {
      const pts = Hex.corners(hx.center, model.size);
      for (let i = 0; i < 6; i++) {
        const a = pts[i], b = pts[(i + 1) % 6];
        const k = [key(a), key(b)].sort().join("|");
        if (seen.has(k) || landEdges.has(k)) continue;
        seen.add(k);
        d += `M${a.x.toFixed(3)} ${a.y.toFixed(3)}L${b.x.toFixed(3)} ${b.y.toFixed(3)}`;
      }
    }
    return d;
  }

  // tokenSvg (optioneel): aparte SVG met dezelfde viewBox voor de nummerfiches, zodat er een
  // lichtlaag tussen tegels en fiches kan liggen.
  function render(svg, model, { padding = 0.6, tokenSvg = null } = {}) {
    const { minX, maxX, minY, maxY } = model.bounds;
    const p = padding * model.size;
    const viewBox = `${minX - p} ${minY - p} ${maxX - minX + 2 * p} ${maxY - minY + 2 * p}`;
    svg.setAttribute("viewBox", viewBox);
    svg.replaceChildren();
    if (tokenSvg) { tokenSvg.setAttribute("viewBox", viewBox); tokenSvg.replaceChildren(); }

    const tileLayer = el("g", { id: "layer-tiles" });
    const harborLayer = el("g", { id: "layer-harbors" });
    const badgeLayer = el("g", { id: "layer-harbor-badges" });
    const decorLayer = el("g", { id: "layer-decor" });
    ensureHarborDefs(svg);

    // Steiger: houten pier vanaf de kust de zee in (de bootjes leggen ernaast aan); bordje boven de tegels
    for (const h of model.harbors) {
      const { pier, badge } = drawHarbor(h, { size: model.size });
      pier.dataset.harbor = h.id;
      harborLayer.append(pier);
      if (badge) badgeLayer.append(badge);
    }
    const tokenLayer = el("g", { id: "layer-tokens" });
    const debugLayer = el("g", { id: "layer-debug", class: "debug" });

    const s = model.size;
    const w = 2 * s * 1.004;            // flat-top: breedte = 2 × straal (heel licht groter: geen naadjes)
    const h = Math.sqrt(3) * s * 1.004; // hoogte = √3 × straal

    for (const d of model.decor ?? []) {
      decorLayer.append(el("image", { class: "tile-decor", href: d.src, x: d.center.x - w / 2, y: d.center.y - h / 2, width: w, height: h, preserveAspectRatio: "none" }));
    }

    for (const t of model.tiles) {
      const g = el("g", { class: "tile", "data-tile": t.id, style: `--ring: ${t.ring}` });
      g.append(el("polygon", { points: t.corners.map((c) => `${c.x},${c.y}`).join(" ") })); // terugval zonder afbeelding (bij mist: klikvlak)
      if (t.terrain === MIST) {
        g.dataset.terrain = MIST; // de mist zelf staat in #layer-mist
      } else if (t.terrain) {
        g.dataset.terrain = t.terrain;
        g.append(el("image", {
          href: `${TILE_PATH}${t.terrain}_${t.variant}.webp`,
          x: t.center.x - w / 2,
          y: t.center.y - h / 2,
          width: w,
          height: h,
          preserveAspectRatio: "none",
        }));
      }
      tileLayer.append(g);
      if (t.number != null || t.terrain === LAKE) {
        const tok = t.number != null ? renderToken(t) : renderLakeToken(t);
        tok.style.setProperty("--ring", t.ring);
        tokenLayer.append(tok);
      }
      const label = el("text", { class: "tile-label", x: t.center.x, y: t.center.y });
      label.textContent = t.id;
      debugLayer.append(label);
    }

    // Zeevakken: heel subtiel randje, zodat je ziet welke vakken zee zijn (waar boten kunnen liggen).
    // Elke rand één keer; randen aan land/mist niet (die zijn al de rand van de tegel).
    const seaGridLayer = el("g", { id: "layer-sea-grid" });
    const seaD = seaGridPath(model);
    if (seaD) seaGridLayer.append(el("path", { class: "sea-grid", d: seaD }));

    for (const v of model.vertices) {
      debugLayer.append(el("circle", { class: "vertex", cx: v.x, cy: v.y, r: 0.05 * model.size, "data-vertex": v.id }));
    }

    if (tokenSvg) { svg.append(seaGridLayer, decorLayer, harborLayer, tileLayer, badgeLayer, debugLayer); tokenSvg.append(tokenLayer); }
    else svg.append(seaGridLayer, decorLayer, harborLayer, tileLayer, badgeLayer, tokenLayer, debugLayer);
  }

  return {
    createModel, burchtDir, touchesBurcht, render, seaGridPath, assignRandomTerrain, assignNumbers, drawHarbor, ensureHarborDefs, refreshTile, layTile, revealMist, setRolled,
    HARBOR_TYPES, PIER_T, LAND, DIRS, MIST, MIST_LIFT_MS, LAKE_NUMBERS, hits,
  };
})();
