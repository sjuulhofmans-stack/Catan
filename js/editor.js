// Kaarteditor: een rooster van zeshoeken (max. 12 breed × 11 hoog) dat je vult met land en zee,
// met havens op de randen van het land. Volle kaarten kun je opslaan als eigen scenario en spelen.
// Werkkaart in localStorage (STORAGE_KEY), eigen scenario's in SCENARIO_KEY; "Spelen" zet de kaart
// in PLAY_MAP_KEY en opent index.html#spelen (main.js leest hem daar).
const Editor = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const STORAGE_KEY = "hexbord-editor-map";
  const SCENARIO_KEY = "hexbord-scenarios";
  const PLAY_MAP_KEY = "hexbord-play-map";
  const SIZE = 1;
  const SQRT3 = Math.sqrt(3);

  // Roostergrootte: kolommen (breed) × rijen (hoog)
  // Max. 12 × 11: past bij echte tegelmaat (9 × 7,8 cm) op een tafel van 98 cm met een 16:9-beamer
  const MIN_W = 3, MAX_W = 12, MIN_H = 3, MAX_H = 11;
  const DEFAULT_GRID = { q0: 0, q1: 4, row0: 0, row1: 3 }; // 5 × 4
  // Grens van de WebGL-zee-shader (uTiles[64]); de lichte zee (standaard, geen WebGL) heeft geen grens
  const SHADER_MAX_LAND = 64;
  const maxLand = () => (typeof Sea !== "undefined" && Sea.mode && Sea.mode !== "lite" ? SHADER_MAX_LAND : Infinity);

  // Buurrichtingen (flat-top), index i = stand i+1: 1 boven, 2 rechtsboven, … 6 linksboven
  const DIRS = Board.DIRS;

  // Tegelcatalogus, in vier groepen: basis (5 grondstoffen), speciaal, zee, havens
  //   land:   6 varianten (willekeurig, scroll wisselt)
  //   sea:    zee, doorzichtig (de bewegende zee eronder blijft zichtbaar)
  //   harbor: geen tegel maar een steiger op de rand van een landtegel
  // Kusttegels bestaan niet meer in de editor: oude kaarten krijgen daar zee voor in de plaats (zie load).
  const TILES = [
    ...[
      ["hout", "Hout"], ["wol", "Wol"], ["graan", "Graan"], ["steen", "Steen"], ["erts", "Erts"],
    ].map(([id, name]) => ({ id, name, kind: "land", count: 6, group: "basis" })),
    ...[
      ["goud", "Goud"], ["woestijn", "Woestijn"], ["meer", "Meer"], ["vulkaan", "Vulkaan"], ["dwaalbos", "Dwaalbos"], ["reus", "Reus"], ["burcht", "Burcht"], ["roulette", "Roulette"], ["honing", "Honing"],
    ].map(([id, name]) => ({ id, name, kind: "land", count: 6, group: "speciaal" })),
    // Mist: verborgen tegel; in het spel trekt de mist op en ligt er een basistegel of goud onder
    { id: "mist", name: "Mist", kind: "mist",  count: 1,  group: "speciaal" },
    { id: "zee",  name: "Zee",  kind: "sea",   count: 1,  group: "haven" },
    ...[
      ["algemeen", "3:1"], ["hout", "Hout"], ["wol", "Wol"], ["graan", "Graan"], ["steen", "Steen"], ["erts", "Erts"],
    ].map(([type, name]) => ({ id: `haven_${type}`, type, name, kind: "harbor", group: "haven" })),
    // Visgrond: geen tegel maar een haak in zee om de buitenhoek van een landtegel (js/fishgrounds.js)
    { id: "visgrond", name: "Vis", kind: "fish", group: "haven" },
    // Schat: geen tegel maar een kruising in zee (alleen zee eromheen); in het spel verborgen tot een boot hem vindt
    { id: "schat", name: "Schat", kind: "treasure", group: "haven" },
  ];
  const TILE = Object.fromEntries(TILES.map((t) => [t.id, t]));
  const ROTATES = (id) => TILE[id]?.kind === "coast";
  const isHarborSel = () => TILE[selected]?.kind === "harbor";
  const isFishSel = () => TILE[selected]?.kind === "fish";
  const isTreasureSel = () => TILE[selected]?.kind === "treasure";
  const isEdgeSel = () => isHarborSel() || isFishSel() || isTreasureSel(); // gereedschap op randen/hoekpunten, niet op de vakken

  function tileSrc(id, variant) {
    const t = TILE[id];
    if (t.kind === "land") return `assets/tiles/land/${id}_${variant}.webp`;
    if (t.kind === "mist") return "assets/tiles/mist.svg";
    if (t.kind === "coast") return variant <= 6 ? `assets/tiles/zee/kust1_${variant}.webp` : `assets/tiles/zee/kust2_${variant - 6}.webp`;
    return null;
  }

  const W = 2 * SIZE * 1.004;            // zelfde maat als in board.js (geen naadjes)
  const H = SQRT3 * SIZE * 1.004;

  const $ = (id) => document.getElementById(id);
  const svg = $("ed-board");

  let grid = { ...DEFAULT_GRID };
  let extra = new Set();   // losse vakken buiten het rooster ("q,r")
  let cells = new Map();   // key -> { q, r, key, center, g, tile }
  let placed = new Map();  // key -> { terrain, variant, auto }
  let harbors = new Map(); // "q,r,dir" -> { q, r, dir, type, nodes }
  let fishgrounds = new Map(); // "q,r,dir" -> { q, r, dir, node }: haak om de hoek tussen rand dir en dir+1
  let hoverFish = null;
  let treasures = new Map(); // "x,y" (hoekpunt, afgerond) -> { q, r, c, node }: hoek c van vak (q, r)
  let hoverTreasure = null;
  let mapName = "";        // naam van het geladen/opgeslagen scenario
  let dirty = false;       // aangepast sinds laden/opslaan
  let previewing = null;   // scenario bekijken: { backup, dirty, name, map } (werkkaart blijft bewaard)
  let selected = null;     // tegel-id of null
  let drag = null;         // null | "place" | "erase"
  let hoverKey = null;
  let hoverEdge = null;

  // Telefoon (zelfde grens als css/editor-phone.css): kaart groot in beeld, tegels in drie tabbladen, gum, ongedaan maken,
  // +/− alleen in de stand Bord, en vegen/knijpen met de vingers
  const phoneMq = matchMedia("(max-aspect-ratio: 4/5) and (max-width: 600px), (max-height: 500px) and (min-aspect-ratio: 4/5)");
  const phone = () => phoneMq.matches;
  let sizing = false;      // telefoon: stand Bord (vakken, rijen en kolommen erbij of eraf)
  let status = "", statusWarn = false; // wat er nog moet voor de kaart speelbaar is (regel boven het bord op de telefoon)

  let layerCells, layerTiles, layerPiers, layerBadges, layerFx, layerCtl, ghost, ghostWater, ghostHarbor, hoverRing;
  let layerFish, ghostFish, layerTreasure, ghostTreasure, layerAdd;

  // ---------- Hulpjes ----------
  function el(name, attrs = {}) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }

  const pointsOf = (corners) => corners.map((c) => `${c.x},${c.y}`).join(" ");
  const keyOf = (q, r) => `${q},${r}`;
  const neighborKey = (cell, i) => keyOf(cell.q + DIRS[i][0], cell.r + DIRS[i][1]);
  const isLand = (key) => TILE[placed.get(key)?.terrain]?.kind === "land";
  // Land of mist (mist wordt in het spel land): telt mee voor de max. en een haven mag er niet naar wijzen
  const isSolidKind = (terrain) => ["land", "mist"].includes(TILE[terrain]?.kind);
  const isSolid = (key) => isSolidKind(placed.get(key)?.terrain);
  const landCount = () => [...placed.values()].filter((t) => isSolidKind(t.terrain)).length;

  // Offset-rijen: kolom q, rij = r + floor(q/2). Oneven kolommen liggen een halve tegel lager.
  const rowOf = (q, r) => r + Math.floor(q / 2);
  const rOf = (q, row) => row - Math.floor(q / 2);
  const gridW = (g = grid) => g.q1 - g.q0 + 1;
  const gridH = (g = grid) => g.row1 - g.row0 + 1;
  const inGrid = (q, r, g = grid) => q >= g.q0 && q <= g.q1 && rowOf(q, r) >= g.row0 && rowOf(q, r) <= g.row1;

  function gridHexes(g = grid) {
    const out = [];
    for (let q = g.q0; q <= g.q1; q++) {
      for (let row = g.row0; row <= g.row1; row++) out.push({ q, r: rOf(q, row) });
    }
    return out;
  }

  // Alle vakken: het rechthoekige rooster plus losse vakken (extra). De max. 12 × 11 geldt voor alles samen.
  const parseKey = (key) => { const [q, r] = key.split(",").map(Number); return { q, r }; };
  function cellHexes(g = grid, ex = extra) {
    const out = gridHexes(g);
    for (const key of ex) { const h = parseKey(key); if (!inGrid(h.q, h.r, g)) out.push(h); }
    return out;
  }
  function spanOf(hexes) {
    const qs = hexes.map((h) => h.q), rows = hexes.map((h) => rowOf(h.q, h.r));
    return { w: Math.max(...qs) - Math.min(...qs) + 1, h: Math.max(...rows) - Math.min(...rows) + 1 };
  }
  const fitsMax = (hexes) => { const s = spanOf(hexes); return s.w <= MAX_W && s.h <= MAX_H; };

  // Vrije plekken naast een vak waar een los vak bij kan (binnen de 12 × 11)
  function addSlots(hexes = cellHexes()) {
    const have = new Set(hexes.map((h) => keyOf(h.q, h.r)));
    const qs = hexes.map((h) => h.q), rows = hexes.map((h) => rowOf(h.q, h.r));
    const qMin = Math.min(...qs), qMax = Math.max(...qs), rMin = Math.min(...rows), rMax = Math.max(...rows);
    const out = new Map();
    for (const h of hexes) {
      for (const [dq, dr] of DIRS) {
        const q = h.q + dq, r = h.r + dr, key = keyOf(q, r);
        if (have.has(key) || out.has(key)) continue;
        const row = rowOf(q, r);
        if (Math.max(qMax, q) - Math.min(qMin, q) + 1 > MAX_W) continue;
        if (Math.max(rMax, row) - Math.min(rMin, row) + 1 > MAX_H) continue;
        out.set(key, { q, r });
      }
    }
    return [...out.values()];
  }

  const isComplete = () => cells.size > 0 && placed.size === cells.size;
  // Bijzondere tegels: hoogstens zoveel per kaart (gebruikerswens)
  const MAX_PER_MAP = { dwaalbos: 3, reus: 3, burcht: 1, roulette: 3, honing: 2 };
  const countOf = (terrain) => [...placed.values()].filter((t) => t.terrain === terrain).length;
  const atMax = (terrain) => terrain in MAX_PER_MAP && countOf(terrain) >= MAX_PER_MAP[terrain];
  // Piratenburcht: moet aan zee liggen (een leeg vak telt nog als zee); de poort draait vanzelf naar het water
  const burchtDirAt = (q, r, want = -1) => Board.burchtDir(q, r, (a, b) => isSolid(keyOf(a, b)), want);
  const fortCell = () => { for (const [key, t] of placed) if (t.terrain === "burcht") return { ...cells.get(key), key, t }; return null; };
  const fortStuck = () => { const f = fortCell(); return Boolean(f) && burchtDirAt(f.q, f.r) < 0; };
  const FORT_MSG = "De Piratenburcht moet aan zee liggen";
  const isFort = (q, r) => placed.get(keyOf(q, r))?.terrain === "burcht";
  const atFort = (e) => Board.touchesBurcht(e, isFort); // haven of visgrond tegen de Piratenburcht aan mag niet
  const hasDesert = () => [...placed.values()].some((t) => t.terrain === "woestijn");
  const DESERT_MSG = "Leg minstens één woestijn: zonder woestijn kun je niet opslaan of spelen";
  let missingDesert = false; // vorige stand, voor de melding bij het volmaken
  let fortWasStuck = false;

  // ---------- Opslaan / laden ----------
  function serialize() {
    return {
      version: 2,
      name: mapName || undefined,
      grid: { ...grid },
      ...(extra.size ? { extra: [...extra].map(parseKey) } : {}),
      tiles: [...placed].map(([key, t]) => {
        const [q, r] = key.split(",").map(Number);
        return { q, r, terrain: t.terrain, variant: t.variant, ...(ROTATES(t.terrain) && !t.auto ? { auto: false } : {}) };
      }),
      harbors: [...harbors.values()].map(({ q, r, dir, type }) => ({ q, r, dir, type })),
      fishgrounds: [...fishgrounds.values()].map(({ q, r, dir, inner }) => ({ q, r, dir, ...(inner ? { inner: true } : {}) })),
      // Zonder gelegde schatten legt het spel er zelf een paar (veld ontbreekt dan)
      ...(treasures.size ? { treasures: [...treasures.values()].map(({ q, r, c }) => ({ q, r, c })) } : {}),
    };
  }

  function save() {
    if (previewing) return; // een scenario bekijken mag de werkkaart niet overschrijven
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...serialize(), dirty })); } catch { /* privémodus e.d. */ }
    clearTimeout(undoTimer);
    undoTimer = setTimeout(remember, 300);
  }

  // ---------- Ongedaan maken (knop op de telefoon) ----------
  // Elke tik, veeg of knop is één stap: remember() komt na een veeg (pointerup) of als het 0,3 s stil is
  const UNDO_MAX = 60;
  let undoSteps = [], undoLast = null, undoTimer = 0;
  function remember() {
    clearTimeout(undoTimer);
    if (previewing || drag) return;
    const now = JSON.stringify(serialize());
    if (now === undoLast) return;
    if (undoLast !== null) undoSteps.push(undoLast);
    if (undoSteps.length > UNDO_MAX) undoSteps.shift();
    undoLast = now;
    $("ed-undo").disabled = !undoSteps.length;
  }

  function undo() {
    if (previewing) return;
    remember();
    if (!undoSteps.length) return;
    undoLast = undoSteps.pop();
    const shape = () => JSON.stringify([grid, [...extra]]), before = shape(), view = vb;
    load(JSON.parse(undoLast));
    dirty = true;
    buildBoard();
    // Meteen neerzetten, zonder de opkomst van een nieuwe kaart
    for (const c of cells.values()) { c.g.style.animation = "none"; c.g.style.opacity = "1"; c.tile?.classList.remove("drop"); }
    if (shape() === before) { vb = view; applyView(); } // ingezoomd blijven
    save();
    $("ed-undo").disabled = !undoSteps.length;
  }

  function clampGrid(g) {
    const n = (v, d) => (Number.isFinite(v) ? Math.round(v) : d);
    const out = { q0: n(g.q0, 0), q1: n(g.q1, 4), row0: n(g.row0, 0), row1: n(g.row1, 3) };
    if (out.q1 < out.q0 + MIN_W - 1) out.q1 = out.q0 + MIN_W - 1;
    if (out.q1 > out.q0 + MAX_W - 1) out.q1 = out.q0 + MAX_W - 1;
    if (out.row1 < out.row0 + MIN_H - 1) out.row1 = out.row0 + MIN_H - 1;
    if (out.row1 > out.row0 + MAX_H - 1) out.row1 = out.row0 + MAX_H - 1;
    return out;
  }

  // Oude kaarten (versie 1, bordvormen als kolomlengtes) omzetten
  function shapeHexes(columns) {
    const mid = (columns.length - 1) / 2;
    const out = [];
    columns.forEach((len, i) => {
      const q = i - mid;
      const start = Math.ceil(-(len - 1) / 2 - q / 2);
      for (let r = start; r < start + len; r++) out.push({ q, r });
    });
    return out;
  }

  // Losse vakken uit een opgeslagen kaart (alleen die buiten het rooster)
  function extraOf(map, g) {
    const out = new Set();
    for (const h of Array.isArray(map?.extra) ? map.extra : []) {
      if (Number.isInteger(h?.q) && Number.isInteger(h?.r) && !inGrid(h.q, h.r, g)) out.add(keyOf(h.q, h.r));
    }
    return out;
  }

  function load(data) {
    placed = new Map();
    harbors = new Map();
    fishgrounds = new Map();
    for (const f of Array.isArray(data?.fishgrounds) ? data.fishgrounds : []) {
      if (DIRS[f.dir]) { const nf = { q: f.q, r: f.r, dir: f.dir, ...(f.inner ? { inner: true } : {}) }; fishgrounds.set(fishKey(nf), nf); }
    }
    treasures = new Map();
    for (const t of Array.isArray(data?.treasures) ? data.treasures : []) {
      if (Number.isInteger(t.c) && t.c >= 0 && t.c < 6) treasures.set(treasureKey(t), { q: t.q, r: t.r, c: t.c });
    }
    mapName = typeof data?.name === "string" ? data.name : "";
    dirty = Boolean(data?.dirty);
    const tiles = Array.isArray(data?.tiles) ? data.tiles : [];

    if (data?.grid) {
      grid = clampGrid(data.grid);
    } else if (Array.isArray(data?.columns) || tiles.length) {
      // Versie 1: rooster rond de gelegde tegels (of de oude bordvorm)
      const hexes = tiles.length ? tiles : shapeHexes(data.columns);
      const qs = hexes.map((h) => h.q), rows = hexes.map((h) => rowOf(h.q, h.r));
      grid = clampGrid({ q0: Math.min(...qs), q1: Math.max(...qs), row0: Math.min(...rows), row1: Math.max(...rows) });
    } else {
      grid = { ...DEFAULT_GRID };
    }
    extra = extraOf(data, grid);

    const oldHarbors = [];
    for (const t of tiles) {
      if (!inGrid(t.q, t.r) && !extra.has(keyOf(t.q, t.r))) continue;
      // Versie 1 had havens als hele tegels (stand = richting van de steiger naar het land)
      if (String(t.terrain).startsWith("haven_")) {
        oldHarbors.push(t);
        placed.set(keyOf(t.q, t.r), { terrain: "zee", variant: 1, auto: true });
        continue;
      }
      // Kusttegels zijn vervallen: wordt zee
      if (t.terrain === "kust") { placed.set(keyOf(t.q, t.r), { terrain: "zee", variant: 1, auto: true }); continue; }
      const def = TILE[t.terrain];
      if (!def || def.kind === "harbor") continue;
      const variant = Math.min(def.count, Math.max(1, t.variant | 0 || 1));
      placed.set(keyOf(t.q, t.r), { terrain: t.terrain, variant, auto: t.auto !== false });
    }
    for (const t of oldHarbors) {
      const i = ((t.variant | 0) - 1 + 6) % 6;
      const land = { q: t.q + DIRS[i][0], r: t.r + DIRS[i][1] };
      const type = String(t.terrain).slice(6);
      if (isLand(keyOf(land.q, land.r))) harbors.set(`${land.q},${land.r},${(i + 3) % 6}`, { q: land.q, r: land.r, dir: (i + 3) % 6, type });
    }
    for (const h of Array.isArray(data?.harbors) ? data.harbors : []) {
      if (!Board.HARBOR_TYPES.includes(h.type) || !DIRS[h.dir]) continue;
      harbors.set(`${h.q},${h.r},${h.dir}`, { q: h.q, r: h.r, dir: h.dir, type: h.type });
    }
  }

  // ---------- Rendering ----------
  function buildBoard() {
    cells = new Map();
    svg.replaceChildren();
    Board.ensureHarborDefs(svg);
    layerCells = el("g", { class: "ed-cells" });
    layerAdd = el("g", { class: "ed-adds" });
    layerTiles = el("g", { class: "ed-tiles" });
    layerPiers = el("g", { class: "ed-piers" });
    layerBadges = el("g", { class: "ed-badges" });
    layerFx = el("g", { class: "ed-fx" });
    layerCtl = el("g", { class: "ed-controls" });
    ghost = el("image", { class: "ed-ghost", width: W, height: H, preserveAspectRatio: "none" });
    ghost.style.display = "none";
    ghostWater = el("polygon", { class: "ed-ghost ed-ghost-water" });
    ghostWater.style.display = "none";
    ghostHarbor = el("g", { class: "ed-ghost-harbor" });
    hoverRing = el("polygon", { class: "ed-hover" });
    hoverRing.style.display = "none";
    layerFish = el("g", { class: "ed-fishgrounds" });
    ghostFish = el("g", { class: "ed-ghost-fish" });
    layerTreasure = el("g", { class: "ed-treasures" });
    ghostTreasure = el("g", { class: "ed-ghost-treasure" });

    svg.append(layerCells, layerAdd, layerFish, layerTiles, ghost, ghostWater, layerPiers, layerBadges, layerTreasure, ghostFish, ghostTreasure, ghostHarbor, layerFx, hoverRing, layerCtl);
    syncCells({ initial: true });
    for (const [key, t] of placed) {
      drawTile(key, t);
      const c = cells.get(key).center;
      cells.get(key).tile.style.animationDelay = `${300 + Math.hypot(c.x - viewCenter().x, c.y - viewCenter().y) * 50}ms`;
    }
    for (const h of harbors.values()) drawHarborNodes(h);
    validateHarbors({ quiet: true });
    for (const f of fishgrounds.values()) drawFishNode(f);
    validateFish({ quiet: true });
    for (const t of treasures.values()) drawTreasureNode(t);
    validateTreasures({ quiet: true });
    updateView(false);
    updateSea();
    updateCounts();
  }

  // Vakken gelijk trekken met het rooster: nieuwe vakken komen erbij, vakken buiten het rooster
  // verdwijnen (met hun tegel). Bestaande vakken blijven staan (geen nieuwe animatie).
  function syncCells({ initial = false } = {}) {
    const want = new Map(cellHexes().map((h) => [keyOf(h.q, h.r), h]));
    let dropped = 0;
    for (const [key, cell] of cells) {
      if (want.has(key)) continue;
      if (placed.has(key)) { placed.delete(key); dropped++; }
      cell.tile?.remove();
      cell.g.classList.add("out");
      cell.g.addEventListener("animationend", () => cell.g.remove(), { once: true });
      setTimeout(() => cell.g.remove(), 600);
      cells.delete(key);
    }
    for (const [key, hex] of want) {
      if (cells.has(key)) continue;
      const center = Hex.toPixel(hex, SIZE);
      const d = initial ? Math.hypot(center.x - viewCenter().x, center.y - viewCenter().y) * 45 + Math.random() * 80 : Math.random() * 120;
      const g = el("g", { class: "ed-cell", "data-key": key, style: `--d: ${d}ms` });
      g.append(el("polygon", { class: "ed-slot", points: pointsOf(Hex.corners(center, SIZE * 0.97)) }));
      g.append(el("polygon", { class: "ed-hit", points: pointsOf(Hex.corners(center, SIZE)) }));
      layerCells.append(g);
      cells.set(key, { ...hex, key, center, g, tile: null });
    }
    for (const key of [...placed.keys()]) if (!cells.has(key)) placed.delete(key);
    return dropped;
  }

  function drawTile(key, t, { animate = true } = {}) {
    const cell = cells.get(key);
    cell.tile?.remove();
    const src = tileSrc(t.terrain, t.variant);
    const node = src
      ? el("image", { href: src, x: cell.center.x - W / 2, y: cell.center.y - H / 2, width: W, height: H, preserveAspectRatio: "none" })
      : el("polygon", { class: "ed-sea", points: pointsOf(Hex.corners(cell.center, SIZE * 0.985)) });
    node.classList.add("ed-tile");
    node.dataset.key = key;
    if (animate) node.classList.add("drop");
    node.addEventListener("animationend", () => {
      node.classList.remove("drop", "swap");
      node.style.animationDelay = "";
    });
    layerTiles.append(node);
    cell.tile = node;
    cell.g.classList.add("filled");
  }

  function ripple(center, cls) {
    const poly = el("polygon", { class: `ed-ripple ${cls}`, points: pointsOf(Hex.corners(center, SIZE)) });
    poly.addEventListener("animationend", () => poly.remove());
    layerFx.append(poly);
  }

  // ---------- Beeld: ruimte voor 10 × 6, gecentreerd op het rooster; een groter rooster zoomt uit ----------
  const MARGIN = 1.25;
  const BASE_W = 1.5 * (10 - 1) + 2 + 2 * MARGIN;
  const BASE_H = SQRT3 * (6 + 0.5) + 2 * MARGIN;
  let vb = null, vbAnim = 0;

  function viewSize() {
    if (phone()) { // zo groot mogelijk: alleen de vakken met plek voor de havens, in de stand Bord ook de +/−-knoppen
      const b = frameBox(), m = 2 * (sizing ? 1.6 : 0.95);
      return { w: b.maxX - b.minX + m, h: b.maxY - b.minY + m };
    }
    const b = gridBox();
    const k = Math.max(1, (b.maxX - b.minX + 2 * MARGIN) / BASE_W, (b.maxY - b.minY + 2 * MARGIN) / BASE_H);
    return { w: BASE_W * k, h: BASE_H * k };
  }

  const frameBox = () => gridBox(!phone() || sizing);
  function gridBox(slots = true) {
    // Ook de vrije plekken voor losse vakken (de +/−-knoppen komen daarbuiten)
    const hexes = cellHexes();
    const pts = [...hexes, ...(slots ? addSlots(hexes) : [])].map((h) => Hex.toPixel(h, SIZE));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { minX: Math.min(...xs) - SIZE, maxX: Math.max(...xs) + SIZE, minY: Math.min(...ys) - (SQRT3 / 2) * SIZE, maxY: Math.max(...ys) + (SQRT3 / 2) * SIZE };
  }

  function viewCenter() {
    const b = frameBox();
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  }

  function updateView(animate = true) {
    const c = viewCenter();
    const { w, h } = viewSize();
    const target = { x: c.x - w / 2, y: c.y - h / 2, w, h };
    cancelAnimationFrame(vbAnim);
    renderControls();
    if (!vb || !animate) { vb = target; applyView(); return; }
    const from = { ...vb };
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 380);
      const e = 1 - (1 - k) ** 3;
      const lerp = (a, b) => a + (b - a) * e;
      vb = { x: lerp(from.x, target.x), y: lerp(from.y, target.y), w: lerp(from.w, target.w), h: lerp(from.h, target.h) };
      applyView();
      if (k < 1) vbAnim = requestAnimationFrame(step);
    };
    vbAnim = requestAnimationFrame(step);
  }

  function applyView() {
    svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    Sea.resize(); // de kust van de zee schuift mee
  }

  // ---------- Rijen en kolommen: + / − aan elke kant ----------
  const SIDES = {
    top:    { label: "rij boven",     axis: "h" },
    bottom: { label: "rij onder",     axis: "h" },
    left:   { label: "kolom links",   axis: "w" },
    right:  { label: "kolom rechts",  axis: "w" },
  };

  function renderControls() {
    layerCtl.replaceChildren();
    const b = gridBox();
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    const big = phone() ? 2.6 : 1, gap = big > 1 ? 0.8 : 0.42, out = big > 1 ? 0.85 : 0.5; // op de telefoon groot genoeg voor een vinger
    renderAddSlots();
    const pos = {
      top:    [[cx - gap, b.minY - out], [cx + gap, b.minY - out]],
      bottom: [[cx - gap, b.maxY + out], [cx + gap, b.maxY + out]],
      left:   [[b.minX - out, cy - gap], [b.minX - out, cy + gap]],
      right:  [[b.maxX + out, cy - gap], [b.maxX + out, cy + gap]],
    };
    for (const [side, def] of Object.entries(SIDES)) {
      const size = def.axis === "h" ? gridH() : gridW();
      const [lo, hi] = def.axis === "h" ? [MIN_H, MAX_H] : [MIN_W, MAX_W];
      const canAdd = size < hi && fitsMax(cellHexes(resized("add", side)));
      [["add", "+", canAdd], ["remove", "−", size > lo]].forEach(([op, sign, ok], i) => {
        const [x, y] = pos[side][i];
        const g = el("g", { class: `ed-ctl ${op}${ok ? "" : " disabled"}`, "data-ctl": `${op}-${side}`, transform: `translate(${x} ${y})` });
        const title = el("title");
        title.textContent = ok
          ? `${op === "add" ? "Voeg" : "Haal"} ${def.label} ${op === "add" ? "toe" : "weg"}`
          : `${def.axis === "h" ? "Hoogte" : "Breedte"}: ${op === "add" ? "maximaal" : "minimaal"} ${op === "add" ? hi : lo}`;
        // Plus/min als getekende lijntjes (tekst staat per lettertype nooit precies in het midden)
        const inner = el("g", { class: "ed-ctl-inner" });
        const arm = 0.1 * big;
        inner.append(
          el("circle", { class: "ed-ctl-bg", r: 0.25 * big }),
          el("path", { class: "ed-ctl-icon", d: sign === "+" ? `M ${-arm} 0 H ${arm} M 0 ${-arm} V ${arm}` : `M ${-arm} 0 H ${arm}` }),
        );
        g.append(title, inner);
        if (phone()) g.append(el("circle", { class: "ed-hit", r: 0.78 })); // ruim raakvlak
        layerCtl.append(g);
      });
    }
  }

  function resized(op, side) {
    const g = { ...grid };
    const d = op === "add" ? 1 : -1;
    if (side === "top") g.row0 -= d;
    if (side === "bottom") g.row1 += d;
    if (side === "left") g.q0 -= d;
    if (side === "right") g.q1 += d;
    return g;
  }

  function resizeGrid(op, side) {
    const g = resized(op, side);
    if (gridW(g) < MIN_W || gridH(g) < MIN_H || !fitsMax(cellHexes(g))) {
      toast(op === "add"
        ? `Maximaal ${MAX_W} breed en ${MAX_H} hoog (losse vakken tellen mee)`
        : `Minimaal ${MIN_W} breed en ${MIN_H} hoog`);
      return;
    }
    grid = g;
    for (const key of [...extra]) { const h = parseKey(key); if (inGrid(h.q, h.r)) extra.delete(key); } // nu deel van het rooster
    const dropped = syncCells();
    if (dropped) toast(`${dropped} ${dropped === 1 ? "tegel" : "tegels"} weggehaald`);
    updateView(true);
    changed();
  }

  // ---------- Losse vakken: gestippeld vak met + op elke vrije plek naast het bord ----------
  function renderAddSlots() {
    layerAdd.replaceChildren();
    for (const h of addSlots()) {
      const c = Hex.toPixel(h, SIZE);
      const key = keyOf(h.q, h.r);
      const g = el("g", { class: "ed-add", "data-add": key });
      const title = el("title");
      title.textContent = "Los vak toevoegen (met een gekozen tegel: meteen leggen)";
      const arm = 0.08;
      g.append(
        title,
        el("polygon", { class: "ed-add-hex", points: pointsOf(Hex.corners(c, SIZE * 0.93)) }),
        el("circle", { class: "ed-add-bg", cx: c.x, cy: c.y, r: 0.17 }),
        el("path", { class: "ed-add-plus", d: `M ${c.x - arm} ${c.y} H ${c.x + arm} M ${c.x} ${c.y - arm} V ${c.y + arm}` }),
      );
      layerAdd.append(g);
    }
  }

  function addCell(key) {
    if (cells.has(key) || !addSlots().some((h) => keyOf(h.q, h.r) === key)) return false;
    extra.add(key);
    syncCells();
    updateView(true);
    changed();
    return true;
  }

  // Alleen een leeg los vak kan weg (rijen en kolommen gaan met de −-knoppen)
  function removeCell(key) {
    if (!extra.has(key) || placed.has(key)) return false;
    extra.delete(key);
    hoverKey = null;
    syncCells();
    updateView(true);
    changed();
    return true;
  }

  // ---------- Varianten en standen ----------
  // Land: variant die niet al bij een buurtegel van hetzelfde type ligt
  function pickVariant(key, terrain) {
    const cell = cells.get(key);
    const taken = new Set();
    for (let i = 0; i < 6; i++) {
      const n = placed.get(neighborKey(cell, i));
      if (n?.terrain === terrain) taken.add(n.variant);
    }
    const free = [1, 2, 3, 4, 5, 6].filter((v) => !taken.has(v));
    const pool = free.length ? free : [1, 2, 3, 4, 5, 6];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Kust: stand die naar het aangrenzende land wijst (null = geen land ernaast)
  function orient(key) {
    const cell = cells.get(key);
    const land = DIRS.map((_, i) => isLand(neighborKey(cell, i)));
    // Twee kustzijden: stand j bedekt richting j-2 en j-1 (stand 1 = linksboven + boven)
    for (let j = 1; j <= 6; j++) {
      if (land[(j + 4) % 6] && land[j - 1]) return 6 + j;
    }
    const i = land.indexOf(true);
    return i >= 0 ? i + 1 : null;
  }

  function newTile(key, terrain) {
    const def = TILE[terrain];
    if (terrain === "burcht") { const { q, r } = cells.get(key); return { terrain, variant: Math.max(0, burchtDirAt(q, r)) + 1, auto: true }; }
    if (def.kind === "land") return { terrain, variant: pickVariant(key, terrain), auto: true };
    if (ROTATES(terrain)) return { terrain, variant: orient(key) ?? 1, auto: true };
    return { terrain, variant: 1, auto: true };
  }

  // Na een wijziging in het land: automatisch gedraaide kusttegels rondom bijwerken
  function reorientAround(key) {
    const cell = cells.get(key);
    if (!cell) return;
    for (let i = 0; i < 6; i++) {
      const nk = neighborKey(cell, i);
      const t = placed.get(nk);
      if (!t || !t.auto || !ROTATES(t.terrain)) continue;
      const v = orient(nk);
      if (v && v !== t.variant) setVariant(nk, v);
    }
  }

  function setVariant(key, variant) {
    const t = placed.get(key);
    t.variant = variant;
    const img = cells.get(key).tile;
    img.setAttribute("href", tileSrc(t.terrain, variant));
    img.classList.remove("swap");
    void img.getBBox(); // animatie opnieuw starten
    img.classList.add("swap");
  }

  // ---------- Tegels leggen / weghalen ----------
  // Leggen, of een andere tegel direct vervangen (dezelfde soort: niets doen)
  function place(key) {
    if (!selected || isEdgeSel()) return;
    const old = placed.get(key);
    if (old?.terrain === selected) return;
    if (atMax(selected)) { toast(`Maximaal ${MAX_PER_MAP[selected]} per kaart: ${TILE[selected].name}`); return; }
    if (selected === "burcht" && burchtDirAt(cells.get(key).q, cells.get(key).r) < 0) { toast(FORT_MSG); return; }
    const wasLand = TILE[old?.terrain]?.kind === "land";
    if (isSolidKind(selected) && !isSolidKind(old?.terrain) && landCount() >= maxLand()) { toast(`Maximaal ${maxLand()} land- en misttegels met de live-zee (de lichte zee heeft geen grens)`); return; }
    if (old) {
      // Oude tegel zakt weg terwijl de nieuwe erop valt
      placed.delete(key);
      const node = cells.get(key).tile;
      cells.get(key).tile = null;
      if (node) {
        node.classList.remove("drop", "swap");
        node.classList.add("lift");
        node.addEventListener("animationend", () => node.remove(), { once: true });
        setTimeout(() => node.remove(), 600);
      }
    }
    const t = newTile(key, selected);
    placed.set(key, t);
    drawTile(key, t);
    ripple(cells.get(key).center, "place");
    if (TILE[t.terrain].kind === "land" || wasLand) reorientAround(key);
    changed();
  }

  function erase(key) {
    const cell = cells.get(key);
    const t = placed.get(key);
    if (!t) return;
    placed.delete(key);
    cell.g.classList.remove("filled");
    const node = cell.tile;
    cell.tile = null;
    if (node) {
      node.classList.remove("drop", "swap");
      node.classList.add("lift");
      node.addEventListener("animationend", () => node.remove(), { once: true });
      setTimeout(() => node.remove(), 600); // terugval als de animatie niet afgaat
    }
    ripple(cell.center, "erase");
    if (TILE[t.terrain].kind === "land") reorientAround(key);
    changed();
  }

  // ---------- Lege vakken willekeurig aanvullen ----------
  // Mengverhouding zoals het standaardbord (hout4 wol4 graan4 steen3 erts3 woestijn1).
  // Wat er al ligt telt mee, zodat het hele bord in verhouding blijft. Daarna uit elkaar gelegd (spreadTerrain). Boven maxLand() (alleen bij de live-zee): zee.
  const FILL_MIX = { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 };

  // De Piratenburcht mag bij het aanvullen niet ingebouwd raken: geeft de lege vakken die zee moeten worden, zodat er
  // een vaarweg van zijn poort naar de open zee om de kaart blijft. Zo min mogelijk vakken, bestaande zee telt gratis mee,
  // en liefst twee vakken recht vooruit (anders kan zijn schip niet uitvaren).
  function fortChannel() {
    const f = fortCell();
    if (!f) return [];
    const hexes = cellHexes(), qs = hexes.map((h) => h.q), rows = hexes.map((h) => rowOf(h.q, h.r));
    const box = [Math.min(...qs), Math.max(...qs), Math.min(...rows), Math.max(...rows)];
    const atSea = (h) => { const row = rowOf(h.q, h.r); return h.q < box[0] || h.q > box[1] || row < box[2] || row > box[3]; };
    const step = (h, d) => ({ q: h.q + DIRS[d][0], r: h.r + DIRS[d][1] });
    const blocked = (h) => isSolid(keyOf(h.q, h.r));
    const isEmpty = (key) => cells.has(key) && !placed.has(key);
    const cost = (h) => (isEmpty(keyOf(h.q, h.r)) ? 1 : 0);
    // Goedkoopste weg van vak h naar buiten de kaart (null = helemaal ingesloten door land)
    const wayOut = (h) => {
      const open = [{ h, c: cost(h), path: [keyOf(h.q, h.r)] }], done = new Set([f.key]);
      while (open.length) {
        open.sort((a, b) => a.c - b.c || a.path.length - b.path.length);
        const n = open.shift(), key = keyOf(n.h.q, n.h.r);
        if (done.has(key)) continue;
        done.add(key);
        if (atSea(n.h)) return n;
        for (let d = 0; d < 6; d++) {
          const m = step(n.h, d), mk = keyOf(m.q, m.r);
          if (!done.has(mk) && !blocked(m)) open.push({ h: m, c: n.c + cost(m), path: [...n.path, mk] });
        }
      }
      return null;
    };
    let best = null;
    for (let d = 0; d < 6; d++) {
      const a = step(f, d), b = step(a, d);
      if (blocked(a)) continue;
      const straight = !blocked(b), way = wayOut(straight ? b : a);
      const path = [keyOf(a.q, a.r), ...(way ? way.path : straight ? [keyOf(b.q, b.r)] : [])];
      const score = new Set(path.filter(isEmpty)).size + (way ? 0 : 1000) + (straight ? 0 : 3)
        + (!f.t.auto && d !== f.t.variant - 1 ? 1.5 : 0) + Math.random() * 0.4; // zelf gedraaide poort liefst zo laten
      if (!best || score < best.score) best = { score, path };
    }
    return best ? [...new Set(best.path.filter(isEmpty))] : [];
  }

  // Zelfde soort land uit elkaar leggen: `types` (per vak uit `keys` één soort) onderling ruilen tot er zo min mogelijk
  // gelijke tegels naast elkaar liggen. Tegels die al op het bord liggen tellen mee maar blijven liggen, zee blijft op
  // zijn plek. Een gelijke tegel twee vakken verderop telt licht mee, zodat een soort over het hele bord verdeeld raakt.
  // Aanpak zoals js/mapgen.js (simulated annealing): eerst ruim proberen, daarna alleen nog verbeteringen.
  const SPREAD_NEXT = 10, SPREAD_NEAR = 1;

  function spreadTerrain(keys, types) {
    const at = new Map([...placed].map(([key, t]) => [key, t.terrain]));
    keys.forEach((key, i) => at.set(key, types[i]));
    const own = keys.filter((_, i) => TILE[types[i]].kind === "land");
    const around = new Map(own.map((key) => {
      const { q, r } = cells.get(key);
      const list = [];
      for (let dq = -2; dq <= 2; dq++) for (let dr = -2; dr <= 2; dr++) {
        const d = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
        if (d === 1 || d === 2) list.push([keyOf(q + dq, r + dr), d === 1 ? SPREAD_NEXT : SPREAD_NEAR]);
      }
      return [key, list];
    }));
    const cost = (key) => around.get(key).reduce((sum, [k, w]) => sum + (at.get(k) === at.get(key) ? w : 0), 0);
    const swap = (a, b) => { const t = at.get(a); at.set(a, at.get(b)); at.set(b, t); };
    const any = () => own[Math.floor(Math.random() * own.length)];

    const steps = own.length < 2 ? 0 : 3000 + own.length * 200;
    let T = 15;
    const cool = Math.pow(0.1 / T, 1 / Math.max(1, steps));
    for (let i = 0; i < steps; i++, T *= cool) {
      const a = any(), b = any();
      if (at.get(a) === at.get(b)) continue;
      const before = cost(a) + cost(b);
      swap(a, b);
      const worse = cost(a) + cost(b) - before;
      if (worse > 0 && Math.random() >= Math.exp(-worse / T)) swap(a, b);
    }
    return keys.map((key) => at.get(key));
  }

  function fillRandom() {
    const channel = fortChannel();
    const empty = [...cells.keys()].filter((key) => !placed.has(key) && !channel.includes(key));
    if (!empty.length && !channel.length) { toast("Alle vakken zijn al gevuld"); return; }
    const landRoom = Math.max(0, Math.min(empty.length, maxLand() - landCount()));

    // Doelaantallen voor het hele bord (bestaand mix-land + nieuw), grootste-rest-methode
    const have = {};
    for (const t of placed.values()) if (t.terrain in FILL_MIX) have[t.terrain] = (have[t.terrain] || 0) + 1;
    const total = Object.values(have).reduce((a, b) => a + b, 0) + landRoom;
    const sum = Object.values(FILL_MIX).reduce((a, b) => a + b, 0);
    const exact = Object.entries(FILL_MIX).map(([id, w]) => [id, (total * w) / sum]);
    const target = Object.fromEntries(exact.map(([id, x]) => [id, Math.floor(x)]));
    let rest = total - Object.values(target).reduce((a, b) => a + b, 0);
    exact.sort((a, b) => (b[1] % 1) - (a[1] % 1)).forEach(([id]) => { if (rest > 0) { target[id]++; rest--; } });

    const bag = [];
    for (const id of Object.keys(FILL_MIX)) {
      for (let n = Math.max(0, target[id] - (have[id] || 0)); n > 0; n--) bag.push(id);
    }
    // Ligt er al meer van een soort dan de verhouding: rest willekeurig naar gewicht aanvullen
    const pool = Object.entries(FILL_MIX).filter(([id]) => id !== "woestijn").flatMap(([id, w]) => Array(w).fill(id));
    while (bag.length < landRoom) bag.push(pool[Math.floor(Math.random() * pool.length)]);
    bag.length = landRoom;
    // Er moet altijd minstens één woestijn liggen
    if (landRoom > 0 && !hasDesert() && !bag.includes("woestijn")) bag[0] = "woestijn";
    while (bag.length < empty.length) bag.push("zee");
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }

    const spread = spreadTerrain(empty, bag);
    empty.push(...channel);
    spread.push(...channel.map(() => "zee"));
    const c = viewCenter();
    empty.forEach((key, i) => {
      const t = newTile(key, spread[i]);
      placed.set(key, t);
      drawTile(key, t);
      const p = cells.get(key).center;
      cells.get(key).tile.style.animationDelay = `${Math.hypot(p.x - c.x, p.y - c.y) * 45 + Math.random() * 60}ms`;
    });
    changed();
    toast(`${empty.length} ${empty.length === 1 ? "vak" : "vakken"} willekeurig aangevuld`);
  }

  // Scrollen: land = andere variant, kust = draaien (daarna niet meer automatisch)
  function cycleVariant(key, dir) {
    const t = placed.get(key);
    const count = TILE[t?.terrain]?.count ?? 1;
    if (!t || count < 2) return;
    t.auto = false;
    let v = ((t.variant - 1 + dir + count) % count) + 1;
    if (t.terrain === "burcht") { // alleen kanten met zee ervoor
      const { q, r } = cells.get(key);
      for (let i = 0; i < 6 && burchtDirAt(q, r, v - 1) !== v - 1; i++) v = ((v - 1 + dir + count) % count) + 1;
      if (v === t.variant) return;
    }
    setVariant(key, v);
    updateHover();
    dirty = true;
    save();
    renderMapName();
  }

  // ---------- Havens: op de rand van een landtegel die aan zee (of een leeg vak) grenst ----------
  function edgeGeo(q, r, dir) {
    const c = Hex.toPixel({ q, r }, SIZE);
    const n = Hex.toPixel({ q: q + DIRS[dir][0], r: r + DIRS[dir][1] }, SIZE);
    const len = Math.hypot(n.x - c.x, n.y - c.y);
    return { x: (c.x + n.x) / 2, y: (c.y + n.y) / 2, nx: (n.x - c.x) / len, ny: (n.y - c.y) / len };
  }

  // Hoekpunten van een havenrand (voor de regel: twee havens delen nooit een hoekpunt,
  // er zit altijd minstens één kustrand tussen)
  function harborCorners(h) {
    const e = edgeGeo(h.q, h.r, h.dir);
    const k = (sx) => `${Math.round((e.x - e.ny * 0.5 * sx) * 100)},${Math.round((e.y + e.nx * 0.5 * sx) * 100)}`;
    return [k(1), k(-1)];
  }

  // Haven die op `edge` te dicht bij een andere haven zou liggen (of null)
  function harborClash(edge) {
    const mine = new Set(harborCorners(edge));
    for (const [hkey, h] of harbors) {
      if (hkey === `${edge.q},${edge.r},${edge.dir}`) continue;
      if (harborCorners(h).some((c) => mine.has(c))) return h;
    }
    return null;
  }

  const harborValid = (h) => isLand(keyOf(h.q, h.r)) && !atFort(h) && !isSolid(keyOf(h.q + DIRS[h.dir][0], h.r + DIRS[h.dir][1]));

  // Dichtstbijzijnde geldige rand bij punt p (bordcoördinaten)
  function nearestEdge(p) {
    let best = null, bestD = 0.75;
    for (const key of placed.keys()) {
      if (!isLand(key)) continue;
      const { q, r } = cells.get(key);
      for (let dir = 0; dir < 6; dir++) {
        if (!harborValid({ q, r, dir })) continue;
        const e = edgeGeo(q, r, dir);
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < bestD) { bestD = d; best = { q, r, dir, ...e }; }
      }
    }
    return best;
  }

  function drawHarborNodes(h) {
    h.nodes?.forEach((n) => n.remove());
    const { pier, badge } = Board.drawHarbor({ ...edgeGeo(h.q, h.r, h.dir), type: h.type }, { size: SIZE, cls: "ed-harbor" });
    const hkey = `${h.q},${h.r},${h.dir}`;
    pier.dataset.harbor = hkey;
    badge.dataset.harbor = hkey;
    layerPiers.append(pier);
    layerBadges.append(badge);
    h.nodes = [pier, badge];
  }

  function removeHarborNodes(h) {
    for (const n of h.nodes ?? []) {
      n.classList.add("lift");
      setTimeout(() => n.remove(), 350);
    }
  }

  function removeHarbor(hkey) {
    const h = harbors.get(hkey);
    if (!h) return;
    harbors.delete(hkey);
    removeHarborNodes(h);
    changed();
  }

  // Klik op een rand met een haven gekozen: leggen, vervangen (ander type) of weghalen (zelfde type)
  function toggleHarbor(edge, type) {
    const hkey = `${edge.q},${edge.r},${edge.dir}`;
    const old = harbors.get(hkey);
    if (!old && harborClash(edge)) {
      toast("Te dicht bij een andere haven: er moet minstens één rand tussen zitten");
      return;
    }
    if (!old && harborOnFish(edge)) {
      toast("Hier ligt een visgrond: een haven mag wel tegen een visgrond aan liggen, niet erop");
      return;
    }
    if (old) removeHarborNodes(old);
    if (old?.type === type) { harbors.delete(hkey); changed(); return; }
    const h = { q: edge.q, r: edge.r, dir: edge.dir, type };
    harbors.set(hkey, h);
    drawHarborNodes(h);
    h.nodes.forEach((n) => n.classList.add("drop"));
    changed();
  }

  // Havens die niet meer aan zee liggen (land weg, of land ernaast gelegd) verdwijnen
  function validateHarbors({ quiet = false } = {}) {
    let n = 0;
    for (const [hkey, h] of harbors) {
      if (harborValid(h) && cells.has(keyOf(h.q, h.r))) continue;
      harbors.delete(hkey);
      quiet ? h.nodes?.forEach((x) => x.remove()) : removeHarborNodes(h);
      n++;
    }
    return n;
  }

  // ---------- Visgronden: haak in zee om de buitenhoek van een landtegel (twee kustranden) ----------
  // Regels: beide randen aan zee (of een leeg vak), geen haven op die randen (wel ernaast), en twee
  // visgronden delen nooit een hoekpunt.
  // Binnenhoek (inner, 180° gedraaid): zelfde hoekpunt van (q, r), maar aan één kant ligt een landtegel L;
  // de haak ligt dan in het zeevak S ertussen, langs de kustrand van (q, r) en die van L.
  const ptKey = (p) => `${Math.round(p.x * 100) + 0},${Math.round(p.y * 100) + 0}`;
  function fishCornerPt(f) {
    const pts = Hex.corners(Hex.toPixel(f, SIZE), SIZE);
    return pts[(FishGrounds.edgeIndex(f.dir, SIZE) + 1) % 6];
  }
  function innerParts(f) {
    const d1 = f.dir, d2 = (f.dir + 1) % 6;
    const n1 = { q: f.q + DIRS[d1][0], r: f.r + DIRS[d1][1] }, n2 = { q: f.q + DIRS[d2][0], r: f.r + DIRS[d2][1] };
    const l1 = isLand(keyOf(n1.q, n1.r)), l2 = isLand(keyOf(n2.q, n2.r));
    if (l1 === l2) return null;
    const [seaDir, L, S] = l1 ? [d2, n1, n2] : [d1, n2, n1];
    if (isSolid(keyOf(S.q, S.r))) return null;
    const lsDir = DIRS.findIndex(([dq, dr]) => L.q + dq === S.q && L.r + dr === S.r);
    return { seaDir, L, S, lsDir };
  }
  const fishKey = (f) => (f.inner ? `i:${ptKey(fishCornerPt(f))}` : `${f.q},${f.r},${f.dir}`);
  const fishEdges = (f) => { // zelfde sleutels als havens
    if (!f.inner) return [`${f.q},${f.r},${f.dir}`, `${f.q},${f.r},${(f.dir + 1) % 6}`];
    const ip = innerParts(f);
    return ip ? [`${f.q},${f.r},${ip.seaDir}`, `${ip.L.q},${ip.L.r},${ip.lsDir}`] : [];
  };

  function fishGeo(f) {
    const center = Hex.toPixel(f, SIZE);
    const pts = Hex.corners(center, SIZE);
    const i = FishGrounds.edgeIndex(f.dir, SIZE);
    const ip = f.inner && innerParts(f);
    if (ip) {
      const V = pts[(i + 1) % 6];
      const P0 = ip.seaDir === f.dir ? pts[i] : pts[(i + 2) % 6];
      const lp = Hex.corners(Hex.toPixel(ip.L, SIZE), SIZE), j = FishGrounds.edgeIndex(ip.lsDir, SIZE);
      const P2 = ptKey(lp[j]) === ptKey(V) ? lp[(j + 1) % 6] : lp[j];
      const P = [P0, V, P2];
      return { P, ...FishGrounds.shape(P, center, SIZE, Hex.toPixel(ip.S, SIZE)) };
    }
    const P = [pts[i], pts[(i + 1) % 6], pts[(i + 2) % 6]];
    return { P, ...FishGrounds.shape(P, center, SIZE) };
  }

  const fishCorners = (f) => fishGeo(f).P.map(ptKey);

  const fishValid = (f) => isLand(keyOf(f.q, f.r)) && !fishEdges(f).some((k) => { const [q, r, dir] = k.split(",").map(Number); return atFort({ q, r, dir }); }) && (f.inner ? Boolean(innerParts(f))
    : [f.dir, (f.dir + 1) % 6].every((d) => !isSolid(keyOf(f.q + DIRS[d][0], f.r + DIRS[d][1]))));

  const fishOnHarbor = (f) => fishEdges(f).some((k) => harbors.has(k));
  const harborOnFish = (h) => [...fishgrounds.values()].some((f) => fishEdges(f).includes(`${h.q},${h.r},${h.dir}`));

  function fishClash(f) {
    const mine = new Set(fishCorners(f));
    for (const o of fishgrounds.values()) {
      if (fishKey(o) !== fishKey(f) && fishCorners(o).some((c) => mine.has(c))) return o;
    }
    return null;
  }

  // Dichtstbijzijnde buitenhoek (knik van de haak) bij punt p
  function nearestFish(p) {
    if (!p) return null;
    let best = null, bestD = 0.8;
    for (const key of placed.keys()) {
      if (!isLand(key)) continue;
      const { q, r } = cells.get(key);
      for (let dir = 0; dir < 6; dir++) {
        for (const f of [{ q, r, dir }, { q, r, dir, inner: true }]) { // buitenhoek en binnenhoek
          if (!fishValid(f)) continue;
          const g = fishGeo(f);
          const d = Math.hypot(p.x - g.token.x, p.y - g.token.y);
          if (d < bestD) { bestD = d; best = f; }
        }
      }
    }
    return best;
  }

  // Haak + klein rond bordje met een visje (het getal kiest het spel)
  function fishNode(f, cls) {
    const g = fishGeo(f);
    const node = el("g", { class: cls, "data-fish": fishKey(f) });
    node.append(el("path", { class: "ed-fish-band", d: FishGrounds.roundPath(g.band, g.r) }));
    const badge = el("g", { class: "ed-fish-badge", transform: `translate(${g.token.x} ${g.token.y})` });
    badge.append(el("circle", { r: 0.17 * SIZE }));
    badge.append(el("path", { class: "ed-fish-icon", d: "M-0.1 0 Q-0.02 -0.07 0.07 -0.015 L0.12 -0.06 L0.11 0 L0.12 0.06 L0.07 0.015 Q-0.02 0.07 -0.1 0 Z" }));
    node.append(badge);
    return node;
  }

  function drawFishNode(f) {
    f.node?.remove();
    f.node = fishNode(f, "ed-fish");
    layerFish.append(f.node);
  }

  function removeFish(fkey) {
    const f = fishgrounds.get(fkey);
    if (!f) return;
    fishgrounds.delete(fkey);
    f.node?.classList.add("lift");
    setTimeout(() => f.node?.remove(), 350);
    changed();
  }

  function toggleFish(f) {
    const fkey = fishKey(f);
    if (fishgrounds.has(fkey)) { removeFish(fkey); return; }
    if (fishOnHarbor(f)) { toast("Hier ligt een haven: een visgrond mag wel tegen een haven aan liggen, niet erop"); return; }
    if (fishClash(f)) { toast("Te dicht bij een andere visgrond: ze mogen geen hoekpunt delen"); return; }
    const nf = { q: f.q, r: f.r, dir: f.dir, ...(f.inner ? { inner: true } : {}) };
    fishgrounds.set(fkey, nf);
    drawFishNode(nf);
    nf.node.classList.add("drop");
    changed();
  }

  // Visgronden die niet meer aan zee liggen (land weg of land ernaast) verdwijnen
  function validateFish({ quiet = false } = {}) {
    for (const [fkey, f] of fishgrounds) {
      if (fishValid(f) && cells.has(keyOf(f.q, f.r)) && !fishOnHarbor(f)) continue;
      fishgrounds.delete(fkey);
      if (quiet) f.node?.remove();
      else { f.node?.classList.add("lift"); setTimeout(() => f.node?.remove(), 350); }
    }
  }

  // ---------- Schatten: kruising in zee (js/treasures.js) ----------
  // Regels: geen land of mist aan de kruising (een rand van de kust af), minstens één zeevak eraan, en
  // twee schatten liggen nooit naast elkaar. In het spel verborgen tot een boot ertegen komt te liggen.
  function treasurePoint(t) {
    return Hex.corners(Hex.toPixel(t, SIZE), SIZE)[t.c];
  }
  function treasureKey(t) {
    const p = treasurePoint(t);
    return `${Math.round(p.x * 100) + 0},${Math.round(p.y * 100) + 0}`;
  }
  // De (max.) drie vakken rond het hoekpunt
  function cornerCells(t) {
    const p = treasurePoint(t);
    return [{ q: t.q, r: t.r }, ...DIRS.map(([dq, dr]) => ({ q: t.q + dq, r: t.r + dr }))]
      .filter((h) => { const c = Hex.toPixel(h, SIZE); return Math.abs(Math.hypot(c.x - p.x, c.y - p.y) - SIZE) < 0.01; });
  }
  const treasureValid = (t) => {
    const around = cornerCells(t).map((h) => keyOf(h.q, h.r));
    return around.every((k) => !isSolid(k)) && around.some((k) => placed.get(k)?.terrain === "zee");
  };
  function treasureClash(t) {
    const p = treasurePoint(t), k = treasureKey(t);
    for (const [ok, o] of treasures) {
      if (ok === k) continue;
      const q = treasurePoint(o);
      if (Math.hypot(p.x - q.x, p.y - q.y) < SIZE * 1.05) return o; // buurhoekpunt
    }
    return null;
  }
  // Dichtstbijzijnde geschikte kruising bij punt p (hoeken van zeevakken)
  function nearestTreasure(p) {
    if (!p) return null;
    let best = null, bestD = 0.45 * SIZE;
    for (const [key, t] of placed) {
      if (t.terrain !== "zee") continue;
      const { q, r } = cells.get(key);
      for (let c = 0; c < 6; c++) {
        const cand = { q, r, c };
        const pt = treasurePoint(cand);
        const d = Math.hypot(p.x - pt.x, p.y - pt.y);
        if (d < bestD && treasureValid(cand)) { bestD = d; best = cand; }
      }
    }
    return best;
  }
  function treasureNode(t, cls) {
    const p = treasurePoint(t);
    const g = el("g", { class: cls, "data-treasure": treasureKey(t), transform: `translate(${p.x} ${p.y})` });
    g.append(el("circle", { class: "ed-treasure-spot", r: 0.24 * SIZE }));
    const chest = el("g", { transform: "translate(0 -0.01) scale(0.0036)" });
    chest.innerHTML = Treasures.chestSvg(false);
    g.append(chest);
    return g;
  }
  function drawTreasureNode(t) {
    t.node?.remove();
    t.node = treasureNode(t, "ed-treasure");
    layerTreasure.append(t.node);
  }
  function removeTreasure(k) {
    const t = treasures.get(k);
    if (!t) return;
    treasures.delete(k);
    t.node?.classList.add("lift");
    setTimeout(() => t.node?.remove(), 350);
    changed();
  }
  function toggleTreasure(t) {
    const k = treasureKey(t);
    if (treasures.has(k)) { removeTreasure(k); return; }
    if (treasureClash(t)) { toast("Te dicht bij een andere schat: minstens één rand ertussen"); return; }
    const nt = { q: t.q, r: t.r, c: t.c };
    treasures.set(k, nt);
    drawTreasureNode(nt);
    nt.node.classList.add("drop");
    changed();
  }
  // Schatten waar nu land/mist tegenaan ligt, of zonder zee eromheen, verdwijnen
  function validateTreasures({ quiet = false } = {}) {
    for (const [k, t] of treasures) {
      if (treasureValid(t)) continue;
      treasures.delete(k);
      if (quiet) t.node?.remove();
      else { t.node?.classList.add("lift"); setTimeout(() => t.node?.remove(), 350); }
    }
  }
  // ---------- Havens automatisch leggen (knop "Havens leggen") ----------
  // Regels: van elke grondstof minstens één 2:1-haven, minstens vier 3:1-havens, nooit twee havens
  // op een gedeeld hoekpunt, en een 2:1-haven ligt niet aan een tegel van die grondstof.
  // Daarbinnen zo gelijkmatig mogelijk over de kust verspreid (verste-punt-keuze, veel pogingen).
  const RESOURCES = ["hout", "wol", "graan", "steen", "erts"];
  const RES_NAME = { hout: "hout", wol: "wol", graan: "graan", steen: "steen", erts: "erts" };
  const MIN_GENERIC = 4;
  const MAX_HARBORS = 12; // ook op heel grote kaarten nooit meer

  // Landtegels die aan een hoekpunt van de havenrand liggen (de tegel zelf + de buren langs de rand)
  function harborTouchTerrains(h) {
    const e = edgeGeo(h.q, h.r, h.dir);
    const pts = [1, -1].map((s) => ({ x: e.x - e.ny * 0.5 * SIZE * s, y: e.y + e.nx * 0.5 * SIZE * s }));
    const out = new Set();
    for (const [dq, dr] of [[0, 0], ...DIRS]) {
      const key = keyOf(h.q + dq, h.r + dr);
      if (!isLand(key)) continue;
      const c = Hex.toPixel({ q: h.q + dq, r: h.r + dr }, SIZE);
      if (pts.some((p) => Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - SIZE) < 0.05 * SIZE)) { const k = placed.get(key).terrain; out.add(k === "dwaalbos" ? "hout" : k === "reus" ? "steen" : k === "honing" ? "graan" : k); } // Dwaalbos geeft hout, de Slapende Reus steen, de Honingboom graan
    }
    return out;
  }

  function harborCandidates() {
    const out = [];
    for (const key of placed.keys()) {
      if (!isLand(key)) continue;
      const { q, r } = cells.get(key);
      for (let dir = 0; dir < 6; dir++) {
        if (!harborValid({ q, r, dir })) continue;
        const h = { q, r, dir };
        if (harborOnFish(h)) continue; // niet op een visgrond
        out.push({ ...h, ...edgeGeo(q, r, dir), corners: harborCorners(h), touch: harborTouchTerrains(h) });
      }
    }
    return out;
  }

  // Haventypen voor n havens: eerst één van elke grondstof, dan 3:1; boven de 9 om en om bij
  const harborTypeList = (n) => {
    const res = [...RESOURCES].sort(() => Math.random() - 0.5);
    const list = [];
    for (let i = 0; i < n; i++) {
      if (i < 5) list.push(res[i]);
      else if (i < 5 + MIN_GENERIC) list.push("algemeen");
      else list.push((i - 9) % 2 === 0 ? "algemeen" : res[((i - 9) >> 1) % 5]);
    }
    return list;
  };

  function generateHarbors() {
    const cand = harborCandidates();
    if (!cand.length) return { list: [], issues: ["Er is geen kustrand waar een haven kan liggen."] };
    // Aantal naar de hoeveelheid land (niet de kust: losse eilandjes hebben veel meer kust):
    // gewone kaart (19 landtegels) krijgt er 9, grotere kaarten naar verhouding meer
    let land = 0;
    for (const key of placed.keys()) if (isLand(key)) land++;
    const target = Math.min(MAX_HARBORS, Math.max(5 + MIN_GENERIC, Math.round(land * 9 / 19)));
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    let best = null;

    for (let attempt = 0; attempt < 150; attempt++) {
      // 1. Randen kiezen: steeds de rand het verst van de al gekozen havens (beetje toeval)
      const used = new Set();
      const pick = [];
      let pool = cand.slice();
      while (pick.length < target && pool.length) {
        let choice;
        if (!pick.length) choice = pool[Math.floor(Math.random() * pool.length)];
        else {
          const scored = pool.map((c) => [c, Math.min(...pick.map((p) => dist(p, c))) * (0.9 + Math.random() * 0.2)]);
          scored.sort((a, b) => b[1] - a[1]);
          choice = scored[Math.floor(Math.random() * Math.min(2, scored.length))][0];
        }
        pick.push(choice);
        choice.corners.forEach((c) => used.add(c));
        pool = pool.filter((c) => !c.corners.some((k) => used.has(k)));
      }

      // 2. Typen verdelen en ruilen tot zo min mogelijk regels breken
      const types = harborTypeList(pick.length);
      const bad = (i) => (types[i] !== "algemeen" && pick[i].touch.has(types[i]) ? 1 : 0);
      // twee 2:1-havens van dezelfde grondstof liever niet dicht bij elkaar
      const near = () => {
        let s = 0;
        for (let i = 0; i < pick.length; i++) for (let j = i + 1; j < pick.length; j++) {
          if (types[i] === types[j] && types[i] !== "algemeen") s += 1 / Math.max(0.5, dist(pick[i], pick[j]));
        }
        return s;
      };
      const cost = () => types.reduce((s, _, i) => s + bad(i), 0) * 100 + near();
      let c = cost();
      for (let it = 0; it < 120; it++) {
        const i = Math.floor(Math.random() * types.length), j = Math.floor(Math.random() * types.length);
        if (types[i] === types[j]) continue;
        [types[i], types[j]] = [types[j], types[i]];
        const c2 = cost();
        if (c2 <= c) c = c2; else [types[i], types[j]] = [types[j], types[i]];
      }

      // 3. Score: aantal (zwaarst), regels, dan spreiding (kleinste onderlinge afstand zo groot mogelijk)
      let minD = Infinity;
      for (let i = 0; i < pick.length; i++) for (let j = i + 1; j < pick.length; j++) minD = Math.min(minD, dist(pick[i], pick[j]));
      const violations = types.reduce((s, _, i) => s + bad(i), 0);
      const score = (target - pick.length) * 1000 + violations * 100 + near() - (Number.isFinite(minD) ? minD : 0) * 5;
      if (!best || score < best.score) best = { score, pick, types: types.slice(), violations };
    }

    const list = best.pick.map((p, i) => ({ q: p.q, r: p.r, dir: p.dir, type: best.types[i], touch: p.touch }));
    const issues = [];
    const count = (t) => list.filter((h) => h.type === t).length;
    const missing = RESOURCES.filter((t) => !count(t));
    if (missing.length) issues.push(`Niet van elke grondstof een 2:1-haven: ${missing.map((t) => RES_NAME[t]).join(", ")} ontbreekt. Er is te weinig kust.`);
    if (count("algemeen") < MIN_GENERIC) issues.push(`Maar ${count("algemeen")} van de minstens ${MIN_GENERIC} 3:1-havens: er is te weinig kust.`);
    for (const h of list) {
      if (h.type !== "algemeen" && h.touch.has(h.type)) issues.push(`De ${RES_NAME[h.type]}haven ligt aan een ${RES_NAME[h.type]}tegel: anders kon het op deze kaart niet.`);
    }
    return { list, issues };
  }

  function autoHarbors() {
    if (previewing) return;
    if (!isComplete()) { toast(`Eerst alle vakken vullen (nog ${cells.size - placed.size} leeg)`); return; }
    const { list, issues } = generateHarbors();
    if (!list.length) { toast(issues[0]); return; }
    const lines = [];
    if (harbors.size) lines.push(`Alle ${harbors.size} havens die nu op het bord liggen gaan weg; de editor legt er ${list.length} nieuwe.`);
    if (issues.length) lines.push("Op deze kaart lukt het niet helemaal volgens de regels:");
    if (!lines.length) { applyHarbors(list); return; }
    openConfirm({
      title: issues.length ? "Havens: niet alles past" : "Havens opnieuw leggen?",
      text: lines.join(" "),
      items: issues,
      ok: issues.length ? "Toch zo leggen" : "Akkoord",
      onOk: () => applyHarbors(list),
    });
  }

  function applyHarbors(list) {
    for (const h of harbors.values()) removeHarborNodes(h);
    harbors = new Map();
    list.forEach((src, i) => {
      const h = { q: src.q, r: src.r, dir: src.dir, type: src.type };
      harbors.set(`${h.q},${h.r},${h.dir}`, h);
      drawHarborNodes(h);
      h.nodes.forEach((n) => { n.style.animationDelay = `${i * 70}ms`; n.classList.add("drop"); });
    });
    changed();
    const n = (t) => list.filter((h) => h.type === t).length;
    toast(`${list.length} havens gelegd: ${n("algemeen")}× 3:1 en ${list.length - n("algemeen")}× 2:1`);
  }

  // Ligt er intussen land voor de poort, dan draait de burcht naar een andere kant met zee
  function turnFort() {
    const f = fortCell(); if (!f) return;
    const d = burchtDirAt(f.q, f.r, f.t.auto ? -1 : f.t.variant - 1);
    if (d >= 0 && d !== f.t.variant - 1) setVariant(f.key, d + 1);
  }

  function changed() {
    turnFort();
    validateHarbors();
    validateFish();
    validateTreasures();
    dirty = true;
    save();
    clearTimeout(seaTimer);
    if (phone()) seaTimer = setTimeout(updateSea, 200); // kust pas bijwerken als de vinger even stil is (veel tekenwerk)
    else updateSea();
    updateCounts();
    updateHover();
  }
  let seaTimer = 0;

  // De kust van de zee volgt alleen de gelegde landtegels
  function updateSea() {
    const tiles = [...placed].filter(([key]) => isLand(key)).map(([key]) => ({ center: cells.get(key).center }));
    const fish = [...fishgrounds.values()].map(fishGeo); // ondiep water van de visgronden (in de zee-shader)
    Sea.setBoard(svg, { size: SIZE, tiles, fishgrounds: fish }, { exactRange: 12 }); // groot rooster (12 × 11) zoomt ver uit: verder exact, anders een cirkelnaad
    Sea.setShore(tiles.length > 0);
  }

  // ---------- Paneel ----------
  // Sneltoetsen: 1-9 voor land, 0 voor zee, M voor mist, B voor Dwaalbos, R voor de Slapende Reus, P voor de Piratenburcht, W voor de roulettetegel (wiel), H voor de Honingboom
  const HOTKEYS = [...TILES.filter((t) => t.kind === "land" && !["dwaalbos", "reus", "burcht", "roulette", "honing"].includes(t.id)).map((t) => t.id), "zee"];
  const hotLabel = (id) => { if (id === "mist") return "M"; if (id === "dwaalbos") return "B"; if (id === "reus") return "R"; if (id === "burcht") return "P"; if (id === "roulette") return "W"; if (id === "honing") return "H"; const i = HOTKEYS.indexOf(id); return i < 0 ? "" : String((i + 1) % 10); };

  // Palet: alles is een zeshoek. Zee = effen water (CSS), haven = steigers met bordje, vis en schat = symbool op water.
  function paletteIcon(t) {
    if (t.kind === "fish") return `<path d="M20 44q24-26 48 0l12-11v22L68 44q-24 26-48 0z" fill="#d9f1f6"/><circle cx="33" cy="41" r="3.5" fill="#1d4d66"/>`;
    if (t.kind === "treasure") return `<path d="M27 40q0-16 23-16t23 16v24H27z" fill="#8a4f21" stroke="#e2c06c" stroke-width="4"/><path d="M27 42h46" stroke="#e2c06c" stroke-width="4"/><rect x="44" y="37" width="12" height="13" rx="2" fill="#f0d48a"/>`;
    const sign = t.type === "algemeen"
      ? `<text x="50" y="56" text-anchor="middle" font-size="25" font-weight="800" fill="#3a1d0c">3:1</text>`
      : `<image href="${tileSrc(t.type, 1)}" x="31" y="30.5" width="38" height="33"/>`;
    return `<path d="M0 0H100V27H0z" fill="#6d8f4e"/><path d="M27 27v46M73 27v46" stroke="#a9713a" stroke-width="8"/><circle cx="50" cy="47" r="24" fill="#f3e6c4" stroke="#5a3d1f" stroke-width="3"/>${sign}`;
  }

  // Telefoon: drie tabbladen die elk twee volle rijen zijn (Tegels 5 × 2, Bijzonder 3 × 2, Kust 4 × 2)
  const PHONE_BASIS = ["woestijn", "goud", "meer", "mist", "zee"];
  const groupOf = (t) => (phone() && PHONE_BASIS.includes(t.id) ? "basis" : t.group);
  function setTab(tab) {
    $("ed-pals").dataset.tab = tab;
    document.querySelectorAll("#ed-tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
  }

  function renderPalette() {
    for (const group of ["basis", "speciaal", "haven"]) {
      const wrap = $(`ed-palette-${group}`);
      wrap.replaceChildren();
      for (const t of TILES.filter((x) => groupOf(x) === group)) {
        const hot = hotLabel(t.id);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ed-swatch";
        b.dataset.terrain = t.id;
        b.title = t.kind === "harbor" ? `Haven ${t.name}` : hot ? `${t.name} (${hot})` : t.name;
        const img = ["land", "coast", "mist"].includes(t.kind)
          ? `<img alt="" draggable="false" src="${tileSrc(t.id, t.kind === "coast" ? 8 : 1)}">`
          : t.kind === "sea" ? `<span class="ed-swatch-water"></span>`
          : `<svg class="ed-swatch-hex" viewBox="0 0 100 87">${paletteIcon(t)}</svg>`;
        b.innerHTML = `
          <span class="ed-swatch-img">${img}</span>
          <span class="ed-swatch-name"></span>
          ${hot ? `<span class="ed-swatch-key">${hot}</span>` : ""}
          <span class="ed-swatch-count"></span>`;
        if (t.kind === "fish") b.title = "Visgrond (om een buitenhoek of in een inham van de kust)";
        if (t.kind === "treasure") b.title = "Schat (op een kruising in zee, verborgen tot een boot hem vindt)";
        b.querySelector(".ed-swatch-name").textContent = t.name;
        b.addEventListener("click", () => select(selected === t.id ? null : t.id));
        if (!TileInfo.has(t.id)) { wrap.append(b); continue; }
        // Bijzondere tegel: vierkantje met een vraagteken, opent de uitleg (js/tile-info.js)
        const box = document.createElement("div"), q = document.createElement("button");
        box.className = "ed-swatch-box";
        q.type = "button";
        q.className = "ed-swatch-info";
        q.textContent = "?";
        q.title = `Hoe werkt ${t.name}?`;
        q.setAttribute("aria-label", q.title);
        q.addEventListener("click", () => TileInfo.open(t.id));
        box.append(b, q);
        wrap.append(box);
      }
    }
    fitPalette();
  }

  // Vijf tegels naast elkaar; past dat niet in de hoogte (meer tegels, melding in beeld), dan meer kolommen
  function fitPalette() {
    const pals = $("ed-pals");
    if (phone() || !pals.clientHeight) return; // telefoon: vaste kolommen (css); scenario's staan open
    for (let c = 5; c <= 12; c++) {
      pals.style.setProperty("--cols", c);
      if (pals.scrollHeight <= pals.clientHeight + 1) break;
    }
  }

  function select(terrain) {
    selected = terrain;
    document.querySelectorAll(".ed-swatch").forEach((b) => b.classList.toggle("selected", b.dataset.terrain === terrain));
    document.body.classList.toggle("ed-has-selection", Boolean(terrain));
    document.body.classList.toggle("ed-sel-harbor", isHarborSel());
    document.body.classList.toggle("ed-sel-fish", isFishSel());
    document.body.classList.toggle("ed-sel-treasure", isTreasureSel());
    document.body.classList.toggle("ed-sel-tile", Boolean(terrain) && !isEdgeSel());
    if (terrain && sizing) setSizing(false);
    markTools();
    hoverEdge = null;
    hoverFish = null;
    hoverTreasure = null;
    updateHover();
  }

  // ---------- Telefoon: stand Bord, gum en de regel boven het bord ----------
  function setSizing(on) {
    if (sizing === on) return;
    sizing = on;
    document.body.classList.toggle("ed-sizing", on);
    if (on) select(null);
    markTools();
    renderMapName();
    updateView(true);
  }

  function markTools() {
    $("ed-size").classList.toggle("active", sizing);
    $("ed-erase").classList.toggle("active", !selected && !sizing);
  }

  function updateCounts() {
    const counts = {};
    for (const t of placed.values()) counts[t.terrain] = (counts[t.terrain] ?? 0) + 1;
    for (const h of harbors.values()) counts[`haven_${h.type}`] = (counts[`haven_${h.type}`] ?? 0) + 1;
    counts.visgrond = fishgrounds.size;
    counts.schat = treasures.size;
    document.querySelectorAll(".ed-swatch").forEach((b) => {
      const n = counts[b.dataset.terrain] ?? 0;
      const c = b.querySelector(".ed-swatch-count");
      const max = MAX_PER_MAP[b.dataset.terrain];
      c.textContent = !n ? "" : max ? `${n}/${max}` : n; // "2/3" bij tegels met een maximum
      c.hidden = !n;
      c.classList.toggle("full", Boolean(max) && n >= max);
    });
    const complete = isComplete();
    const desert = hasDesert();
    const stuck = fortStuck();
    const playable = complete && desert && !stuck;
    const play = $("ed-play");
    // Altijd zichtbaar (geen verspringende knoppen); grijs zolang de kaart niet speelbaar is
    if (playable && play.disabled) { play.classList.remove("pop"); void play.offsetWidth; play.classList.add("pop"); }
    const notReady = !complete ? `Eerst alle vakken vullen (nog ${cells.size - placed.size})` : !desert ? "Leg minstens één woestijn" : stuck ? FORT_MSG : "";
    const left = cells.size - placed.size;
    status = !complete ? `Nog ${left} ${left === 1 ? "vak" : "vakken"} leeg` : !desert ? "Leg nog een woestijn" : stuck ? FORT_MSG : "";
    statusWarn = complete && !playable;
    play.disabled = !playable;
    play.title = playable ? "Deze kaart spelen" : notReady;
    const saveBtn = $("ed-save");
    saveBtn.disabled = !playable;
    saveBtn.title = playable ? "Opslaan als eigen scenario" : notReady;

    // Vol maar geen woestijn: vaste melding onder de knoppen, en een toast zodra het zo wordt
    const missing = complete && !desert;
    $("ed-warn").textContent = missing ? DESERT_MSG : stuck ? FORT_MSG : "";
    $("ed-warn").hidden = !missing && !stuck;
    document.querySelector('.ed-swatch[data-terrain="woestijn"]')?.classList.toggle("needed", missing);
    if (missing && !missingDesert) toast(DESERT_MSG);
    if (stuck && !fortWasStuck) toast(FORT_MSG);
    fortWasStuck = stuck;
    missingDesert = missing;
    const fillBtn = $("ed-fill");
    fillBtn.disabled = complete;
    fillBtn.title = complete ? "Alle vakken zijn gevuld" : `Vul de ${cells.size - placed.size} lege vakken met willekeurige tegels`;
    const harborBtn = $("ed-harbors");
    const hasLand = [...placed.keys()].some(isLand);
    harborBtn.disabled = !complete || !hasLand;
    harborBtn.title = !complete ? "Eerst alle vakken vullen" : !hasLand ? "Er ligt nog geen land"
      : "Havens gebalanceerd langs de kust leggen (vervangt de huidige havens)";
    renderMapName();
  }

  function renderMapName() {
    // Alleen de naam van het scenario, klein naast de titel (title: de hele naam als hij niet past)
    $("ed-mapname").textContent = $("ed-mapname").title = mapName;
    const line = $("ed-status");
    line.textContent = previewing ? mapName : sizing ? "Tik op + of − voor een groter of kleiner bord" : status || mapName || "Klaar om te spelen";
    line.classList.toggle("warn", statusWarn && !sizing && !previewing);
  }

  // ---------- Aanwijzen: spooktegel op een leeg vak, spookhaven op een rand ----------
  function updateHover() {
    const cell = hoverKey && cells.get(hoverKey);
    ghost.style.display = "none";
    ghostWater.style.display = "none";
    ghostHarbor.replaceChildren();
    ghostFish.replaceChildren();
    ghostTreasure.replaceChildren();

    if (isTreasureSel()) {
      hoverRing.style.display = "none";
      if (!hoverTreasure) return;
      const exists = treasures.has(treasureKey(hoverTreasure));
      ghostTreasure.append(treasureNode(hoverTreasure, "ed-treasure"));
      ghostTreasure.classList.toggle("erase", exists);
      ghostTreasure.classList.toggle("blocked", !exists && Boolean(treasureClash(hoverTreasure)));
      return;
    }

    if (isFishSel()) {
      hoverRing.style.display = "none";
      if (!hoverFish) return;
      const exists = fishgrounds.has(fishKey(hoverFish));
      ghostFish.append(fishNode(hoverFish, "ed-fish"));
      ghostFish.classList.toggle("erase", exists);
      ghostFish.classList.toggle("blocked", !exists && Boolean(fishClash(hoverFish) || fishOnHarbor(hoverFish)));
      return;
    }

    if (isHarborSel()) {
      hoverRing.style.display = "none";
      if (!hoverEdge) return;
      const type = TILE[selected].type;
      const existing = harbors.get(`${hoverEdge.q},${hoverEdge.r},${hoverEdge.dir}`);
      const { pier, badge } = Board.drawHarbor({ ...hoverEdge, type }, { size: SIZE, cls: "ed-harbor" });
      ghostHarbor.classList.toggle("erase", existing?.type === type);
      ghostHarbor.classList.toggle("blocked", !existing && Boolean(harborClash(hoverEdge)));
      ghostHarbor.append(pier, badge);
      return;
    }

    if (!cell) { hoverRing.style.display = "none"; return; }
    // Weghalen alleen bij dezelfde soort (of niets gekozen); een andere soort vervangt
    const here = placed.get(hoverKey);
    const willErase = (Boolean(here) && (!selected || here.terrain === selected)) || (!here && !selected && extra.has(hoverKey));
    if (!willErase && atMax(selected)) { hoverRing.style.display = "none"; return; } // op: geen voorbeeld tonen
    hoverRing.setAttribute("points", pointsOf(Hex.corners(cell.center, SIZE * 0.96)));
    hoverRing.classList.toggle("erase", willErase);
    hoverRing.classList.toggle("place", !willErase && Boolean(selected));
    hoverRing.style.display = "";
    if (!selected || willErase) return;

    const preview = newTile(hoverKey, selected);
    const src = tileSrc(selected, TILE[selected].kind === "land" ? 1 : preview.variant);
    if (src) {
      ghost.setAttribute("href", src);
      ghost.setAttribute("x", cell.center.x - W / 2);
      ghost.setAttribute("y", cell.center.y - H / 2);
      ghost.style.display = "";
    } else {
      ghostWater.setAttribute("points", pointsOf(Hex.corners(cell.center, SIZE * 0.97)));
      ghostWater.style.display = "";
    }
  }

  // ---------- Invoer op het bord ----------
  function keyFromEvent(e) {
    const target = document.elementFromPoint(e.clientX, e.clientY);
    return target?.closest?.("[data-key]")?.dataset.key ?? null;
  }

  function boardPoint(e) {
    const m = svg.getScreenCTM();
    if (!m) return null;
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  }

  function applyDrag(key) {
    if (!key) return;
    if (drag === "place") place(key);
    if (drag === "erase") erase(key);
  }

  function bindBoard() {
    const down = (e) => {
      // Rechtsklik op een leeg los vak: vak weghalen
      if (e.button === 2 && !previewing) {
        const k = keyFromEvent(e);
        if (k && removeCell(k)) e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      const ctl = e.target.closest?.("[data-ctl]");
      if (ctl) {
        e.preventDefault();
        const [op, side] = ctl.dataset.ctl.split("-");
        resizeGrid(op, side);
        return;
      }
      // Stand Bord (telefoon): alleen vakken erbij of eraf, wat er ligt blijft liggen
      if (sizing) {
        const plus = e.target.closest?.("[data-add]"), k = keyFromEvent(e);
        if (plus) addCell(plus.dataset.add);
        else if (k && extra.has(k) && !removeCell(k)) toast("Er ligt een tegel op: haal die eerst weg met de gum");
        return;
      }
      if (isHarborSel()) {
        e.preventDefault();
        const edge = nearestEdge(boardPoint(e));
        if (edge) { toggleHarbor(edge, TILE[selected].type); updateHover(); }
        else toast("Leg een haven op de rand van een landtegel, aan de zeekant");
        return;
      }
      if (isTreasureSel()) {
        e.preventDefault();
        const t = nearestTreasure(boardPoint(e));
        if (t) { toggleTreasure(t); updateHover(); }
        else toast("Leg een schat op een kruising in zee: alleen zee eromheen, minstens één rand van de kust af");
        return;
      }
      if (isFishSel()) {
        e.preventDefault();
        const f = nearestFish(boardPoint(e));
        if (f) { toggleFish(f); updateHover(); }
        else toast("Leg een visgrond in een hoek van de kust: om een buitenhoek of in een inham, langs twee kustranden");
        return;
      }
      const hb = e.target.closest?.("[data-harbor]");
      if (hb) { e.preventDefault(); removeHarbor(hb.dataset.harbor); return; }
      const tb = e.target.closest?.(".ed-treasure[data-treasure]");
      if (tb && !tb.closest(".ed-ghost-treasure")) { e.preventDefault(); removeTreasure(tb.dataset.treasure); return; }
      const fb = e.target.closest?.(".ed-fish[data-fish]");
      if (fb && !fb.closest(".ed-ghost-fish")) { e.preventDefault(); removeFish(fb.dataset.fish); return; }
      // Los vak erbij; met een gekozen tegel komt die er meteen op (en slepen gaat door)
      const slot = e.target.closest?.("[data-add]");
      if (slot) {
        e.preventDefault();
        const k = slot.dataset.add;
        if (addCell(k) && selected) { drag = "place"; place(k); }
        return;
      }
      const key = keyFromEvent(e);
      if (!key) return;
      e.preventDefault();
      // Andere tegel gekozen: vervangen (en slepen schildert eroverheen); dezelfde of geen: weghalen
      const here = placed.get(key);
      if (here && (!selected || here.terrain === selected)) drag = "erase";
      else if (selected) drag = "place";
      else if (removeCell(key)) return; // leeg los vak zonder gekozen tegel: vak weg
      else { nudgePalette(); return; }
      applyDrag(key);
    };

    const move = (e) => {
      if (isTreasureSel()) {
        const t = nearestTreasure(boardPoint(e));
        if ((t && treasureKey(t)) !== (hoverTreasure && treasureKey(hoverTreasure))) { hoverTreasure = t; updateHover(); }
        return;
      }
      if (isFishSel()) {
        const f = nearestFish(boardPoint(e));
        if ((f && fishKey(f)) !== (hoverFish && fishKey(hoverFish))) { hoverFish = f; updateHover(); }
        return;
      }
      if (isHarborSel()) {
        const edge = nearestEdge(boardPoint(e));
        const same = edge && hoverEdge && edge.q === hoverEdge.q && edge.r === hoverEdge.r && edge.dir === hoverEdge.dir;
        if (!same) { hoverEdge = edge; updateHover(); }
        return;
      }
      if (drag === "place" && selected) {
        const slot = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-add]");
        if (slot && !atMax(selected) && addCell(slot.dataset.add)) place(slot.dataset.add);
      }
      const key = keyFromEvent(e);
      if (key !== hoverKey) { hoverKey = key; updateHover(); }
      if (drag) applyDrag(key);
    };

    svg.addEventListener("pointerdown", (e) => (e.pointerType === "touch" ? touchDown(e) : down(e)));
    svg.addEventListener("pointermove", (e) => (e.pointerType === "touch" ? touchMove(e) : move(e)));
    window.addEventListener("pointerup", touchUp);
    window.addEventListener("pointercancel", touchUp);

    // Vingers: tikken = zoals de muis (op een tablet ook vegen), maar pas bij loslaten of bewegen, want een tweede vinger maakt er
    // zoomen en schuiven van. Ingedrukt houden op een tegel = ander plaatje (op de laptop: scrollen).
    const TAP_PX = 8, HOLD_MS = 480;
    const fingers = new Map(); // pointerId -> { x, y }
    let waiting = null, pinch = null; // waiting = { e, timer }; pinch = { d, w, at } of { spent } tot alle vingers los zijn
    const stopWaiting = () => { const e = waiting?.e; clearTimeout(waiting?.timer); waiting = null; return e; };
    const pair = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }; };

    function touchDown(e) {
      e.preventDefault();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) {
        stopWaiting();
        drag = null;
        cancelAnimationFrame(vbAnim);
        const p = pair();
        pinch = { d: p.d, w: vb.w, at: boardPoint(p) };
      }
      if (fingers.size > 1) return;
      const timer = setTimeout(() => {
        const key = keyFromEvent(e);
        if (sizing || isEdgeSel() || !key || (TILE[placed.get(key)?.terrain]?.count ?? 1) < 2) return;
        stopWaiting();
        cycleVariant(key, 1);
      }, HOLD_MS);
      waiting = { e, timer };
    }

    function touchMove(e) {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      if (waiting && Math.hypot(e.clientX - f.x, e.clientY - f.y) < TAP_PX) return;
      f.x = e.clientX; f.y = e.clientY;
      if (pinch) {
        if (!pinch.at) return;
        if (pinch.pan) zoomTo({ d: 1, clientX: e.clientX, clientY: e.clientY });
        else if (fingers.size === 2) zoomTo(pair());
        return;
      }
      // Telefoon: tekenen alleen met tikken; één vinger bewegen schuift de (ingezoomde) kaart
      if (waiting && phone()) {
        stopWaiting();
        cancelAnimationFrame(vbAnim);
        pinch = { pan: true, d: 1, w: vb.w, at: boardPoint(e) };
        return;
      }
      if (waiting) down(stopWaiting());
      if (drag) move(e);
    }

    function touchUp(e) {
      if (!fingers.delete(e.pointerId)) return;
      const tap = stopWaiting();
      if (tap && e.type === "pointerup") down(tap);
      drag = null;
      hoverKey = null;
      updateHover();
      if (pinch) pinch = fingers.size ? { spent: true } : null;
      remember();
    }

    // Het punt onder de vingers blijft eronder; nooit verder uit dan de hele kaart
    function zoomTo(p) {
      const full = viewSize(), c = viewCenter();
      const w = Math.min(full.w, Math.max(full.w / 4, pinch.w * pinch.d / p.d)), h = w * full.h / full.w;
      vb = { ...vb, w, h };
      svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${w} ${h}`);
      const now = boardPoint(p), clamp = (v, mid, size, part) => Math.max(mid - size / 2, Math.min(mid + size / 2 - part, v));
      vb.x = clamp(vb.x + pinch.at.x - now.x, c.x, full.w, w);
      vb.y = clamp(vb.y + pinch.at.y - now.y, c.y, full.h, h);
      applyView();
    }

    svg.addEventListener("pointerleave", () => { hoverKey = null; hoverEdge = null; hoverFish = null; hoverTreasure = null; updateHover(); });
    window.addEventListener("pointerup", () => { drag = null; });
    window.addEventListener("blur", () => { drag = null; });

    svg.addEventListener("wheel", (e) => {
      const key = keyFromEvent(e);
      if (!key || !placed.has(key)) return;
      e.preventDefault();
      cycleVariant(key, e.deltaY > 0 ? 1 : -1);
    }, { passive: false });

    svg.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // Geklikt zonder tegel gekozen: het palet even laten oplichten
  function nudgePalette() {
    document.querySelectorAll(".ed-palette").forEach((pal) => {
      pal.classList.remove("nudge");
      void pal.offsetWidth;
      pal.classList.add("nudge");
    });
    toast(phone() ? "Kies eerst een tegel" : "Kies eerst een tegel links");
  }

  // ---------- Scenario's ----------
  function loadOwn() {
    try {
      const list = JSON.parse(localStorage.getItem(SCENARIO_KEY));
      return Array.isArray(list) ? list.filter((s) => s && s.name && s.map) : [];
    } catch { return []; }
  }

  function storeOwn(list) {
    try { localStorage.setItem(SCENARIO_KEY, JSON.stringify(list)); return true; } catch { return false; }
  }

  const findOwn = (name) => loadOwn().find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase());

  function saveScenario(name) {
    name = name.trim();
    const list = loadOwn();
    const existing = list.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
    mapName = name;
    const entry = { id: existing?.id ?? `s${Date.now()}`, name, saved: Date.now(), map: serialize() };
    if (existing) list[list.indexOf(existing)] = entry;
    else list.push(entry);
    if (!storeOwn(list)) { toast("Opslaan lukte niet (opslag vol of geblokkeerd)"); return false; }
    dirty = false;
    save();
    renderMapName();
    toast(existing ? `"${name}" bijgewerkt` : `"${name}" opgeslagen bij je scenario's`);
    return true;
  }

  function openMap(map, name) {
    load(map);
    mapName = name;
    dirty = false;
    document.body.classList.remove("ed-ready");
    buildBoard();
    save();
    requestAnimationFrame(() => document.body.classList.add("ed-ready"));
  }

  // Kleine kaart als voorbeeld in de lijst
  const THUMB_COLORS = {
    hout: "#2f6b3a", wol: "#8fc25a", graan: "#e2b93b", steen: "#c4622d", erts: "#7d7f8c",
    goud: "#f2c94c", woestijn: "#d9c08c", meer: "#4aa3c9", vulkaan: "#6b2a22", roulette: "#c98a3c", honing: "#f0a81e", dwaalbos: "#8a5a22", reus: "#b75a2f", burcht: "#4a4f58", kust: "#3d8fae", zee: "#1d4f6e",
  };

  function thumbnail(map) {
    const g = clampGrid(map.grid ?? DEFAULT_GRID);
    const byKey = new Map((map.tiles ?? []).map((t) => [keyOf(t.q, t.r), t.terrain]));
    const s = el("svg", { class: "ed-thumb", preserveAspectRatio: "xMidYMid meet" });
    const pts = [];
    for (const h of cellHexes(g, extraOf(map, g))) {
      const c = Hex.toPixel(h, 1);
      pts.push(c);
      const terrain = byKey.get(keyOf(h.q, h.r));
      s.append(el("polygon", { points: pointsOf(Hex.corners(c, 0.94)), fill: THUMB_COLORS[terrain] ?? "#c9cfcc" }));
    }
    for (const h of map.harbors ?? []) {
      if (!DIRS[h.dir]) continue;
      const e = edgeGeo(h.q, h.r, h.dir);
      s.append(el("circle", { cx: e.x, cy: e.y, r: 0.2, fill: "#f3e6c4", stroke: "#5a3d1f", "stroke-width": 0.08 }));
    }
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    s.setAttribute("viewBox", `${Math.min(...xs) - 1.2} ${Math.min(...ys) - 1.1} ${Math.max(...xs) - Math.min(...xs) + 2.4} ${Math.max(...ys) - Math.min(...ys) + 2.2}`);
    return s;
  }

  function scenarioCard({ name, map, meta, kind, onDelete }) {
    const card = document.createElement("div");
    card.className = `ed-card ${kind}`;
    const main = document.createElement("button");
    main.type = "button";
    main.className = "ed-card-main";
    const land = (map.tiles ?? []).filter((t) => Board.LAND.has(t.terrain)).length;
    const g = clampGrid(map.grid ?? DEFAULT_GRID);
    const span = spanOf(cellHexes(g, extraOf(map, g)));
    // Compact: geen label (de knop bovenin zegt al welke lijst het is), beschrijving als tooltip
    main.innerHTML = `
      <span class="ed-card-thumb"></span>
      <span class="ed-card-body">
        <span class="ed-card-name"></span>
        <span class="ed-card-meta"></span>
      </span>`;
    main.querySelector(".ed-card-thumb").append(thumbnail(map));
    main.querySelector(".ed-card-name").textContent = name;
    main.querySelector(".ed-card-meta").textContent =
      `${kind !== "builtin" && meta ? `${meta} · ` : ""}${land} land · ${(map.harbors ?? []).length} havens · ${span.w} × ${span.h}`;
    if (kind === "builtin" && meta) main.title = meta;
    main.addEventListener("click", () => previewScenario(card, name, map));
    if (previewing?.name === name && (previewing.map === map || sameMap(previewing.map, map))) card.classList.add("selected");
    card.append(main);

    if (onDelete) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "ed-card-del";
      del.title = "Verwijderen";
      del.textContent = "×";
      let armed = null;
      del.addEventListener("click", () => {
        if (!armed) {
          del.textContent = "Verwijderen?";
          del.classList.add("armed");
          armed = setTimeout(() => { armed = null; del.textContent = "×"; del.classList.remove("armed"); }, 2500);
          return;
        }
        clearTimeout(armed);
        onDelete();
      });
      card.append(del);
    }
    return card;
  }

  // Welke lijst open staat: kant-en-klaar of eigen (onthouden zolang de pagina open is)
  let scenTab = "builtin";
  function setScenTab(tab) {
    scenTab = tab;
    document.querySelectorAll(".ed-scen-tab").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    document.querySelectorAll(".ed-list[data-list]").forEach((l) => { l.hidden = l.dataset.list !== tab; });
    document.querySelector(".ed-online-search").hidden = tab !== "online";
    $("ed-levels").hidden = tab !== "builtin";
    const scroll = document.querySelector(".ed-scen-scroll");
    if (scroll) scroll.scrollTop = 0;
    if (tab === "online") loadOnline();
  }

  // Welk niveau zichtbaar is bij kant-en-klaar (onthouden zolang de pagina open is).
  // Alleen tonen/verbergen, zodat een gekozen kaart gemarkeerd blijft.
  let scenLevel = Scenarios.LEVELS[0].id;
  function setScenLevel(level) {
    scenLevel = level;
    document.querySelectorAll(".ed-level").forEach((b) => {
      const on = b.dataset.level === level;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll(".ed-level-list").forEach((l) => { l.hidden = l.dataset.level !== level; });
    document.querySelector(".ed-scen-scroll").scrollTop = 0;
  }

  // ---------- Online kaarten (openbare lijst, js/online-maps.js) ----------
  const MAKER_KEY = "hexbord-maker";
  let onlineMaps = null;     // laatst opgehaalde lijst (null = nog ophalen)
  let onlineState = "idle";  // idle | loading | error
  const dateText = (t) => (t ? new Date(t).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "");

  function onlineNote(text) {
    const p = document.createElement("p");
    p.className = "ed-empty";
    p.textContent = text;
    return p;
  }

  async function loadOnline(force = false) {
    if (!OnlineMaps.available()) { renderOnline(); return; }
    if (onlineState === "loading" || (onlineMaps && !force)) { renderOnline(); return; }
    onlineState = "loading";
    renderOnline();
    try {
      onlineMaps = await OnlineMaps.list();
      onlineState = "idle";
    } catch (err) {
      console.warn("Online kaarten:", err);
      onlineState = "error";
    }
    renderOnline();
  }

  function renderOnline() {
    const box = $("ed-list-online");
    if (!OnlineMaps.available()) {
      box.replaceChildren(onlineNote("Online kaarten zijn nog niet ingesteld (js/firebase-config.js)."));
      return;
    }
    if (onlineState === "loading" && !onlineMaps) { box.replaceChildren(onlineNote("Online kaarten laden…")); return; }
    if (onlineState === "error") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "ed-online-retry";
      retry.textContent = "Opnieuw proberen";
      retry.addEventListener("click", () => loadOnline(true));
      box.replaceChildren(onlineNote("Kon de online kaarten niet laden. Heb je internet?"), retry);
      return;
    }
    const q = $("ed-online-q").value.trim().toLowerCase();
    const list = (onlineMaps ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || s.author.toLowerCase().includes(q));
    const cards = list.map((s) => scenarioCard({
      name: s.name,
      map: s.map,
      meta: `door ${s.author}${s.mine ? " (jij)" : ""} · ${dateText(s.updated || s.created)}`,
      kind: "online",
      onDelete: (s.mine || OnlineMaps.isAdmin) ? async () => {
        try {
          await OnlineMaps.remove(s.id);
          onlineMaps = onlineMaps.filter((x) => x.id !== s.id);
          renderOnline();
          toast(`"${s.name}" offline gehaald`);
        } catch (err) {
          console.warn(err);
          toast("Verwijderen lukte niet");
        }
      } : null,
    }));
    const empty = !onlineMaps?.length
      ? "Nog geen online kaarten. Zet er een online via Opslaan → Ook online delen."
      : `Geen kaarten gevonden voor "${q}".`;
    const nodes = cards.length ? cards : [onlineNote(empty)];
    // Je eigen ID (anonieme login van deze browser): nodig om jezelf beheerder te maken
    if (OnlineMaps.uid) {
      const id = onlineNote(`${OnlineMaps.isAdmin ? "Beheerder · " : ""}Jouw ID: ${OnlineMaps.uid}`);
      id.classList.add("ed-online-uid");
      id.title = "Tik om te kopiëren"; // selecteren kan niet
      id.style.cursor = "pointer";
      id.addEventListener("click", () => navigator.clipboard.writeText(OnlineMaps.uid).then(() => toast("ID gekopieerd"), () => toast("Kopiëren lukte niet")));
      nodes.push(id);
    }
    box.replaceChildren(...nodes);
  }

  async function publishOnline(name, author) {
    const map = serialize();
    const land = (map.tiles ?? []).filter((t) => Board.LAND.has(t.terrain)).length;
    const span = spanOf(cellHexes());
    toast("Online zetten…");
    try {
      const res = await OnlineMaps.upload({ name, author, map: { ...map, name }, land, w: span.w, h: span.h });
      onlineMaps = null; // lijst opnieuw ophalen
      toast(res.updated ? `"${name}" online bijgewerkt` : `"${name}" staat online`);
    } catch (err) {
      console.warn("Online zetten:", err);
      toast("Online zetten lukte niet");
    }
  }

  function renderScenarios() {
    const builtin = $("ed-list-builtin");
    // Per niveau een knop en een eigen lijst; alleen het gekozen niveau is te zien
    $("ed-levels").replaceChildren(...Scenarios.LEVELS.map((lv) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `ed-level ed-level-${lv.id}`;
      b.dataset.level = lv.id;
      b.textContent = lv.name;
      b.addEventListener("click", () => setScenLevel(lv.id));
      return b;
    }));
    builtin.replaceChildren(...Scenarios.LEVELS.map((lv) => {
      const group = document.createElement("div");
      group.className = "ed-level-list";
      group.dataset.level = lv.id;
      group.append(...Scenarios.builtin.filter((s) => s.level === lv.id)
        .map((s) => scenarioCard({ name: s.name, map: s.map, meta: s.description, kind: "builtin" })));
      return group;
    }));
    setScenLevel(scenLevel);

    const own = $("ed-list-own");
    const list = loadOwn().sort((a, b) => (b.saved ?? 0) - (a.saved ?? 0));
    if (!list.length) {
      const p = document.createElement("p");
      p.className = "ed-empty";
      p.textContent = "Nog niets opgeslagen. Vul alle vakken van een kaart en klik op Opslaan.";
      own.replaceChildren(p);
      return;
    }
    own.replaceChildren(...list.map((s) => scenarioCard({
      name: s.name,
      map: s.map,
      meta: s.saved ? new Date(s.saved).toLocaleDateString("nl-NL", { day: "numeric", month: "short" }) : "",
      kind: "own",
      onDelete: () => {
        storeOwn(loadOwn().filter((x) => x.id !== s.id));
        renderScenarios();
        toast(`"${s.name}" verwijderd`);
      },
    })));
  }

  // keep = de bekeken kaart blijft staan (na "Bewerken"); anders komt de werkkaart terug
  function showScenarios(open, { keep = false } = {}) {
    if (open) { setSizing(false); renderScenarios(); setScenTab(scenTab); }
    else if (previewing && !keep) restoreWorkMap();
    if (!open) previewing = null;
    $("ed-panel").classList.toggle("show-scenarios", open);
    $("ed-panel").scrollTop = 0;
    document.querySelector(".ed-scen-scroll").scrollTop = 0;
    document.body.classList.toggle("ed-previewing", Boolean(open && previewing));
    updatePreviewBar();
  }

  // Keuzebalk onderin staat er altijd; zonder gekozen scenario zijn de knoppen grijs
  function updatePreviewBar() {
    $("ed-preview").classList.toggle("empty", !previewing);
    for (const id of ["ed-preview-play", "ed-preview-edit", "ed-preview-test"]) $(id).disabled = !previewing;
  }

  // ---------- Scenario bekijken: eerst op het bord, dan spelen / bewerken / testbord ----------
  function rebuild() {
    document.body.classList.remove("ed-ready");
    buildBoard();
    requestAnimationFrame(() => document.body.classList.add("ed-ready"));
  }

  function previewScenario(card, name, map) {
    if (!previewing) previewing = { backup: serialize(), dirty };
    previewing.name = name;
    previewing.map = map;
    load(map);
    mapName = name;
    select(null);
    rebuild();
    document.querySelectorAll(".ed-card.selected").forEach((c) => c.classList.remove("selected"));
    card?.classList.add("selected");
    document.body.classList.add("ed-previewing");
    renderMapName();
    updatePreviewBar();
  }

  // Zelfde tegels, havens, vis en schatten? (volgorde, naam en losse velden tellen niet)
  const mapText = (m) => JSON.stringify([
    ...(m.tiles ?? []).map((t) => `t${t.q},${t.r},${t.terrain}`), ...(m.harbors ?? []).map((h) => `h${h.q},${h.r},${h.dir},${h.type}`),
    ...(m.fishgrounds ?? []).map((f) => `f${f.q},${f.r},${f.dir}`), ...(m.treasures ?? []).map((t) => `s${t.q},${t.r},${t.c}`),
  ].sort());
  const sameMap = (a, b) => mapText(a) === mapText(b);

  // Vanuit de spelregels (knop Editor, editor.html#kaart): de gekozen kaart ligt op het bord, met de lijst ernaast om hem te
  // bewerken of een andere te kiezen. Is het de werkkaart zelf, dan kun je meteen verder tekenen. De werkkaart blijft
  // bewaard tot je op Bewerken drukt.
  function openChosen() {
    let map = null;
    try { map = JSON.parse(localStorage.getItem(PLAY_MAP_KEY)); } catch { /* geen kaart */ }
    if (!map || !Array.isArray(map.tiles) || !map.tiles.length || sameMap(map, serialize())) return;
    const name = map.name || "Eigen kaart";
    const has = (list) => list.some((x) => x.name === name && sameMap(x.map, map));
    const builtin = Scenarios.builtin.find((x) => x.name === name && sameMap(x.map, map));
    previewScenario(null, name, map);
    if (builtin) { scenTab = "builtin"; scenLevel = builtin.level; }
    else if (has(loadOwn())) scenTab = "own";
    showScenarios(true);
    setScenLevel(scenLevel);
    // Alleen de lijst scrollen: scrollIntoView schuift ook de pagina zelf op (het paneel komt nog binnen) en dan ligt de kust verkeerd
    const card = document.querySelector(".ed-list:not([hidden]) .ed-card.selected"), box = document.querySelector(".ed-scen-scroll");
    if (card) { const a = card.getBoundingClientRect(), b = box.getBoundingClientRect(); box.scrollTop += a.top - b.top - (b.height - a.height) / 2; }
  }

  function restoreWorkMap() {
    const p = previewing;
    previewing = null;
    load(p.backup);
    dirty = p.dirty;
    rebuild();
    renderMapName();
  }

  // Bewerken: de bekeken kaart wordt de werkkaart
  function editPreview() {
    if (!previewing) return;
    const { name } = previewing;
    previewing = null;
    mapName = name;
    dirty = false;
    save();
    renderMapName();
    showScenarios(false, { keep: true });
    if (phone()) select("hout"); // zonder keuze is het daar de gum
    toast(`Scenario geladen: ${name}`);
  }

  // Spelen (instellingen + lobby) of als testbord (tijdelijk: meteen starten, zonder telefoons).
  // De werkkaart in de editor blijft zoals hij was.
  function playPreview(asTestBoard) {
    if (!previewing) return;
    if (!(previewing.map.tiles || []).some((t) => t.terrain === "woestijn")) {
      toast("Deze kaart heeft geen woestijn: kies Bewerken en leg er een");
      return;
    }
    const map = { ...previewing.map, name: previewing.name };
    try { localStorage.setItem(PLAY_MAP_KEY, JSON.stringify(map)); } catch { toast("Kon de kaart niet doorgeven"); return; }
    location.href = asTestBoard ? "index.html#testbord" : "index.html#spelen";
  }

  // ---------- Venster: naam geven (opslaan / opslaan en spelen) ----------
  let modalMode = null;

  function openModal(mode) {
    if (isComplete() && hasDesert() && fortStuck()) { toast(FORT_MSG); return; }
    if (!isComplete() || !hasDesert()) { toast(!isComplete() ? `Eerst alle vakken vullen (nog ${cells.size - placed.size} leeg)` : DESERT_MSG); return; }
    modalMode = mode;
    $("ed-modal-title").textContent = mode === "save" ? "Scenario opslaan" : "Spelen met deze kaart";
    $("ed-modal-text").textContent = mode === "save"
      ? "Geef de kaart een naam. Hij komt bij je eigen scenario's."
      : "Wil je de kaart eerst bewaren bij je eigen scenario's? Dan kun je hem later weer kiezen.";
    const actions = $("ed-modal-actions");
    actions.replaceChildren();
    const btn = (label, cls, fn, type = "button") => {
      const b = document.createElement("button");
      b.type = type;
      b.textContent = label;
      if (cls) b.className = cls;
      if (fn) b.addEventListener("click", fn);
      actions.append(b);
      return b;
    };
    btn("Annuleren", "", closeModal);
    if (mode === "play") btn("Gewoon spelen", "", () => play());
    btn(mode === "save" ? "Opslaan" : "Opslaan en spelen", "primary", null, "submit");
    const input = $("ed-name");
    input.value = mapName;
    updateNameHint();
    // Online delen: alleen bij Opslaan en als Firebase is ingesteld
    $("ed-share").hidden = !(mode === "save" && OnlineMaps.available());
    $("ed-share-on").checked = false;
    $("ed-author-field").hidden = true;
    try { $("ed-author").value = localStorage.getItem(MAKER_KEY) || ""; } catch { /* privémodus */ }
    $("ed-modal").classList.remove("hidden");
    setTimeout(() => { input.focus(); input.select(); }, 50);
  }

  // Zelfde venster als vraag zonder naamveld: tekst, optioneel een lijstje, Annuleren + akkoordknop
  let confirmFn = null;
  function openConfirm({ title, text, items = [], ok = "Akkoord", onOk }) {
    modalMode = "confirm";
    confirmFn = onOk;
    $("ed-modal-form").classList.add("ed-confirm");
    $("ed-share").hidden = true;
    $("ed-modal-title").textContent = title;
    const p = $("ed-modal-text");
    p.textContent = text;
    if (items.length) {
      const ul = document.createElement("ul");
      ul.className = "ed-modal-list";
      for (const t of items) { const li = document.createElement("li"); li.textContent = t; ul.append(li); }
      p.append(ul);
    }
    const actions = $("ed-modal-actions");
    actions.replaceChildren();
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Annuleren";
    cancel.addEventListener("click", closeModal);
    const go = document.createElement("button");
    go.type = "submit";
    go.className = "primary";
    go.textContent = ok;
    actions.append(cancel, go);
    $("ed-modal").classList.remove("hidden");
    setTimeout(() => go.focus(), 50);
  }

  function closeModal() {
    modalMode = null;
    confirmFn = null;
    $("ed-modal").classList.add("hidden");
    $("ed-modal-form").classList.remove("ed-confirm");
  }

  function updateNameHint() {
    const name = $("ed-name").value.trim();
    $("ed-name-hint").textContent = name && findOwn(name) ? "Er is al een eigen scenario met deze naam: het wordt overschreven." : "";
  }

  function submitModal() {
    if (modalMode === "confirm") { const fn = confirmFn; closeModal(); fn?.(); return; }
    const input = $("ed-name");
    const name = input.value.trim();
    if (!name) {
      input.classList.remove("shake");
      void input.offsetWidth;
      input.classList.add("shake");
      input.focus();
      return;
    }
    const share = modalMode === "save" && !$("ed-share").hidden && $("ed-share-on").checked;
    const author = $("ed-author").value.trim();
    if (share && !author) {
      const a = $("ed-author");
      a.classList.remove("shake");
      void a.offsetWidth;
      a.classList.add("shake");
      a.focus();
      return;
    }
    if (!saveScenario(name)) return;
    if (share) {
      try { localStorage.setItem(MAKER_KEY, author); } catch { /* privémodus */ }
      publishOnline(name, author);
    }
    const mode = modalMode;
    closeModal();
    if (mode === "play") play();
  }

  // Naar het spel: kaart klaarzetten en naar de instellingen (spelers kiezen)
  function play() {
    const name = $("ed-name").value.trim();
    const map = { ...serialize(), name: mapName || name || "Eigen kaart" };
    try { localStorage.setItem(PLAY_MAP_KEY, JSON.stringify(map)); } catch { toast("Kon de kaart niet doorgeven"); return; }
    save();
    location.href = "index.html#spelen";
  }

  // ---------- Acties ----------
  let clearArmed = null;
  function bindActions() {
    new ResizeObserver(fitPalette).observe($("ed-pals"));
    document.fonts?.ready.then(fitPalette);
    const clearBtn = $("ed-clear");
    clearBtn.addEventListener("click", () => {
      if (!placed.size && !harbors.size) return;
      if (!clearArmed) {
        clearBtn.querySelector("span").textContent = "Zeker?";
        clearBtn.classList.add("armed");
        clearArmed = setTimeout(disarm, 2500);
        return;
      }
      disarm();
      for (const [hkey] of [...harbors]) removeHarbor(hkey);
      for (const [fkey] of [...fishgrounds]) removeFish(fkey);
      for (const [k] of [...treasures]) removeTreasure(k);
      // Eén voor één; intussen een andere kaart geopend of een nieuwe tegel gelegd: die blijft liggen
      const old = placed, tiles = [...placed];
      tiles.forEach(([key, t], i) => setTimeout(() => { if (placed === old && placed.get(key) === t) erase(key); }, i * 18));
      setTimeout(() => { if (placed !== old) return; mapName = ""; dirty = false; save(); renderMapName(); }, tiles.length * 18 + 20);
    });
    function disarm() {
      clearTimeout(clearArmed);
      clearArmed = null;
      clearBtn.querySelector("span").textContent = "Leeg";
      clearBtn.classList.remove("armed");
    }

    $("ed-save").addEventListener("click", () => {
      if (!isComplete()) { toast(`Eerst alle vakken vullen (nog ${cells.size - placed.size} leeg)`); return; }
      openModal("save");
    });
    $("ed-play").addEventListener("click", () => openModal("play"));
    $("ed-fill").addEventListener("click", () => { if (!previewing) fillRandom(); });
    $("ed-harbors").addEventListener("click", autoHarbors);
    $("ed-modal-form").addEventListener("submit", (e) => { e.preventDefault(); submitModal(); });
    $("ed-name").addEventListener("input", updateNameHint);
    $("ed-share-on").addEventListener("change", (e) => {
      $("ed-author-field").hidden = !e.target.checked;
      if (e.target.checked && !$("ed-author").value.trim()) $("ed-author").focus();
    });
    $("ed-online-q").addEventListener("input", renderOnline);
    $("ed-modal").addEventListener("click", (e) => { if (e.target === $("ed-modal")) closeModal(); });

    // Telefoon: tabbladen, gum, ongedaan maken, stand Bord, en Meer (wisselt de knoppen van de werkbalk)
    document.querySelectorAll("#ed-tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    setTab("basis");
    $("ed-erase").addEventListener("click", () => { setSizing(false); select(null); });
    $("ed-undo").addEventListener("click", undo);
    $("ed-size").addEventListener("click", () => setSizing(!sizing));
    $("ed-more").addEventListener("click", () => {
      const more = document.querySelector(".ed-tools").classList.toggle("more");
      $("ed-more").querySelector("span").textContent = more ? "Terug" : "Meer";
    });
    if (!document.fullscreenEnabled) $("ed-fullscreen").classList.add("ed-none"); // iPhone kan dit niet
    phoneMq.addEventListener("change", () => { setSizing(false); renderPalette(); updateCounts(); select(selected); updateView(false); });

    $("ed-open-scenarios").addEventListener("click", () => showScenarios(true));
    document.querySelectorAll(".ed-scen-tab").forEach((b) => b.addEventListener("click", () => setScenTab(b.dataset.tab)));
    $("ed-close-scenarios").addEventListener("click", () => showScenarios(false));
    $("ed-preview-play").addEventListener("click", () => playPreview(false));
    $("ed-preview-edit").addEventListener("click", editPreview);
    $("ed-preview-test").addEventListener("click", () => playPreview(true));

    $("ed-export").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const slug = (mapName || "kaart").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "kaart";
      a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    $("ed-import").addEventListener("click", () => $("ed-file").click());
    $("ed-file").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const map = data.map && data.map.tiles ? data.map : data; // ook een los opgeslagen scenario
        if (!Array.isArray(map.tiles)) throw new Error("geen tegels");
        openMap(map, map.name || data.name || "");
        toast(`Kaart geladen: ${placed.size} tegels`);
      } catch (err) {
        console.warn(err);
        toast("Dit bestand is geen geldige kaart");
      }
    });

    $("ed-fullscreen").addEventListener("click", toggleFullscreen);
    document.addEventListener("fullscreenchange", () => {
      $("ed-fullscreen").querySelector("span").textContent = document.fullscreenElement ? "Venster" : "Scherm";
      Sea.resize();
    });
    window.addEventListener("resize", () => Sea.resize());
    new ResizeObserver(() => Sea.resize()).observe(document.querySelector(".ed-stage"));

    document.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") {
        if (modalMode) closeModal();
        else if ($("ed-panel").classList.contains("show-scenarios")) showScenarios(false);
        else select(null);
        return;
      }
      if (modalMode || e.target.closest?.("input, textarea")) return;
      const n = parseInt(e.key, 10);
      if (n >= 0 && n <= 9 && HOTKEYS[(n + 9) % 10]) select(HOTKEYS[(n + 9) % 10]); // 1-9 land, 0 zee
      else if (e.key === "m" || e.key === "M") select("mist");
      else if (e.key === "b" || e.key === "B") select("dwaalbos");
      else if (e.key === "r" || e.key === "R") select("reus");
      else if (e.key === "p" || e.key === "P") select("burcht");
      else if (e.key === "w" || e.key === "W") select("roulette");
      else if (e.key === "h" || e.key === "H") select("honing");
      else if (e.key === "f" || e.key === "F") toggleFullscreen();
    });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  let toastTimer;
  function toast(text) {
    const t = $("toast");
    t.textContent = text;
    t.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("visible"), 2400);
  }

  // ---------- Start ----------
  function init() {
    try { load(JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch { load(null); }
    Sea.init($("sea"));
    renderPalette();
    buildBoard();
    bindBoard();
    bindActions();
    undoLast = JSON.stringify(serialize());
    if (phone()) select("hout"); // meteen kunnen tekenen; zonder keuze is het de gum
    markTools();
    if (location.hash === "#kaart") {
      history.replaceState(null, "", location.pathname + location.search);
      openChosen();
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      Sea.resize();
      document.body.classList.add("ed-ready");
    }));
  }

  init();
  return { serialize, get map() { return serialize(); }, STORAGE_KEY, TILES };
})();
