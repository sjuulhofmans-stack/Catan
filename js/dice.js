// Dobbelstenen: gooien vanuit de hoek van de speler, over de tafel rollen, blijven liggen, vervagen. Meer niet.
//
// Bewust ZONDER WebGL, three.js of schermvullende canvassen (die lieten de GPU vastlopen en Chrome crashen):
// - de baan van elke steen wordt vooraf uitgerekend met een kleine eigen natuurkunde (kubus met 8 ronde hoeken op
//   een vlakke tafel), een paar milliseconden per worp;
// - elke steen heeft een eigen canvasje ter grootte van de steen, met de processor getekend (willReadFrequently),
//   dat met een CSS-transform over het bord schuift. Na de worp verdwijnen de canvasjes uit de pagina.
// Het bord kiest de uitslag; de vlakken worden zo genummerd dat die waarde boven ligt.
// Het einde van een worp hangt aan een klok (setTimeout), niet aan het tekenen: een worp kan dus nooit blijven hangen.
//
// Maten: 1 = een steenbreedte. x = naar rechts, y = omhoog (naar de beamer), z = naar de onderkant van het scherm.
const Dice = (() => {
  const G = 140;            // zwaartekracht (steenbreedtes/s²): iets trager dan echt, leest beter op groot formaat
  const DT = 1 / 360, SUB = 6, FPS = 1 / (DT * SUB);
  const ROUND = 0.13, HALF = 0.5 - ROUND;
  const BOUNCE = 0.34, GRIP = 0.36;
  const BOX = 2.5;          // canvas per steen (steenbreedtes): ruimte voor draaien en hoogte
  const FADE_MS = 450;
  const rr = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- Natuurkunde ----------
  const CORNERS = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORNERS.push([x * HALF, y * HALF, z * HALF]);

  // Draaimatrix (rijen achter elkaar) uit een quaternion [x, y, z, w]
  function matrix([x, y, z, w]) {
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  }
  const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const norm = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
  function mix(a, b, u) {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    return norm(a.map((v, i) => v * (1 - u) + b[i] * s * u));
  }

  // Eén steen langs +x gooien met snelheid speed. Geeft beelden [{p, q}] (60 per s) of null als hij niet stil komt.
  function simulate(speed) {
    let px = 0, py = rr(1.2, 2.6), pz = 0;
    let vx = speed, vy = rr(0, 7), vz = rr(-1.5, 1.5);
    let q = norm([rr(-1, 1), rr(-1, 1), rr(-1, 1), rr(-1, 1)]);
    let wx = rr(-9, 9), wy = rr(-9, 9), wz = -Math.min(42, speed * rr(0.9, 1.5));
    const frames = [];
    let calm = 0;
    for (let n = 0; n < 5 / DT; n++) {
      if (n % SUB === 0) frames.push({ p: [px, py, pz], q });
      vy -= G * DT;
      const m = matrix(q);
      let deep = 0;
      if (py < 0.9) {
        const pts = [];
        for (const c of CORNERS) {
          const y = m[3] * c[0] + m[4] * c[1] + m[5] * c[2] - ROUND;
          if (py + y > 0) continue;
          deep = Math.max(deep, -(py + y));
          pts.push([m[0] * c[0] + m[1] * c[1] + m[2] * c[2], y, m[6] * c[0] + m[7] * c[1] + m[8] * c[2]]);
        }
        // Stoot per hoek (massa 1, traagheid 1/6): omhoog + wrijving langs de tafel
        for (let it = 0; it < 4; it++) for (const [x, y, z] of pts) {
          const vn = vy + wz * x - wx * z;
          if (vn >= 0) continue;
          const jn = (-(1 + (it === 0 && vn < -4 ? BOUNCE : 0)) * vn) / (1 + 6 * (x * x + z * z));
          vy += jn; wx -= 6 * z * jn; wz += 6 * x * jn;
          const tx = vx + wy * z - wz * y, tz = vz + wx * y - wy * x, vt = Math.hypot(tx, tz);
          if (vt < 1e-6) continue;
          const ux = tx / vt, uz = tz / vt, along = x * ux + z * uz;
          const jt = -Math.min(GRIP * jn, vt / (1 + 6 * (x * x + y * y + z * z - along * along)));
          const jx = ux * jt, jz = uz * jt;
          vx += jx; vz += jz;
          wx += 6 * y * jz; wy += 6 * (z * jx - x * jz); wz -= 6 * y * jx;
        }
      }
      px += vx * DT; pz += vz * DT; py += vy * DT + deep * 0.3;
      const d = mul([wx, wy, wz, 0], q);
      q = norm(q.map((v, i) => v + d[i] * DT * 0.5));
      const drag = deep > 0 ? 0.997 : 0.9998;
      wx *= drag; wy *= drag; wz *= drag;
      calm = vx * vx + vy * vy + vz * vz + wx * wx + wy * wy + wz * wz < 0.6 && py < 0.56 ? calm + 1 : 0;
      if (calm > 18) { frames.push({ p: [px, py, pz], q }); return flatten(frames); }
    }
    return null;
  }

  // Laatste beelden: precies vlak op tafel. Onthoudt welk vlak boven ligt (as 0-2, teken).
  function flatten(frames) {
    const end = frames[frames.length - 1], m = matrix(end.q);
    let axis = 0;
    for (let i = 1; i < 3; i++) if (Math.abs(m[3 + i]) > Math.abs(m[3 + axis])) axis = i;
    const sign = Math.sign(m[3 + axis]);
    const up = [m[axis] * sign, m[3 + axis] * sign, m[6 + axis] * sign];
    if (up[1] < 0.97) return null; // op een rand blijven staan
    const flat = mul(norm([-up[2], 0, up[0], 1 + up[1]]), end.q); // kortste draai van up naar recht omhoog
    const N = Math.min(8, frames.length);
    for (let k = 1; k <= N; k++) {
      const f = frames[frames.length - 1 - N + k];
      if (!f) continue;
      f.q = mix(f.q, flat, k / N);
      f.p = [f.p[0], f.p[1] + (0.5 - f.p[1]) * (k / N), f.p[2]];
    }
    frames.top = { axis, sign };
    return frames;
  }

  // Een baan die precies op (tx, tz) eindigt en uit de richting van de hoek (cx, cz) komt. Een worp op een vlakke
  // tafel blijft echt als je hem draait en verschuift, dus dat mag achteraf.
  function throwTo(tx, tz, cx, cz) {
    const need = Math.hypot(cx - tx, cz - tz) + 1.2; // tot net buiten beeld
    let speed = Math.sqrt(0.4 * G * need) * rr(0.95, 1.1), best = null, bestLen = 0;
    for (let i = 0; i < 14; i++) {
      const f = simulate(speed);
      if (!f) continue;
      const e = f[f.length - 1].p, len = Math.hypot(e[0], e[2]);
      if (len > bestLen) { best = f; bestLen = len; }
      if (len >= need && len < need * 1.35) { best = f; break; }
      speed *= clamp(Math.sqrt((need * 1.15) / Math.max(1, len)), 0.75, 1.4);
    }
    if (!best) return null;
    const e = best[best.length - 1].p;
    const turn = Math.atan2(tz - cz, tx - cx) - Math.atan2(e[2], e[0]);
    const c = Math.cos(turn), s = Math.sin(turn), qy = [0, Math.sin(-turn / 2), 0, Math.cos(turn / 2)];
    const all = best.map(({ p, q }) => {
      const x = p[0] - e[0], z = p[2] - e[2];
      return { p: [tx + x * c - z * s, p[1], tz + x * s + z * c], q: mul(qy, q) };
    });
    // Het stuk buiten beeld weglaten
    let from = 0;
    while (from < all.length - 2 && Math.hypot(all[from + 1].p[0] - tx, all[from + 1].p[2] - tz) > need) from++;
    const out = all.slice(from);
    out.top = best.top;
    return out;
  }

  // Hele worp: n stenen naast elkaar in dezelfde richting, zonder door elkaar heen te rollen
  function plan(n, corner, landR) {
    let best = null, bestGap = -1;
    for (let t = 0; t < 12 && bestGap < 1.3; t++) {
      const a = rr(0, Math.PI * 2), r = Math.sqrt(Math.random()) * landR * 0.4;
      const mx = Math.cos(a) * r, mz = Math.sin(a) * r;
      const l = Math.hypot(mx - corner.x, mz - corner.z) || 1, ux = (mx - corner.x) / l, uz = (mz - corner.z) / l;
      const paths = [];
      for (let i = 0; i < n; i++) {
        const side = (i - (n - 1) / 2) * rr(1.9, 2.5), along = rr(-0.9, 0.9);
        const ox = -uz * side, oz = ux * side;
        const f = throwTo(mx + ox + ux * along, mz + oz + uz * along, corner.x + ox, corner.z + oz);
        if (f) paths.push(f);
      }
      if (paths.length < n) continue;
      let gap = 9;
      const len = Math.max(...paths.map((f) => f.length));
      for (let k = 0; k < len; k++) for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
        const A = paths[i][Math.min(k, paths[i].length - 1)].p, B = paths[j][Math.min(k, paths[j].length - 1)].p;
        gap = Math.min(gap, Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]));
      }
      if (gap > bestGap) { best = paths; bestGap = gap; }
    }
    return best;
  }

  // ---------- Vlakken (één keer getekend, daarna hergebruikt) ----------
  const LOOKS = {
    rood: { body: "#c4161b", edge: "#a01116", pip: "#f2d21c" },
    geel: { body: "#f3cf0e", edge: "#cfa90a", pip: "#b81c17" },
    ivoor: { body: "#efe6d1", edge: "#cfc4a8" },                                    // gebeurtenissteen
    goud: { body: "#e09a12", edge: "#8f5a06", pip: "#3a1a06", shine: true },         // gouden dobbelsteen: opnieuw gegooid
    lava: { body: "#2b1a14", edge: "#1a0f0b", pip: "#ff8a1e", cracks: true },        // vulkaan
    kraken: { body: "#0f4a63", edge: "#08293b" },                                    // 1-3 kruis (mis), 4-6 Kraken (raak)
  };
  const TEX = 128, FACE = 0.465; // FACE = halve zijde van het vlakke deel
  const A = 0.25, M = 0.5, Z = 0.75;
  const PIPS = { 1: [[M, M]], 2: [[A, A], [Z, Z]], 3: [[A, A], [M, M], [Z, Z]], 4: [[A, A], [Z, A], [A, Z], [Z, Z]],
    5: [[A, A], [Z, A], [A, Z], [Z, Z], [M, M]], 6: [[A, A], [A, M], [A, Z], [Z, A], [Z, M], [Z, Z]] };
  const faces = new Map();

  // sharp: zo veel keer fijner getekend (voor een steen die uitvergroot wordt, zie lift)
  function face(look, v, sharp = 1) {
    const key = `${look}${v}x${sharp}`;
    if (faces.has(key)) return faces.get(key);
    const L = LOOKS[look], c = document.createElement("canvas");
    c.width = c.height = TEX * sharp;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.scale(sharp, sharp);
    x.fillStyle = L.body;
    x.beginPath(); x.roundRect(0, 0, TEX, TEX, TEX * 0.13); x.fill();
    if (L.shine) {
      const g = x.createLinearGradient(0, 0, TEX, TEX);
      [[0, "#b87708"], [0.3, "#f2b632"], [0.48, "#fff3bd"], [0.62, "#f0b02a"], [1, "#b06f06"]].forEach(([o, c]) => g.addColorStop(o, c));
      x.fillStyle = g; x.fill();
      x.strokeStyle = "#fff0b0"; x.lineWidth = TEX * 0.035; x.beginPath(); x.roundRect(TEX * 0.05, TEX * 0.05, TEX * 0.9, TEX * 0.9, TEX * 0.1); x.stroke();
    }
    if (L.cracks) { x.save(); x.clip(); cracks(x); x.restore(); }
    if (look === "ivoor") eventFace(x, v);
    else if (look === "kraken") krakenFace(x, v);
    else for (const [u, w] of PIPS[v]) {
      const px = u * TEX, py = w * TEX, r = TEX * 0.09;
      x.fillStyle = L.pip; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
      x.strokeStyle = "rgba(0,0,0,.3)"; x.lineWidth = r * 0.2; x.beginPath(); x.arc(px, py, r * 0.92, Math.PI, Math.PI * 1.9); x.stroke();
    }
    faces.set(key, c);
    return c;
  }

  function cracks(x) {
    x.lineCap = x.lineJoin = "round";
    for (let k = 0; k < 6; k++) {
      let px = rr(0, TEX), py = rr(0, TEX), a = rr(0, 7);
      const p = new Path2D(); p.moveTo(px, py);
      for (let s = 0; s < 6; s++) { a += rr(-0.8, 0.8); px += Math.cos(a) * TEX * 0.07; py += Math.sin(a) * TEX * 0.07; p.lineTo(px, py); }
      x.strokeStyle = "rgba(255,80,20,.55)"; x.lineWidth = 2.6; x.stroke(p);
      x.strokeStyle = "rgba(255,200,90,.8)"; x.lineWidth = 0.9; x.stroke(p);
    }
  }

  // Krakensteen: kruis = hij slaat mis, lichtgevende Kraken = de boot gaat de diepte in; ontwerp 100×100
  function krakenFace(x, v) {
    x.save();
    x.scale(TEX / 100, TEX / 100); x.lineCap = x.lineJoin = "round";
    const P = (d, w, c) => { x.strokeStyle = c; x.lineWidth = w; x.stroke(new Path2D(d)); };
    if (v <= 3) {
      const d = "M29 29L71 71M71 29L29 71";
      P(d, 21, "#062030"); P(d, 13, "#f3e3c2");
    } else {
      const arms = "M43 50C38 68 24 62 20 76M47 54C46 72 36 72 37 86M53 54C54 72 64 72 63 86M57 50C62 68 76 62 80 76";
      x.fillStyle = "#1d86a3"; x.beginPath(); x.arc(50, 48, 42, 0, 7); x.fill();
      P(arms, 13, "#062030"); P(arms, 7.5, "#aef8ff");
      x.beginPath(); x.ellipse(50, 35, 20, 23, 0, 0, 7); x.fillStyle = "#aef8ff"; x.fill(); x.strokeStyle = "#062030"; x.lineWidth = 3; x.stroke();
      x.fillStyle = "#062030"; for (const u of [42, 58]) { x.beginPath(); x.ellipse(u, 41, 4.5, 6, 0, 0, 7); x.fill(); }
    }
    x.restore();
  }

  // Gebeurtenissteen (Burchten en Barbaren, ontwerp "Ivoor"): 1-3 schip, 4 poort blauw, 5 groen, 6 geel; ontwerp 100×100
  const GATE = { 4: "#2d63c8", 5: "#2f8f46", 6: "#e0a91b" };
  function eventFace(x, v) {
    x.save();
    x.translate(TEX * 0.06, TEX * 0.06); x.scale((TEX * 0.88) / 100, (TEX * 0.88) / 100);
    x.lineCap = x.lineJoin = "round";
    const P = (d, fill, stroke, w, alpha = 1) => {
      const p = new Path2D(d);
      x.globalAlpha = alpha;
      if (fill) { x.fillStyle = fill; x.fill(p); }
      if (stroke) { x.strokeStyle = stroke; x.lineWidth = w; x.stroke(p); }
    };
    const circ = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    if (v <= 3) {
      const h = "#191614", o = "#000", sail = "M29 26H71Q74 42 71 57H29Q26 42 29 26Z";
      P("M10 86q10-5 20 0t20 0 20 0 20 0", null, "#3a6f98", 3, 0.75);
      P("M50 22V64", null, o, 3.4);
      P(sail, h); P("M36 26.5h8V56.5h-8ZM56 26.5h8V56.5h-8Z", "#c8372d"); P(sail, null, o, 2.4);
      P("M12 60Q50 70 88 60Q84 76 50 78Q17 76 12 60Z", h, o, 2.6);
      P("M85 61Q94 50 90 38Q88 32 82 33Q80 37 85 40Q88 48 82 56", h, o, 2.4);
      P("M15 61Q7 52 11 42Q14 38 17 42Q14 49 19 56", h, o, 2.4);
      for (const cx of [26, 37, 48, 59, 70]) P(circ(cx, 66.5, 4), "#d9a21b", o, 1.6);
    } else {
      const f = GATE[v], o = "#2a1208";
      P("M26 82V34h48v48Z", f, o, 2.8);
      for (const mx of [26, 39.5, 52.5, 65]) P(`M${mx} 24h9v11h-9Z`, f, o, 2.4);
      P("M28 33.6h44", null, f, 3);
      P("M38 82V58A12 12 0 0 1 62 58V82Z", o, o, 2.4);
      P("M44 50v32M50 47v35M56 50v32M38.5 64h23M38 73h24", null, "#b8ad98", 2);
      P("M30 46h8M62 46h8M30 58h4M66 58h4", null, o, 1.6, 0.45);
    }
    x.restore();
  }

  // ---------- Tekenen ----------
  const LIGHT = [-0.45, 0.79, -0.41];

  // Omhullende van de geprojecteerde hoeken (het silhouet van de steen)
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => {
      const h = [];
      for (const p of list) {
        while (h.length > 1) {
          const a = h[h.length - 2], b = h[h.length - 1];
          if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(p);
      }
      h.pop();
      return h;
    };
    return [...half(pts), ...half([...pts].reverse())];
  }

  // Steen d in stand (p, q). lx/lz: hoe schuin je hem ziet (verder van het midden = iets meer zijkant)
  function draw(d, p, q) {
    const T = cur, m = matrix(q);
    const lx = clamp(p[0] / T.halfW, -1.2, 1.2) * 0.2, lz = clamp(p[2] / T.halfW, -1.2, 1.2) * 0.2;
    const high = Math.max(0, p[1] - 0.5), s = T.unit * (1 + Math.min(high, 4) * 0.05) * T.dpr;
    const x = d.ctx, mid = d.el.width / 2;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, d.el.width, d.el.height);
    x.translate(mid, mid);
    const flat = (a, b, c) => [(a + b * lx) * s, (c + b * lz) * s];
    const pts = hull(CORNERS.map((c) => flat(m[0] * c[0] + m[1] * c[1] + m[2] * c[2], m[3] * c[0] + m[4] * c[1] + m[5] * c[2], m[6] * c[0] + m[7] * c[1] + m[8] * c[2])));
    const L = LOOKS[d.look];
    x.fillStyle = x.strokeStyle = L.edge;
    x.lineJoin = "round"; x.lineWidth = ROUND * 2 * s;
    x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); x.stroke();
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const n = [m[ax] * sg, m[3 + ax] * sg, m[6 + ax] * sg];
      const u = (ax + 1) % 3, w = (ax + 2) % 3;
      const U = flat(m[u], m[3 + u], m[6 + u]), W = flat(m[w] * sg, m[3 + w] * sg, m[6 + w] * sg);
      if (n[1] + n[0] * -lx + n[2] * -lz <= 0.02) continue; // achterkant
      const C = flat(n[0] * 0.5, n[1] * 0.5, n[2] * 0.5);
      const k = (2 * FACE) / TEX;
      x.setTransform(-U[0] * k, -U[1] * k, W[0] * k, W[1] * k, mid + C[0] + (U[0] - W[0]) * FACE, mid + C[1] + (U[1] - W[1]) * FACE);
      x.drawImage(face(d.look, d.faces[ax * 2 + (sg > 0 ? 1 : 0)], T.sharp), 0, 0, TEX, TEX);
      const light = clamp(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2], 0, 1);
      const dark = 0.55 * (1 - Math.min(1, light / 0.79));
      if (dark > 0.01) { x.fillStyle = `rgba(20,8,4,${dark.toFixed(3)})`; x.beginPath(); x.roundRect(0, 0, TEX, TEX, TEX * 0.13); x.fill(); }
    }
    const size = d.el.width / T.dpr;
    d.el.style.transform = `translate3d(${T.cx + (p[0] + high * lx) * T.unit - size / 2}px,${T.cy + (p[2] + high * lz) * T.unit - size / 2}px,0)`;
    // Schaduw op tafel: schuift weg van het licht en wordt vager als de steen hoger is
    const off = 0.07 + high * 0.3;
    d.shadow.style.transform = `translate3d(${T.cx + (p[0] + off) * T.unit - size / 2}px,${T.cy + (p[2] + off) * T.unit - size / 2}px,0)`;
    d.shadow.style.opacity = clamp(0.75 - high * 0.17, 0.15, 0.75).toFixed(2);
  }

  // ---------- Worp ----------
  let layer = null;
  let cur = null;           // lopende of liggende worp

  // Vlakken nummeren: want boven, 7 - want onder, de rest eromheen
  function numbering({ axis, sign }, want) {
    const f = Array(6), rest = [1, 2, 3].filter((v) => v !== want && 7 - v !== want);
    f[axis * 2 + (sign > 0 ? 1 : 0)] = want;
    f[axis * 2 + (sign > 0 ? 0 : 1)] = 7 - want;
    for (let a = 0; a < 3; a++) if (a !== axis) { const v = rest.pop(); f[a * 2] = v; f[a * 2 + 1] = 7 - v; }
    return f;
  }

  // o: values [1-6, …] (derde = gebeurtenissteen), look ("lava" | "kraken": één bijzondere steen), unit (px per steen), cx/cy (midden van het bord, px),
  // corner {x, y} (schermhoek van de speler, px), landR (px), onLanded. false = kon niet gooien.
  function roll(o) {
    clear();
    layer = layer || document.getElementById("dice-layer");
    const u = o.unit;
    if (!layer || !(u > 0)) return false;
    const paths = plan(o.values.length, { x: (o.corner.x - o.cx) / u, z: (o.corner.y - o.cy) / u }, o.landR / u);
    if (!paths) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1), size = Math.ceil(u * BOX);
    const T = cur = { unit: u, cx: o.cx, cy: o.cy, dpr, halfW: innerWidth / 2 / u, dice: [], raf: 0, timer: 0, t0: null, landed: false };
    const shadows = paths.map(() => part("div", "die-shadow", size)); // eerst alle schaduwen: die liggen onder elke steen
    paths.forEach((path, i) => T.dice.push(makeDie(size, dpr, shadows[i], path, o.look ?? ["rood", "geel", "ivoor"][i], o.values[i])));
    run(T, o);
    return true;
  }

  function part(tag, cls, size) {
    const el = document.createElement(tag);
    el.className = cls; el.style.width = el.style.height = `${size}px`;
    layer.append(el);
    return el;
  }
  function makeDie(size, dpr, shadow, path, look, value) {
    const el = part("canvas", "die", size);
    el.width = el.height = Math.round(size * dpr);
    return { el, ctx: el.getContext("2d", { willReadFrequently: true }), shadow, path, look, faces: numbering(path.top, value) };
  }

  // Gouden dobbelsteen: liggende steen i gaat weg en rolt als gouden steen opnieuw vanuit de hoek van de speler; de andere
  // blijven liggen. o: value, corner, landR, onLanded (zoals bij roll). false = kon niet.
  function again(i, o) {
    const T = cur, old = T?.landed ? T.dice[i] : null;
    if (!old) return false;
    const u = T.unit, others = T.dice.filter((d) => d !== old).map((d) => d.path[d.path.length - 1].p);
    // De baan die het ruimst langs de liggende stenen gaat
    let path = null, most = -1;
    for (let t = 0; t < 20 && most < 1.5; t++) {
      const p = plan(1, { x: (o.corner.x - T.cx) / u, z: (o.corner.y - T.cy) / u }, (o.landR * 1.6) / u)?.[0];
      if (!p) continue;
      const gap = Math.min(9, ...p.flatMap((f) => others.map((q) => Math.hypot(f.p[0] - q[0], f.p[1] - q[1], f.p[2] - q[2]))));
      if (gap > most) { path = p; most = gap; }
    }
    if (!path) return false;
    const size = Math.ceil(u * BOX);
    for (const el of [old.el, old.shadow]) el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 250, fill: "forwards" });
    setTimeout(() => { old.el.width = old.el.height = 0; old.el.remove(); old.shadow.remove(); }, 260);
    const shadow = part("div", "die-shadow goud", size);
    layer.prepend(shadow);
    T.dice[i] = makeDie(size, T.dpr, shadow, path, "goud", o.value);
    Object.assign(T, { landed: false, t0: null });
    run(T, { values: [o.value], onLanded: o.onLanded });
    return true;
  }

  // De stenen die nog niet stilliggen laten rollen
  function run(T, o) {
    const secs = (Math.max(...T.dice.filter((d) => !d.still).map((d) => d.path.length)) - 1) / FPS;
    const show = (t) => T.dice.forEach((d) => {
      const f = Math.min(t * FPS, d.path.length - 1), i = Math.min(Math.floor(f), d.path.length - 2), k = f - i;
      if (d.still) return;
      const a = d.path[i], b = d.path[i + 1];
      draw(d, a.p.map((v, j) => v + (b.p[j] - v) * k), mix(a.q, b.q, k));
      d.still = f >= d.path.length - 1;
    });
    const land = () => {
      if (T.landed || cur !== T) return;
      T.landed = true;
      cancelAnimationFrame(T.raf); clearTimeout(T.timer);
      try { show(secs); } catch (err) { console.warn("Dobbelsteen tekenen mislukt:", err); } // de uitslag telt altijd
      window.dispatchEvent(new CustomEvent("dice-result", { detail: { values: o.values, ms: Math.round(secs * 1000) } }));
      o.onLanded?.();
    };
    const tick = (now) => {
      if (cur !== T || T.landed) return;
      if (T.t0 == null) T.t0 = now;
      const t = (now - T.t0) / 1000;
      if (t >= secs) { land(); return; }
      show(t);
      T.raf = requestAnimationFrame(tick);
    };
    show(0);
    T.raf = requestAnimationFrame(tick);
    T.timer = setTimeout(land, secs * 1000 + 400); // ook als het tabblad niet tekent: het spel gaat door
  }

  // Liggende steen i uit de worp halen, k keer zo groot opnieuw getekend (de rest vervaagt straks gewoon).
  // -> { el (canvas, nog niet op de pagina), size (px), x, y (midden, px), unit (px per steen) } of null
  function lift(i, k) {
    const T = cur, d = T?.landed ? T.dice[i] : null;
    if (!d) return null;
    const { p, q } = d.path[d.path.length - 1], size = Math.ceil(T.unit * BOX * k), el = document.createElement("canvas");
    el.width = el.height = Math.round(size * T.dpr);
    el.style.width = el.style.height = `${size}px`;
    cur = { ...T, unit: T.unit * k, sharp: 3 };
    draw({ ...d, el, ctx: el.getContext("2d", { willReadFrequently: true }), shadow: { style: {} } }, p, q);
    cur = T;
    T.dice.splice(i, 1);
    d.el.width = d.el.height = 0; d.el.remove(); d.shadow.remove();
    return { el, size, x: T.cx + p[0] * T.unit, y: T.cy + p[2] * T.unit, unit: T.unit };
  }

  // Vervagen en opruimen; daarna onGone (niet als er intussen opnieuw gegooid of opgeruimd is)
  function fade(onGone) {
    const T = cur;
    if (!T) { onGone?.(); return; }
    for (const d of T.dice) for (const el of [d.el, d.shadow]) el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-in", fill: "forwards" });
    T.timer = setTimeout(() => { if (cur === T) { clear(); onGone?.(); } }, FADE_MS);
  }

  function clear() {
    if (!cur) return;
    cancelAnimationFrame(cur.raf); clearTimeout(cur.timer);
    for (const d of cur.dice) { d.el.width = d.el.height = 0; d.el.remove(); d.shadow.remove(); }
    cur = null;
  }

  // Vlakken alvast tekenen en de natuurkunde één keer draaien, zodat de eerste worp niet hapert
  function warmup() {
    for (const look of ["rood", "geel", "ivoor", "goud"]) for (let v = 1; v <= 6; v++) face(look, v);
    for (let v = 1; v <= 3; v++) face("ivoor", v, 3); // schip, uitvergroot (js/ship-leap.js)
    for (let i = 0; i < 3; i++) plan(3, { x: -17, z: 10 }, 6);
  }

  return { roll, again, fade, clear, lift, warmup, get busy() { return Boolean(cur); }, debug: { plan, simulate } };
})();
