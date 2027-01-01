// Mapgenerator: legt een gebalanceerd bord.
// Werkt op het bordmodel van board.js (tegels, hoekpunten, havens) en zoekt met simulated annealing
// een verdeling van terrein, nummerfiches en haventypen met zo min mogelijk "strafpunten":
//  - 6 en 8 nooit naast elkaar (hard), gelijke getallen liever niet naast elkaar, 2 en 12 niet samen
//  - gelijke grondstoffen liever niet naast elkaar (geen bos-blok of ertsberg)
//  - elke grondstof krijgt naar verhouding evenveel kans (stipjes) als zijn aantal tegels
//  - geen 6 én 8 op dezelfde grondstof
//  - niet twee keer hetzelfde getal op dezelfde grondstof (dan komt die grondstof steeds tegelijk binnen)
//  - geen superhoekpunt (som van de stipjes van de drie tegels rond een hoekpunt hooguit 11)
//  - elke hoek van de tafel (spelersvak) krijgt ongeveer evenveel opbrengst
//  - een 2:1-haven ligt niet op een sterke tegel van zijn eigen grondstof
//  - Burchten en Barbaren ({ bb: true }): steden op hout, wol en erts geven handelsgoederen, dus die drie wegen
//    zwaarder: elke hoek van de tafel krijgt ongeveer evenveel stipjes op hout/wol/erts, en elk van de drie heeft
//    minstens één sterke tegel (5, 6, 8 of 9)
// Daarna een proefopstelling: van een paar goede borden kiezen vier nepspelers om de beurt hun startdorpen, en het bord
// waarop hun startplekken het minst verschillen wint (pickFairest).
// Kaarten uit de editor hebben vast terrein: daar worden alleen de fiches verdeeld.
const MapGen = (() => {
  const MIX = { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 }; // 19 tegels
  const NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  // Vulkaan: fiche zoals goud (grondstof naar keuze), maar barst uit als zijn getal valt (js/volcano.js)
  const PRODUCES = new Set(["hout", "wol", "graan", "steen", "erts", "goud", "vulkaan", "roulette"]);
  // Dezelfde reeks als paren van een laag en een hoog getal met evenveel stipjes (voor numberBag)
  const NUMBER_PAIRS = [[6, 8], [6, 8], [5, 9], [5, 9], [4, 10], [4, 10], [3, 11], [3, 11], [2, 12]];
  const VARIANTS = 6;
  const CANDIDATES = 6;       // zoveel borden maken en het eerlijkste kiezen
  const CANDIDATE_MS = 500;   // op een grote kaart of trage laptop: na deze tijd geen nieuw bord meer beginnen
  const DRAFT_RUNS = 10;      // proefopstellingen per bord
  const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
  const hot = (n) => n === 6 || n === 8;
  const rnd = (n) => Math.floor(Math.random() * n);

  // Strafpunten per regel
  const W = {
    hotPair: 1000, samePair: 40, rarePair: 12, sameTerrain: 10,
    resource: 3, hotSameRes: 25, vertex: 8, quadrant: 1.2, harbor: 15,
    goodsQuadrant: 1.5, goodsStrong: 30,
    sameNumRes: 8,
    draft: 8, // per stipje verschil tussen de sterkste en zwakste start (alleen in pickFairest)
  };

  // ---------- Opbouw: buren, hoekpunten, kwadranten ----------
  const GOODS = ["hout", "wol", "erts"]; // leveren handelsgoederen (Burchten en Barbaren)

  // mild: vulkanen krijgen een getal van 4 t/m 10 (supervulkaan: anders komt hij er nooit)
  function prepare(model, { bb = false, mild = false } = {}) {
    const tiles = model.tiles;
    const index = new Map(tiles.map((t, i) => [t.id, i]));
    const pairs = [];
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) if (Hex.distance(tiles[i], tiles[j]) === 1) pairs.push([i, j]);
    }
    const corners = model.vertices.map((v) => v.tileIds.map((id) => index.get(id))).filter((c) => c.length >= 2);
    // Kwadrant per tegel (tl, tr, bl, br) met gewicht; tegels op een as tellen half mee aan beide kanten
    const quads = tiles.map((t) => {
      const sx = Math.abs(t.center.x) < 0.3 ? [-1, 1] : [Math.sign(t.center.x)];
      const sy = Math.abs(t.center.y) < 0.3 ? [-1, 1] : [Math.sign(t.center.y)];
      const out = [];
      for (const x of sx) for (const y of sy) out.push([(y > 0 ? 2 : 0) + (x > 0 ? 1 : 0), 1 / (sx.length * sy.length)]);
      return out;
    });
    const harbors = (model.harbors || []).map((h) => ({ h, tile: index.get(h.tileId) })).filter((x) => x.tile !== undefined);
    return { tiles, pairs, corners, quads, harbors, bb, mild, woods: [] };
  }

  // ---------- Score (lager = eerlijker) ----------
  function score(ctx, terrain, number, harborTypes, detail) {
    const { pairs, corners, quads, harbors, bb } = ctx;
    let s = 0;
    const add = (k, v) => { s += v; if (detail) detail[k] = (detail[k] || 0) + v; };

    for (const [i, j] of pairs) {
      const a = number[i], b = number[j];
      if (hot(a) && hot(b)) add("6/8 naast elkaar", W.hotPair);
      else if (a && a === b) add("zelfde getal naast elkaar", W.samePair);
      else if (a && b && (a === 2 || a === 12) && (b === 2 || b === 12)) add("2 en 12 naast elkaar", W.rarePair);
      if (terrain[i] === terrain[j] && PRODUCES.has(terrain[i])) add("zelfde grondstof naast elkaar", W.sameTerrain);
    }

    // Grondstoffen: stipjes naar verhouding van het aantal tegels
    const resPips = {}, resCount = {}, resHot = {};
    let total = 0, producing = 0;
    for (let i = 0; i < terrain.length; i++) {
      if (!number[i]) continue;
      const r = terrain[i], p = pips(number[i]);
      resPips[r] = (resPips[r] || 0) + p;
      resCount[r] = (resCount[r] || 0) + 1;
      if (hot(number[i])) resHot[r] = (resHot[r] || 0) + 1;
      total += p;
      producing++;
    }
    const avg = total / Math.max(1, producing);
    for (const r of Object.keys(resPips)) {
      const d = resPips[r] - resCount[r] * avg;
      add("grondstof uit balans", W.resource * d * d);
      if (resHot[r] > 1) add("6 en 8 op één grondstof", W.hotSameRes * (resHot[r] - 1));
    }

    if (ctx.mild) terrain.forEach((r, i) => { if (r === "vulkaan" && number[i] && (number[i] < 4 || number[i] > 10)) add("vulkaan niet op 4 t/m 10", W.hotPair); });

    // Roulettetegel: altijd 4 t/m 10 (js/roulette.js)
    terrain.forEach((r, i) => { if (r === "roulette" && number[i] && (number[i] < 4 || number[i] > 10)) add("roulette niet op 4 t/m 10", W.hotPair); });
    // Dwaalbos ook (js/dwaalbos.js); telt hier als hout, dus op plek
    for (const i of ctx.woods) if (number[i] && (number[i] < 4 || number[i] > 10)) add("Dwaalbos niet op 4 t/m 10", W.hotPair);

    // Zelfde getal vaker op dezelfde grondstof
    const seen = {};
    for (let i = 0; i < terrain.length; i++) {
      if (!number[i]) continue;
      const k = terrain[i] + number[i];
      if (seen[k]) add("zelfde getal op zelfde grondstof", W.sameNumRes * seen[k]);
      seen[k] = (seen[k] || 0) + 1;
    }

    // Hoekpunten: geen supersterke plek
    for (const c of corners) {
      let sum = 0;
      for (const i of c) sum += pips(number[i]);
      if (sum > 11) add("superhoekpunt", W.vertex * (sum - 11) * (sum - 11));
    }

    // Hoeken van de tafel: ongeveer evenveel opbrengst
    const q = [0, 0, 0, 0];
    for (let i = 0; i < terrain.length; i++) for (const [k, w] of quads[i]) q[k] += pips(number[i]) * w;
    const qm = (q[0] + q[1] + q[2] + q[3]) / 4;
    for (const v of q) add("hoeken ongelijk", W.quadrant * (v - qm) * (v - qm));

    // Burchten en Barbaren: handelsgoederen eerlijk over de hoeken en elk met een sterke tegel
    if (bb) {
      const g = [0, 0, 0, 0];
      const best = {};
      for (let i = 0; i < terrain.length; i++) {
        if (!GOODS.includes(terrain[i]) || !number[i]) continue;
        for (const [k, w] of quads[i]) g[k] += pips(number[i]) * w;
        best[terrain[i]] = Math.max(best[terrain[i]] || 0, pips(number[i]));
      }
      const gm = (g[0] + g[1] + g[2] + g[3]) / 4;
      for (const v of g) add("handelsgoederen per hoek ongelijk", W.goodsQuadrant * (v - gm) * (v - gm));
      for (const r of GOODS) if (r in best && best[r] < 4) add("handelsgoed zonder sterke tegel", W.goodsStrong * (4 - best[r]));
    }

    // 2:1-haven niet op een sterke tegel van de eigen grondstof
    if (harborTypes) harbors.forEach(({ tile }, k) => {
      if (harborTypes[k] === terrain[tile] && pips(number[tile]) >= 4) add("2:1-haven op eigen sterke tegel", W.harbor);
    });
    return s;
  }

  // ---------- Zoeken ----------
  // free: welke onderdelen mogen schuiven (terrein / haventypen); fiches schuiven altijd
  function anneal(ctx, terrain, number, harborTypes, { freeTerrain, iterations = 2500 }) {
    const n = terrain.length;
    const numbered = () => number.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    let cur = score(ctx, terrain, number, harborTypes);
    let best = { s: cur, terrain: [...terrain], number: [...number], harborTypes: harborTypes && [...harborTypes] };
    let T = 60;
    const cool = Math.pow(0.02 / T, 1 / iterations);
    let nums = numbered();

    for (let it = 0; it < iterations; it++, T *= cool) {
      const kind = Math.random();
      let undo;
      if (freeTerrain && kind < 0.4) {
        // twee tegels ruilen van terrein; een fiche gaat mee naar/van de woestijn
        const i = rnd(n), j = rnd(n);
        if (i === j || terrain[i] === terrain[j]) continue;
        const swapNum = !number[i] !== !number[j] || !PRODUCES.has(terrain[i]) || !PRODUCES.has(terrain[j]);
        [terrain[i], terrain[j]] = [terrain[j], terrain[i]];
        if (swapNum) [number[i], number[j]] = [number[j], number[i]];
        undo = () => {
          [terrain[i], terrain[j]] = [terrain[j], terrain[i]];
          if (swapNum) [number[i], number[j]] = [number[j], number[i]];
        };
      } else if (harborTypes && harborTypes.length > 1 && kind > 0.92) {
        const a = rnd(harborTypes.length), b = rnd(harborTypes.length);
        if (harborTypes[a] === harborTypes[b]) continue;
        [harborTypes[a], harborTypes[b]] = [harborTypes[b], harborTypes[a]];
        undo = () => { [harborTypes[a], harborTypes[b]] = [harborTypes[b], harborTypes[a]]; };
      } else {
        if (nums.length < 2) continue;
        const i = nums[rnd(nums.length)], j = nums[rnd(nums.length)];
        if (number[i] === number[j]) continue;
        [number[i], number[j]] = [number[j], number[i]];
        undo = () => { [number[i], number[j]] = [number[j], number[i]]; };
      }
      const next = score(ctx, terrain, number, harborTypes);
      if (next <= cur || Math.random() < Math.exp((cur - next) / T)) {
        cur = next;
        nums = numbered();
        if (cur < best.s) best = { s: cur, terrain: [...terrain], number: [...number], harborTypes: harborTypes && [...harborTypes] };
      } else undo();
    }
    return best;
  }

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Zakje met precies `count` fiches. Per 18 een hele reeks; de rest in paren (6 met 8, 5 met 9, ...), zodat er
  // evenveel lage als hoge getallen liggen. Van alle combinaties wint die met de meeste verschillende getallen en
  // daarna met gemiddeld evenveel stipjes als de gewone reeks. Bij een oneven aantal komt er een losse 4 of 10 bij.
  function numberBag(count) {
    const out = [];
    for (; count >= NUMBERS.length; count -= NUMBERS.length) out.push(...NUMBERS);
    const need = Math.floor(count / 2);
    const avg = NUMBERS.reduce((a, n) => a + pips(n), 0) / NUMBERS.length;
    let best = [], bestCost = Infinity;
    for (let mask = 0; mask < 1 << NUMBER_PAIRS.length; mask++) {
      const pairs = NUMBER_PAIRS.filter((_, i) => (mask >> i) & 1);
      if (pairs.length !== need) continue;
      const doubles = need - new Set(pairs.map(([low]) => low)).size;
      const cost = 10 * doubles + Math.abs(pairs.reduce((a, [low]) => a + pips(low), 0) - avg * need);
      if (cost < bestCost) { bestCost = cost; best = pairs; }
    }
    out.push(...best.flat());
    if (count % 2) out.push([4, 10][rnd(2)]);
    return out;
  }

  // Beginverdeling van de fiches over de tegels met opbrengst
  function startNumbers(terrain) {
    const count = terrain.filter((t) => PRODUCES.has(t)).length;
    const bag = shuffle(numberBag(count));
    let k = 0;
    return terrain.map((t) => (PRODUCES.has(t) ? bag[k++] : null));
  }

  // ---------- Proefopstelling: hoe eerlijk zijn de startplekken? ----------
  // Vier nepspelers kiezen in de gewone volgorde (1-2-3-4-4-3-2-1) een vrij hoekpunt: veel stipjes, liefst nieuwe
  // grondstoffen, met wat willekeur. Geeft het gemiddelde verschil in stipjes tussen de sterkste en zwakste start.
  // Burchten en Barbaren: de tweede ronde is een stad en telt dubbel.
  const DRAFT_ORDER = [0, 1, 2, 3, 3, 2, 1, 0];

  function draftSpread(model, terrain, number, { bb = false } = {}) {
    const tileIx = new Map(model.tiles.map((t, i) => [t.id, i]));
    const spotIx = new Map(model.vertices.map((v, i) => [v.id, i]));
    const near = model.vertices.map(() => []);
    for (const e of [...model.edges, ...(model.seaEdges ?? [])]) { // de afstandsregel geldt ook over zee
      const a = spotIx.get(e.a), b = spotIx.get(e.b);
      if (a === undefined || b === undefined) continue; // hoekpunt in open zee
      near[a].push(b);
      near[b].push(a);
    }
    const spots = model.vertices.map((v) => {
      const all = v.tileIds.map((id) => tileIx.get(id));
      const volcano = all.some((i) => terrain[i] === "vulkaan" || terrain[i] === "roulette"); // daar mag in de opbouw niets staan
      const giving = all.filter((i) => number[i]);
      return { pips: volcano ? 0 : giving.reduce((a, i) => a + pips(number[i]), 0), res: [...new Set(giving.map((i) => terrain[i]))] };
    });

    let sum = 0;
    for (let run = 0; run < DRAFT_RUNS; run++) {
      const taken = new Set();
      const players = [0, 1, 2, 3].map(() => ({ pips: 0, res: new Set() }));
      DRAFT_ORDER.forEach((seat, turn) => {
        const me = players[seat];
        let pick = -1, pickValue = -Infinity;
        spots.forEach((s, i) => {
          if (!s.pips || taken.has(i)) return;
          const value = s.pips + s.res.filter((r) => !me.res.has(r)).length + Math.random() * 2.5;
          if (value > pickValue) { pickValue = value; pick = i; }
        });
        if (pick < 0) return;
        taken.add(pick);
        near[pick].forEach((i) => taken.add(i)); // afstandsregel
        me.pips += spots[pick].pips * (bb && turn >= 4 ? 2 : 1);
        spots[pick].res.forEach((r) => me.res.add(r));
      });
      const p = players.map((x) => x.pips);
      sum += Math.max(...p) - Math.min(...p);
    }
    return sum / DRAFT_RUNS;
  }

  // Een paar borden maken (make) en het bord met de eerlijkste startplekken teruggeven
  function pickFairest(model, make, { bb = false } = {}) {
    const start = Date.now();
    let best = null, bestTotal = Infinity;
    for (let k = 0; k < CANDIDATES && (k === 0 || Date.now() - start < CANDIDATE_MS); k++) {
      const b = make();
      const total = b.s + W.draft * draftSpread(model, b.terrain, b.number, { bb });
      if (total < bestTotal) { bestTotal = total; best = b; }
    }
    return best;
  }

  // Standaardbord: terrein, fiches en haventypen
  function generate(model, { mix = MIX, bb = false, mild = false } = {}) {
    const ctx = prepare(model, { bb, mild });
    const bag = shuffle(Object.entries(mix).flatMap(([type, n]) => Array(n).fill(type)));
    const terrain = model.tiles.map((_, i) => bag[i % bag.length]);
    const harborTypes = ctx.harbors.map(({ h }) => h.type);
    const best = pickFairest(model, () =>
      anneal(ctx, [...terrain], startNumbers(terrain), [...harborTypes], { freeTerrain: true }), { bb });
    model.tiles.forEach((t, i) => {
      t.terrain = best.terrain[i];
      t.number = best.number[i];
      t.variant = 1 + rnd(VARIANTS);
    });
    ctx.harbors.forEach(({ h }, k) => { h.type = best.harborTypes[k]; });
    return best.s;
  }

  // Kaart uit de editor: terrein en havens liggen vast, alleen de fiches verdelen
  function numbers(model, { bb = false, mild = false } = {}) {
    const ctx = prepare(model, { bb, mild });
    ctx.woods = woodsOf(model);
    const terrain = model.tiles.map(kindOf);
    const best = pickFairest(model, () =>
      anneal(ctx, [...terrain], startNumbers(terrain), null, { freeTerrain: false }), { bb });
    model.tiles.forEach((t, i) => { t.number = best.number[i]; });
    return best.s;
  }

  // Het Dwaalbos geeft hout en telt overal als hout (zijn plek is die van het begin van het potje); de Slapende Reus als steen, de Honingboom als graan
  const kindOf = (t) => (t.terrain === "dwaalbos" ? "hout" : t.terrain === "reus" ? "steen" : t.terrain === "honing" ? "graan" : t.terrain);
  const woodsOf = (model) => model.tiles.flatMap((t, i) => (t.terrain === "dwaalbos" ? [i] : []));

  // Overzicht voor de console: MapGen.report(board) (Burchten en Barbaren: MapGen.report(board, { bb: true }))
  function report(model, { bb = false } = {}) {
    const ctx = prepare(model, { bb });
    ctx.woods = woodsOf(model);
    const terrain = model.tiles.map(kindOf);
    const number = model.tiles.map((t) => t.number || null);
    const detail = {};
    const s = score(ctx, terrain, number, ctx.harbors.map(({ h }) => h.type), detail);
    const res = {};
    terrain.forEach((r, i) => { if (number[i]) res[r] = (res[r] || 0) + pips(number[i]); });
    const q = [0, 0, 0, 0];
    terrain.forEach((_, i) => { for (const [k, w] of ctx.quads[i]) q[k] += pips(number[i]) * w; });
    const maxCorner = Math.max(...ctx.corners.map((c) => c.reduce((a, i) => a + pips(number[i]), 0)));
    return {
      score: Math.round(s),
      strafpunten: Object.fromEntries(Object.entries(detail).map(([k, v]) => [k, Math.round(v)])),
      stipjesPerGrondstof: res,
      stipjesPerHoek: { lb: q[0], rb: q[1], lo: q[2], ro: q[3] },
      sterksteHoekpunt: maxCorner,
      startVerschil: Math.round(draftSpread(model, terrain, number, { bb }) * 10) / 10,
      ...(bb ? { handelsgoedPerHoek: (() => {
        const g = [0, 0, 0, 0];
        terrain.forEach((r, i) => { if (GOODS.includes(r)) for (const [k, w] of ctx.quads[i]) g[k] += pips(number[i]) * w; });
        return { lb: g[0], rb: g[1], lo: g[2], ro: g[3] };
      })() } : {}),
    };
  }

  return { generate, numbers, report };
})();
