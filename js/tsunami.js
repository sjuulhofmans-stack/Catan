// Tsunami (js/tsunami.js): spoelt vier kusttegels over; de regels staan in main.js, sectie "Tsunami".
// Verloop: omen() = de zee trekt zich terug (één beurt vooraf) → strike() = de golf → level() = het water zakt per beurt
// → drain() = weg, en op één tegel blijft slib met schelpen en parels liggen (setSilt).
// Het water wordt per vakje uitgerekend op een grof rooster (geen WebGL) en vergroot getekend; schuim en licht komen uit
// scherpe textuurtjes. Eigen assen: s = langs de kust, p = landinwaarts (p = 0 is de kustlijn, p < 0 is zee).
// Drie canvassen, in rust 0×0: #tsuzand (droge zeebodem, onder de bootjes), #tsuwater (onder de fiches), #tsufx (de golf).
const Tsunami = (() => {
  const TAU = Math.PI * 2, RES = 34; // RES = vakjes per bordeenheid
  const DUR = 5.4;                   // duur van de golf (s)
  const EMPTY = -0.4;                // waterstand: alles droog
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const sm = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  const mix = (a, b, k) => a + (b - a) * k;
  const rnd = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), h = (a, b) => rnd(a * 57 + b * 131.3), k = (v) => v * v * (3 - 2 * v), u = k(x - i), v = k(y - j);
    return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
  }
  // afstand tot de rand van een zeshoek met straal 1: positief = erbinnen
  const hexIn = (x, y) => { x = Math.abs(x); y = Math.abs(y); return Math.min(0.866 - y, 0.866 - (x * 0.866 + y * 0.5)); };

  // ---------- De plek kiezen ----------
  // Vier kusttegels die langs de kust aan elkaar vast zitten, met open zee ervoor. Hoogstens één die toch al niets
  // geeft (woestijn). Niet: burcht, reus en mist; `skip(id)` = ook niet (kapotte tegel). Kan het niet met vier, dan drie of twee.
  const NEVER = new Set(["burcht", "reus", "mist"]);
  const isLand = (t) => t.terrain !== "mist";
  function pick(model, last = [], skip = () => false) {
    const at = new Map(model.tiles.map((t) => [`${t.q},${t.r}`, t]));
    const open = (t) => Board.DIRS.some(([q, r]) => !at.has(`${t.q + q},${t.r + r}`));
    const ok = model.tiles.filter((t) => !NEVER.has(t.terrain) && !skip(t.id) && open(t)), okIds = new Set(ok.map((t) => t.id));
    const sea = new Set(model.vertices.filter((v) => v.tileIds.length < 3).map((v) => v.id));
    const next = new Map(ok.map((t) => [t.id, ok.filter((o) => o !== t && o.vertexIds.some((v) => sea.has(v) && t.vertexIds.includes(v)))]));
    const bare = (t) => t.number == null && t.terrain !== "meer";
    for (const n of [4, 3, 2]) {
      const seen = new Set(), list = [];
      const walk = (path) => {
        if (path.length === n) {
          const key = path.map((t) => t.id).sort().join("|");
          if (seen.has(key)) return;
          seen.add(key);
          if (path.filter(bare).length <= 1 && fairSea(model, path)) list.push(path.map((t) => t.id));
          return;
        }
        for (const o of next.get(path[path.length - 1].id)) if (okIds.has(o.id) && !path.includes(o)) walk([...path, o]);
      };
      ok.forEach((t) => walk([t]));
      const fresh = list.filter((l) => l.filter((id) => last.includes(id)).length < n - 1), from = fresh.length ? fresh : list;
      if (from.length) return from[Math.floor(Math.random() * from.length)];
    }
    return null;
  }
  // Komt de golf uit open zee? (niet uit een smalle geul of een binnenmeer)
  function fairSea(model, path) {
    const P = place(model, path.map((t) => t.id));
    if (!P.clear) return false;
    let free = 0;
    for (const s of [-1, 0, 1]) for (const p of [-0.7, -1.4, -2.1]) {
      const x = P.o.x + P.u.x * s + P.d.x * p, y = P.o.y + P.u.y * s + P.d.y * p;
      if (!model.tiles.some((t) => hexIn(x - t.center.x, y - t.center.y) > 0)) free++;
    }
    return free >= 7;
  }

  // Ligging: F = de tegels, coast = hun randen aan zee, d = landinwaarts, u = langs de kust, o = midden van de kustlijn
  const SIDES = [0, 1, 2, 3, 4, 5].map((i) => { const a = (30 + 60 * i) * Math.PI / 180; return { x: Math.cos(a), y: Math.sin(a) }; });
  function place(model, ids) {
    const land = model.tiles.filter(isLand).map((t) => ({ id: t.id, x: t.center.x, y: t.center.y, hot: t.terrain === "vulkaan" }));
    const F = ids.map((id) => land.find((t) => t.id === id)), rest = land.filter((t) => !ids.includes(t.id)), coast = [];
    let ox = 0, oy = 0;
    for (const t of F) for (const d of SIDES) {
      const nx = t.x + d.x * 1.732, ny = t.y + d.y * 1.732;
      if (land.some((o) => Math.hypot(o.x - nx, o.y - ny) < 0.1)) continue;
      coast.push({ x: t.x + d.x * 0.866, y: t.y + d.y * 0.866, nx: d.x, ny: d.y });
      ox += d.x; oy += d.y;
    }
    const l = Math.hypot(ox, oy), clear = l > 0.8, d = clear ? { x: -ox / l, y: -oy / l } : { x: 1, y: 0 }, u = { x: -d.y, y: d.x };
    const G = { x: F.reduce((a, t) => a + t.x, 0) / F.length, y: F.reduce((a, t) => a + t.y, 0) / F.length };
    const g = coast.reduce((a, c) => a + (c.x - G.x) * d.x + (c.y - G.y) * d.y, 0) / Math.max(1, coast.length);
    const o = { x: G.x + d.x * g, y: G.y + d.y * g };
    const S = Math.max(...F.map((t) => Math.abs((t.x - o.x) * u.x + (t.y - o.y) * u.y))) + 1;
    const pm = Math.max(...F.map((t) => (t.x - o.x) * d.x + (t.y - o.y) * d.y)) + 0.95;
    return { F, rest, coast, d, u, o, S, pm, clear };
  }

  // ---------- De golf ----------
  // Dwarsdoorsnede (x = afstand tot de kam, + = ervoor): dekking, schuim en kleur
  const X0 = -2.2, X1 = 1, LK = 200;
  let PROF = null;
  function profile() {
    const n = Math.round((X1 - X0) * LK), a = new Float32Array(n), f = new Float32Array(n), c = new Float32Array(n * 3);
    const stops = [[-2.2, 6, 74, 104], [-0.7, 22, 120, 146], [-0.16, 92, 196, 202], [0, 190, 238, 232], [0.05, 48, 158, 170], [0.2, 8, 88, 112], [0.42, 2, 40, 62], [1, 1, 18, 32]];
    for (let i = 0; i < n; i++) {
      const x = X0 + i / LK, k = Math.max(1, stops.findIndex((s) => s[0] >= x)), A = stops[k - 1], B = stops[k], q = (x - A[0]) / (B[0] - A[0]);
      for (let j = 0; j < 3; j++) c[i * 3 + j] = mix(A[j + 1], B[j + 1], q);
      a[i] = x < 0 ? 0.94 * sm(-2.1, -0.35, x) : x < 0.42 ? 0.96 : 0.5 * (1 - sm(0.42, 0.95, x)) + 0.46 * (1 - sm(0.42, 0.5, x));
      f[i] = Math.exp(-(((x + 0.06) / (x < -0.06 ? 0.26 : 0.1)) ** 2));
    }
    return { a, f, c };
  }
  // Waar is de kam na t seconden? Eerst over zee (T1), dan het land op (T2), steeds langzamer
  const T1 = 2.4, T2 = 2.3;
  function crest(P, t) {
    const k = (t - T1) / T2;
    if (t <= 0 || k >= 1) return null;
    const c = k < 0 ? -4.7 * (1 - (t / T1) ** 1.35) : P.pm * (1 - (1 - k) ** 2);
    return { c, A: sm(0, 0.9, t) * mix(0.62, 1, sm(-3.5, -0.2, c)) * (1 - sm(0.5, 1, k)), foam: mix(0.22, 1, sm(-1.3, -0.1, c)) };
  }

  const LOOK = { sh: [70, 190, 196], dp: [8, 104, 140], a: [0.42, 0.72], caus: 0.5 }; // helder water: ondiep, diep, dekking, zonlicht

  // ---------- Textuurtjes (één keer gemaakt, naadloos) ----------
  const canvasOf = (w, h = w) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const texes = {};
  function tex(kind) {
    if (texes[kind]) return texes[kind];
    const N = 256, n = kind === "licht" ? 20 : 74, c = canvasOf(N), x = c.getContext("2d"), im = x.createImageData(N, N);
    if (kind === "zand") {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const v = Math.sin(TAU * (j / N * 9 + 0.35 * Math.sin(TAU * i / N * 2) + 0.2 * Math.sin(TAU * i / N * 5 + 1))), k = (j * N + i) * 4;
        im.data[k] = v > 0 ? 255 : 50; im.data[k + 1] = v > 0 ? 236 : 34; im.data[k + 2] = v > 0 ? 190 : 20; im.data[k + 3] = Math.abs(v) ** 2 * 46;
      }
    } else {
      const pts = Array.from({ length: n }, (_, i) => [rnd(i + n) * 1, rnd(i * 3.7 + 9 + n)]);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let a = 9, b = 9;
        const wv = kind === "licht" ? 0.034 : 0.012, X = i / N, Y = j / N; // golvend verbogen, anders lijkt het gebarsten glas
        const wx = (X + wv * (Math.sin(TAU * (Y * 2 + 0.1)) + 0.6 * Math.sin(TAU * (Y * 5 + X * 2))) + 1) % 1, wy = (Y + wv * (Math.sin(TAU * (X * 2 + 0.4)) + 0.6 * Math.sin(TAU * (X * 4 - Y * 3))) + 1) % 1;
        for (const p of pts) { let dx = Math.abs(p[0] - wx), dy = Math.abs(p[1] - wy); if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy; const d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
        const e = (Math.sqrt(b) - Math.sqrt(a)) * Math.sqrt(n), k = (j * N + i) * 4;
        im.data[k] = im.data[k + 1] = im.data[k + 2] = 255;
        im.data[k + 3] = 255 * (kind === "licht" ? Math.min(1, Math.exp(-e * 8.5) + 0.22 * Math.exp(-e * 2.4)) : clamp(1 - sm(0.12, 0.5, e) + 0.22));
      }
    }
    x.putImageData(im, 0, 0);
    return (texes[kind] = c);
  }
  function glow(rgb) {
    if (texes[rgb]) return texes[rgb];
    const c = canvasOf(64), x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.3, `rgba(${rgb},.45)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (texes[rgb] = c);
  }
  // Vlak `box` vullen met een textuur; size = breedte van één herhaling in bordeenheden
  function pattern(x, img, size, dx, dy, box) {
    const k = size / img.width, p = x.createPattern(img, "repeat");
    x.save(); x.translate(dx, dy); x.scale(k, k); x.fillStyle = p;
    x.fillRect((box[0] - dx) / k, (box[1] - dy) / k, (box[2] - box[0]) / k, (box[3] - box[1]) / k); x.restore();
  }

  // ---------- Het rooster ----------
  function create(P) {
    PROF ??= profile();
    const s0 = -P.S - 1.5, p0 = -5, W = Math.round((P.S + 1.5) * 2 * RES), H = Math.round((P.pm + 0.8 - p0) * RES), N = W * H;
    const f32 = () => new Float32Array(N), inF = f32(), other = f32(), rough = f32(), rip = f32(), wet = f32(), foam = f32(), hold = f32(), land = new Uint8Array(N);
    const px = (s, p) => ({ x: P.o.x + P.u.x * s + P.d.x * p, y: P.o.y + P.u.y * s + P.d.y * p });
    const S = (i) => s0 + (i + 0.5) / RES, Q = (j) => p0 + (j + 0.5) / RES;
    const mid = px(0, (p0 + P.pm) / 2), far = Math.hypot(P.S + 1.5, (P.pm - p0) / 2 + 1) + 1.2, rest = P.rest.filter((t) => Math.hypot(t.x - mid.x, t.y - mid.y) < far);
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
      const w = px(S(i), Q(j));
      let a = -9, b = -9;
      for (const t of P.F) a = Math.max(a, hexIn(w.x - t.x, w.y - t.y));
      for (const t of rest) b = Math.max(b, hexIn(w.x - t.x, w.y - t.y));
      inF[k] = a; other[k] = b; land[k] = a >= -0.012 ? 1 : b >= 0 ? 2 : 0; // 1 = deze tegels, 2 = ander land, 0 = zee
      rough[k] = noise(w.x * 2.3 + 40, w.y * 2.3 + 40) * 0.65 + noise(w.x * 5.6 + 9, w.y * 5.6 + 70) * 0.35;
      rip[k] = noise(w.x * 1.5 + 80, w.y * 1.5 + 20) * 0.7 + noise(w.x * 4 + 15, w.y * 4 + 33) * 0.3;
      hold[k] = sm(-0.5, 0.08, a);
    }
    const layer = () => { const c = canvasOf(W, H), x = c.getContext("2d"); return { c, x, im: x.createImageData(W, H) }; };
    const LW = layer(), LS = layer(), LB = layer(), LF = layer(); // water, zand, golf, schuim
    const drops = [], puffs = [];
    const Z = { P, t: 0, level: 1, spill: 0, sand: 0, front: null, busy: false };

    function splash(w, power, n = 1) {
      if (drops.length > 520) return;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = Math.random() * 0.9 * power;
        drops.push({ x: w.x, y: w.y, vx: Math.cos(a) * v + P.d.x * 0.8 * power, vy: Math.sin(a) * v + P.d.y * 0.8 * power, z: 0, vz: (1 + Math.random() * 2.4) * power, r: 0.012 + Math.random() * 0.03 });
      }
      if (puffs.length < 60 && Math.random() < 0.35 * n) puffs.push({ x: w.x, y: w.y, vx: P.d.x * 0.5, vy: P.d.y * 0.5, r: 0.16 + Math.random() * 0.2, t: 0, l: 0.7 + Math.random() * 0.5 });
    }

    // Eén stap van golf en schuim (c = null: alleen het schuim trekt nog weg)
    function sea(dt, c) {
      const keep = Math.exp(-dt * 1.15), keepSea = Math.exp(-dt * 1.9), B = LB.im.data, M = LF.im.data;
      if (c && c.A <= 0.02) c = null;
      for (let j = 0, k = 0; j < H; j++) {
        const p = Q(j);
        for (let i = 0; i < W; i++, k++) {
          const L = land[k], o = k * 4;
          let al = 0, r = 255, g = 255, b = 255, fo = 0;
          if (c) {
            const s = S(i), x = p - c.c - (rip[k] - 0.5) * 0.4 + s * s * 0.012;
            if (x > X0 && x < X1 - 0.01) {
              const A = c.A * (L ? hold[k] : 1) * (1 - sm(P.S - 0.35, P.S + 1.25, Math.abs(s)));
              if (A >= 0.02) {
                const q = ((x - X0) * LK) | 0, sh = 1 + (rough[k] - 0.5) * 0.34;
                al = PROF.a[q] * Math.min(1, A * 1.25);
                r = PROF.c[q * 3] * sh; g = PROF.c[q * 3 + 1] * sh; b = PROF.c[q * 3 + 2] * sh;
                fo = PROF.f[q] * A * c.foam;
                if (x < 0.02 && x > -0.7 && A > 0.16) wet[k] = Math.min(1, wet[k] + dt * 7);
              }
            }
          }
          let f = foam[k] * (L ? keep : keepSea);
          if (fo > f) f = fo;
          foam[k] = f;
          const wh = fo * fo * 0.92;
          B[o] = mix(r, 255, wh); B[o + 1] = mix(g, 255, wh); B[o + 2] = mix(b, 255, wh); B[o + 3] = Math.max(al, wh) * 255;
          M[o] = M[o + 1] = M[o + 2] = 255; M[o + 3] = Math.min(1, f * 1.15) * 255;
          if (fo > 0.62 && Math.random() < (L || inF[k] > -0.25 ? 1.05 : 0.17) * dt) splash(px(S(i), p), 0.75);
        }
      }
      LB.x.putImageData(LB.im, 0, 0); LF.x.putImageData(LF.im, 0, 0);
      Z.busy = true;
    }

    // Het stilstaande water op de tegels, en de droge zeebodem (alleen opnieuw als er iets verandert)
    Z.water = () => {
      const w = LOOK, D = LW.im.data, E = LS.im.data, lv = Z.level;
      for (let k = 0; k < N; k++) {
        const o = k * 4, L = land[k], n = rip[k] - 0.5;
        let a = 0;
        if (wet[k] > 0.01 && inF[k] > -0.8) {
          let m;
          if (L === 1) m = other[k] < -0.3 ? 1 : sm(0, 0.1, -other[k] + Z.spill - 0.01 + n * 0.07);
          else if (L === 2) m = sm(0, 0.14, Z.spill + inF[k] + n * 0.16);
          else m = sm(-0.5, 0, inF[k]) * clamp(lv * 1.4);
          if (L) m *= sm(0, 0.16, lv + 0.3 - rough[k] * 0.82);
          m *= wet[k];
          const dep = clamp(lv - rough[k] * 0.5 + 0.12), e = (L ? m * (1 - m) * 3.4 : 0) * 0.8, li = n * 34;
          a = Math.max(m * mix(w.a[0], w.a[1], dep), e);
          D[o] = mix(mix(w.sh[0], w.dp[0], dep) + li, 255, e); D[o + 1] = mix(mix(w.sh[1], w.dp[1], dep) + li, 255, e); D[o + 2] = mix(mix(w.sh[2], w.dp[2], dep) + li, 250, e);
        }
        D[o + 3] = a * 255;
        let q = 0;
        if (Z.sand > 0.01 && L !== 2 && inF[k] > -1.2) { // loopt onder de tegels door: de rand van de tegel dekt het af
          const v = Z.sand * 0.8 + inF[k] + n * 0.3;
          q = sm(0, 0.1, v) * sm(-0.2, 0.12, inF[k] - other[k]) * (1 - wet[k]);
          const z = sm(0, 0.75, -inF[k]), rim = 1 - sm(0.02, 0.12, v);
          E[o] = mix(mix(206, 128, z), 235, rim); E[o + 1] = mix(mix(178, 106, z), 244, rim); E[o + 2] = mix(mix(126, 78, z), 240, rim);
        }
        E[o + 3] = q * 255;
      }
      LW.x.putImageData(LW.im, 0, 0); LS.x.putImageData(LS.im, 0, 0);
    };

    const boxOf = (pts, m) => [Math.min(...pts.map((q) => q.x)) - m, Math.min(...pts.map((q) => q.y)) - m, Math.max(...pts.map((q) => q.x)) + m, Math.max(...pts.map((q) => q.y)) + m];
    Z.box = boxOf([px(s0, p0), px(-s0, p0), px(s0, P.pm + 0.8), px(-s0, P.pm + 0.8)], 0);
    Z.near = boxOf(P.F, 1.75); Z.shore = boxOf(P.F, 2.1);
    const stamp = (x, c) => { x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.transform(P.u.x, P.u.y, P.d.x, P.d.y, P.o.x, P.o.y); x.drawImage(c, s0, p0, W / RES, H / RES); x.restore(); };

    Z.begin = () => { wet.fill(0); foam.fill(0); drops.length = puffs.length = 0; Object.assign(Z, { t: 0, level: 1, spill: 0, front: null, busy: false }); };
    Z.settle = () => { wet.fill(1); foam.fill(0); drops.length = puffs.length = 0; Object.assign(Z, { spill: 0, sand: 0, front: null, busy: false }); };
    // Een stap van de aanval; geeft true op het moment dat de golf op de kust klapt
    Z.attack = (dt) => {
      Z.t += dt;
      const c = crest(P, Z.t), hit = Boolean(c) && Z.front != null && Z.front < 0 && c.c >= 0;
      if (hit) {
        Z.spill = 0.42;
        for (const e of P.coast) for (let n = 0; n < 9; n++) { const q = Math.random() - 0.5; splash({ x: e.x - e.ny * q, y: e.y + e.nx * q }, 1.15, 2); }
      }
      Z.front = c ? c.c : null;
      Z.spill *= Math.exp(-dt * 0.62);
      if (Z.t > DUR - 1.3) for (let k = 0; k < N; k++) if (inF[k] > -0.6 && wet[k] < 1) wet[k] = Math.min(1, wet[k] + dt * 1.4);
      sea(dt, c);
      return hit;
    };
    // Het laatste schuim laten wegtrekken
    Z.calm = (dt) => {
      Z.spill *= Math.exp(-dt * 0.9);
      sea(dt, null);
      if (!foam.some((f) => f > 0.03) && !drops.length && !puffs.length) { Z.busy = false; Z.spill = 0; }
    };
    Z.drawSand = (x) => { stamp(x, LS.c); x.save(); x.globalCompositeOperation = "source-atop"; pattern(x, tex("zand"), 1.5, 0, 0, Z.shore); x.restore(); };
    Z.drawWater = (x, time) => {
      stamp(x, LW.c);
      const a = LOOK.caus * clamp(Z.level + 0.3);
      if (a <= 0.01) return;
      x.save(); x.globalCompositeOperation = "source-atop";
      x.globalAlpha = a; pattern(x, tex("licht"), 1.9, Math.sin(time * 0.21) * 0.35 + time * 0.03, Math.cos(time * 0.17) * 0.3, Z.near);
      x.globalAlpha = a * 0.6; pattern(x, tex("licht"), 1.37, -time * 0.045, Math.sin(time * 0.23) * 0.3 + time * 0.02, Z.near);
      x.restore();
    };
    let off = null;
    Z.drawWave = (x, dt) => {
      stamp(x, LB.c);
      const cw = x.canvas.width, ch = x.canvas.height;
      off ??= canvasOf(1);
      if (off.width !== cw || off.height !== ch) { off.width = cw; off.height = ch; }
      const y = off.getContext("2d"), f = Z.front ?? P.pm;
      y.setTransform(1, 0, 0, 1, 0, 0); y.globalCompositeOperation = "source-over"; y.clearRect(0, 0, cw, ch); y.setTransform(x.getTransform());
      pattern(y, tex("schuim"), 1.05, P.d.x * f * 0.6, P.d.y * f * 0.6, Z.box);
      y.globalCompositeOperation = "destination-in"; stamp(y, LF.c);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(off, 0, 0); x.restore();
      // Nevel en spetters
      const G = glow("240,252,255");
      for (let i = puffs.length; i--;) {
        const q = puffs[i];
        q.t += dt;
        if (q.t > q.l) { puffs.splice(i, 1); continue; }
        q.x += q.vx * dt; q.y += q.vy * dt;
        const k = q.t / q.l, r = q.r * (1 + k * 1.8);
        x.globalAlpha = 0.55 * (1 - k); x.drawImage(G, q.x - r, q.y - r, r * 2, r * 2);
      }
      x.globalAlpha = 0.9; x.fillStyle = "#f4fdff"; x.beginPath();
      for (let i = drops.length; i--;) {
        const q = drops[i];
        q.vz -= 5.2 * dt; q.z += q.vz * dt;
        if (q.z < 0) { drops.splice(i, 1); continue; }
        q.x += q.vx * dt; q.y += q.vy * dt;
        const r = q.r * (1 + q.z * 0.9), Y = q.y - q.z * 0.35;
        x.moveTo(q.x + r, Y); x.arc(q.x, Y, r, 0, TAU);
      }
      x.fill(); x.globalAlpha = 1;
    };
    return Z;
  }

  // ---------- Kleine tekeningen (van bovenaf, licht linksboven) ----------
  const at = (x, px, py, rot, sc, f) => { x.save(); x.translate(px, py); x.rotate(rot); x.scale(sc, sc); f(x); x.restore(); };
  const oval = (x, a, b, rx, ry, c, rot = 0) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, rx, ry, rot, 0, TAU); x.fill(); };
  function fish(x, c, w) {
    x.fillStyle = "rgba(0,20,30,.3)"; x.beginPath(); x.ellipse(0.1, 0.22, 0.5, 0.17, 0, 0, TAU); x.fill();
    x.fillStyle = c; x.beginPath(); x.moveTo(0.55, 0); x.quadraticCurveTo(0.2, -0.26, -0.4, -0.03 + w * 0.05); x.lineTo(-0.75, -0.2 + w * 0.22); x.lineTo(-0.66, w * 0.2); x.lineTo(-0.75, 0.2 + w * 0.22); x.lineTo(-0.4, 0.03 + w * 0.05); x.quadraticCurveTo(0.2, 0.26, 0.55, 0); x.fill();
    x.strokeStyle = "rgba(255,255,255,.5)"; x.lineWidth = 0.05; x.beginPath(); x.moveTo(0.4, -0.04); x.quadraticCurveTo(0.1, -0.12, -0.3, -0.02); x.stroke();
    oval(x, 0.36, -0.08, 0.035, 0.035, "#101820");
  }
  function star5(x, c, lit) { x.fillStyle = "rgba(60,40,10,.3)"; const f = (dx, dy) => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - 1.57, r = i % 2 ? 0.2 : 0.5; x.lineTo(Math.cos(a) * r + dx, Math.sin(a) * r + dy); } x.closePath(); }; x.lineJoin = "round"; f(0.05, 0.08); x.fill(); f(0, 0); x.fillStyle = x.strokeStyle = c; x.lineWidth = 0.14; x.stroke(); x.fill(); x.fillStyle = lit; x.beginPath(); for (let i = 0; i < 5; i++) for (const r of [0.14, 0.3]) { const a = i / 5 * TAU - 1.57; x.moveTo(Math.cos(a) * r + 0.035, Math.sin(a) * r); x.arc(Math.cos(a) * r, Math.sin(a) * r, 0.035, 0, TAU); } x.fill(); }
  function shell(x, c) { oval(x, 0.04, 0.1, 0.42, 0.36, "rgba(60,40,10,.3)"); x.fillStyle = c; x.beginPath(); x.moveTo(0, 0.36); x.lineTo(-0.42, -0.05); x.quadraticCurveTo(-0.36, -0.4, 0, -0.42); x.quadraticCurveTo(0.36, -0.4, 0.42, -0.05); x.closePath(); x.fill(); x.strokeStyle = "rgba(120,60,40,.5)"; x.lineWidth = 0.035; x.beginPath(); for (const a of [-0.3, -0.15, 0, 0.15, 0.3]) { x.moveTo(0, 0.33); x.lineTo(a, -0.36 + Math.abs(a) * 0.5); } x.stroke(); oval(x, 0, 0.34, 0.12, 0.07, c); }
  function twinkle(x, a, b, r, k, c = "255,240,170") { if (k <= 0.02) return; x.globalAlpha = k; x.drawImage(glow(c), a - r, b - r, r * 2, r * 2); x.fillStyle = "#fffbe6"; x.beginPath(); const q = r * 0.9, w = r * 0.1; x.moveTo(a, b - q); x.lineTo(a + w, b - w); x.lineTo(a + q, b); x.lineTo(a + w, b + w); x.lineTo(a, b + q); x.lineTo(a - w, b + w); x.lineTo(a - q, b); x.lineTo(a - w, b - w); x.fill(); x.globalAlpha = 1; }
  function rowboat(x) { x.fillStyle = "rgba(50,30,10,.35)"; x.beginPath(); x.ellipse(0.05, 0.13, 0.74, 0.27, 0, 0, TAU); x.fill(); x.fillStyle = "#7a4d28"; x.beginPath(); x.moveTo(0.75, 0); x.quadraticCurveTo(0.2, -0.36, -0.62, -0.2); x.lineTo(-0.62, 0.2); x.quadraticCurveTo(0.2, 0.36, 0.75, 0); x.fill(); x.fillStyle = "#b98a55"; x.beginPath(); x.moveTo(0.6, 0); x.quadraticCurveTo(0.15, -0.25, -0.52, -0.13); x.lineTo(-0.52, 0.13); x.quadraticCurveTo(0.15, 0.25, 0.6, 0); x.fill(); x.fillStyle = "#6a4222"; for (const a of [-0.3, 0, 0.26]) x.fillRect(a, -0.21, 0.1, 0.42); }

  // Visjes over de velden en kringen om de dobberende fiches (k = hoe zichtbaar); blijft van het fiche af (straal 0,3)
  function life(x, P, k) {
    if (k <= 0.01) return;
    x.save();
    P.F.forEach((t, i) => {
      if (t.hot) { // vulkaan onder water: luchtbellen en stoom rond de krater
        const S = glow("244,251,255");
        for (let n = 0; n < 9; n++) {
          const q = (clock * (0.28 + rnd(n) * 0.14) + rnd(n * 5 + 1)) % 1, a = n / 9 * TAU, r = 0.24 + 0.38 * q, X = t.x + Math.cos(a) * 0.36 + q * 0.12, Y = t.y + Math.sin(a) * 0.3 - q * 0.42;
          x.globalAlpha = k * Math.min(1, q * 5) * (1 - q); x.drawImage(S, X - r, Y - r, r * 2, r * 2);
          const b = (clock * 0.9 + rnd(n * 7)) % 1, B = 0.012 + b * 0.026;
          x.globalAlpha = k * (1 - b); x.strokeStyle = "#ffffff"; x.lineWidth = 0.012; x.beginPath(); x.arc(t.x + Math.cos(a + 0.4) * (0.4 + rnd(n) * 0.15), t.y + Math.sin(a + 0.4) * (0.4 + rnd(n) * 0.15), B, 0, TAU); x.stroke();
        }
      }
      x.strokeStyle = "rgba(255,255,255,.55)"; x.lineWidth = 0.022;
      for (const h of [0, 0.5]) { const q = (clock * 0.35 + i * 0.3 + h) % 1; x.globalAlpha = k * (1 - q) * 0.8; x.beginPath(); x.arc(t.x, t.y, 0.31 + q * 0.17, 0, TAU); x.stroke(); }
      x.globalAlpha = k;
      for (let n = 0; n < 5; n++) {
        const v = (i % 2 ? -1 : 1) * (0.3 + 0.03 * i), a = clock * v + n * 0.32 + i * 2 + (n > 2 ? 2.6 : 0), R = 0.56 + (n % 3) * 0.08 + Math.sin(a * 2.3 + i) * 0.06;
        at(x, t.x + Math.cos(a) * R, t.y + Math.sin(a) * R * 0.95, a + (v > 0 ? 1.57 : -1.57), 0.18, () => fish(x, ["#ff9a3c", "#f4f7f2", "#ffd34d", "#ff7a4a"][(n + i) % 4], Math.sin(clock * 9 + n * 2)));
      }
    });
    x.restore();
  }

  // Op de droge zeebodem: spartelende vissen, zeesterren en een gestrande roeiboot; t = seconden sinds het begin
  function stranded(x, P, t) {
    P.coast.forEach((c, i) => {
      const k = sm(1 + i * 0.12, 1.8 + i * 0.12, t);
      if (!k) return;
      const put = (along, out) => ({ x: c.x + c.nx * out - c.ny * along, y: c.y + c.ny * out + c.nx * along });
      x.save(); x.globalAlpha = k;
      if (i === (P.coast.length >> 1)) { const g = put(0, 0.33); at(x, g.x, g.y, Math.atan2(c.ny, c.nx) + 1.1, 0.42, rowboat); }
      else for (let n = 0; n < 2; n++) {
        const g = put(-0.24 + n * 0.46, 0.2 + rnd(i + n * 3) * 0.2), flop = (clock * 1.3 + i * 0.37 + n * 0.5) % 1, j = flop < 0.3 ? Math.sin(flop / 0.3 * Math.PI) : 0;
        if ((i + n) % 3 === 2) at(x, g.x, g.y, i, 0.15, () => star5(x, "#e8643c", "#ffc9a0"));
        else at(x, g.x, g.y - j * 0.05, i * 2 + n + j * 1.1, 0.16 * (1 + j * 0.3), () => fish(x, (i + n) % 2 ? "#dfe9ec" : "#8fc4cf", Math.sin(clock * 22) * (j ? 1.2 : 0.15)));
      }
      x.restore();
    });
  }

  // Vruchtbaar slib met schelpen, zeesterren en parels; t = seconden sinds het er ligt
  let mud = null;
  function drawSilt(x, T, t) {
    if (!mud) {
      const N = 320, y = (mud = canvasOf(N)).getContext("2d"), im = y.createImageData(N, N), A = [196, 162, 108], B = [240, 214, 162];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const u = (i / N - 0.5) * 2.05, v = (j / N - 0.5) * 2.05, n = noise(u * 3 + 20, v * 3 + 30) * 0.6 + noise(u * 8 + 3, v * 8 + 8) * 0.4, k = (j * N + i) * 4, e = hexIn(u, v), s = clamp(n + 0.175 * Math.sin(u * 7 + v * 11 + n * 7));
        for (let z = 0; z < 3; z++) im.data[k + z] = mix(A[z], B[z], s);
        im.data[k + 3] = 205 * sm(0.02, 0.09, e + (n - 0.5) * 0.12) * sm(0.24, 0.5, n + 0.16 + 0.12 * (1 - e));
      }
      y.putImageData(im, 0, 0);
    }
    const fade = x.globalAlpha;
    x.save(); x.translate(T.x, T.y);
    x.globalAlpha = fade * sm(0, 1.2, t); x.drawImage(mud, -1.025, -1.025, 2.05, 2.05);
    for (let n = 0; n < 11; n++) {
      const a = (n + rnd(n * 3 + 2) * 0.6) / 11 * TAU, r = 0.5 + 0.2 * rnd(n * 11 + 7), k = sm(0.5 + n * 0.1, 1.1 + n * 0.1, t), X = Math.cos(a) * r, Y = Math.sin(a) * r * 0.95;
      if (!k) continue;
      x.globalAlpha = fade;
      if (n % 3 === 0) {
        oval(x, X + 0.012, Y + 0.02, 0.06 * k, 0.055 * k, "rgba(60,40,10,.4)"); oval(x, X, Y, 0.058 * k, 0.058 * k, "#e9e2ea"); oval(x, X - 0.015, Y - 0.018, 0.026 * k, 0.022 * k, "#ffffff");
        twinkle(x, X - 0.01, Y - 0.015, 0.15, fade * k * Math.max(0, Math.sin(clock * 1.2 - n * 0.7)) ** 6, "255,250,235");
      } else at(x, X, Y, a * 2, 0.19 * k, () => (n % 3 === 1 ? shell(x, ["#f6b8a0", "#fbe3c4", "#e79ab0"][n % 4 % 3]) : star5(x, "#e8643c", "#ffc9a0")));
    }
    x.restore();
  }

  // ---------- Verloop ----------
  let el = null, home = null, guest = null, model = null;
  let mode = "";        // "" | voor (zee trekt terug) | golf | nat | zakt (loopt leeg)
  let Z = null, ids = [], key = "";
  let goal = 1, fishK = 0, dirty = true, landed = false;
  let silt = null;      // { id, x, y, t, out (vervaagt) }
  let clock = 0, last = 0, raf = 0, calmId = 0, waiting = null, audio = null;

  function init(elements) { home = elements; el = guest || home; } // { board, tokens, sand, water, fx, table, onWet } (onWet = tegels onder of weer droog)
  // Tijdelijk op andere canvassen (eilandjes achter het menu, js/menu-sea.js); zonder argument weer het bord.
  // elements.quiet = geen geluid
  function use(elements = null) { stop(); guest = elements; el = guest || home; }

  function build(m, tileIds) {
    model = m;
    const k = tileIds.join() + "|" + m.tiles.filter(isLand).length; // mist opgetrokken: ander land, dus opnieuw
    if (Z && k === key) return;
    const sand = Z && tileIds.join() === ids.join() ? Z.sand : 0;
    ids = [...tileIds]; key = k;
    Z = create(place(m, ids));
    Z.begin(); Z.sand = sand;
  }

  function omen(m, tileIds) {
    build(m, tileIds);
    Z.begin(); Z.sand = 0; mode = "voor"; landed = false; fishK = 0; dirty = true;
    wake();
  }
  // De golf; klaar (Promise) als hij uitgeraasd is. onHit = hij klapt op de kust
  function strike(m, tileIds, { onHit } = {}) {
    build(m, tileIds);
    const sand = Z.sand;
    Z.begin(); Z.sand = sand; mode = "golf"; landed = false; fishK = 0; goal = 1; dirty = true;
    roar();
    wake();
    return new Promise((resolve) => { waiting = { resolve, onHit }; });
  }
  function finish() { const w = waiting; waiting = null; w?.resolve(true); }
  function hitNow() {
    landed = true;
    for (const id of ids) el.tokens.querySelector(`.token[data-tile="${id}"]`)?.classList.add("tsu-wet");
    el.onWet?.();
    waiting?.onHit?.();
  }
  // Golf in één keer afmaken (vangnet)
  function skip() {
    if (mode !== "golf") return;
    if (!landed) hitNow();
    Z.settle(); Z.level = goal; mode = "nat"; fishK = 1; dirty = true;
    finish(); wake();
  }
  // Waterstand: left van de total beurten te gaan
  const levelOf = (left, total) => 0.34 + 0.66 * (total > 1 ? (left - 1) / (total - 1) : 1);
  function level(left, total) { goal = levelOf(left, total); wake(); }
  function drain() { if (!Z || !mode) return; goal = EMPTY; mode = "zakt"; dry(); el.onWet?.(); wake(); }
  const dry = () => el.tokens.querySelectorAll(".tsu-wet").forEach((g) => g.classList.remove("tsu-wet"));

  // Slib op tegel t (null = weg); wait = seconden tot het zichtbaar wordt
  function setSilt(m, id, wait = 0) {
    const old = el.tokens.querySelector(".tsu-silt");
    if (id == null) {
      if (silt) silt.out ||= 0.001;
      if (old) { old.classList.remove("tsu-silt"); old.classList.add("tsu-silt-out"); setTimeout(() => old.remove(), 700); }
      wake();
      return;
    }
    old?.remove();
    model = m;
    const t = m.tiles.find((o) => o.id === id);
    if (!t) return;
    silt = { id, x: t.center.x, y: t.center.y, t: -wait, out: 0 };
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "tsu-silt"); g.setAttribute("transform", `translate(${silt.x} ${silt.y})`);
    g.style.animationDelay = `${wait + 0.9}s`;
    g.innerHTML = '<circle r="0.325"/><rect x="0.12" y="-0.4" width="0.3" height="0.2" rx="0.06"/><text x="0.27" y="-0.295">2×</text>';
    el.tokens.append(g);
    wake();
  }

  // Bewaard potje: alles staat er meteen weer
  function restore(m, s, total) {
    if (s.step) {
      build(m, s.tiles);
      landed = false; dirty = true;
      if (s.step === "nat") { Z.begin(); Z.settle(); goal = Z.level = levelOf(s.left, total); mode = "nat"; fishK = 1; hitNow(); }
      else { Z.begin(); mode = "voor"; }
      wake();
    }
    if (s.silt) setSilt(m, s.silt);
  }

  function stop() {
    cancelAnimationFrame(raf); CalmClock.cancel(calmId);
    raf = calmId = 0; mode = ""; Z = null; ids = []; key = ""; silt = null; landed = false;
    if (el) { dry(); el.onWet?.(); el.tokens.querySelectorAll(".tsu-silt, .tsu-silt-out").forEach((g) => g.remove()); for (const n of ["sand", "water", "fx"]) ctxOf(n, null); }
    finish();
  }

  // ---------- Tekenen ----------
  // Een canvas is alleen zo groot als het stuk bord dat het nodig heeft (x0, y0, x1, y1 in bordeenheden); null = 0×0
  function ctxOf(name, box) {
    const c = el[name];
    if (!box) { if (c.width) { c.width = c.height = 0; c.dataset.k = ""; } return null; }
    const m = el.board.getScreenCTM();
    if (!m) return null;
    const T = el.table.getBoundingClientRect(), d = Math.min(1.5, devicePixelRatio || 1), x = c.getContext("2d");
    const l = Math.max(0, Math.floor(box[0] * m.a + m.e - T.left)), t = Math.max(0, Math.floor(box[1] * m.d + m.f - T.top));
    const w = Math.max(1, Math.min(innerWidth, Math.ceil(box[2] * m.a + m.e - T.left)) - l), h = Math.max(1, Math.min(innerHeight, Math.ceil(box[3] * m.d + m.f - T.top)) - t), k = [l, t, w, h, d].join();
    if (c.dataset.k !== k || !c.width) {
      c.dataset.k = k;
      Object.assign(c.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px` });
      c.width = Math.round(w * d); c.height = Math.round(h * d);
    }
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height);
    x.setTransform(m.a * d, 0, 0, m.d * d, (m.e - T.left - l) * d, (m.f - T.top - t) * d);
    return x;
  }

  // De golf op volle snelheid, verder de rustige klok (30 beelden per seconde)
  function wake() { if (!raf && !calmId) { last = performance.now(); next(); } }
  function next() {
    if (mode === "golf" || Z?.busy) raf = requestAnimationFrame(frame);
    else if (mode || silt) calmId = CalmClock.next(frame, 1);
    else for (const n of ["sand", "water", "fx"]) ctxOf(n, null);
  }
  function frame(now) {
    raf = calmId = 0;
    const dt = clamp((now - last) / 1000, 0, 0.06);
    last = now; clock += dt;
    try { draw(dt); } catch (err) { console.warn("Tsunami tekenen mislukt", err); const s = silt?.id; stop(); if (s) silt = null; return; }
    next();
  }

  function draw(dt) {
    let hi = false;
    if (mode === "voor") {
      Z.t += dt; Z.sand = sm(0.2, 2.6, Z.t);
      if (Z.t < 3.2 || dirty) Z.water();
    } else if (mode === "golf") {
      if (Z.attack(dt)) { shake(); hitNow(); }
      fishK = sm(DUR - 1.6, DUR - 0.2, Z.t);
      Z.water(); hi = true;
      if (Z.t >= DUR) { if (!landed) hitNow(); Z.sand = 0; mode = "nat"; finish(); }
    } else if (mode) {
      const was = Z.level, on = mode === "nat" ? 1 : 0, foamy = Z.busy;
      Z.level += (goal - Z.level) * (1 - Math.exp(-dt * (on ? 1.6 : 0.9)));
      fishK += (on - fishK) * (1 - Math.exp(-dt * 1.8));
      if (foamy) { Z.calm(dt); hi = Z.busy; }
      if (foamy || dirty || Math.abs(was - Z.level) > 0.0004) Z.water();
      if (!on && Z.level < EMPTY + 0.02) { mode = ""; Z = null; key = ""; ids = []; }
    }
    dirty = false;
    // Zand (onder de bootjes) tot de golf er is
    const sandy = mode === "voor" || (mode === "golf" && Z.sand > 0 && Z.t < T1 + 1.6), xs = sandy ? ctxOf("sand", Z.shore) : ctxOf("sand", null);
    if (xs) { Z.drawSand(xs); if (!landed) stranded(xs, Z.P, mode === "golf" ? 99 : Z.t); }
    // Water, met het slib eronder
    if (silt) { silt.t += dt; if (silt.out) { silt.out += dt / 0.7; if (silt.out >= 1) silt = null; } }
    const wet = mode && mode !== "voor", box = wet ? Z.near : silt ? [silt.x - 1.1, silt.y - 1.1, silt.x + 1.1, silt.y + 1.1] : null, xw = ctxOf("water", box && silt ? join(box, silt) : box);
    if (xw) {
      const tile = el.board.querySelector(`.tile[data-tile="${wet ? ids[0] : silt.id}"]`);
      for (const k of ["dimmed", "dimmed-deep"]) el.water.classList.toggle(k, Boolean(tile?.classList.contains(k))); // lichtdans: net als de tegels donker
      if (wet) { Z.drawWater(xw, clock); life(xw, Z.P, fishK); }
      if (silt && silt.t > 0) { xw.globalAlpha = 1 - silt.out; drawSilt(xw, silt, silt.t); xw.globalAlpha = 1; }
    }
    const xf = ctxOf("fx", hi ? Z.box : null);
    if (xf) Z.drawWave(xf, dt);
  }
  const join = (b, s) => [Math.min(b[0], s.x - 1.1), Math.min(b[1], s.y - 1.1), Math.max(b[2], s.x + 1.1), Math.max(b[3], s.y + 1.1)];

  // ---------- Dreun en geluid (Web Audio, geen bestanden) ----------
  function shake() {
    el.table.animate([0, 1, -0.85, 0.65, -0.45, 0.25, -0.1, 0].map((v, i) => ({ transform: `translate(${v * 9 * (i % 2 ? 1 : -0.6)}px, ${v * 9}px)` })), { duration: 720, easing: "ease-out" });
  }
  // Aanzwellend gebulder tot de klap (T1), daarna bruisend water dat wegtrekt
  function roar() {
    if (!api.sound || el.quiet) return;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const a = audio, t = a.currentTime, len = 6, n = a.sampleRate * len | 0, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      s.buffer = buf; f.type = "lowpass";
      f.frequency.setValueAtTime(90, t); f.frequency.exponentialRampToValueAtTime(520, t + T1 - 0.05); f.frequency.exponentialRampToValueAtTime(3200, t + T1 + 0.1); f.frequency.exponentialRampToValueAtTime(400, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + T1 - 0.05); g.gain.exponentialRampToValueAtTime(0.6, t + T1 + 0.08); g.gain.exponentialRampToValueAtTime(0.12, t + T1 + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f).connect(g).connect(a.destination); s.start(t);
      const o = a.createOscillator(), h = a.createGain();
      o.frequency.setValueAtTime(70, t + T1); o.frequency.exponentialRampToValueAtTime(28, t + T1 + 0.8);
      h.gain.setValueAtTime(0.0001, t + T1); h.gain.exponentialRampToValueAtTime(0.6, t + T1 + 0.03); h.gain.exponentialRampToValueAtTime(0.0001, t + T1 + 1);
      o.connect(h).connect(a.destination); o.start(t + T1); o.stop(t + T1 + 1.1);
    } catch { /* geen geluid */ }
  }

  const api = { init, use, pick, omen, strike, skip, level, drain, setSilt, restore, stop, sound: true,
    hides: (id) => landed && Boolean(mode) && mode !== "zakt" && ids.includes(id), // geen schapen of vogels onder water
    // Zeevakken voor de kust zolang de zee weg is of de golf komt: bootjes blijven daar weg (js/boats.js)
    get dry() { return (mode === "voor" || mode === "golf") && Z ? Z.P.coast.map((c) => ({ x: c.x + c.nx * 0.866, y: c.y + c.ny * 0.866 })) : []; },
    get busy() { return mode === "golf"; }, get mode() { return mode; } };
  return api;
})();
