// Kant-en-klare scenario's voor de kaarteditor.
// Elk scenario is een rooster van rijen (tekst): één teken per kolom, van links naar rechts.
// Flat-top: kolommen met een oneven index liggen een halve tegel lager dan de even kolommen.
//   . = open zee      # = land uit de mix (vast geschud per scenario)
//   H hout  W wol  G graan  S steen  E erts  O goud  D woestijn  M meer  V vulkaan
// Havens worden gelijkmatig langs de kust verdeeld (types in de volgorde van `harbors`, geschud).
// Uitkomst: kaarten in hetzelfde formaat als de editor (version 2).
const Scenarios = (() => {
  const LETTERS = { H: "hout", W: "wol", G: "graan", S: "steen", E: "erts", O: "goud", D: "woestijn", M: "meer", V: "vulkaan" };
  const DIRS = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
  const SQRT3 = Math.sqrt(3);
  const RES = ["hout", "wol", "graan", "steen", "erts"];

  const DEFS = [
    {
      id: "basis",
      name: "Het eiland",
      description: "Het klassieke eiland van 19 tegels.",
      seed: 11,
      rows: [
        ".###.",
        "#####",
        "#####",
        "#####",
        "..#..",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "groot",
      name: "Groot eiland",
      description: "Ruim eiland voor lange potjes, zes tegels hoog.",
      seed: 23,
      rows: [
        "...#...",
        ".#####.",
        "#######",
        "#######",
        "#######",
        "..###..",
      ],
      mix: { hout: 6, wol: 6, graan: 6, steen: 5, erts: 5, woestijn: 2 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES, "wol"],
    },
    {
      id: "vulkaan",
      name: "Vuurberg",
      description: "Een vulkaan met kratermeer in het hart, goud op de flanken.",
      seed: 37,
      rows: [
        "..###..",
        ".#####.",
        "###V###",
        ".##M##.",
        "..#.#..",
      ],
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3, goud: 1, woestijn: 1 }, // altijd minstens één woestijn
      harbors: ["algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "tweeling",
      name: "Tweelingeilanden",
      description: "Twee eilanden met een smalle zeestraat ertussen.",
      seed: 53,
      rows: [
        ".##...##.",
        "####.####",
        "####.####",
        "####.####",
        ".#.....#.",
      ],
      mix: { hout: 6, wol: 6, graan: 6, steen: 5, erts: 5, goud: 1, woestijn: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", "algemeen", ...RES],
    },
    {
      id: "archipel",
      name: "Archipel",
      description: "Vier eilandjes verspreid over een brede zee.",
      seed: 71,
      rows: [
        "##..##....",
        "###.###.##",
        ".#...#..##",
        "...#....#.",
        "..###.##..",
        "..##..##..",
      ],
      mix: { hout: 5, wol: 5, graan: 5, steen: 4, erts: 4, goud: 2, woestijn: 1, meer: 1 },
      harbors: ["algemeen", "algemeen", "algemeen", "algemeen", ...RES, "graan"],
    },
  ];

  // Vaste "willekeur" per scenario, zodat een scenario er altijd hetzelfde uitziet
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rand) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const pixel = (q, r) => ({ x: 1.5 * q, y: SQRT3 * (r + q / 2) });

  function build(def) {
    const rand = rng(def.seed);
    const height = def.rows.length;
    const width = Math.max(...def.rows.map((r) => r.length));
    const bag = shuffle(Object.entries(def.mix).flatMap(([t, n]) => Array(n).fill(t)), rand);
    const tiles = [];
    let k = 0;
    for (let row = 0; row < height; row++) {
      for (let q = 0; q < width; q++) {
        const ch = def.rows[row][q] ?? ".";
        const r = row - Math.floor(q / 2);
        let terrain = "zee";
        if (ch === "#") terrain = bag[k++ % bag.length];
        else if (LETTERS[ch]) terrain = LETTERS[ch];
        tiles.push({ q, r, terrain, variant: terrain === "zee" ? 1 : 1 + Math.floor(rand() * 6) });
      }
    }

    // Kustranden: rand van een landtegel naar een niet-landvak; gesorteerd op hoek rond het midden
    const land = new Map(tiles.filter((t) => t.terrain !== "zee").map((t) => [`${t.q},${t.r}`, t]));
    const cs = [...land.values()].map((t) => pixel(t.q, t.r));
    const mid = { x: cs.reduce((a, c) => a + c.x, 0) / cs.length, y: cs.reduce((a, c) => a + c.y, 0) / cs.length };
    const coast = [];
    for (const t of land.values()) {
      const c = pixel(t.q, t.r);
      DIRS.forEach(([dq, dr], dir) => {
        if (land.has(`${t.q + dq},${t.r + dr}`)) return;
        const n = pixel(t.q + dq, t.r + dr);
        const mx = (c.x + n.x) / 2, my = (c.y + n.y) / 2;
        const len = Math.hypot(n.x - c.x, n.y - c.y), tx = -(n.y - c.y) / len, ty = (n.x - c.x) / len;
        const corner = (sx) => `${Math.round((mx + tx * 0.5 * sx) * 100)},${Math.round((my + ty * 0.5 * sx) * 100)}`;
        coast.push({ q: t.q, r: t.r, dir, angle: Math.atan2(my - mid.y, mx - mid.x), corners: [corner(1), corner(-1)] });
      });
    }
    coast.sort((a, b) => a.angle - b.angle);
    const types = shuffle([...def.harbors], rand);
    const step = coast.length / types.length;
    const usedCorners = new Set(); // twee havens delen nooit een hoekpunt
    const usedTiles = new Set();
    const harbors = [];
    types.forEach((type, i) => {
      // Gelijkmatig verdeeld; eerst een rand zonder gedeeld hoekpunt én op een nog vrije tegel, anders alleen zonder gedeeld hoekpunt
      const start = Math.floor(i * step + step / 2) % coast.length;
      const free = (e) => !e.corners.some((c) => usedCorners.has(c));
      let e = null;
      for (let k = 0; k < Math.ceil(step) && !e; k++) {
        const c = coast[(start + k) % coast.length];
        if (free(c) && !usedTiles.has(`${c.q},${c.r}`)) e = c;
      }
      for (let k = 0; k < coast.length && !e; k++) {
        const c = coast[(start + k) % coast.length];
        if (free(c)) e = c;
      }
      if (!e) return;
      e.corners.forEach((c) => usedCorners.add(c));
      usedTiles.add(`${e.q},${e.r}`);
      harbors.push({ q: e.q, r: e.r, dir: e.dir, type });
    });

    return {
      version: 2,
      name: def.name,
      grid: { q0: 0, q1: width - 1, row0: 0, row1: height - 1 },
      tiles,
      harbors,
    };
  }

  const builtin = DEFS.map((def) => ({ id: def.id, name: def.name, description: def.description, map: build(def) }));

  return { builtin };
})();
