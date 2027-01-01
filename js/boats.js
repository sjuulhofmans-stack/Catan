// Bootjes op de zee (2D-canvas tussen de zee en het bord, eigen code).
// Maximaal MAX_BOATS tegelijk. Een boot komt van de zijkant van het scherm, vaart om het eiland
// heen naar een vrije haven, legt aan naast de steiger, laadt/lost even en vaart achteruit weg.
// Daarna soms door naar een andere haven, anders terug naar de zijkant.
// De bootjes zelf (20 typen, tekenfuncties) staan in js/boat-types.js.
// Alles wordt in bordcoördinaten gerekend (1 = straal van een tegel) en per frame via de
// schermmatrix van de SVG omgezet, zodat het altijd klopt met het bord (ook na resize/fullscreen).
//
// Aanleggen zonder door de steiger te varen:
//  - De vaarcirkel ligt buiten alle steigerkoppen; rechte stukken die dichterbij komen gaan via die cirkel.
//  - Binnenkomen gebeurt recht, evenwijdig aan de steiger, aan de kant waar de boot vandaan komt.
//  - Wegvaren: eerst recht achteruit tot de boeg voorbij de steigerkop is, dan achteruit indraaien
//    (de boeg blijft buiten de steiger) en pas daarna vooruit weg.
const Boats = (() => {
  const MAX_BOATS = 5;
  // Vaarcirkel om het eiland: net buiten de verste kust en steigerkop (standaardbord: 4,95).
  // Wordt bij start() uit het bord berekend, zodat ook grotere kaarten uit de editor kloppen.
  let COAST_R = 4.95;
  let CLEAR_R = 4.85;        // een recht stuk dat dichter bij het midden komt, gaat via de vaarcirkel
  const ARC_STEP = (15 * Math.PI) / 180;
  const ONCOMING = 0.36;     // afstand tussen de vaarbanen linksom en rechtsom
  const WAKE_LIFE = 4.5;     // seconden dat het kielzog zichtbaar blijft
  const PIER_LEN = 0.36;     // steiger vanaf de kustrand (zie board.js)
  const PIER_HALF = 0.07;    // halve breedte op de kop (paal)
  const PIER_T = 0.34;       // twee steigers per haven, op ±PIER_T van het randmidden (zie board.js)
  const BACK_SPEED = 0.08;

  let game, menu = false; // game = canvas, svg en model van het bord; menu = achter het menu (js/menu-sea.js)
  let canvas, ctx, svg, model;
  let specials = []; // extra boottypen die alleen achter het menu varen
  let boats = [];
  let running = false, raf = 0, last = 0, nextSpawn = 0, clock = 0;
  const reserved = new Set(); // havens waar een boot naartoe vaart of ligt

  const rand = (a, b) => a + Math.random() * (b - a);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function init(el, boardSvg, boardModel) {
    game = { canvas: el, svg: boardSvg, model: boardModel };
    use(game);
    window.addEventListener("resize", resize);
    canvas.width = canvas.height = 0; // pas groot bij start(): 0×0 geeft het (GPU-)geheugen vrij
  }

  function use(scene) {
    ({ canvas, svg, model } = scene);
    specials = scene.specials || [];
    ctx = canvas.getContext("2d");
    menu = scene !== game;
  }

  function resize() {
    if (!canvas || !running) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  }

  function start(scene = game) {
    if (!canvas) return;
    if (running) stop(); // ander bord? dan alles opnieuw berekenen
    use(scene);
    running = true;
    resize();
    const s = model.size || 1;
    const far = Math.max(
      2,
      ...model.tiles.map((t) => Math.hypot(t.center.x, t.center.y) / s + 1),
      ...model.harbors.map((h) => Math.hypot(h.x / s + h.nx * PIER_LEN, h.y / s + h.ny * PIER_LEN) + 0.1),
    );
    COAST_R = far + 0.25;
    CLEAR_R = menu ? 0 : far + 0.15; // achter het menu geen eiland in het midden: gewoon recht, om de eilandjes heen
    blocks = blocksNow();
    blockKey = keyOf(blocks);
    spots = []; ghosts = []; tileGap = null;
    buildLand();
    boats = [];
    reserved.clear();
    nextSpawn = clock + 3.5; // eerst de tegels laten verschijnen
    if (menu) { // meteen een paar bootjes onderweg
      nextSpawn = clock + rand(3, 8);
      for (let i = 0; i < 3; i++) spawnCrossing(true);
    }
    last = performance.now();
    raf = CalmClock.next(frame, 0);
  }

  function stop() {
    running = false;
    CalmClock.cancel(raf);
    boats = [];
    reserved.clear();
    if (canvas) canvas.width = canvas.height = 0; // leeg en geheugen vrij
  }

  // ---------- Geometrie ----------
  function screenBox() {
    const m = svg.getScreenCTM();
    if (!m || !m.a) return null;
    return { m, x0: -m.e / m.a, x1: (innerWidth - m.e) / m.a, y0: -m.f / m.d, y1: (innerHeight - m.f) / m.d };
  }

  // Punt net buiten beeld, in richting `angle` vanaf het midden
  function offscreen(angle) {
    const b = screenBox();
    const pad = 0.9;
    const x0 = (b ? b.x0 : -9) - pad, x1 = (b ? b.x1 : 9) + pad;
    const y0 = (b ? b.y0 : -5) - pad, y1 = (b ? b.y1 : 5) + pad;
    const c = Math.cos(angle), s = Math.sin(angle);
    let t = Infinity;
    if (c > 1e-6) t = Math.min(t, x1 / c);
    if (c < -1e-6) t = Math.min(t, x0 / c);
    if (s > 1e-6) t = Math.min(t, y1 / s);
    if (s < -1e-6) t = Math.min(t, y0 / s);
    return { x: c * t, y: s * t };
  }

  function segDist(p, q) {
    const dx = q.x - p.x, dy = q.y - p.y;
    const t = Math.max(0, Math.min(1, -(p.x * dx + p.y * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x + t * dx, p.y + t * dy);
  }

  // ---------- Land ----------
  // Elke route wordt getoetst aan de echte landtegels (niet alleen aan een cirkel om het midden):
  // bij baaien, kanalen en meerdere eilanden kan een recht stuk anders over land lopen.
  const AP = Math.sqrt(3) / 2; // apothema van een tegel met straal 1
  const CELL = 0.08;           // rooster om een vaarweg om het land heen te zoeken
  const SEA_C = 0.18;          // minimale ruimte voor "bereikbaar vanaf open zee"
  let S = 1;                   // tegelstraal in bordeenheden
  let land = [];               // wat hard is: landtegels + blocks + spots, { x, y, r }
  let blocks = [], blockKey = ""; // zeevakken van zeerover en Kraken (achter het menu: de Kraken die boven is)
  let spots = [];              // plek waar de Kraken net een bootje grijpt: even geen andere bootjes
  let ghosts = [];             // gegrepen bootjes: alleen hun kielzog vervaagt nog
  let grid = null;             // { x0, y0, w, h, gap, sea }
  let tileGap = null;          // vrije ruimte per cel tot alleen de tegels (null = nieuw bord)

  // Afstand (hexagonaal, bij benadering) van (x, y) tot het dichtstbijzijnde land; < 0 = op land.
  // Begrensd op 3: verder weg doet er niet toe.
  function landGap(x, y, skip) {
    return gapTo(land, x, y, skip);
  }
  function gapTo(list, x, y, skip) {
    let best = 3;
    for (const c of list) {
      if (c === skip) continue;
      const dx = Math.abs(x - c.x), dy = Math.abs(y - c.y);
      if (dx > best + S || dy > best + S) continue;
      const d = Math.max(dy, dx * AP + dy * 0.5) - AP * (c.r ?? S);
      if (d < best) best = d;
    }
    return best;
  }

  // Vrije ruimte tussen de hele romp (boeg, achtersteven en flanken) en het land; < 0 = raakt de kust
  function hullLand(x, y, h, len, beam, skip) {
    const c = Math.cos(h), s = Math.sin(h);
    let min = Infinity;
    for (const [u, v] of HULL_PTS) {
      const a = u * len, b = v * beam;
      min = Math.min(min, landGap(x + c * a - s * b, y + s * a + c * b, skip));
    }
    return min;
  }
  const HULL_PTS = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.28, 0.42], [0.28, -0.42], [-0.35, 0.42], [-0.35, -0.42]];

  // Vrije ruimte volgens het rooster; buiten het rooster onbekend (NaN, dan rekent segClear zelf)
  function gridGap(x, y) {
    if (!grid) return NaN;
    const i = Math.round((x - grid.x0) / CELL), j = Math.round((y - grid.y0) / CELL);
    return i < 0 || j < 0 || i >= grid.w || j >= grid.h ? NaN : grid.gap[j * grid.w + i];
  }

  // Ligt het lijnstuk p-q overal minstens c van het land?
  function segClear(p, q, c, skip) {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 0.04));
    for (let i = 0; i <= n; i++) {
      const x = p.x + ((q.x - p.x) * i) / n, y = p.y + ((q.y - p.y) * i) / n;
      // Eerst het rooster: de dichtstbijzijnde cel ligt hooguit 0,057 verderop, dus alleen bij twijfel echt rekenen
      // (spots staan niet in het rooster)
      const g = gridGap(x, y);
      if (g > c + 0.06 && (!spots.length || gapTo(spots, x, y) > c)) continue;
      if (!skip && g < c - 0.06) return false;
      if (landGap(x, y, skip) <= c) return false;
    }
    return true;
  }

  // Rooster met de vrije ruimte per cel + welke cellen vanaf open zee bereikbaar zijn
  function buildLand() {
    S = model.size || 1;
    land = [...model.tiles.map((t) => ({ x: t.center.x, y: t.center.y })), ...blocks];
    // ruim genoeg om het verste zeevak heen, zodat het rooster even groot blijft waar de Kraken ook gaat liggen
    const R = Math.max(COAST_R + 1.6, ...blocks.map((b) => Math.hypot(b.x, b.y) + 2), ...(menu ? [] : model.seaHexes ?? []).map((h) => Math.hypot(h.center.x, h.center.y) + 2));
    const w = Math.ceil((2 * R) / CELL) + 1;
    // De afstand tot de tegels één keer per bord uitrekenen: bij verzetten komen alleen de vakken van zeerover en Kraken erbij
    if (tileGap?.length !== w * w) {
      const tiles = land.slice(0, model.tiles.length);
      tileGap = new Float32Array(w * w);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) tileGap[j * w + i] = gapTo(tiles, -R + i * CELL, -R + j * CELL);
    }
    const gap = blocks.length ? tileGap.map((g, id) => Math.min(g, gapTo(blocks, -R + (id % w) * CELL, -R + Math.floor(id / w) * CELL))) : tileGap;
    // Vanaf de rand van het rooster (open zee) vullen
    const sea = new Uint8Array(w * w);
    const stack = [];
    for (let k = 0; k < w; k++) stack.push(k, (w - 1) * w + k, k * w, k * w + w - 1);
    while (stack.length) {
      const id = stack.pop();
      if (sea[id] || gap[id] <= SEA_C) continue;
      sea[id] = 1;
      const i = id % w, j = (id - i) / w;
      if (i > 0) stack.push(id - 1);
      if (i < w - 1) stack.push(id + 1);
      if (j > 0) stack.push(id - w);
      if (j < w - 1) stack.push(id + w);
    }
    grid = { x0: -R, y0: -R, w, h: w, gap, sea };
    land.push(...spots); // tijdelijk, dus niet in het rooster
  }

  const cellOf = (p) => {
    const g = grid;
    const i = Math.max(0, Math.min(g.w - 1, Math.round((p.x - g.x0) / CELL)));
    const j = Math.max(0, Math.min(g.h - 1, Math.round((p.y - g.y0) / CELL)));
    return j * g.w + i;
  };
  const cellPt = (id) => ({ x: grid.x0 + (id % grid.w) * CELL, y: grid.y0 + Math.floor(id / grid.w) * CELL });

  // Is dit punt vanaf open zee te bereiken (geen ingesloten meertje)?
  const fromSea = (p) => Boolean(grid?.sea[cellOf(p)]);

  // Kortste vaarweg over het rooster (A*, 8 richtingen), daarna rechtgetrokken
  function findPath(p, q, c) {
    const g = grid;
    const free = (id) => g.gap[id] > c;
    const near = (p0) => {
      // dichtstbijzijnde vrije cel (p ligt vaak vlak bij de kust)
      const id0 = cellOf(p0);
      if (free(id0)) return id0;
      let best = -1, bd = Infinity;
      const i0 = id0 % g.w, j0 = (id0 - i0) / g.w;
      for (let dj = -6; dj <= 6; dj++) for (let di = -6; di <= 6; di++) {
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= g.w || j >= g.h || !free(j * g.w + i)) continue;
        const d = di * di + dj * dj;
        if (d < bd) { bd = d; best = j * g.w + i; }
      }
      return best;
    };
    const s = near(p), t = near(q);
    if (s < 0 || t < 0) return null;
    const ti = t % g.w, tj = (t - ti) / g.w;
    const hFn = (id) => { const i = id % g.w, j = (id - i) / g.w; return Math.hypot(i - ti, j - tj); };
    // Float64 + done: met Float32 werd een cel door afronding steeds "goedkoper" en telkens opnieuw bezocht (bord liep vast)
    const cost = new Float64Array(g.w * g.h).fill(Infinity);
    const done = new Uint8Array(g.w * g.h);
    const prev = new Int32Array(g.w * g.h).fill(-1);
    const heap = [[hFn(s), s]];
    cost[s] = 0;
    const push = (item) => {
      heap.push(item);
      let k = heap.length - 1;
      while (k > 0) { const pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; [heap[pk], heap[k]] = [heap[k], heap[pk]]; k = pk; }
    };
    const pop = () => {
      const top = heap[0], end = heap.pop();
      if (heap.length) {
        heap[0] = end;
        let k = 0;
        for (;;) {
          const a = 2 * k + 1, b = a + 1;
          let m = k;
          if (a < heap.length && heap[a][0] < heap[m][0]) m = a;
          if (b < heap.length && heap[b][0] < heap[m][0]) m = b;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top;
    };
    const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    let found = false;
    while (heap.length) {
      const [, id] = pop();
      if (id === t) { found = true; break; }
      if (done[id]) continue;
      done[id] = 1;
      const i = id % g.w, j = (id - i) / g.w;
      for (const [di, dj, dc] of N8) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= g.w || nj >= g.h) continue;
        const nid = nj * g.w + ni;
        if (done[nid] || !free(nid)) continue;
        // liever wat verder van de kust af
        const nc = cost[id] + dc * (1 + 0.6 * Math.max(0, 0.5 - g.gap[nid]));
        if (nc < cost[nid]) { cost[nid] = nc; prev[nid] = id; push([nc + hFn(nid), nid]); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let id = t; id !== -1; id = prev[id]) cells.push(cellPt(id));
    cells.reverse();
    const raw = [p, ...cells, q];
    // Rechttrekken: steeds zo ver mogelijk vooruit in een rechte lijn
    const out = [p];
    let a = 0;
    while (a < raw.length - 1) {
      let b = a + 1;
      while (b + 1 < raw.length && segClear(raw[a], raw[b + 1], c)) b++;
      out.push(raw[b]);
      a = b;
    }
    return out;
  }

  // Van p naar q over water: recht als dat kan, anders om het land heen
  function seaPath(p, q, c) {
    if (segClear(p, q, c)) return [p, q];
    return findPath(p, q, c) || [p, q];
  }

  // Vaarroute van p naar q zonder over het eiland of langs steigerkoppen: zo nodig via een boog
  // op straal r; elk stuk dat dan nog over land zou gaan, gaat om het land heen.
  function route(p, q, r, c = 0.16) {
    let pts;
    if (segDist(p, q) >= CLEAR_R) pts = [p, q];
    else {
      const a0 = Math.atan2(p.y, p.x);
      const d = wrap(Math.atan2(q.y, q.x) - a0);
      if (d < 0) r += ONCOMING; // linksom en rechtsom elk een eigen baan, zodat ze elkaar niet frontaal tegenkomen
      const n = Math.max(2, Math.ceil(Math.abs(d) / ARC_STEP));
      pts = [p];
      for (let i = 1; i < n; i++) {
        const a = a0 + (d * i) / n;
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
      pts.push(q);
    }
    // punten van de vaarcirkel in het vak van zeerover of Kraken overslaan: seaPath gaat er dan omheen
    if (blocks.length) pts = pts.filter((o, i) => i === 0 || i === pts.length - 1 || gapTo(blocks, o.x, o.y) > c + 0.1);
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) out.push(...seaPath(pts[i - 1], pts[i], c).slice(1));
    return out;
  }

  // Catmull-Rom door de punten, als polylijn met afgelegde afstand
  function spline(points) {
    const P = [points[0], ...points, points[points.length - 1]];
    const out = [];
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      const steps = Math.max(4, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 0.05));
      for (let j = 0; j < steps; j++) {
        const t = j / steps, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    out.push({ ...points[points.length - 1] });
    let len = 0;
    out[0].s = 0;
    for (let i = 1; i < out.length; i++) {
      len += Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y);
      out[i].s = len;
    }
    return { pts: out, len };
  }

  function sample(path, s) {
    const pts = path.pts;
    let i = 1;
    while (i < pts.length - 1 && pts[i].s < s) i++;
    const a = pts[i - 1], b = pts[i];
    const t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dir: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  // ---------- Havens ----------
  // Coördinaten t.o.v. de steiger: n = afstand vanaf de kustrand de zee in, t = zijwaarts langs de kust.
  function dockGeo(h, side, boat) {
    const T = { x: -h.ny, y: h.nx };
    const at = (n, t) => ({ x: h.x + h.nx * n + T.x * t, y: h.y + h.ny * n + T.y * t });
    return {
      T, at,
      ts: side * (PIER_T + PIER_HALF + boat.beam / 2 + 0.012), // buitenkant van de steiger aan die kant
      dockN: Math.max(0.2, 0.08 + boat.len / 2),            // boeg net van de kant
      clearN: PIER_LEN + boat.len / 2 + 0.12,               // hier is de boeg vrij van de steigerkop
      heading: Math.atan2(-h.ny, -h.nx),                    // met de neus naar het land
    };
  }

  // De landtegel van de haven zelf (de boeg ligt vlak voor die rand; die telt niet mee als "land")
  function ownTile(h) {
    const x = h.x - h.nx * AP * S, y = h.y - h.ny * AP * S;
    return land.find((c) => Math.hypot(c.x - x, c.y - y) < 0.05 * S);
  }

  // Recht naar binnen van n = nTo tot de ligplaats zonder de buren van de haventegel te raken?
  function straightIn(h, g, boat, nTo) {
    return segClear(g.at(g.dockN - boat.len / 2 + 0.02, g.ts), g.at(nTo + boat.len / 2, g.ts), boat.beam / 2 + 0.035, ownTile(h));
  }

  // Kan deze boot aan die kant van de steiger aanleggen (geen land in de weg, bereikbaar vanaf open zee)?
  function dockable(h, side, boat) {
    const g = dockGeo(h, side, boat);
    return straightIn(h, g, boat, g.clearN + 0.35) && fromSea(g.at(g.clearN + 0.35, g.ts));
  }

  // ---------- Vloeiende lijn ----------
  // Een gezochte route heeft knikken (rechte stukken rond een kaap). fair() verdeelt hem in even grote stukjes en laat
  // die ontspannen als een buigzame lat: bochten worden zo ruim als het water toelaat. Begin (richting van het bootje)
  // en eind (recht de steiger in) liggen vast: pin0 en pin1 = aantal vaste punten.
  const KNOT = 0.35;
  // Vrije ruimte uit het rooster, vloeiend tussen de cellen; buiten het rooster is alles vrij
  function softGap(x, y) {
    const u = (x - grid.x0) / CELL, v = (y - grid.y0) / CELL, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= grid.w - 1 || j >= grid.h - 1) return 3;
    const a = u - i, b = v - j, g = grid.gap, k = j * grid.w + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + grid.w] * (1 - a) + g[k + grid.w + 1] * a) * b;
  }
  function fair(points, pin0, pin1, want) {
    const P = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-3);
    if (P.length < pin0 + pin1) return spline(points);
    const mid = P.slice(pin0 - 1, P.length - pin1 + 1), at = [0];
    for (let i = 1; i < mid.length; i++) at.push(at[i - 1] + Math.hypot(mid[i].x - mid[i - 1].x, mid[i].y - mid[i - 1].y));
    const len = at[at.length - 1], n = Math.max(1, Math.round(len / KNOT)), K = P.slice(0, pin0).map((p) => ({ x: p.x, y: p.y }));
    for (let k = 1, i = 1; k < n; k++) {
      const s = (len * k) / n;
      while (at[i] < s) i++;
      const t = (s - at[i - 1]) / (at[i] - at[i - 1]);
      K.push({ x: mid[i - 1].x + (mid[i].x - mid[i - 1].x) * t, y: mid[i - 1].y + (mid[i].y - mid[i - 1].y) * t });
    }
    K.push(...P.slice(P.length - pin1).map((p) => ({ x: p.x, y: p.y })));
    const last = K.length - 1;
    for (let round = 0; round < 80; round++) {
      for (let i = pin0; i <= last - pin1; i++) {
        const p = K[i], q = K[i - 1], w = K[i + 1], q2 = K[i - 2], w2 = K[i + 2];
        for (const c of ["x", "y"]) p[c] += 0.7 * ((q2 && w2 ? (4 * (q[c] + w[c]) - q2[c] - w2[c]) / 6 : (q[c] + w[c]) / 2) - p[c]);
        const g = softGap(p.x, p.y);
        if (g >= want) continue;
        const gx = softGap(p.x + CELL, p.y) - softGap(p.x - CELL, p.y), gy = softGap(p.x, p.y + CELL) - softGap(p.x, p.y - CELL), m = Math.hypot(gx, gy);
        if (m > 1e-4) { p.x += (gx / m) * (want - g) * 0.6; p.y += (gy / m) * (want - g) * 0.6; }
      }
    }
    return spline(K);
  }

  // Kromming (radialen per eenheid) langs de route, gemeten over 0,4; de scherpste staat in path.bend
  function measureBend(path) {
    const pts = path.pts, W = 0.2;
    path.bend = 0;
    let a = 0, b = 0;
    for (const p of pts) {
      while (a < pts.length - 2 && pts[a + 1].s < p.s - W) a++;
      while (b < pts.length - 2 && pts[b].s < p.s + W) b++;
      const q = pts[a], q1 = pts[a + 1], w = pts[b], w1 = pts[b + 1], d = w.s - q.s;
      p.k = d > 0.1 ? Math.abs(wrap(Math.atan2(w1.y - w.y, w1.x - w.x) - Math.atan2(q1.y - q.y, q1.x - q.x))) / d : 0;
      path.bend = Math.max(path.bend, p.k);
    }
    return path;
  }

  // Vloeiende route die nergens de kust schampt: de ruimste bochten waarbij de hele romp vrij blijft
  const BEND_OK = 2.2; // draaicirkel van ongeveer 0,45
  function roomyPath(boat, c0, harbor, points, { pin0 = 1, pin1 = 1, want = boat.beam / 2 + 0.24 } = {}) {
    let first = null, best = null;
    for (const c of [c0, [0.32, 0.45, 0.6][Math.floor(Math.random() * 3)]]) { // hooguit 2 routes zoeken per beeld
      const raw = points(c), p0 = Math.min(pin0, raw.pin0 ?? pin0);
      for (const make of [() => fair(raw, p0, pin1, want), () => fair(raw, p0, pin1, Math.min(want, boat.beam / 2 + 0.14)), () => spline(raw)]) {
        const path = measureBend(make());
        first ??= path;
        if ((!best || path.bend < best.bend) && hullClear(path, boat, harbor)) best = path;
        if (best?.bend < BEND_OK) return best;
      }
    }
    if (best) return best;
    first.tight = true; // schampt hoe dan ook de kust
    return first;
  }

  // Route naar de steiger: via de vaarcirkel naar een punt recht voor de ligplaats, dan recht naar binnen
  function approachPath(boat, startPts, h, opts = {}) {
    const g = dockGeo(h, boat.side, boat);
    let nFar = g.clearN + 0.35;
    // zo ver mogelijk recht naar buiten (tot de vaarbaan), zolang er geen land in de weg ligt
    while (nFar < COAST_R + 1 && Math.hypot(g.at(nFar, g.ts).x, g.at(nFar, g.ts).y) < boat.lane &&
      straightIn(h, g, boat, nFar + 0.05)) nFar += 0.05;
    const A = g.at(nFar, g.ts);
    return roomyPath(boat, boat.beam / 2 + 0.14, h, (c) => {
      const from = startPts || ahead(boat, (p) => route(p, A, boat.lane, c)[1]); // geen startpunten = vanaf waar hij nu vaart
      const list = [...from.slice(0, -1), ...route(from[from.length - 1], A, boat.lane, c),
        g.at(g.clearN + Math.min(0.35, (nFar - g.clearN) / 2), g.ts), g.at(g.clearN, g.ts), g.at(g.dockN, g.ts)];
      list.pin0 = Math.min(2, from.length);
      return list;
    }, { pin0: 2, pin1: 3, ...opts });
  }

  // Vrije haven waar deze boot kan aanleggen, bij voorkeur aan de kant waar de boot vandaan komt
  function chooseHarbor(from, exclude, boat) {
    const free = model.harbors.filter((h) => !reserved.has(h.id) && h.id !== exclude &&
      (dockable(h, 1, boat) || dockable(h, -1, boat)));
    if (!free.length) return null;
    const a = Math.atan2(from.y, from.x);
    const weights = free.map((h) => 1.3 + Math.cos(wrap(h.angle - a)));
    let r = Math.random() * weights.reduce((x, y) => x + y, 0);
    for (let i = 0; i < free.length; i++) if ((r -= weights[i]) <= 0) return free[i];
    return free[free.length - 1];
  }

  // ---------- Boten ----------
  function pickType() {
    // Achter het menu varen ook zeerover en Noormannen mee: elk hooguit één keer, en altijd een van de twee bij het openen
    const special = menu ? specials.filter((id) => !boats.some((b) => b.type === id)) : [];
    if (special.length && ((!boats.length && special.length === specials.length) || Math.random() < 0.3)) return special[Math.floor(Math.random() * special.length)];
    const ids = BoatTypes.enabled.length ? BoatTypes.enabled : BoatTypes.list.map((t) => t.id);
    // niet twee keer hetzelfde type tegelijk als het anders kan
    const fresh = ids.filter((id) => !boats.some((b) => b.type === id));
    const pool = fresh.length ? fresh : ids;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Achter het menu: alleen wat eilandjes langs de rand en geen havens, dus van de ene kant van het scherm in een flauwe bocht naar de andere
  function spawnCrossing(underway = false) {
    const b = screenBox();
    if (!b) return;
    const type = BoatTypes.byId[pickType()], pad = 0.9;
    for (let tries = 0; tries < 80; tries++) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      const y = () => rand(b.y0 + 0.6, b.y1 - 0.6);
      const x = (f) => (dir > 0 ? b.x0 - pad + f * (b.x1 - b.x0 + 2 * pad) : b.x1 + pad - f * (b.x1 - b.x0 + 2 * pad));
      const ya = y(), yb = y(), bend = rand(-0.8, 0.8);
      const at = (f) => ({ x: x(f), y: ya + (yb - ya) * f + bend * Math.sin(Math.PI * f) });
      const path = spline([0, 0.25, 0.5, 0.75, 1].map(at));
      if (!hullClear(path, type)) continue; // over een eilandje
      const s = underway ? path.len * rand(0.1, 0.75) : 0;
      const p = sample(path, s + 0.001);
      if (typeof SeaLife !== "undefined" && SeaLife.near(p, 3)) continue;
      const speed = type.speed * rand(0.9, 1.1);
      if (boats.some((o) => meets(o, { path, s, speed, len: type.len }))) continue; // vaart iemand in de weg: andere route
      if ([0, 2, 4, 6, 8, 10, 12, 14, 16].some((t) => SeaLife.near(pointAt(path, s + speed * t), 1.5))) continue; // recht op een walvis of de Kraken af
      boats.push(newBoat(type, p, p.dir, speed, [{ path, s, speed }, { then: "gone" }]));
      return;
    }
  }

  // Punt van de route bij afstand s, snel (halveren in plaats van aflopen)
  function pointAt(path, s) {
    let lo = 0, hi = path.pts.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (path.pts[m].s < s) lo = m + 1; else hi = m; }
    return path.pts[lo];
  }

  // ---------- Zeerover en Kraken: daar vaart niemand overheen ----------
  // Hun zeevakken tellen als land (landGap), dus routes gaan eromheen, havens aan zo'n vak zijn dicht en de harde regel
  // in allowed() houdt elke romp erbuiten. Verhuist er een, dan krijgen de bootjes die erlangs moesten een nieuwe route.
  // Ook de kust waar de zee zich terugtrekt of de tsunami komt (Tsunami.dry) telt zolang als land.
  const keyOf = (list) => list.map((b) => `${b.x.toFixed(2)},${b.y.toFixed(2)}`).join("|");
  function blocksNow() {
    const dry = typeof Tsunami !== "undefined" ? Tsunami.dry.map((c) => ({ ...c, r: model.size || 1 })) : [];
    if (menu) return [...(typeof SeaLife !== "undefined" ? SeaLife.blocks : []), ...dry];
    const keys = [typeof Pirate !== "undefined" && Pirate.hex, typeof Kraken !== "undefined" && Kraken.hex].filter(Boolean);
    dry.push(...(typeof Koopschip !== "undefined" ? Koopschip.dry : [])); // koopmansschip: zijn ligplaats en route
    return keys.map((k) => model.seaHexes?.find((h) => `${h.q},${h.r}` === k)).filter(Boolean).map((h) => ({ x: h.center.x, y: h.center.y, r: model.size || 1 }))
      .concat(dry);
  }
  const vanish = (boat) => { boat.fading ||= 0.001; boat.fadeRate = 1.7; }; // ligt er middenin: snel weg

  function watchBlocks() {
    if (spots.length && spots[0].until < clock) { const s = spots.shift(); land = land.filter((c) => c !== s); }
    const lane = !menu && typeof Pirate !== "undefined" && Pirate.lane;
    if (lane) for (const b of boats) if (segPointDist(b.x, b.y, lane[0].x, lane[0].y, lane[1].x, lane[1].y) < 0.35 + b.len / 2) vanish(b);
    const list = blocksNow(), key = keyOf(list);
    if (key !== blockKey) {
      blockKey = key;
      blocks = list;
      buildLand();
      for (const b of boats) {
        const hull = HULL_PTS.map(([u, v]) => ({ x: b.x + Math.cos(b.heading) * u * b.len - Math.sin(b.heading) * v * b.beam, y: b.y + Math.sin(b.heading) * u * b.len + Math.cos(b.heading) * v * b.beam }));
        if (Math.min(gapTo(blocks, b.x, b.y), ...hull.map((p) => gapTo(blocks, p.x, p.y))) < NO_TOUCH) vanish(b);
        else b.recheck = true;
      }
      return;
    }
    for (const b of boats) {
      if (!b.recheck || b.fading || !b.legs[0]?.path) continue;
      const leg = b.legs[0], rest = { pts: leg.path.pts.filter((p) => p.s >= (leg.s || 0)), len: leg.path.len };
      const clear = rest.pts.length < 2 || hullClear(rest, b, b.harbor, leg.reverse);
      if (clear && leg.reverse) continue; // zijn volgende etappe komt nog; ondertussen de andere bootjes nakijken
      b.recheck = false;
      if (clear) continue;
      if (leg.reverse) vanish(b); else { reroute(b); return; } // hooguit één nieuwe route per beeld
    }
  }

  // Begin van een nieuwe route: waar hij nu is en een stukje rechtdoor. Moet hij een heel andere kant op, dan eerst een
  // ruime draai. next(p) = eerste punt van de route vanaf p
  function ahead(boat, next) {
    const need = boat.beam / 2 + 0.1, h = boat.heading, p = { x: boat.px, y: boat.py };
    const f = [0.3, 0.15].map((d) => ({ x: p.x + Math.cos(h) * d, y: p.y + Math.sin(h) * d })).find((q) => landGap(q.x, q.y) > need);
    if (!f) return [p];
    const to = next(f), off = wrap(Math.atan2(to.y - f.y, to.x - f.x) - h);
    if (Math.abs(off) < 0.9) return [p, f];
    const side = Math.sign(off) || 1;
    for (const R of [0.7, 0.5]) for (const e of [side, -side]) {
      const pts = [p, f], M = { x: f.x - Math.sin(h) * R * e, y: f.y + Math.cos(h) * R * e };
      for (let i = 1; i <= 9; i++) {
        const a = h + e * i * 0.5, q = { x: M.x + Math.sin(a) * R * e, y: M.y - Math.cos(a) * R * e };
        if (landGap(q.x, q.y) < need) break;
        pts.push(q);
        if (Math.abs(wrap(Math.atan2(to.y - q.y, to.x - q.x) - a)) < 0.5) return pts;
      }
    }
    return [p, f];
  }

  function reroute(boat) {
    const leg = boat.legs[0], h = boat.harbor;
    if (leg.arrive && h) {
      for (const side of [boat.side, -boat.side]) {
        if (!dockable(h, side, boat)) continue;
        boat.side = side;
        const path = approachPath(boat, null, h);
        if (!path.tight) { boat.legs[0] = { path, easeOut: true, speed: boat.cruise, arrive: true }; return; }
      }
    }
    if (h) reserved.delete(h.id);
    boat.harbor = null;
    const near = boat.px >= 0 ? 0 : Math.PI;
    for (const a of [near, near + Math.PI / 2, near - Math.PI / 2]) {
      const to = offscreen(a + rand(-0.4, 0.4));
      const path = roomyPath(boat, 0.16, null, (c) => {
        const from = ahead(boat, (p) => route(p, to, boat.lane, c)[1]);
        return Object.assign([...from.slice(0, -1), ...route(from[from.length - 1], to, boat.lane, c)], { pin0: Math.min(2, from.length) });
      }, { pin0: 2 });
      if (!path.tight) { boat.legs = [{ path, speed: boat.cruise }, { then: "gone" }]; return; }
    }
    vanish(boat);
  }

  // ---------- Prooi van de Kraken (js/ambush.js op het bord, js/sea-life.js achter het menu) ----------
  // prey = { boat, leg, s }: op afstand s van zijn route is hij het dichtst bij de Kraken
  const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);

  // Op het bord: een bootje vaart een stukje om, rakelings langs het vak met midden C. open(p) = mag het daar?
  function lure(C, open = () => true) {
    const boat = shuffled(boats).find((b) => {
      const l = b.legs[0];
      return l?.path && !l.reverse && !b.fading && !b.recheck && !b.ox && !b.oy && (b.stuck || 0) < 0.2 && (!l.arrive || l.path.len - (l.s || 0) > 2.5);
    });
    if (!boat) return null;
    const leg = boat.legs[0], d = AP * S + boat.beam / 2 + 0.1;
    const spotsAt = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i + 0.5) * Math.PI / 3; return { x: C.x + Math.cos(a) * d, y: C.y + Math.sin(a) * d, a }; })
      .sort((p, q) => Math.hypot(p.x - boat.px, p.y - boat.py) - Math.hypot(q.x - boat.px, q.y - boat.py));
    const P = spotsAt[Math.floor(Math.random() * 4)]; // één poging per keer (rekentijd); js/ambush.js vraagt zo weer
    let tx = -Math.sin(P.a), ty = Math.cos(P.a);
    if ((P.x - boat.px) * tx + (P.y - boat.py) * ty < 0) { tx = -tx; ty = -ty; }
    // rakelings langs de rand, met een ruime bocht ernaartoe en er weer vandaan
    const at = (t, out) => ({ x: P.x + tx * t + Math.cos(P.a) * out, y: P.y + ty * t + Math.sin(P.a) * out });
    const pass = [at(-0.95, 0.22), at(-0.4, 0), P, at(0.4, 0), at(0.95, 0.22)], c = boat.beam / 2 + 0.07;
    if (!open(P) || !grid.sea[cellOf(pass[0])] || pass.some((p, i) => i && !segClear(pass[i - 1], p, c))) return null;
    const end = leg.path.pts[leg.path.pts.length - 1];
    const from = ahead(boat, (p) => route(p, pass[0], boat.lane, 0.24)[1]);
    const way = (k) => [...from.slice(0, -1), ...route(from[from.length - 1], pass[0], boat.lane, k), ...pass.slice(1)];
    const path = leg.arrive ? approachPath(boat, way(0.24), boat.harbor, { want: c })
      : roomyPath(boat, 0.24, null, (k) => [...way(k).slice(0, -1), ...route(pass[4], end, boat.lane, k)], { pin0: Math.min(2, from.length), want: c });
    if (path.tight || path.bend > 3) return null; // geen gekke bochten voor de sier
    const s = path.pts.reduce((m, p) => (Math.hypot(p.x - P.x, p.y - P.y) < Math.hypot(m.x - P.x, m.y - P.y) ? p : m)).s;
    if (s < 1 || s / leg.speed > 45 || Math.hypot(sample(path, s).x - P.x, sample(path, s).y - P.y) > 0.15) return null;
    boat.legs[0] = { path, speed: leg.speed, arrive: leg.arrive, easeOut: leg.easeOut };
    return { boat, leg: boat.legs[0], s };
  }

  // Achter het menu: waar kan de Kraken bovenkomen zodat er over 5,5 tot 11 s een bootje rakelings langs vaart?
  function passing(ok) {
    for (const boat of shuffled(boats)) {
      const leg = boat.legs[0], d = 0.96 + boat.beam / 2;
      if (!leg?.path || boat.fading || boat.ox || boat.oy) continue;
      for (const t of shuffled([5.5, 6.5, 7.5, 8.5, 9.5, 10.5])) {
        const s = (leg.s || 0) + leg.speed * t;
        if (s > leg.path.len - 1.5) continue;
        const p = sample(leg.path, s);
        for (const side of shuffled([1, -1])) {
          const C = { x: p.x - Math.sin(p.dir) * d * side, y: p.y + Math.cos(p.dir) * d * side };
          if (leg.path.pts.every((q) => Math.hypot(q.x - C.x, q.y - C.y) > d - 0.03) && ok(C, boat)) return { boat, leg, s, C };
        }
      }
    }
    return null;
  }

  // Is het zover? "wacht", "nu" of "weg" (bootje is er niet meer, heeft moeten wijken of er vaart er nog een vlakbij)
  function ready({ boat, leg, s }, hit) {
    if (!boats.includes(boat) || boat.fading || boat.legs[0] !== leg) return "weg";
    const s0 = s - leg.speed * (hit ? 0.5 : 1.25), at = leg.s || 0;
    if (at < s0) return "wacht";
    if (at > s0 + 0.3 || (boat.speedFactor ?? 1) !== 1 || Math.abs(boat.ox) + Math.abs(boat.oy) > 0.02) return "weg";
    return api.list.some((o) => o !== boat && Math.hypot(o.x - boat.x, o.y - boat.y) < 0.9 + (o.len + boat.len) / 2) ? "weg" : "nu";
  }

  // De Kraken slaat toe op C. hit: het bootje gaat hier van het water en wordt verder door de aanval getekend;
  // anders vaart het zelf door en maakt het na de klap dat het wegkomt. Geeft B voor Kraken.plan / Kraken.strike
  function grab({ boat, leg, s }, hit, C) {
    const p = sample(leg.path, s);
    if (!hit) {
      leg.rushAt = clock + 1.25;
      const cross = (p.x - C.x) * Math.sin(p.dir) - (p.y - C.y) * Math.cos(p.dir);
      return { x: p.x, y: p.y, rot: p.dir, free: true, off: -Math.sign(cross) * (boat.len / 2 + 0.24) / Math.hypot(p.x - C.x, p.y - C.y) };
    }
    boats = boats.filter((b) => b !== boat);
    release(boat);
    ghosts.push(boat);
    const glide = leg.speed * 0.5, h = boat.heading;
    const B = { x: boat.x + Math.cos(h) * glide, y: boat.y + Math.sin(h) * glide, rot: h, glide, color: "#efe3c4", paint: (x) => { boat.t = clock; BoatTypes.draw(x, boat); } };
    const spot = { x: B.x, y: B.y, r: 0.5, until: clock + 5 };
    spots.push(spot); land.push(spot);
    return B;
  }

  // Komen deze boot en een nieuwe route elkaar onderweg te na? Zo hoeven ze achter het menu nooit op elkaar te wachten
  function meets(o, n) {
    const leg = o.legs[0];
    if (!leg?.path) return false;
    const room = (o.len + n.len) / 2 + 0.35;
    for (let t = 0; ; t += 0.8) {
      const so = (leg.s || 0) + leg.speed * t, sn = n.s + n.speed * t;
      if (so > leg.path.len || sn > n.path.len) return false;
      const a = pointAt(leg.path, so), b = pointAt(n.path, sn);
      if (Math.hypot(a.x - b.x, a.y - b.y) < room) return true;
    }
  }

  function newBoat(type, p, heading, cruise, legs = []) {
    return Object.assign(BoatTypes.make(type.id), {
      len: type.len,
      beam: type.beam,
      cruise,
      lane: COAST_R + type.beam / 2 + rand(0, 0.08), // vaarbaan; linksom ligt ONCOMING verder (route())
      id: nextId++,
      x: p.x, y: p.y, px: p.x, py: p.y, ox: 0, oy: 0, speedFactor: 1,
      heading,
      visits: 0, speedNow: 0,
      wake: [], wakeTimer: 0,
      bob: rand(0, 10),
      legs,
    });
  }

  function spawn() {
    if (menu) { spawnCrossing(); return; }
    const type = BoatTypes.byId[pickType()];
    // Vanaf links of rechts, op een plek waar nog geen boot ligt (anders deze keer overslaan)
    let sideAngle, start;
    for (let tries = 0; tries < 8 && !start; tries++) {
      sideAngle = (Math.random() < 0.5 ? 0 : Math.PI) + rand(-0.45, 0.45);
      const p = offscreen(sideAngle);
      if (typeof SeaLife !== "undefined" && SeaLife.near(p, 3)) continue; // walvis of dolfijnen vlakbij: andere plek
      if (boats.every((b) => Math.hypot(b.x - p.x, b.y - p.y) > (b.len + type.len) / 2 + 0.8)) start = p;
    }
    if (!start) return;
    const harbor = chooseHarbor(start, null, type);
    if (!harbor) return;
    const boat = newBoat(type, start, sideAngle + Math.PI, type.speed * rand(0.9, 1.1));
    sailToHarbor(boat, [start], harbor, false);
    if (boat.legs[0].path.tight) { reserved.delete(harbor.id); return; } // geen vrije route: straks opnieuw
    boats.push(boat);
  }

  function sailToHarbor(boat, startPts, harbor, fromStop) {
    reserved.add(harbor.id);
    boat.harbor = harbor;
    const from = startPts[startPts.length - 1];
    // Aanleggen aan de kant waar de boot vandaan komt, dan hoeft hij niet voor de steiger langs te kruisen
    boat.side = Math.sign((from.x - harbor.x) * -harbor.ny + (from.y - harbor.y) * harbor.nx) || 1;
    // ligt daar land in de weg (binnenhoek van de kust)? dan aan de andere kant
    if (!dockable(harbor, boat.side, boat) && dockable(harbor, -boat.side, boat)) boat.side = -boat.side;
    boat.legs.push({ path: approachPath(boat, startPts, harbor), easeIn: fromStop, easeOut: true, speed: boat.cruise, arrive: true });
    boat.legs.push({ wait: rand(5, 10), heading: dockGeo(harbor, boat.side, boat).heading });
    boat.legs.push({ then: "depart" });
  }

  // Blijven boeg en achtersteven langs de hele route vrij van land (behalve de haventegel zelf)?
  function hullClear(path, boat, harbor, reverse = false) {
    const own = harbor ? ownTile(harbor) : undefined; // daar legt hij aan
    for (let i = 0; i < path.pts.length; i += 2) {
      const s = path.pts[i].s;
      if (!spots.length && gridGap(path.pts[i].x, path.pts[i].y) > (boat.len + boat.beam) / 2 + 0.13) continue; // ruim water: scheelt rekenwerk
      const p = sample(path, s + 0.001);
      if (hullLand(p.x, p.y, p.dir + (reverse ? Math.PI : 0), boat.len, boat.beam, own) < (reverse || path.len - s < 1 ? 0.03 : 0.06)) return false;
    }
    return true;
  }

  // Na het laden/lossen: achteruit vrij van de steiger, indraaien, dan naar een andere haven of de zijkant
  function depart(boat) {
    const h = boat.harbor, side0 = boat.side, g = dockGeo(h, side0, boat);
    boat.visits++;
    const next = boat.visits < 3 && Math.random() < 0.45 ? chooseHarbor(h, h.id, boat) : null;
    if (next) reserved.add(next.id);
    let target = next ? { x: next.x + next.nx * 1.5, y: next.y + next.ny * 1.5 }
      : offscreen(((h.x >= 0) === ((boat.tries || 0) < 5) ? 0 : Math.PI) + rand(-0.4, 0.4)); // lukt het niet, dan via de andere kant

    // Indraaien naar de kant van het doel: e = +1 / -1 langs de kust
    let R = 0.25 + boat.len * 0.5;
    const probe = g.at(g.clearN + R, g.ts);
    const pr = route(probe, target, boat.lane);
    let e = Math.sign((pr[1].x - probe.x) * g.T.x + (pr[1].y - probe.y) * g.T.y) || boat.side;

    // Achteruit: recht tot clearN, dan een kwartcirkel; de achtersteven zwaait naar -e, de boeg wijst daarna naar +e
    const backPts = (e) => {
      const pts = [g.at(g.dockN, g.ts), g.at((g.dockN + g.clearN) / 2, g.ts), g.at(g.clearN, g.ts)];
      for (let i = 1; i <= 5; i++) {
        const th = (i / 5) * (Math.PI / 2);
        pts.push(g.at(g.clearN + R * Math.sin(th), g.ts - e * R * (1 - Math.cos(th))));
      }
      return pts;
    };
    // Indraaien naar de kant waar geen land ligt (de draaiende romp heeft ruimte nodig)
    const room = (pts) => Math.min(...pts.slice(3).map((p) => landGap(p.x, p.y))) - boat.beam / 2 - boat.len * 0.3;
    if (room(backPts(e)) < 0.02 && room(backPts(-e)) > room(backPts(e))) e = -e;
    // Eerste bocht (kant + straal) waarbij de hele romp vrij blijft van land
    const R0 = R;
    let backPath = null;
    for (const k of [1, 0.75, 0.55, 1.3]) {
      for (const side of [e, -e]) {
        R = R0 * k;
        const path = spline(backPts(side));
        if (hullClear(path, boat, h, true)) { backPath = path; e = side; break; }
      }
      if (backPath) break;
    }
    if (!backPath) R = R0;
    const back = backPts(e);
    const E = back[back.length - 1];
    const E2 = g.at(g.clearN + R, g.ts - e * R + e * 0.4);
    if (next) {
      const n = boat.legs.length + 2;
      boat.legs.push({ path: spline(back), reverse: true, easeIn: true, easeOut: true, speed: BACK_SPEED });
      boat.legs.push({ then: "release", id: h.id });
      sailToHarbor(boat, [E, E2], next, true);
      if (backPath && !boat.legs[n].path.tight) return;
      // de bocht naar die haven schampt de kust: dan toch naar open zee
      boat.legs.length = n - 2;
      boat.harbor = h;
      boat.side = side0;
      reserved.delete(next.id);
      target = offscreen((h.x >= 0 ? 0 : Math.PI) + rand(-0.4, 0.4));
    }
    // Weg naar open zee
    const away = roomyPath(boat, 0.16, null, (c) => [E, ...route(E2, target, boat.lane, c)], { pin0: 2 });
    if ((away.tight || !backPath) && (boat.tries = (boat.tries || 0) + 1) < 12) {
      // nog geen vrije route: even blijven liggen en het dan met een ander doel opnieuw proberen
      boat.visits = 3; // geen andere haven meer
      boat.legs = [{ wait: rand(0.6, 1.2), heading: g.heading, idle: true }, { then: "depart" }];
      return;
    }
    boat.tries = 0;
    boat.legs.push({ path: spline(back), reverse: true, easeIn: true, easeOut: true, speed: BACK_SPEED });
    boat.legs.push({ then: "release", id: h.id });
    boat.harbor = null;
    boat.legs.push({ path: away, easeIn: true, speed: boat.cruise });
    boat.legs.push({ then: "gone" });
  }

  // ---------- Botsingen vermijden ----------
  // Elke boot is een capsule: lijnstuk boeg–achtersteven met de halve breedte eromheen.
  // Elk frame voorspelt elke boot zijn positie HORIZON s vooruit. Boten met voorrang (aan het
  // aanleggen/aangemeerd/achteruit, daarna de oudste) varen door; de rest kiest de hoogste snelheid
  // zonder botsing. Lukt dat niet, dan schuift de boot met minder voorrang opzij (weg van het eiland).
  const HORIZON = 2.5, STEP = 0.25, IMMINENT = 0.75;
  const GAP = 0.05;          // minimale ruimte tussen twee rompen
  const DODGE_SPEED = 0.16;  // opzij schuiven (bordeenheden/s)
  const DODGE_MAX = 0.9;
  const SPEEDS = [1, 0.6, 0.3, 0];
  // Vastlopen: wachten twee boten op elkaar, dan vaart die met de minste voorrang een stukje achteruit over
  // zijn eigen route. Laatste redmiddel: na GIVE_UP s zonder vooruitgang vervaagt de boot rustig.
  const ASTERN = [-0.6, -0.3, 0];
  const STUCK = 1.2, ASTERN_TIME = 3, GIVE_UP = 30;
  let nextId = 1;

  function segPointDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }

  function hullDist(a, b) {
    // a, b: { x, y, h, len, beam } -> vrije ruimte tussen de twee rompen (negatief = overlap)
    const ha = a.len * 0.5, hb = b.len * 0.5;
    const ca = Math.cos(a.h), sa = Math.sin(a.h), cb = Math.cos(b.h), sb = Math.sin(b.h);
    const a1x = a.x + ca * ha, a1y = a.y + sa * ha, a2x = a.x - ca * ha, a2y = a.y - sa * ha;
    const b1x = b.x + cb * hb, b1y = b.y + sb * hb, b2x = b.x - cb * hb, b2y = b.y - sb * hb;
    // Snijden de lijnstukken elkaar?
    const cross = (ox, oy, px, py, qx, qy) => (px - ox) * (qy - oy) - (py - oy) * (qx - ox);
    const d1 = cross(a1x, a1y, a2x, a2y, b1x, b1y), d2 = cross(a1x, a1y, a2x, a2y, b2x, b2y);
    const d3 = cross(b1x, b1y, b2x, b2y, a1x, a1y), d4 = cross(b1x, b1y, b2x, b2y, a2x, a2y);
    const seg = (d1 * d2 < 0 && d3 * d4 < 0) ? 0 : Math.min(
      segPointDist(a1x, a1y, b1x, b1y, b2x, b2y), segPointDist(a2x, a2y, b1x, b1y, b2x, b2y),
      segPointDist(b1x, b1y, a1x, a1y, a2x, a2y), segPointDist(b2x, b2y, a1x, a1y, a2x, a2y));
    return seg - (a.beam + b.beam) / 2;
  }

  // Afhandelen van de "then"-stappen; false = boot is weg
  function advanceLegs(boat) {
    let leg = boat.legs[0];
    while (leg && leg.then) {
      boat.legs.shift();
      if (leg.then === "gone") return false;
      if (leg.then === "release") reserved.delete(leg.id);
      if (leg.then === "depart") depart(boat);
      leg = boat.legs[0];
    }
    return Boolean(leg);
  }

  const TURN_CALM = 0.5; // rad/s
  // Gewenste snelheid langs het huidige stuk (met optrekken/afremmen)
  function baseSpeed(leg) {
    if (leg.wait !== undefined) return 0;
    const s = leg.s || 0, len = leg.path.len;
    let v = leg.speed;
    if (leg.rush) v *= 1 + leg.rush; // net aan de Kraken ontsnapt
    // Rustig door de bocht: hooguit ±30 graden per seconde, maar nooit bijna stil
    const k = leg.reverse || leg.path.bend === undefined ? 0 : pointAt(leg.path, s + 0.12).k;
    if (k * v > TURN_CALM) v = Math.max(v * 0.4, TURN_CALM / k);
    if (leg.easeOut) v *= Math.max(0.1, Math.min(1, Math.sqrt((len - s) / (leg.reverse ? 0.3 : 1.1))));
    if (leg.easeIn) v *= Math.max(0.15, Math.min(1, Math.sqrt((s + 0.02) / (leg.reverse ? 0.15 : 0.6))));
    return v;
  }

  // Bezig bij een haven: die boten gaan voor (ze kunnen niet opzij)
  function maneuvering(boat) {
    const leg = boat.legs[0];
    return leg.wait !== undefined || leg.reverse || (leg.arrive && leg.path.len - (leg.s || 0) < 1.6);
  }

  // Voorrang: aangemeerd (kan niet weg) > achteruit van de steiger of net aan het wegdraaien > aan het aanleggen > de rest
  const leaving = (boat) => { const leg = boat.legs[0]; return Boolean(leg.easeIn && !leg.reverse && (leg.s || 0) < 0.8); };
  function priority(boat) {
    const leg = boat.legs[0];
    return leg.wait !== undefined ? 3 : leg.reverse || leaving(boat) ? 2 : maneuvering(boat) ? 1 : 0;
  }

  // Alles wat een boot nog nodig heeft om weg te draaien van de steiger (rest van achteruit + begin van de volgende route).
  // Andere boten varen daar niet in, ook niet als het verder weg ligt dan hun horizon.
  function sweepOf(boat) {
    const [leg] = boat.legs;
    if (!leg.reverse && !leaving(boat)) return null;
    const out = [], hull = { len: boat.len, beam: boat.beam };
    if (leg.reverse) {
      for (let s = leg.s || 0; s < leg.path.len + 0.1; s += 0.12) {
        const p = sample(leg.path, Math.min(s, leg.path.len));
        out.push({ x: p.x, y: p.y, h: p.dir, ...hull });
      }
    }
    const next = leg.reverse ? boat.legs.find((l) => l.path && l !== leg) : leg;
    if (next) for (let s = next.s || 0; s < 0.8; s += 0.16) { const p = sample(next.path, s); out.push({ x: p.x, y: p.y, h: p.dir, ...hull }); }
    return out;
  }
  function sweepGap(hull, sweep) {
    let min = Infinity;
    for (const h of sweep) {
      // ver weg: de ondergrens is genoeg (scheelt rekenwerk)
      const low = Math.hypot(h.x - hull.x, h.y - hull.y) - (h.len + hull.len + h.beam + hull.beam) / 2;
      min = Math.min(min, low > 0.3 ? low : hullDist(hull, h));
    }
    return min;
  }

  // Mag deze boot opzij schuiven? Pas op het laatste rechte stuk naar de steiger niet meer.
  function canDodge(boat) {
    const leg = boat.legs[0];
    return !maneuvering(boat) || Boolean(leg.arrive && leg.path.len - (leg.s || 0) > 0.9);
  }

  // Hoe lang komt deze boot al niet vooruit?
  function trackProgress(boat, dt) {
    const leg = boat.legs[0];
    if (leg.wait !== undefined) { boat.stuck = 0; return; }
    if (leg.best === undefined || (leg.s || 0) > leg.best + 0.01) { leg.best = leg.s || 0; boat.stuck = 0; }
    else boat.stuck = (boat.stuck || 0) + dt;
  }

  // Voorspelde rompen over de horizon bij snelheid v
  function predict(boat, v) {
    const leg = boat.legs[0];
    const out = [];
    for (let t = STEP; t <= HORIZON + 1e-6; t += STEP) {
      if (leg.wait !== undefined || v === 0) {
        out.push({ x: boat.x, y: boat.y, h: boat.heading, len: boat.len, beam: boat.beam, t });
        continue;
      }
      const p = sample(leg.path, Math.min(leg.path.len, (leg.s || 0) + v * t));
      out.push({ x: p.x + boat.ox, y: p.y + boat.oy, h: p.dir, len: boat.len, beam: boat.beam, t });
    }
    return out;
  }

  const hullNow = (b) => ({ x: b.x, y: b.y, h: b.heading, len: b.len, beam: b.beam });

  // Kleinste vrije ruimte tussen een voorspelling en een andere boot (voorspeld of stilliggend)
  function clearance(traj, other, otherTraj, upTo = HORIZON) {
    let min = Infinity;
    for (let i = 0; i < traj.length && traj[i].t <= upTo + 1e-6; i++) {
      min = Math.min(min, hullDist(traj[i], otherTraj ? otherTraj[i] : hullNow(other)));
    }
    return min;
  }

  // Per frame: snelheid per boot kiezen en zo nodig opzij laten schuiven
  function avoid(dt) {
    const order = [...boats].sort((a, b) => (priority(b) - priority(a)) || (a.id - b.id));
    const planned = [];
    if (api.guest) planned.push({ boat: api.guest, traj: Array.from({ length: Math.round(HORIZON / STEP) }, () => hullNow(api.guest)), sweep: null }); // piratenschip
    for (const b of order) { b.dodgeFrom = null; b.blockedBy = boats.includes(b.touched) ? b.touched : null; b.touched = null; trackProgress(b, dt); }

    order.forEach((b, rank) => {
      const v0 = baseSpeed(b.legs[0]);
      const lower = order.slice(rank + 1);
      let best = null;
      // draaicirkels waar deze boot nu nog buiten ligt
      const keepOut = planned.filter((o) => o.sweep?.length && sweepGap(hullNow(b), o.sweep) > GAP);
      const astern = clock < (b.asternUntil || 0);
      for (const f of v0 > 0 ? (astern ? ASTERN : SPEEDS) : [0]) {
        const traj = predict(b, v0 * f);
        let score = Infinity, blocker = null;
        // Boten met voorrang: over de hele horizon vrij blijven
        for (const o of planned) {
          const c = clearance(traj, o.boat, o.traj) - GAP;
          if (c < score) { score = c; blocker = o.boat; }
        }
        if (f !== 0) for (const o of keepOut) {
          const c = Math.min(...traj.map((h) => sweepGap(h, o.sweep))) - GAP;
          if (c < score) { score = c; blocker = o.boat; }
        }
        // Boten zonder voorrang: niet tegen een stilliggende boot aan varen (die schuift opzij)
        for (const o of lower) {
          const c = clearance(traj, o, null, IMMINENT) - GAP;
          if (c < score) { score = c; blocker = o; }
        }
        if (f === 1 && score < 0) b.blockedBy = blocker;
        if (!best || score > best.score + 1e-4) best = { f, traj, score, blocker };
        if (score >= 0) { best = { f, traj, score, blocker: null }; break; }
      }
      // vlot afremmen, rustig weer op gang
      const f0 = b.speedFactor ?? 1;
      b.speedFactor = f0 + Math.max(-2.5 * dt, Math.min(0.8 * dt, best.f - f0));
      planned.push({ boat: b, traj: best.traj, sweep: sweepOf(b) });
      if (best.blocker) {
        // De boot met minder voorrang van het paar wijkt uit
        const yielder = order.indexOf(best.blocker) > rank ? best.blocker : b;
        const other = yielder === b ? best.blocker : b;
        if (canDodge(yielder)) yielder.dodgeFrom = other;
      }
    });

    // Staan twee boten op elkaar te wachten? Dan geeft die met de minste voorrang ruimte (achteruit)
    order.forEach((b, rank) => {
      const o = b.blockedBy;
      if (!o || b.stuck < STUCK || o.legs[0].wait !== undefined) return;
      let back = order.indexOf(o) > rank ? o : b;
      // hielp dat niet (een derde boot erachter, geen ruimte), dan om de beurt de ander
      if (Math.floor(Math.min(b.stuck, o.stuck || 0) / 5) % 2 === 1) back = back === b ? o : b;
      if ((back.legs[0].s || 0) < 0.3) back = back === b ? o : b; // staat aan het begin van zijn route: kan niet terug
      const front = back === b ? o : b;
      if (front === o && !(o.stuck >= STUCK)) return; // die vaart gewoon door: even wachten is genoeg
      if (clock >= (back.asternUntil || 0)) { back.asternUntil = clock + ASTERN_TIME; front.asternUntil = 0; }
    });

    for (const b of boats) {
      if (b.dodgeFrom) {
        b.back = 0;
        // Opzij: weg van de andere boot, nooit richting het eiland
        const r = Math.hypot(b.x, b.y) || 1;
        const rx = b.x / r, ry = b.y / r;
        let ax = b.x - b.dodgeFrom.x, ay = b.y - b.dodgeFrom.y;
        const al = Math.hypot(ax, ay) || 1;
        ax = ax / al + rx * 0.6;
        ay = ay / al + ry * 0.6;
        if (ax * rx + ay * ry < 0.2) { ax = rx; ay = ry; }
        const l = Math.hypot(ax, ay);
        // in en uit glijden, niet ineens opzij
        const ease = Math.min(1, dt * 1.6);
        b.vox = (b.vox || 0) + ((ax / l) * DODGE_SPEED - (b.vox || 0)) * ease;
        b.voy = (b.voy || 0) + ((ay / l) * DODGE_SPEED - (b.voy || 0)) * ease;
        let ox = b.ox + b.vox * dt;
        let oy = b.oy + b.voy * dt;
        const m = Math.hypot(ox, oy);
        if (m > DODGE_MAX) { ox *= DODGE_MAX / m; oy *= DODGE_MAX / m; }
        // nooit opzij het land op (bij meerdere eilanden ligt "weg van het midden" soms ook land)
        if (landGap(b.px + ox, b.py + oy) > b.len / 2 + 0.03) { b.ox = ox; b.oy = oy; }
      } else if (b.ox || b.oy) {
        // Rustig terug naar de eigen route, maar alleen als daar ruimte is
        const m = Math.hypot(b.ox, b.oy);
        const leg = b.legs[0];
        const fast = leg.wait !== undefined || leg.reverse || (leg.arrive && leg.path.len - (leg.s || 0) < 1.0); // bij de steiger moet hij precies liggen
        b.back = Math.min(fast ? 0.3 : 0.09, (b.back || 0) + 0.12 * dt);
        const k = Math.max(0, m - b.back * dt) / m;
        b.vox = b.voy = 0;
        const nx = b.x - b.ox * (1 - k), ny = b.y - b.oy * (1 - k);
        const room = fast || api.list.every((o) => o === b ||
          hullDist({ x: nx, y: ny, h: b.heading, len: b.len, beam: b.beam }, hullNow(o)) > GAP * 2);
        if (room) { b.ox *= k; b.oy *= k; if (m < 1e-3) b.ox = b.oy = 0; }
      }
    }
  }

  // Harde regel: geen enkele beweging (varen, draaien, uitwijken) die de romp tegen een andere boot of de
  // kust brengt gaat door. Wat al te dichtbij is, mag alleen verder uit elkaar.
  const NO_TOUCH = 0.02;
  const stateOf = (b) => ({ x: b.x, y: b.y, h: b.heading, len: b.len, beam: b.beam });
  function allowed(boat, to, from) {
    if (Math.abs(to.x - from.x) + Math.abs(to.y - from.y) + Math.abs(to.h - from.h) < 1e-9) return true;
    for (const o of api.guest ? [...boats, api.guest] : boats) {
      if (o === boat || Math.hypot(o.x - to.x, o.y - to.y) > (o.len + boat.len + o.beam + boat.beam) / 2 + 0.1) continue;
      const d = hullDist(to, stateOf(o));
      if (d < NO_TOUCH && d < hullDist(from, stateOf(o)) + 1e-9) { boat.touched = o; return false; }
    }
    const g = hullLand(to.x, to.y, to.h, to.len, to.beam);
    return g >= NO_TOUCH || g > hullLand(from.x, from.y, from.h, from.len, from.beam) + 1e-9;
  }

  // Past de nieuwe stand niet, dan alleen draaien, anders alleen varen, anders blijven liggen; false = geen vaart gemaakt
  function settle(boat, from) {
    const to = stateOf(boat);
    let moved = true;
    if (!allowed(boat, to, from)) {
      if (allowed(boat, { ...from, h: to.h }, from) && Math.abs(to.h - from.h) > 1e-4) { boat.x = from.x; boat.y = from.y; moved = false; }
      else if (allowed(boat, { ...to, h: from.h }, from) && Math.hypot(to.x - from.x, to.y - from.y) > 1e-5) boat.heading = from.h;
      else { boat.x = from.x; boat.y = from.y; boat.heading = from.h; moved = false; }
    }
    if (!moved) { boat.ox = from.ox; boat.oy = from.oy; boat.px = from.px; boat.py = from.py; }
    boat.kox = boat.ox; boat.koy = boat.oy;
    return moved;
  }

  // Komt een boot er echt niet meer uit, dan vervaagt hij en komt zijn haven vrij; true = weg
  function giveUp(boat, dt) {
    if (!boat.fading && (boat.stuck || 0) < GIVE_UP) return false;
    boat.fading = (boat.fading || 0) + dt * (boat.fadeRate || 0.5);
    if (boat.fading < 1) return false;
    release(boat);
    if (!boat.fadeRate) debug.gaveUp++;
    return true;
  }
  // Havens die deze boot bezet hield weer vrij
  function release(boat) {
    for (const leg of boat.legs) if (leg.then === "release") reserved.delete(leg.id);
    if (boat.harbor) reserved.delete(boat.harbor.id);
  }

  function update(boat, dt) {
    const leg = boat.legs[0];
    // stand van het vorige beeld (avoid() kan ox/oy al verschoven hebben)
    const from = { ...stateOf(boat), px: boat.px, py: boat.py, ox: boat.kox ?? 0, oy: boat.koy ?? 0 };
    let v = 0, furl = 0;
    if (leg.wait !== undefined) {
      // Aangemeerd: eerst lossen, dan laden
      leg.t = (leg.t || 0) + dt;
      const slots = BoatTypes.byId[boat.type].cargo;
      if (slots && !leg.idle) {
        const half = leg.wait / 2;
        leg.start ??= boat.cargo;
        if (leg.t < half) boat.cargo = Math.min(leg.start, Math.floor((1 - leg.t / half) * (leg.start + 1)));
        else {
          leg.load ??= Math.floor(rand(Math.ceil(slots / 2), slots + 1));
          boat.cargo = Math.min(leg.load, Math.floor(((leg.t - half) / half) * (leg.load + 1)));
        }
      }
      boat.heading += wrap(leg.heading - boat.heading) * Math.min(1, dt * 2);
      furl = 1;
      boat.x = boat.px + boat.ox;
      boat.y = boat.py + boat.oy;
      settle(boat, from);
      if (leg.t >= leg.wait) boat.legs.shift();
    } else {
      const { path } = leg;
      leg.s = leg.s || 0;
      if (leg.rushAt && clock >= leg.rushAt) { leg.rush = 1; leg.rushAt = 0; }
      if (leg.rush) leg.rush = Math.max(0, leg.rush - dt * 0.35);
      const s0 = leg.s;
      v = baseSpeed(leg) * (boat.speedFactor ?? 1);
      leg.s = Math.max(0, Math.min(path.len, leg.s + v * dt)); // v < 0 = even achteruit om ruimte te geven
      const p = sample(path, leg.s);
      boat.px = p.x;
      boat.py = p.y;
      // Uitgeweken en nu te dicht bij land: terug naar de eigen route (die is altijd vrij)
      if ((boat.ox || boat.oy) && landGap(p.x + boat.ox, p.y + boat.oy) < boat.len / 2 + 0.03) {
        const m = Math.hypot(boat.ox, boat.oy), k = Math.max(0, m - 0.6 * dt) / m;
        boat.ox *= k; boat.oy *= k;
      }
      boat.x = p.x + boat.ox;
      boat.y = p.y + boat.oy;
      let target = leg.reverse ? p.dir + Math.PI : p.dir;
      // Schuift hij opzij, dan wijst de boeg ook een beetje die kant op
      if (!leg.reverse && !maneuvering(boat) && v > 0.03) {
        const side = -Math.sin(p.dir) * (boat.ox - from.ox) + Math.cos(p.dir) * (boat.oy - from.oy);
        target += Math.max(-0.5, Math.min(0.5, Math.atan2(side, v * dt)));
      }
      // Het roer: de draaisnelheid zelf verandert ook geleidelijk
      const turn = wrap(target - boat.heading), maxTurn = leg.reverse ? 1.6 : 1.1;
      const rate = Math.max(-maxTurn, Math.min(maxTurn, turn * 6));
      boat.turning = (boat.turning || 0) + (rate - (boat.turning || 0)) * Math.min(1, dt * 12);
      boat.heading += boat.turning * dt;
      if (!settle(boat, from)) { leg.s = s0; v = 0; }
      // Zeil strijken op het laatste stuk naar de steiger en tijdens het achteruitvaren
      furl = leg.reverse || (leg.arrive && path.len - leg.s < 1.0) ? 1 : 0;
      if (leg.reverse) v = -v;
      if (leg.s >= path.len) boat.legs.shift();
      if (Math.abs(v) < 1e-4) v = 0; // wachten voor een andere boot: geen kielzog
    }
    boat.speedNow = v;
    boat.furl += (furl - boat.furl) * Math.min(1, dt * 1.2);
    boat.oarRest += ((leg.wait !== undefined ? 1 : 0) - boat.oarRest) * Math.min(1, dt * 2);
    boat.row += dt * Math.min(4, Math.abs(v) * 12 + (Math.abs(v) > 0.01 ? 1.5 : 0));

    // Kielzog: punten achter de boot die uitwaaieren en vervagen
    boat.wake.forEach((w) => (w.age += dt));
    while (boat.wake.length && boat.wake[0].age > WAKE_LIFE) boat.wake.shift();
    boat.wakeTimer -= dt;
    if (v > 0.03 && boat.wakeTimer <= 0) {
      boat.wakeTimer = 0.12;
      const back = boat.len * 0.48;
      boat.wake.push({
        x: boat.x - Math.cos(boat.heading) * back,
        y: boat.y - Math.sin(boat.heading) * back,
        h: boat.heading, age: 0, strength: Math.min(1, v / 0.3), w: BoatTypes.byId[boat.type].hull || boat.beam,
      });
    }
    return true;
  }

  // ---------- Tekenen ----------
  function drawWake(boat) {
    const pts = boat.wake;
    if (pts.length < 2) return;
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const spread = (w) => w.w * 0.35 + w.age * 0.07;
        const pa = { x: a.x - Math.sin(a.h) * spread(a) * side, y: a.y + Math.cos(a.h) * spread(a) * side };
        const pb = { x: b.x - Math.sin(b.h) * spread(b) * side, y: b.y + Math.cos(b.h) * spread(b) * side };
        const alpha = (1 - b.age / WAKE_LIFE) * 0.42 * b.strength;
        ctx.strokeStyle = `rgba(235,248,255,${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.024 + b.age * 0.008;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
    }
    // Schuimspoor recht achter de boot
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const alpha = Math.max(0, 1 - b.age / (WAKE_LIFE * 0.45)) * 0.35 * b.strength;
      if (alpha <= 0) continue;
      ctx.strokeStyle = `rgba(220,240,250,${alpha.toFixed(3)})`;
      ctx.lineWidth = b.w * 0.5 + b.age * 0.025;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function drawBoat(boat) {
    boat.sway = Math.sin(clock * 1.3 + boat.bob) * Math.min(0.05, 0.008 / boat.len);
    boat.t = clock;
    ctx.save();
    if (boat.fading) ctx.globalAlpha = Math.max(0, 1 - boat.fading);
    ctx.translate(boat.x, boat.y);
    ctx.rotate(boat.heading + boat.sway);
    BoatTypes.draw(ctx, boat);
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt);

    const dpr = canvas.width / Math.max(1, innerWidth);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const m = svg.getScreenCTM();
    if (m) {
      ctx.setTransform(m.a * dpr, 0, 0, m.d * dpr, m.e * dpr, m.f * dpr);
      for (const g of ghosts) { g.wake.forEach((w) => (w.age += dt)); g.wake = g.wake.filter((w) => w.age < WAKE_LIFE); drawWake(g); }
      ghosts = ghosts.filter((g) => g.wake.length);
      for (const b of boats) drawWake(b); // lijndiktes in bordeenheden
      for (const b of boats) drawBoat(b);
    }
    raf = CalmClock.next(frame, 0);
  }

  function step(dt) {
    clock += dt;

    if (clock >= nextSpawn) {
      if (boats.length < MAX_BOATS) spawn();
      nextSpawn = clock + rand(4, 12);
    }
    watchBlocks();
    boats = boats.filter(advanceLegs);
    avoid(dt);
    boats.forEach((b) => update(b, dt));
    boats = boats.filter((b) => !giveUp(b, dt));
    if (debug.watch) watchLand();
  }

  // Testen: Boats.debug.watch = true telt rompen die over land komen in Boats.debug.hits
  function watchLand() {
    for (const b of boats) {
      const gap = hullLand(b.x, b.y, b.heading, b.len, b.beam);
      if (gap < 0 && !b.fading) debug.hits.push({ id: b.id, type: b.type, x: +b.x.toFixed(2), y: +b.y.toFixed(2), gap: +gap.toFixed(3), off: +Math.hypot(b.ox, b.oy).toFixed(2), rest: +((b.legs[0]?.path?.len ?? 0) - (b.legs[0]?.s || 0)).toFixed(2), leg: Object.keys(b.legs[0] || {}).join(",") });
    }
  }

  // debug: in de console bijv. Boats.debug.spawn() of Boats.debug.boats()
  const debug = { boats: () => boats, spawn, hullDist, hullLand, watch: false, hits: [], gaveUp: 0, landGap: (x, y) => landGap(x, y),
    // versneld naspelen zonder tekenen: Boats.debug.run(60) = een minuut
    run(sec) { for (let t = 0; t < sec; t += 1 / 30) step(1 / 30); } };
  // guest = piratenschip van de Piratenburcht (js/burcht.js): geen bootje van hier, maar alle bootjes blijven eraf
  const api = { init, start, stop, debug, lure, passing, ready, grab, guest: null, get list() { return api.guest ? [...boats, api.guest] : boats; } };
  return api;
})();
