// Lichtlaag na een worp: een korte dans over het hele bord in de kleuren van de gegooide tegel,
// die eindigt op de tegel(s) met het gegooide getal, gevolgd door een finale op die tegel(s).
// Welke dans: elke worp willekeurig uit 26 (NORMAL), niet een van de laatste 8; het tegeltype bepaalt de kleuren.
// Bij een 7: een van tien donkere dansen (willekeurig, niet een van de laatste twee) over een diep
// gedimd bord, met de finale op de tegel van de rover.
// Canvas boven de tegels en onder de fiches, met mix-blend-mode: screen (licht telt op bij de tegel).
// Dimmen van de rest gebeurt via CSS-klassen op de SVG (een zwarte laag doet niets bij screen).
const Glow = (() => {
  const S3 = Math.sqrt(3);
  const DUR = { dance: 2300, finale: 2100, out: 650 };

  // ---------- helpers ----------
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeIn = (t) => t * t * t;
  const backOut = (t) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a)})`;
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const angDiff = (a, b) => ((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // ---------- thema's per tegeltype (kleuren; "dance" was de vaste dans van vroeger, niet meer gebruikt) ----------
  const THEMES = {
    wol:   { dance: "golf",    a: [124, 255, 107], b: [255, 255, 255], core: [246, 255, 240], particle: "puff" },
    hout:  { dance: "spoor",   a: [38, 201, 104],  b: [255, 179, 71],  core: [255, 236, 190], particle: "leaf" },
    dwaalbos: { dance: "spoor", a: [255, 150, 60], b: [120, 210, 90],  core: [255, 236, 190], particle: "leaf" },
    graan: { dance: "spiraal", a: [255, 197, 49],  b: [255, 242, 168], core: [255, 251, 235], particle: "mote" },
    erts:  { dance: "bliksem", a: [155, 107, 255], b: [127, 227, 255], core: [255, 255, 255], particle: "shard" },
    steen: { dance: "golf",    a: [255, 106, 61],  b: [255, 196, 138], core: [255, 240, 225], particle: "ember" },
    reus:  { dance: "golf",    a: [255, 106, 61],  b: [255, 196, 138], core: [255, 240, 225], particle: "ember" },
    goud:  { dance: "spiraal", a: [255, 214, 90],  b: [255, 160, 40],  core: [255, 250, 220], particle: "mote" },
    meer:  { dance: "golf",    a: [70, 190, 255],  b: [220, 250, 255], core: [240, 252, 255], particle: "mote" },
    honing: { dance: "spiraal", a: [255, 190, 40], b: [255, 232, 140], core: [255, 250, 225], particle: "mote" },
    roulette: { dance: "spiraal", a: [255, 205, 80], b: [255, 95, 70], core: [255, 248, 220], particle: "mote" },
    vulkaan: { dance: "golf",  a: [255, 70, 20],   b: [255, 170, 50],  core: [255, 236, 200], particle: "ember" },
  };
  const themeOf = (t) => THEMES[t.terrain] || THEMES.steen;

  // ---------- een 7: tien donkere dansen, willekeurig gekozen ----------
  // Zelfde bouwstenen als hierboven, maar het hele bord dimt diep en de finale valt op de rovertegel
  // (ringen trekken zich daar samen). Een gespeelde dans komt de volgende twee keer niet terug.
  const SEVENS = [
    { name: "Bloedgolf",    dance: "golf",      dur: 2300, a: [178, 14, 28],  b: [255, 70, 50],   core: [255, 190, 170], particle: "ember" },
    { name: "Dwaallicht",   dance: "spoor",     dur: 2500, a: [110, 30, 190], b: [196, 80, 255],  core: [236, 210, 255], particle: "spark", hops: 8 },
    { name: "Draaikolk",    dance: "spiraal",   dur: 2600, a: [150, 16, 86],  b: [255, 56, 120],  core: [255, 200, 220], particle: "mote", turns: 3, dir: -1 },
    { name: "Rode bliksem", dance: "bliksem",   dur: 2300, a: [190, 16, 16],  b: [255, 110, 70],  core: [255, 245, 235], particle: "shard", bolts: 7 },
    { name: "Zeven kringen", dance: "kringen",  dur: 3000, a: [160, 8, 20],   b: [255, 60, 40],   core: [255, 200, 180], particle: "ember" },
    { name: "Strop",        dance: "strop",     dur: 2600, a: [230, 60, 14],  b: [255, 160, 60],  core: [255, 230, 190], particle: "ember" },
    { name: "Hartslag",     dance: "hartslag",  dur: 3000, a: [150, 0, 28],   b: [255, 40, 64],   core: [255, 190, 200], particle: "ember" },
    { name: "Zeven slagen", dance: "slagen",    dur: 3000, a: [200, 36, 18],  b: [255, 140, 56],  core: [255, 225, 180], particle: "ember" },
    { name: "Gif",          dance: "gif",       dur: 2800, a: [120, 180, 30], b: [120, 40, 170],  core: [220, 255, 170], particle: "spark" },
    { name: "Zoeklicht",    dance: "zoeklicht", dur: 2800, a: [190, 26, 26],  b: [255, 100, 70],  core: [255, 215, 200], particle: "ember" },
  ];
  const recentSevens = []; // indexen van de laatste twee gespeelde 7-dansen
  function pickSeven() {
    const forced = SEVENS.find((s) => s.name === debug.seven);
    if (forced) return forced;
    const free = SEVENS.map((_, i) => i).filter((i) => !recentSevens.includes(i));
    const i = pick(free);
    recentSevens.push(i);
    if (recentSevens.length > 2) recentSevens.shift();
    return SEVENS[i];
  }

  let canvas, ctx, boardSvg, tokenSvg, model;
  let tiles = [];
  let coast = []; // tegels met minder dan 6 buren
  let B = { x0: -3, x1: 3, y0: -3.5, y1: 3.5, R: 3.5 }; // afmetingen van het eiland (bordeenheden)
  let seq = null;
  let raf = 0;
  let last = 0;
  let dpr = 1;
  const parts = [];

  function init(canvasEl, svgEl, tokenSvgEl, boardModel) {
    canvas = canvasEl;
    ctx = canvas.getContext("2d");
    boardSvg = svgEl;
    tokenSvg = tokenSvgEl;
    setModel(boardModel);
    addEventListener("resize", resize);
    sleep();
  }

  // Alleen een schermvullend canvas tijdens een lichtdans: 0×0 geeft het (GPU-)geheugen vrij
  let awake = false;
  function wake() { if (!awake) { awake = true; resize(); } }
  function sleep() { awake = false; if (canvas) canvas.width = canvas.height = 0; }

  // Ander bord (bijv. een kaart uit de editor): tegels en buren opnieuw bepalen
  function setModel(boardModel) {
    model = boardModel;
    tiles = model.tiles.map((t, i) => ({
      i, src: t, id: t.id, x: t.center.x / model.size, y: t.center.y / model.size,
      ring: t.ring, angle: Math.atan2(t.center.y, t.center.x), nb: [],
    }));
    tiles.forEach((a) => tiles.forEach((b) => { if (a !== b && dist(a, b) < 1.8) a.nb.push(b); }));
    if (!tiles.length) return;
    coast = tiles.filter((t) => t.nb.length < 6);
    if (!coast.length) coast = tiles.slice();
    const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
    B = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), R: Math.max(1, ...tiles.map((t) => Math.hypot(t.x, t.y))) };
    // kolom/rij (axiaal) uit de posities, los van hoe de kaart gecentreerd is
    const f = tiles[0];
    tiles.forEach((t) => { t.col = Math.round((t.x - f.x) / 1.5); t.row = Math.round((t.y - f.y) / S3 - t.col / 2); });
  }

  function resize() {
    if (!canvas || !awake) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
  }

  // bordeenheden (1 = tegelstraal) -> canvaspixels, via de schermmatrix van de bord-SVG
  function setBoardTransform() {
    const m = boardSvg.getScreenCTM();
    const r = canvas.getBoundingClientRect();
    if (!m) return false;
    if (Math.round(r.width * dpr) !== canvas.width || Math.round(r.height * dpr) !== canvas.height) resize();
    const s = model.size;
    ctx.setTransform(m.a * s * dpr, 0, 0, m.d * s * dpr, (m.e - r.left) * dpr, (m.f - r.top) * dpr);
    return true;
  }

  function pathTo(from, to) {
    const prev = new Map([[from, null]]);
    const queue = [from];
    while (queue.length) {
      const c = queue.shift();
      if (c === to) break;
      for (const n of shuffle([...c.nb])) if (!prev.has(n)) { prev.set(n, c); queue.push(n); }
    }
    const p = [];
    for (let c = to; c; c = prev.get(c)) p.unshift(c);
    return p;
  }
  const nearest = (t, targets) => Math.min(...targets.map((g) => dist(t, g)));

  // ---------- dansen ----------
  // at(s, u, I, M): u = 0..1 binnen de dans. I = lichtsterkte per tegel, M = "witheet" (kuif van de golf).
  const DANCES = {
    // Weide: golf met schuimkop rolt over het eiland en trekt zich als kring samen op de tegel
    golf: {
      prep: () => ({ dir: Math.random() < 0.5 ? 1 : -1, tilt: rnd(0.5, 1.1) }),
      at(s, u, I, M) {
        const { dir, tilt } = s.prep;
        const w = smooth(0.5, 0.66, u);
        const v = easeInOut(clamp(u / 0.62));
        const bx = dir * lerp(-6.5, 6.5, v);
        const R = lerp(5.6, 0, easeIn(clamp((u - 0.52) / 0.48)));
        for (const t of tiles) {
          const dx = (t.x - bx - tilt * Math.sin(t.y * 0.8 + v * 7)) * dir;
          const sweep = Math.exp(-((dx / 1.35) ** 2)) + (dx < 0 ? 0.28 * Math.exp(dx / 2.2) : 0);
          const d = nearest(t, s.targets);
          const ring = Math.exp(-(((d - R) / 0.95) ** 2));
          I[t.i] = Math.max(sweep * (1 - w), ring * w);
          M[t.i] = Math.max(Math.exp(-((dx / 0.55) ** 2)) * (1 - w), Math.exp(-(((d - R) / 0.45) ** 2)) * w);
        }
      },
    },

    // Bos: een vuurvliegje springt van tegel naar tegel en landt op de tegel
    spoor: {
      prep(s) {
        const first = s.targets[0];
        const far = tiles.filter((t) => t.ring === 2 && dist(t, first) > 3.2);
        let cur = pick(far.length ? far : tiles);
        const path = [cur];
        for (let k = 0; k < (s.th.hops || 7); k++) {
          const opts = cur.nb.filter((n) => !path.includes(n) && !s.targets.includes(n));
          if (!opts.length) break;
          cur = pick(opts);
          path.push(cur);
        }
        for (const tg of s.targets) path.push(...pathTo(path[path.length - 1], tg).slice(1));
        const times = path.map((_, k) => 0.03 + 0.87 * (k / Math.max(1, path.length - 1)));
        return { path, times, head: { x: path[0].x, y: path[0].y } };
      },
      at(s, u, I, M) {
        const { path, times } = s.prep;
        let k = 0;
        while (k < path.length - 1 && times[k + 1] <= u) k++;
        const head = path[k];
        path.forEach((t, j) => {
          const tv = times[j];
          if (u < tv) return;
          const v = s.targets.includes(t) ? 1 : Math.exp(-(u - tv) / 0.13);
          I[t.i] = Math.max(I[t.i], v);
          M[t.i] = Math.max(M[t.i], Math.exp(-(((u - tv) / 0.05) ** 2)));
        });
        for (const n of head.nb) I[n.i] = Math.max(I[n.i], 0.16);
        if (k < path.length - 1) {
          const f = easeInOut(clamp((u - times[k]) / (times[k + 1] - times[k])));
          const a = path[k], b = path[k + 1];
          s.prep.head = { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) - Math.sin(f * Math.PI) * 0.45 };
        } else s.prep.head = { x: head.x, y: head.y };
      },
      extra(s) {
        const h = s.prep.head, th = s.th;
        const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 0.55);
        g.addColorStop(0, rgba(th.core, 1));
        g.addColorStop(0.18, rgba(th.b, 0.9));
        g.addColorStop(1, rgba(th.b, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(h.x, h.y, 0.55, 0, 7); ctx.fill();
        if (Math.random() < 0.8) spawn({ ...th, particle: "spark" }, h.x + rnd(-0.08, 0.08), h.y + rnd(-0.08, 0.08), false);
      },
    },

    // Graan: gouden spiraalarm draait twee keer rond en zakt in op de tegel
    spiraal: {
      prep: (s) => ({ th0: rnd(0, Math.PI * 2), turns: s.th.turns || 2, dir: s.th.dir || 1 }),
      at(s, u, I, M) {
        const { th0, turns, dir } = s.prep;
        const theta = th0 + dir * Math.PI * 2 * turns * easeOut(u);
        const c = smooth(0.6, 0.94, u);
        for (const t of tiles) {
          let arm, crest;
          if (t.ring === 0) { arm = 0.35 + 0.35 * Math.sin(u * Math.PI * 8); crest = 0; }
          else {
            const d = angDiff(t.angle, theta - dir * 0.95 * t.ring);
            const d2 = angDiff(t.angle, theta + Math.PI - dir * 0.95 * t.ring);
            arm = Math.max(Math.exp(-((d / 0.55) ** 2)), 0.55 * Math.exp(-((d2 / 0.5) ** 2)));
            crest = Math.exp(-((d / 0.22) ** 2));
          }
          const conv = Math.exp(-((nearest(t, s.targets) / 0.8) ** 2));
          I[t.i] = arm * (1 - c) + conv * c;
          M[t.i] = crest * (1 - c) + conv * c * 0.6;
        }
      },
      extra(s, u) {
        const { th0, turns, dir } = s.prep;
        const theta = th0 + dir * Math.PI * 2 * turns * easeOut(u);
        const a = (1 - smooth(0.6, 0.94, u)) * 0.8;
        if (a < 0.02) return;
        ctx.save();
        ctx.globalAlpha = a;
        for (let k = 0; k < 2; k++) {
          const ang = theta + k * Math.PI;
          const g = ctx.createLinearGradient(0, 0, Math.cos(ang) * 4.6, Math.sin(ang) * 4.6);
          g.addColorStop(0, rgba(s.th.core, 0.5));
          g.addColorStop(1, rgba(s.th.a, 0));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.arc(0, 0, 4.6, ang - 0.16, ang + 0.16);
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      },
    },

    // Erts: ontladingen over losse tegels, steeds dichterbij, tot een laatste inslag
    bliksem: {
      prep(s) {
        const tgt = s.targets[0];
        const bolts = [];
        const N = s.th.bolts || 6;
        for (let k = 0; k < N; k++) {
          const t = 0.05 + 0.66 * Math.pow(k / (N - 1), 0.9);
          let cur = pick(tiles.filter((x) => !s.targets.includes(x)));
          const path = [cur];
          const len = 2 + Math.floor(Math.random() * 3);
          for (let j = 0; j < len; j++) {
            const opts = cur.nb.filter((n) => !path.includes(n) && !s.targets.includes(n));
            if (!opts.length) break;
            opts.sort((a, b) => dist(a, tgt) - dist(b, tgt));
            cur = Math.random() < k / N ? opts[0] : pick(opts);
            path.push(cur);
          }
          bolts.push({ t, path });
        }
        s.targets.forEach((tg, j) => {
          const far = tiles.filter((x) => dist(x, tg) > 3.3);
          bolts.push({ t: 0.8 + j * 0.06, path: pathTo(pick(far.length ? far : tiles), tg), final: true });
        });
        return { bolts };
      },
      at(s, u, I, M) {
        const r = (u * 11) % 5.5;
        for (const t of tiles) I[t.i] = 0.15 * Math.exp(-(((Math.hypot(t.x, t.y) - r) / 0.8) ** 2));
        for (const b of s.prep.bolts) {
          if (u < b.t) continue;
          const age = u - b.t;
          b.path.forEach((t, j) => {
            const end = b.final && j === b.path.length - 1;
            const flick = age < 0.06 ? (Math.random() < 0.7 ? 1 : 0.35) : 1;
            const v = end ? 1 : Math.exp(-age / 0.07) * flick;
            I[t.i] = Math.max(I[t.i], v);
            M[t.i] = Math.max(M[t.i], end ? Math.exp(-age / 0.12) : Math.exp(-age / 0.03));
          });
        }
      },
      extra(s, u) {
        for (const b of s.prep.bolts) {
          const age = u - b.t, life = b.final ? 0.16 : 0.09;
          if (age < 0 || age > life || b.path.length < 2) continue;
          const pts = [];
          for (let j = 0; j < b.path.length - 1; j++) {
            const a = b.path[j], c = b.path[j + 1];
            const nx = -(c.y - a.y) / S3, ny = (c.x - a.x) / S3;
            for (let k = 0; k < 5; k++) {
              const f = k / 5, off = k === 0 ? 0 : rnd(-0.22, 0.22);
              pts.push([lerp(a.x, c.x, f) + nx * off, lerp(a.y, c.y, f) + ny * off]);
            }
          }
          const lastT = b.path[b.path.length - 1];
          pts.push([lastT.x, lastT.y]);
          const fade = 1 - age / life;
          for (const [lw, al, col] of [[0.22, 0.22, s.th.a], [0.09, 0.6, s.th.b], [0.03, 1, s.th.core]]) {
            ctx.globalAlpha = al * fade;
            ctx.lineWidth = lw * (b.final ? 1.5 : 1);
            ctx.strokeStyle = rgba(col, 1);
            ctx.beginPath();
            pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          if (age < 0.02) for (let k = 0; k < 6; k++) spawn(s.th, lastT.x, lastT.y, true);
        }
      },
    },

    // ----- alleen bij een 7 -----
    // Zeven pulsen rollen vanaf de rovertegel over het bord, elke volgende zwaarder
    kringen: {
      prep: () => ({ fired: 0 }),
      at(s, u, I, M) {
        const tg = s.targets[0], c = smooth(0.86, 1, u);
        for (const t of tiles) {
          const d = dist(t, tg);
          let v = 0, m = 0;
          for (let k = 0; k < 7; k++) {
            const a = u - (0.03 + k * 0.115);
            if (a < 0) continue;
            const R = a * 10;
            v = Math.max(v, Math.exp(-(((d - R) / 0.7) ** 2)) * Math.exp(-a * 2.5) * (0.5 + (0.5 * k) / 6));
            m = Math.max(m, Math.exp(-(((d - R) / 0.3) ** 2)) * Math.exp(-a * 5) * (k === 6 ? 1 : 0.6));
          }
          const conv = Math.exp(-((d / 0.8) ** 2));
          I[t.i] = Math.max(v, 0.1) * (1 - c) + conv * c;
          M[t.i] = m * (1 - c) + conv * c * 0.6;
        }
      },
      extra(s, u) {
        const tg = s.targets[0];
        while (s.prep.fired < 7 && u >= 0.03 + s.prep.fired * 0.115) {
          for (let n = 0; n < 10; n++) spawn(s.th, tg.x + rnd(-0.3, 0.3), tg.y + rnd(-0.3, 0.3), true);
          s.prep.fired++;
        }
      },
    },

    // Een gloeiende ring trekt zich vanaf de kust dicht op de rover; erachter blijft het smeulen
    strop: {
      prep: (s) => ({ R0: Math.max(...tiles.map((t) => nearest(t, s.targets))) + 1 }), // ook voor grote kaarten
      at(s, u, I, M) {
        const R = lerp(s.prep.R0, 0, easeIn(clamp(u / 0.9)));
        for (const t of tiles) {
          const d = nearest(t, s.targets);
          const band = Math.exp(-(((d - R) / 0.65) ** 2));
          I[t.i] = Math.max(band, d > R ? 0.2 + 0.08 * Math.sin(u * 30 + t.i) : 0);
          M[t.i] = Math.exp(-(((d - R) / 0.25) ** 2));
        }
      },
    },

    // Het bord klopt als een hart: dubbele slagen vanaf de rover, steeds sneller
    hartslag: {
      prep: () => ({ beats: [0.05, 0.13, 0.33, 0.4, 0.56, 0.62, 0.74, 0.79], fired: 0 }),
      at(s, u, I, M) {
        const tg = s.targets[0], c = smooth(0.86, 1, u);
        for (const t of tiles) {
          const d = dist(t, tg);
          let v = 0;
          s.prep.beats.forEach((b, k) => {
            const x = (u - b - d * 0.022) / 0.028;
            v = Math.max(v, Math.exp(-x * x) * (k % 2 ? 0.7 : 1));
          });
          const conv = Math.exp(-((d / 0.8) ** 2));
          I[t.i] = Math.max(0.1, v * (0.4 + 0.6 * Math.exp(-d / 2.6))) * (1 - c) + conv * c;
          M[t.i] = v * Math.exp(-d / 1.3) * (1 - c) + conv * c * 0.6;
        }
      },
      extra(s, u) {
        const tg = s.targets[0], b = s.prep.beats;
        while (s.prep.fired < b.length && u >= b[s.prep.fired]) {
          for (let n = 0; n < 8; n++) spawn(s.th, tg.x, tg.y, true);
          s.prep.fired++;
        }
      },
    },

    // Zeven tegels worden één voor één geraakt, steeds dichter bij de rover; dan schieten ze naar hem toe
    slagen: {
      prep(s) {
        const tg = s.targets[0];
        const pool = shuffle(tiles.filter((t) => t !== tg)).slice(0, 7).sort((a, b) => dist(b, tg) - dist(a, tg));
        return { hits: pool.map((t, k) => ({ t, at: 0.04 + k * 0.105 })), fired: 0 };
      },
      at(s, u, I, M) {
        const pull = smooth(0.8, 0.95, u), c = smooth(0.86, 1, u);
        for (const t of tiles) I[t.i] = 0.06;
        for (const h of s.prep.hits) {
          const a = u - h.at;
          if (a < 0) continue;
          I[h.t.i] = Math.max(0.38 * (1 - pull), Math.exp(-a / 0.07));
          M[h.t.i] = Math.exp(-a / 0.035);
        }
        const tg = s.targets[0];
        I[tg.i] = Math.max(I[tg.i], c);
        M[tg.i] = Math.max(M[tg.i], c * 0.6);
      },
      extra(s, u) {
        const { hits } = s.prep;
        while (s.prep.fired < hits.length && u >= hits[s.prep.fired].at) {
          const t = hits[s.prep.fired].t;
          for (let n = 0; n < 14; n++) spawn(s.th, t.x + rnd(-0.4, 0.4), t.y + rnd(-0.4, 0.4), true, t.x, t.y);
          s.prep.fired++;
        }
        const p = smooth(0.8, 0.95, u), fade = 1 - smooth(0.93, 1, u);
        if (p <= 0 || fade <= 0) return;
        const tg = s.targets[0];
        for (const h of hits) {
          const x = lerp(h.t.x, tg.x, p), y = lerp(h.t.y, tg.y, p);
          const g = ctx.createLinearGradient(h.t.x, h.t.y, x, y);
          g.addColorStop(0, rgba(s.th.a, 0));
          g.addColorStop(1, rgba(s.th.b, 0.9 * fade));
          ctx.strokeStyle = g;
          ctx.lineWidth = 0.09;
          ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(h.t.x, h.t.y); ctx.lineTo(x, y); ctx.stroke();
          const hg = ctx.createRadialGradient(x, y, 0, x, y, 0.35);
          hg.addColorStop(0, rgba(s.th.core, fade));
          hg.addColorStop(1, rgba(s.th.b, 0));
          ctx.fillStyle = hg;
          ctx.beginPath(); ctx.arc(x, y, 0.35, 0, 7); ctx.fill();
        }
      },
    },

    // Vanaf één kusttegel kruipt ziekelijk licht tegel na tegel over het eiland en wijkt terug naar de rover
    gif: {
      prep(s) {
        const tg = s.targets[0];
        const far = tiles.filter((t) => t.ring === 2 && dist(t, tg) > 3);
        const start = pick(far.length ? far : tiles.filter((t) => t !== tg));
        const depth = new Map([[start, 0]]), queue = [start];
        while (queue.length) {
          const c = queue.shift();
          for (const n of shuffle([...c.nb])) if (!depth.has(n)) { depth.set(n, depth.get(c) + 1); queue.push(n); }
        }
        const maxD = Math.max(1, ...depth.values());
        const maxDist = Math.max(1, ...tiles.map((t) => dist(t, tg)));
        // tegels die niet bereikbaar zijn (los eilandje) worden als laatste besmet
        return { inf: new Map(tiles.map((t) => [t, 0.04 + ((depth.get(t) ?? maxD) / maxD) * 0.52 + rnd(0, 0.05)])), maxDist };
      },
      at(s, u, I, M) {
        const tg = s.targets[0], c = smooth(0.86, 1, u);
        for (const t of tiles) {
          const a = u - s.prep.inf.get(t);
          if (a < 0) continue;
          let v = 0.5 + 0.3 * Math.sin(u * 38 + t.i * 1.7);
          if (t !== tg) {
            const tr = 0.64 + 0.22 * (1 - dist(t, tg) / s.prep.maxDist);
            if (u > tr) v *= Math.exp(-(u - tr) / 0.04);
          }
          I[t.i] = v;
          M[t.i] = Math.exp(-((a / 0.04) ** 2));
        }
        I[tg.i] = Math.max(I[tg.i] * (1 - c), c);
        M[tg.i] = Math.max(M[tg.i], c * 0.6);
      },
    },

    // Een rode lichtbundel zwaait rond, vertraagt en blijft op de rover staan
    zoeklicht: {
      prep(s) {
        const ta = s.targets[0].angle, th0 = rnd(0, Math.PI * 2);
        const end = ta + 2 * Math.PI * Math.ceil((th0 - ta) / (2 * Math.PI)) + 4 * Math.PI;
        return { th0, end };
      },
      theta: (s, u) => lerp(s.prep.th0, s.prep.end, easeOut(clamp(u / 0.82))),
      at(s, u, I, M) {
        const theta = DANCES.zoeklicht.theta(s, u), c = smooth(0.82, 0.97, u);
        for (const t of tiles) {
          const centre = Math.hypot(t.x, t.y) < 0.5;
          const d = centre ? 0 : angDiff(t.angle, theta);
          const arm = centre ? 0.25 : Math.exp(-((d / 0.33) ** 2));
          const conv = Math.exp(-((nearest(t, s.targets) / 0.8) ** 2));
          I[t.i] = Math.max(0.06, arm) * (1 - c) + conv * c;
          M[t.i] = (centre ? 0 : Math.exp(-((d / 0.12) ** 2))) * (1 - c) + conv * c * 0.6;
        }
      },
      extra(s, u) {
        const ang = DANCES.zoeklicht.theta(s, u), a = 0.75 * (1 - smooth(0.88, 1, u));
        if (a < 0.02) return;
        ctx.save();
        ctx.globalAlpha = a;
        const g = ctx.createLinearGradient(0, 0, Math.cos(ang) * 4.8, Math.sin(ang) * 4.8);
        g.addColorStop(0, rgba(s.th.core, 0.55));
        g.addColorStop(1, rgba(s.th.a, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 4.8, ang - 0.22, ang + 0.22); ctx.closePath(); ctx.fill();
        ctx.restore();
      },
    },
  };

  // ---------- 22 extra dansen ----------
  // Gekozen uit https://claude.ai/artifact/Axbhi6Qhixu13iUHchLwfR (nummers 1 2 4 6 10 11 12 13 15 19 20 23 25 28 29 31 34
  // 35 36 41 45 48). Werken op elk bord (ook editorkaarten met losse eilandjes): maten komen uit B en coast.
  const near = (t, s) => nearest(t, s.targets);
  const fl = (a, k) => (a < 0 ? 0 : Math.exp(-a / k));
  const up = (A, i, v) => { if (v > A[i]) A[i] = v; };
  const tg = (s) => s.targets[0];
  const others = (s) => { const o = tiles.filter((t) => !s.targets.includes(t)); return o.length ? o : tiles.slice(); };
  // kusttegels ver van de tegel (anders de verste tegels)
  const far = (s, m = 3.2) => {
    const f = coast.filter((t) => !s.targets.includes(t) && near(t, s) > m);
    if (f.length) return f;
    const o = others(s), mx = Math.max(...o.map((t) => near(t, s)));
    return o.filter((t) => near(t, s) >= mx - 0.5);
  };
  const once = (s, key) => { s.fired = s.fired || new Set(); if (s.fired.has(key)) return false; s.fired.add(key); return true; };
  // laatste stuk van de dans: alles trekt samen op de tegel(s)
  function blend(s, u, I, M, a = 0.8, b = 0.97) {
    const c = smooth(a, b, u);
    if (c <= 0) return;
    for (const t of tiles) {
      const v = Math.exp(-((near(t, s) / 0.8) ** 2));
      I[t.i] = I[t.i] * (1 - c) + v * c;
      M[t.i] = M[t.i] * (1 - c) + v * c * 0.6;
    }
  }
  const pathPt = (path, p) => {
    if (path.length === 1) return [path[0].x, path[0].y];
    const j = Math.max(0, Math.min(path.length - 2, Math.floor(p))), f = clamp(p - j);
    return [lerp(path[j].x, path[j + 1].x, f), lerp(path[j].y, path[j + 1].y, f)];
  };
  // afstand in stappen vanaf een tegel; niet bereikbaar (los eilandje) = verst + 1
  function hops(start) {
    const D = new Map([[start, 0]]), q = [start];
    while (q.length) { const c = q.shift(); for (const n of shuffle([...c.nb])) if (!D.has(n)) { D.set(n, D.get(c) + 1); q.push(n); } }
    const mx = Math.max(0, ...D.values());
    for (const t of tiles) if (!D.has(t)) D.set(t, mx + 1);
    return D;
  }
  function orb(x, y, r, th, a) {
    if (a <= 0.01) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(th.core, a));
    g.addColorStop(0.25, rgba(th.b, 0.8 * a));
    g.addColorStop(1, rgba(th.b, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  function glowStroke(build, th, a, w = 1) {
    if (a <= 0.01) return;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const [lw, al, col] of [[0.2, 0.22, th.a], [0.09, 0.6, th.b], [0.035, 1, th.core]]) {
      ctx.globalAlpha = al * a; ctx.lineWidth = lw * w; ctx.strokeStyle = rgba(col, 1);
      ctx.beginPath(); build(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const glowLine = (pts, th, a, w) => glowStroke(() => pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))), th, a, w);
  const burstAt = (th, x, y, n) => { for (let k = 0; k < n; k++) spawn(th, x + rnd(-0.15, 0.15), y + rnd(-0.15, 0.15), true, x, y); };

  const EXTRA = {
    // 1. Een band licht zakt als zand door het eiland; onderin hoopt de gloed zich op
    zandloper: {
      name: "Zandloper",
      at(s, u, I, M) {
        const e = clamp(u / 0.72), L = lerp(B.y0 - 1.7, B.y1 + 1.7, easeInOut(e)), F = lerp(B.y1 + 2, B.y1 - 2.2, e);
        for (const t of tiles) {
          const d = t.y - L;
          I[t.i] = Math.max(Math.exp(-((d / 0.9) ** 2)), t.y > F ? 0.35 : 0);
          M[t.i] = Math.exp(-((d / 0.35) ** 2)) * 0.7;
        }
        blend(s, u, I, M, 0.72, 0.95);
      },
    },

    // 2. Drie ademteugen, elke kleiner en dichter op de tegel
    ademhaling: {
      name: "Ademhaling",
      prep: (s) => { const Rm = Math.max(...tiles.map((t) => near(t, s))); return { R: [Math.max(2.6, 0.9 * Rm), Math.max(1.9, 0.55 * Rm), 1.2] }; },
      at(s, u, I, M) {
        const x = clamp(u / 0.84) * 3, k = Math.min(2, Math.floor(x)), b = Math.sin(Math.PI * Math.min(1, x - k)), R = s.prep.R[k];
        for (const t of tiles) {
          const d = near(t, s);
          I[t.i] = b * (d < R ? 0.7 : 0.7 * Math.exp(-(((d - R) / 0.6) ** 2)));
          M[t.i] = b * 0.6 * Math.exp(-(((d - R) / 0.3) ** 2));
        }
        blend(s, u, I, M, 0.84, 0.98);
      },
    },

    // 4. Brede, zachte lichtbaan schuift schuin over het eiland
    maanlicht: {
      name: "Maanlicht",
      prep() {
        const a = rnd(0, Math.PI * 2), ca = Math.cos(a), sa = Math.sin(a), pr = tiles.map((t) => t.x * ca + t.y * sa);
        return { ca, sa, p0: Math.min(...pr) - 2.2, p1: Math.max(...pr) + 2.2 };
      },
      at(s, u, I, M) {
        const { ca, sa, p0, p1 } = s.prep, pos = lerp(p0, p1, clamp(u / 0.82));
        for (const t of tiles) {
          const d = t.x * ca + t.y * sa - pos;
          I[t.i] = 0.65 * Math.exp(-((d / 1.7) ** 2));
          M[t.i] = 0.5 * Math.exp(-((d / 0.45) ** 2));
        }
        blend(s, u, I, M, 0.78);
      },
    },

    // 6. Druppels licht met kringen; de laatste druppel valt op de tegel
    druppels: {
      name: "Kringen in het water",
      prep(s) {
        const o = shuffle(others(s));
        const drops = [0.04, 0.17, 0.3, 0.43, 0.55].map((at, k) => ({ t: o[k % o.length], at }));
        s.targets.forEach((t) => drops.push({ t, at: 0.68, last: true }));
        return { drops };
      },
      at(s, u, I, M) {
        for (const t of tiles) {
          let v = 0, m = 0;
          for (const d of s.prep.drops) {
            const a = u - d.at;
            if (a < 0) continue;
            const R = a * 7, dd = dist(t, d.t);
            v = Math.max(v, Math.exp(-(((dd - R) / 0.5) ** 2)) * Math.exp(-a * 2.6));
            m = Math.max(m, Math.exp(-(((dd - R) / 0.22) ** 2)) * Math.exp(-a * 4));
          }
          I[t.i] = v; M[t.i] = m;
        }
        blend(s, u, I, M, 0.8, 0.97);
      },
      extra(s, u) { s.prep.drops.forEach((d, k) => { if (u >= d.at && once(s, k)) burstAt(s.th, d.t.x, d.t.y, d.last ? 20 : 8); }); },
    },

    // 10. Zesvoudig draaiend patroon dat dichtklapt op de tegel
    caleidoscoop: {
      name: "Caleidoscoop",
      at(s, u, I, M) {
        const f = 1 - smooth(0.7, 0.85, u);
        for (const t of tiles) {
          const rc = Math.hypot(t.x, t.y), v = 0.5 + 0.5 * Math.sin(rc * 2.2 - u * 14) * Math.cos(6 * t.angle + u * 6 + rc);
          I[t.i] = v * v * 0.9 * f;
          M[t.i] = v ** 6 * 0.6 * f;
        }
        blend(s, u, I, M, 0.72, 0.95);
      },
    },

    // 11. Licht springt razendsnel van tegel naar tegel, steeds trager
    schudden: {
      name: "Kaartenschudden",
      prep(s) {
        const o = others(s), hopsL = [];
        let t = 0.02, prev = null;
        while (t < 0.84) {
          const opts = o.filter((x) => x !== prev), c = pick(opts.length ? opts : o);
          hopsL.push({ tile: c, t }); prev = c;
          t += 0.022 + 0.14 * (t / 0.84) ** 2;
        }
        s.targets.forEach((tt, j) => hopsL.push({ tile: tt, t: Math.max(t, 0.86) + j * 0.03, final: true }));
        return { hops: hopsL };
      },
      at(s, u, I, M) {
        for (const h of s.prep.hops) {
          const a = u - h.t;
          if (a < 0) continue;
          up(I, h.tile.i, h.final ? 1 : Math.exp(-a / 0.045));
          up(M, h.tile.i, Math.exp(-a / 0.02));
        }
        blend(s, u, I, M, 0.92, 1);
      },
    },

    // 12. Balletje rolt rondjes langs de kust, vertraagt en valt in de tegel
    roulette: {
      name: "Roulette",
      prep(s) {
        const ring = coast.slice().sort((a, b) => a.angle - b.angle), k0 = Math.floor(Math.random() * ring.length);
        const n = 2 * ring.length + Math.floor(Math.random() * ring.length), list = [];
        for (let k = 0; k < n; k++) list.push(ring[(k0 + k) % ring.length]);
        return { list: list.concat(pathTo(list[list.length - 1], tg(s)).slice(1)) };
      },
      p: (s, u) => (1 - Math.pow(1 - clamp(u / 0.88), 2.2)) * (s.prep.list.length - 1),
      at(s, u, I, M) {
        const L = s.prep.list, idx = Math.floor(this.p(s, u));
        for (let j = 0; j < 6; j++) { const t = L[idx - j]; if (!t) break; up(I, t.i, j === 0 ? 1 : 0.6 * Math.exp(-j * 0.9)); }
        up(M, L[idx].i, 1);
        blend(s, u, I, M, 0.9);
      },
      extra(s, u) { const q = pathPt(s.prep.list, this.p(s, u)); orb(q[0], q[1], 0.45, s.th, 1 - smooth(0.9, 1, u)); },
    },

    // 13. Elke kolom draait als een rol; de kolom met de tegel stopt als laatste
    fruitautomaat: {
      name: "Fruitautomaat",
      prep(s) {
        const qs = [...new Set(tiles.map((t) => t.col))].sort((a, b) => a - b), tq = tg(s).col;
        const oth = shuffle(qs.filter((q) => q !== tq));
        return {
          info: qs.map((q) => {
            const col = tiles.filter((t) => t.col === q).sort((a, b) => a.y - b.y), win = q === tq;
            return { col, win, off: Math.random() * 10,
              stop: win ? 0.78 : 0.3 + (0.4 * oth.indexOf(q)) / Math.max(1, oth.length - 1),
              fin: win ? col.indexOf(tg(s)) : Math.floor(Math.random() * col.length) };
          }),
        };
      },
      at(s, u, I, M) {
        for (const k of s.prep.info) {
          const n = k.col.length, run = u < k.stop, t = k.col[run ? Math.floor(u * 22 + k.off) % n : k.fin];
          up(I, t.i, run ? 0.9 : k.win ? 1 : 0.75 * (u < 0.82 ? 1 : Math.exp(-(u - 0.82) / 0.05)));
          up(M, t.i, run ? 0.4 : Math.exp(-(u - k.stop) / 0.03));
        }
        blend(s, u, I, M, 0.88);
      },
      extra(s, u) { s.prep.info.forEach((k, j) => { if (u >= k.stop && once(s, j)) { const t = k.col[k.fin]; burstAt(s.th, t.x, t.y, k.win ? 18 : 6); } }); },
    },

    // 15. Drie pings vanuit het midden; de tegel kaatst ze steeds feller terug
    echolood: {
      name: "Echolood",
      at(s, u, I, M) {
        const ps = [0.04, 0.3, 0.56];
        for (const t of tiles) {
          const rc = Math.hypot(t.x, t.y);
          let v = 0;
          for (const p of ps) { const a = u - p; if (a > 0) v = Math.max(v, 0.6 * Math.exp(-(((rc - a * 9) / 0.45) ** 2)) * Math.exp(-a * 2)); }
          I[t.i] = v;
        }
        for (const g of s.targets) ps.forEach((p, k) => {
          const a = u - p - Math.hypot(g.x, g.y) / 9;
          up(I, g.i, ((k + 1) / 3) * fl(a, 0.15));
          up(M, g.i, ((k + 1) / 3) * fl(a, 0.05));
        });
        blend(s, u, I, M, 0.82);
      },
    },

    // 19. Tegels gaan willekeurig aan tot alles brandt, en weer uit behalve de tegel
    mozaiek: {
      name: "Mozaïek",
      prep: (s) => ({
        on: new Map(tiles.map((t) => [t, rnd(0.02, 0.45)])),
        off: new Map(tiles.map((t) => [t, s.targets.includes(t) ? 9 : rnd(0.5, 0.86)])),
      }),
      at(s, u, I, M) {
        for (const t of tiles) {
          const on = s.prep.on.get(t), off = s.prep.off.get(t);
          if (u < on) continue;
          I[t.i] = u < off ? 0.6 : 0.6 * Math.exp(-(u - off) / 0.04);
          M[t.i] = Math.max(fl(u - on, 0.03), 0.6 * fl(u - off, 0.03));
        }
        blend(s, u, I, M, 0.88);
      },
    },

    // 20. Flakkerende kaarsjes worden een voor een uitgeblazen; de tegel brandt als laatste
    kaarsjes: {
      name: "Kaarsjes uitblazen",
      prep: (s) => ({ off: new Map(tiles.map((t) => [t, s.targets.includes(t) ? 9 : rnd(0.18, 0.86)])) }),
      at(s, u, I, M) {
        const on = smooth(0, 0.1, u);
        for (const t of tiles) {
          const off = s.prep.off.get(t), fk = 0.75 + 0.15 * Math.sin(u * 40 + t.i * 2.3) + 0.1 * Math.sin(u * 67 + t.i);
          I[t.i] = on * fk * (u < off ? 1 : Math.exp(-(u - off) / 0.05));
          M[t.i] = u >= off ? 0.8 * Math.exp(-(u - off) / 0.03) : 0;
        }
        blend(s, u, I, M, 0.9);
      },
      extra(s, u) {
        for (const t of tiles) if (u >= s.prep.off.get(t) && once(s, t.i) && parts.length < 500)
          for (let k = 0; k < 6; k++) parts.push({ x: t.x, y: t.y, vx: rnd(-0.15, 0.15), vy: rnd(-0.6, -0.3), life: 1, max: 1, size: rnd(0.05, 0.09), rot: 0, vr: 0, col: [200, 200, 210], core: [255, 255, 255], shape: "puff" });
      },
    },

    // 23. Lichtbol maakt grote sprongen over het bord en landt op de tegel
    paardensprong: {
      name: "Paardensprong",
      prep(s) {
        let cur = pick(far(s));
        const hopsL = [cur];
        for (let k = 0; k < 5; k++) {
          const o = tiles.filter((x) => !hopsL.includes(x) && !s.targets.includes(x) && dist(x, cur) > 2.4 && dist(x, cur) < 3.3);
          if (!o.length) break;
          cur = pick(o); hopsL.push(cur);
        }
        hopsL.push(tg(s));
        return { hops: hopsL, times: hopsL.map((_, k) => 0.04 + (0.82 * k) / (hopsL.length - 1)) };
      },
      at(s, u, I, M) {
        const { hops: hp, times } = s.prep;
        hp.forEach((h, k) => {
          const a = u - times[k];
          if (a < 0) return;
          up(I, h.i, k === hp.length - 1 ? 1 : Math.exp(-a / 0.12));
          up(M, h.i, fl(a, 0.04));
        });
        blend(s, u, I, M, 0.9);
      },
      extra(s, u) {
        const { hops: hp, times } = s.prep;
        hp.forEach((h, j) => { if (u >= times[j] && once(s, j)) burstAt(s.th, h.x, h.y, j === hp.length - 1 ? 20 : 8); });
        let k = 0;
        while (k < hp.length - 1 && times[k + 1] <= u) k++;
        if (k < hp.length - 1 && u >= times[0]) {
          const f = easeInOut((u - times[k]) / (times[k + 1] - times[k])), a = hp[k], b = hp[k + 1];
          orb(lerp(a.x, b.x, f), lerp(a.y, b.y, f) - Math.sin(f * Math.PI) * 1.3, 0.5, s.th, 1);
        }
      },
    },

    // 25. Vijf vuurvliegjes dwalen rond en vliegen dan samen naar de tegel
    vuurvliegjes: {
      name: "Vuurvliegjes",
      prep(s) {
        const k = B.R / 3.5;
        return { k, flies: Array.from({ length: 5 }, () => ({ cx: rnd(-2, 2) * k, cy: rnd(-2, 2) * k, a1: rnd(4, 8), a2: rnd(4, 8), p1: rnd(0, 7), p2: rnd(0, 7), g: pick(s.targets) })) };
      },
      pos(s, f, u) {
        const m = smooth(0.55, 0.88, u), k = s.prep.k;
        return [lerp(f.cx + 2.4 * k * Math.sin(u * f.a1 + f.p1), f.g.x, m), lerp(f.cy + 2.0 * k * Math.sin(u * f.a2 + f.p2), f.g.y, m)];
      },
      at(s, u, I, M) {
        const ps = s.prep.flies.map((f) => this.pos(s, f, u));
        for (const t of tiles) {
          let v = 0;
          for (const p of ps) v = Math.max(v, Math.exp(-((Math.hypot(t.x - p[0], t.y - p[1]) / 0.75) ** 2)));
          I[t.i] = v * 0.85; M[t.i] = v ** 4 * 0.5;
        }
        blend(s, u, I, M, 0.88);
      },
      extra(s, u) {
        s.prep.flies.forEach((f, k) => { const p = this.pos(s, f, u); orb(p[0], p[1], 0.35, s.th, (0.7 + 0.3 * Math.sin(u * 40 + k * 2)) * (1 - smooth(0.9, 1, u))); });
      },
    },

    // 28. Wervelwind met drie armen trekt over het eiland en gaat op de tegel liggen
    wervelwind: {
      name: "Wervelwind",
      prep(s) { const a = pick(far(s)), m = pick(others(s)); return { a: [a.x * 1.2, a.y * 1.2], m: [m.x, m.y] }; },
      ctr(s, u) {
        const f = easeInOut(clamp(u / 0.85)), A = s.prep.a, Bm = s.prep.m, T = [tg(s).x, tg(s).y];
        return [(1 - f) * (1 - f) * A[0] + 2 * (1 - f) * f * Bm[0] + f * f * T[0], (1 - f) * (1 - f) * A[1] + 2 * (1 - f) * f * Bm[1] + f * f * T[1]];
      },
      at(s, u, I, M) {
        const c0 = this.ctr(s, u), rot = u * 18;
        for (const t of tiles) {
          const dx = t.x - c0[0], dy = t.y - c0[1], r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
          let arm = 0;
          for (let k = 0; k < 3; k++) arm = Math.max(arm, Math.exp(-((angDiff(a, rot + r * 1.5 + (k * 2 * Math.PI) / 3) / 0.45) ** 2)));
          I[t.i] = arm * Math.exp(-r / 2.3) * 0.95 + 0.6 * Math.exp(-((r / 0.6) ** 2));
          M[t.i] = arm ** 4 * Math.exp(-r / 1.2) * 0.7;
        }
        blend(s, u, I, M, 0.86);
      },
      extra(s, u) { const c0 = this.ctr(s, u); if (Math.random() < 0.5 && u < 0.85) spawn(s.th, c0[0] + rnd(-0.8, 0.8), c0[1] + rnd(-0.8, 0.8), false); },
    },

    // 29. Tegels vallen als dominostenen om, van ver weg naar de tegel toe
    domino: {
      name: "Dominostenen",
      prep(s) {
        const o = others(s).map((t) => ({ t, k: near(t, s) + rnd(-0.4, 0.4) })).sort((a, b) => b.k - a.k);
        return { order: o.map((x, j) => ({ t: x.t, at: 0.03 + (0.75 * j) / Math.max(1, o.length - 1) })) };
      },
      at(s, u, I, M) {
        for (const o of s.prep.order) {
          const a = u - o.at;
          if (a < 0) continue;
          I[o.t.i] = Math.max(0.22, Math.exp(-a / 0.06));
          M[o.t.i] = fl(a, 0.025);
        }
        blend(s, u, I, M, 0.82);
      },
      extra(s, u) { s.prep.order.forEach((o, j) => { if (u >= o.at && once(s, j)) burstAt(s.th, o.t.x, o.t.y, 4); }); },
    },

    // 31. Lichtdruppels vallen steeds dichter; de laatste dikke druppel valt op de tegel
    regenbui: {
      name: "Regenbui",
      prep(s) {
        const o = others(s);
        const drops = Array.from({ length: Math.round(3.7 * tiles.length) }, () => ({ t: pick(o), at: 0.75 * Math.sqrt(Math.random()) }));
        s.targets.forEach((t) => drops.push({ t, at: 0.8, last: true }));
        return { drops };
      },
      at(s, u, I, M) {
        for (const d of s.prep.drops) {
          const a = u - d.at;
          if (a < 0) continue;
          up(I, d.t.i, d.last ? 1 : 0.85 * Math.exp(-a / 0.07));
          up(M, d.t.i, Math.exp(-a / 0.025));
        }
        blend(s, u, I, M, 0.86);
      },
      extra(s, u) {
        for (const d of s.prep.drops) {
          const a = u - d.at;
          if (a > -0.04 && a < 0) { const f = -a / 0.04; glowLine([[d.t.x + 0.3 * f, d.t.y - 1.3 * f], [d.t.x + 0.2 * f, d.t.y - 0.8 * f]], s.th, 0.6, 0.6); }
          if (a >= 0 && a < 0.08) glowStroke(() => hexPath(d.t.x, d.t.y, 0.3 + (0.6 * a) / 0.08), s.th, (1 - a / 0.08) * 0.6, 0.5);
        }
      },
    },

    // 34. Overal korte witte inslagen met scherfjes, tot één grote klap op de tegel
    hagel: {
      name: "Hagelbui",
      prep(s) {
        const o = others(s);
        return { ev: Array.from({ length: Math.round(1.15 * tiles.length) }, () => { const t = pick(o); return { at: rnd(0, 0.72), ts: [t, ...shuffle(t.nb.filter((n) => !s.targets.includes(n))).slice(0, 2)] }; }) };
      },
      at(s, u, I, M) {
        for (const e of s.prep.ev) {
          const a = u - e.at;
          if (a < 0) continue;
          for (const t of e.ts) { up(I, t.i, 0.7 * Math.exp(-a / 0.05)); up(M, t.i, Math.exp(-a / 0.03)); }
        }
        const a = u - 0.76;
        if (a >= 0) for (const g of s.targets) { up(I, g.i, 1); up(M, g.i, Math.max(0.5, Math.exp(-a / 0.08))); }
        blend(s, u, I, M, 0.86);
      },
      extra(s, u) {
        s.prep.ev.forEach((e, k) => { if (u >= e.at && once(s, k)) burstAt(s.th, e.ts[0].x, e.ts[0].y, 5); });
        if (u >= 0.76 && once(s, "big")) for (const g of s.targets) burstAt(s.th, g.x, g.y, 30);
      },
    },

    // 35. Vuur slaat vertakkend over het eiland en implodeert dan naar de tegel
    kettingreactie: {
      name: "Kettingreactie",
      prep(s) {
        const st = pick(far(s)), T = new Map([[st, 0]]), q = [st];
        while (q.length) {
          q.sort((a, b) => T.get(a) - T.get(b));
          const c = q.shift();
          for (const n of c.nb) { const v = T.get(c) + rnd(0.03, 0.075); if (!T.has(n) || v < T.get(n)) { T.set(n, v); q.push(n); } }
        }
        const mx = Math.max(0.01, ...T.values());
        for (const t of tiles) if (!T.has(t)) T.set(t, mx); // los eilandje: als laatste
        return { T: new Map([...T].map(([k, v]) => [k, 0.04 + (0.58 * v) / mx])) };
      },
      at(s, u, I, M) {
        const imp = 1 - smooth(0.66, 0.8, u);
        for (const t of tiles) {
          const a = u - s.prep.T.get(t);
          if (a < 0) continue;
          I[t.i] = Math.max(0.3, Math.exp(-a / 0.07)) * (s.targets.includes(t) ? 1 : imp);
          M[t.i] = fl(a, 0.03);
        }
        blend(s, u, I, M, 0.7, 0.9);
      },
      extra(s, u) { for (const t of tiles) if (u >= s.prep.T.get(t) && once(s, t.i)) burstAt(s.th, t.x, t.y, 5); },
    },

    // 36. Lava stroomt tegel voor tegel over het eiland en koelt af, behalve op de tegel
    lava: {
      name: "Lavastroom",
      prep(s) {
        const D = hops(pick(far(s))), step = Math.min(0.085, 0.55 / Math.max(1, ...D.values()));
        const md = Math.max(0.01, ...tiles.map((t) => near(t, s)));
        return {
          on: new Map(tiles.map((t) => [t, 0.04 + D.get(t) * step + rnd(0, 0.03)])),
          off: new Map(tiles.map((t) => [t, s.targets.includes(t) ? 9 : 0.6 + (1 - near(t, s) / md) * 0.22])),
        };
      },
      at(s, u, I, M) {
        for (const t of tiles) {
          const a = u - s.prep.on.get(t), off = s.prep.off.get(t);
          if (a < 0) continue;
          I[t.i] = (0.55 + 0.2 * Math.sin(u * 25 + t.i * 1.7)) * (u < off ? 1 : Math.exp(-(u - off) / 0.05));
          M[t.i] = fl(a, 0.05);
        }
        blend(s, u, I, M, 0.86);
      },
      extra(s, u) {
        for (const t of tiles) if (u >= s.prep.on.get(t) && u < s.prep.off.get(t) && Math.random() < 0.06) { const [x, y] = edgePoint(t); spawn(s.th, x, y, false); }
      },
    },

    // 41. Drie kleurgroepen knipperen als een dambord, steeds sneller; dan alleen de groep van de tegel
    dambord: {
      name: "Dambord",
      at(s, u, I, M) {
        const cls = (t) => (((t.col - t.row) % 3) + 3) % 3, tc = cls(tg(s));
        for (const t of tiles) {
          let v = 0.05;
          if (u < 0.6) v = Math.floor(Math.pow(u / 0.6, 1.4) * 16) % 3 === cls(t) ? 0.8 : 0.05;
          else if (cls(t) === tc) v = 0.5 + 0.4 * Math.sin(u * 60);
          I[t.i] = v; M[t.i] = v > 0.5 ? 0.4 : 0;
        }
        blend(s, u, I, M, 0.78);
      },
    },

    // 45. Het eiland wordt in groepjes van drie gelegd; het laatste stukje is dat met de tegel
    puzzel: {
      name: "Puzzel",
      prep(s) {
        const left = new Set(tiles), last = [tg(s), ...tg(s).nb.filter((n) => !s.targets.includes(n)).slice(0, 2)];
        last.forEach((t) => left.delete(t));
        const cl = [];
        while (left.size) {
          const a = pick([...left]);
          left.delete(a);
          const g = [a];
          for (const n of shuffle([...a.nb])) if (left.has(n) && g.length < 3) { left.delete(n); g.push(n); }
          cl.push(g);
        }
        shuffle(cl);
        cl.push(last);
        return { cl: cl.map((g, k) => ({ g, at: 0.04 + (0.72 * k) / Math.max(1, cl.length - 1) })) };
      },
      at(s, u, I, M) {
        for (const c of s.prep.cl) {
          const a = u - c.at;
          if (a < 0) continue;
          for (const t of c.g) { I[t.i] = Math.max(0.3, Math.exp(-a / 0.08)); M[t.i] = fl(a, 0.03); }
        }
        blend(s, u, I, M, 0.86);
      },
      extra(s, u) { s.prep.cl.forEach((c, k) => { if (u >= c.at && once(s, k)) for (const t of c.g) burstAt(s.th, t.x, t.y, 3); }); },
    },

    // 48. Drie golven van alle kanten naar het midden, dan sluit een kring zich om de tegel
    vloed: {
      name: "Vloed",
      at(s, u, I, M) {
        const R0 = B.R + 1.3;
        for (const t of tiles) {
          const rc = Math.hypot(t.x, t.y);
          let v = 0;
          for (let k = 0; k < 3; k++) {
            const R = R0 - (u - (0.04 + 0.2 * k)) * 9;
            if (R < -0.5 || R > R0 + 0.2) continue;
            v = Math.max(v, (0.5 + 0.25 * k) * Math.exp(-(((rc - R) / 0.6) ** 2)));
          }
          if (u > 0.62) v = Math.max(v, Math.exp(-(((near(t, s) - lerp(3.5, 0, clamp((u - 0.62) / 0.25))) / 0.6) ** 2)));
          I[t.i] = v; M[t.i] = v ** 3 * 0.6;
        }
        blend(s, u, I, M, 0.86);
      },
    },
  };
  Object.assign(DANCES, EXTRA);

  // Gewone worp: elke keer een willekeurige dans (de tegel bepaalt alleen de kleuren).
  // Een dans komt pas terug als er minstens RECENT_MAX andere zijn geweest.
  const NORMAL = ["golf", "spoor", "spiraal", "bliksem", ...Object.keys(EXTRA)];
  const RECENT_MAX = 8;
  const recentDances = [];
  const debug = { force: null, seven: null }; // bijv. Glow.debug.force = "lava", Glow.debug.seven = "Strop"
  function pickDance() {
    if (debug.force && DANCES[debug.force]) return debug.force;
    const free = NORMAL.filter((k) => !recentDances.includes(k));
    const k = pick(free.length ? free : NORMAL);
    recentDances.push(k);
    if (recentDances.length > RECENT_MAX) recentDances.shift();
    return k;
  }

  // ---------- deeltjes ----------
  function edgePoint(t) {
    const k = Math.floor(Math.random() * 6), f = Math.random();
    const a1 = (k * Math.PI) / 3, a2 = ((k + 1) * Math.PI) / 3;
    return [t.x + 0.94 * lerp(Math.cos(a1), Math.cos(a2), f), t.y + 0.94 * lerp(Math.sin(a1), Math.sin(a2), f)];
  }
  function spawn(th, x, y, burst, cx, cy) {
    if (parts.length > 500) return;
    let ang = rnd(0, Math.PI * 2);
    if (cx !== undefined) ang = Math.atan2(y - cy, x - cx) + rnd(-0.4, 0.4);
    const sp = burst ? rnd(0.7, 2.2) : rnd(0.05, 0.35);
    const life = burst ? rnd(0.7, 1.4) : rnd(0.6, 1.2);
    parts.push({
      x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life, max: life,
      size: rnd(0.035, 0.085), rot: rnd(0, 6.28), vr: rnd(-6, 6),
      col: Math.random() < 0.5 ? th.a : th.b, core: th.core, shape: th.particle,
    });
  }
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      const drag = Math.pow(0.25, dt);
      p.vx *= drag; p.vy *= drag;
      if (p.shape === "puff") p.vy -= 0.35 * dt;
      else if (p.shape === "leaf") { p.vy += 0.9 * dt; p.vx += Math.sin(p.life * 7) * 1.2 * dt; }
      else if (p.shape === "mote") p.vy -= 0.6 * dt;
      else if (p.shape === "ember") { p.vy -= 0.5 * dt; p.vx += rnd(-0.3, 0.3) * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
  }
  function drawParts() {
    for (const p of parts) {
      const a = clamp(p.life / p.max) * (p.shape === "ember" ? rnd(0.6, 1) : 1);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = rgba(p.col, 1);
      ctx.beginPath();
      if (p.shape === "puff") { ctx.fillStyle = rgba(mix(p.col, [255, 255, 255], 0.6), 0.75); ctx.arc(0, 0, p.size * 1.3, 0, 7); }
      else if (p.shape === "leaf") ctx.ellipse(0, 0, p.size * 1.3, p.size * 0.5, 0, 0, 7);
      else if (p.shape === "mote") { const s = p.size * 0.7; ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.6, 0); }
      else if (p.shape === "shard") { const s = p.size * 1.2; ctx.moveTo(0, -s); ctx.lineTo(s * 0.35, s * 0.6); ctx.lineTo(-s * 0.35, s * 0.6); }
      else if (p.shape === "spark") { ctx.fillStyle = rgba(p.core, 1); ctx.arc(0, 0, p.size * 0.45, 0, 7); }
      else ctx.arc(0, 0, p.size * 0.6, 0, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- tekenen ----------
  function hexPath(x, y, r) {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  }

  function glowHex(t, I, M, th, now, boost) {
    const ang = now * 0.0012 + t.x * 0.7 + t.y * 0.3;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const A = mix(th.a, th.core, M * 0.75), B = mix(th.b, th.core, M * 0.75);
    const rg = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, 1);
    rg.addColorStop(0, rgba(th.a, 0.06 * I));
    rg.addColorStop(0.7, rgba(th.a, 0.16 * I));
    rg.addColorStop(1, rgba(th.b, 0.3 * I));
    hexPath(t.x, t.y, 0.95);
    ctx.fillStyle = rg;
    ctx.fill();
    const g = ctx.createLinearGradient(t.x - ca, t.y - sa, t.x + ca, t.y + sa);
    g.addColorStop(0, rgba(A, 1));
    g.addColorStop(0.5, rgba(B, 1));
    g.addColorStop(1, rgba(A, 1));
    ctx.strokeStyle = g;
    ctx.lineJoin = "round";
    const w = boost ? 1.6 : 1;
    for (const [lw, al] of [[0.32, 0.12], [0.15, 0.3], [0.065, 0.8]]) {
      ctx.globalAlpha = al * I;
      ctx.lineWidth = lw * w;
      hexPath(t.x, t.y, 0.93);
      ctx.stroke();
    }
    ctx.globalAlpha = I * (0.3 + 0.7 * M);
    ctx.lineWidth = 0.024 * w;
    ctx.strokeStyle = rgba(th.core, 1);
    hexPath(t.x, t.y, 0.93);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // ---------- SVG-kant: dimmen + fiche laten opspringen ----------
  // deep = dieper dimmen (bij een 7)
  function setDim(on, targets = [], deep = false) {
    const ids = new Set(targets.map((t) => t.id));
    boardSvg.querySelectorAll(".tile").forEach((g) => {
      const d = on && !ids.has(g.dataset.tile);
      g.classList.toggle("dimmed", d);
      g.classList.toggle("dimmed-deep", d && deep);
    });
    tokenSvg.querySelectorAll(".token").forEach((g) => {
      const inner = g.querySelector(".token-inner"), d = on && !ids.has(g.dataset.tile);
      inner.classList.toggle("dimmed", d);
      inner.classList.toggle("dimmed-deep", d && deep);
    });
  }
  function setTokenScale(t, sc) {
    const inner = tokenSvg.querySelector(`.token[data-tile="${t.id}"] .token-inner`);
    if (inner) inner.style.transform = sc === 1 ? "" : `scale(${sc})`;
  }

  // ---------- afspelen ----------
  // sum: gegooid getal. onDone wordt aangeroepen als alles weer rustig is.
  function play(sum, { onDone } = {}) {
    stop();
    if (!canvas) return;
    // Ook het meer (vis bij 2, 3, 11, 12); het meer achteraan zodat een grondstoftegel het thema kiest
    const targets = tiles.filter((t) => Board.hits(t.src, sum)).sort((a, b) => (a.src.terrain === "meer") - (b.src.terrain === "meer"));
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s = { t0: performance.now(), targets, burst: false, onDone, lastI: new Float32Array(tiles.length), dimKey: "" };
    if (sum === 7) {
      // Donkere dans die eindigt op de tegel van de rover (of de woestijn als die er nog niet staat)
      const roverId = typeof Rover !== "undefined" ? Rover.tile : null;
      const rover = tiles.find((t) => t.id === roverId) || tiles.find((t) => t.src.terrain === "woestijn") || pick(tiles);
      s.seven = true;
      s.targets = [rover];
      s.th = pickSeven();
      s.dance = DANCES[s.th.dance];
      s.dur = { dance: reduce ? 0 : s.th.dur, finale: DUR.finale, out: DUR.out };
      s.prep = s.dance.prep ? s.dance.prep(s) : {};
    } else if (!targets.length) {
      s.empty = true; // getal ligt nergens op het bord: alleen kort dimmen
      s.dur = { dance: 1300, finale: 0, out: 0 };
    } else {
      s.th = themeOf(targets[0].src);
      s.danceName = pickDance();
      s.dance = DANCES[s.danceName];
      s.dur = { dance: reduce ? 0 : DUR.dance, finale: DUR.finale, out: DUR.out };
      s.prep = s.dance.prep ? s.dance.prep(s) : {};
    }
    seq = s;
    wake();
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (seq) { seq.targets.forEach((t) => setTokenScale(t, 1)); }
    seq = null;
    parts.length = 0;
    if (boardSvg) setDim(false);
    sleep();
  }

  function phaseOf(s, el) {
    let acc = 0;
    for (const p of ["dance", "finale", "out"]) { const d = s.dur[p]; if (el < acc + d) return [p, (el - acc) / d]; acc += d; }
    return ["done", 1];
  }

  const I = [], M = [];

  function frame(now) {
    const s = seq;
    if (!s) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const [ph, p] = phaseOf(s, Math.max(0, now - s.t0)); // het eerste beeld kan een tijd van net vóór play() hebben
    if (ph === "done") { const cb = s.onDone; stop(); cb && cb(); return; }
    raf = requestAnimationFrame(frame);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!setBoardTransform()) return;

    // Getal zonder tegel: het bord dimt kort
    if (s.empty) {
      const key = p > 0.1 && p < 0.7 ? "all" : "";
      if (key !== s.dimKey) { s.dimKey = key; setDim(!!key); }
      return;
    }

    for (let i = 0; i < tiles.length; i++) { I[i] = 0; M[i] = 0; }
    const isT = new Set(s.targets);
    const inFinale = ph === "finale" || ph === "out";
    if (ph === "dance") {
      s.dance.at(s, p, I, M);
      for (let i = 0; i < tiles.length; i++) s.lastI[i] = I[i];
      // Bij een 7 is het hele bord al tijdens de dans diep gedimd
      const key = s.seven ? "all" : "";
      if (key !== s.dimKey) { s.dimKey = key; setDim(!!key, [], true); }
    } else {
      const f = ph === "finale" ? p : 1, o = ph === "out" ? p : 0;
      for (const t of tiles) {
        if (isT.has(t)) { I[t.i] = 1 - o; M[t.i] = (0.9 * Math.exp(-f * 5) + 0.15 + 0.1 * Math.sin(now * 0.012)) * (1 - o); }
        else I[t.i] = s.lastI[t.i] * Math.exp(-f * 7) * (1 - o);
      }
      const key = ph === "finale" && p < 0.92 ? "targets" : "";
      if (key !== s.dimKey) { s.dimKey = key; setDim(!!key, s.targets, s.seven); }
    }

    ctx.globalCompositeOperation = "lighter";
    for (const t of tiles) {
      if (I[t.i] < 0.01) continue;
      const own = inFinale && isT.has(t);
      glowHex(t, I[t.i], M[t.i], own && !s.seven ? themeOf(t.src) : s.th, now, own);
    }

    if (ph === "dance") {
      if (s.dance.extra) s.dance.extra(s, p);
      for (const t of tiles) if (I[t.i] > 0.55 && Math.random() < I[t.i] * 0.3) { const [x, y] = edgePoint(t); spawn(s.th, x, y, false); }
    }

    if (inFinale) {
      const f = ph === "finale" ? p : 1, o = ph === "out" ? p : 0;
      const secs = ph === "finale" ? (p * s.dur.finale) / 1000 : 9;
      for (const t of s.targets) {
        const th = s.seven ? s.th : themeOf(t.src);
        if (!s.burst) for (let n = 0; n < 46; n++) { const [x, y] = edgePoint(t); spawn(th, x, y, true, t.x, t.y); }
        if (ph === "finale" && Math.random() < 0.6) { const [x, y] = edgePoint(t); spawn(th, x, y, false); }
        // uitdijende ringen; bij een 7 trekken ze zich juist samen op de rover
        for (let r = 0; r < 3; r++) {
          const age = (secs - r * 0.22) / 0.8;
          if (age < 0 || age > 1) continue;
          ctx.globalAlpha = s.seven ? Math.sin(age * Math.PI) * 0.9 : (1 - age) ** 2 * 0.9;
          ctx.lineWidth = s.seven ? 0.03 + 0.06 * age : 0.07 * (1 - age) + 0.015;
          ctx.strokeStyle = rgba(mix(th.b, th.core, 0.4), 1);
          hexPath(t.x, t.y, s.seven ? 0.95 + 2.6 * (1 - easeOut(age)) : 0.95 + 2.3 * easeOut(age));
          ctx.stroke();
        }
        // flitsende hoekpunten (daar staan later de dorpen)
        ctx.globalAlpha = 1;
        for (let c = 0; c < 6; c++) {
          const a = (c * Math.PI) / 3;
          const x = t.x + 0.93 * Math.cos(a), y = t.y + 0.93 * Math.sin(a);
          const fl = (0.55 + 0.45 * Math.sin(now * 0.009 + c * 1.1)) * (1 - o);
          const g = ctx.createRadialGradient(x, y, 0, x, y, 0.22);
          g.addColorStop(0, rgba(th.core, fl));
          g.addColorStop(1, rgba(th.a, 0));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, 0.22, 0, 7); ctx.fill();
        }
        // fiche springt op, met een halo eronder (bij een 7 alleen de halo: de rover staat daar)
        const pop = f < 0.22 ? 1 + 0.6 * backOut(f / 0.22) : 1.6 - 0.25 * smooth(0.22, 0.5, f);
        const sc = s.seven ? 1.4 : lerp(pop, 1, easeInOut(o));
        if (!s.seven) setTokenScale(t, sc);
        const halo = (0.75 + 0.25 * Math.sin(now * 0.008)) * (1 - o);
        const R = 0.3 * sc;
        const hg = ctx.createRadialGradient(t.x, t.y, R * 0.5, t.x, t.y, R * 2.8);
        hg.addColorStop(0, rgba(th.core, 0.9 * halo));
        hg.addColorStop(0.35, rgba(th.a, 0.55 * halo));
        hg.addColorStop(1, rgba(th.a, 0));
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.arc(t.x, t.y, R * 2.8, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      s.burst = true;
    }

    updateParts(dt);
    drawParts();
    ctx.globalCompositeOperation = "source-over";
  }

  return {
    init, setModel, play, stop, THEMES, SEVENS, debug, dances: NORMAL,
    get recentSevens() { return [...recentSevens]; },
    get recentDances() { return [...recentDances]; },
  };
})();
