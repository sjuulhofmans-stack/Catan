// De Slapende Reus (eigen regel): een kleireus die steen geeft en bij elke 7 onrustiger slaapt (1 = oog open, 2 = arm
// los). Bij de derde 7 staat hij op en husselt hij de fiches van de tegels om hem heen; daarna slaapt hij weer in.
// Om en om "Stampvoeten" en "Vuistslagen". Gekozen uit https://claude.ai/artifact/D8QdCQfddVYnz5tEUxBW7H (daar staan de
// andere reuzen en ontwakingen nog). De tegelplaatjes reus_<1-6>.webp zijn de slapende reus (editor, host, begin);
// in het spel ligt daar per reus een levende versie op: lijf in #reusnap (onder de fiches), armen in #reusarm (erboven).
// Wakker: canvas #reuslaag (tegels, stof; onder de stukken) en #reusfx (reus en fiches; boven de stukken), 0x0 in rust.
// Het omwisselen van de getallen doet main.js (sectie "Slapende Reus") als wake() klaar is.
const Reus = (() => {
  const TAU = Math.PI * 2, HX = Math.sqrt(3) / 2, W = 2.008, H = 2 * HX * 1.004;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const io = (x) => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const back = (x) => { x = cl(x) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; };
  const mix = (a, b, k) => a + (b - a) * k;
  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---------- Bouwstenen ----------
  const hexPath = (c, x = 0, y = 0, r = 1) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)); c.closePath(); };
  const puffs = new Map();
  function puff(rgb) { // zacht bolletje, één keer getekend per kleur
    if (!puffs.has(rgb)) {
      const p = document.createElement("canvas"); p.width = p.height = 96;
      const c = p.getContext("2d"), g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.35, `rgba(${rgb},.62)`); g.addColorStop(0.7, `rgba(${rgb},.18)`); g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g; c.fillRect(0, 0, 96, 96); puffs.set(rgb, p);
    }
    return puffs.get(rgb);
  }
  function blob(c, x, y, r, rgb, a, add) {
    if (a <= 0.004 || r <= 0) return;
    const ga = c.globalAlpha, op = c.globalCompositeOperation;
    c.globalAlpha = ga * Math.min(1, a); if (add) c.globalCompositeOperation = "lighter";
    c.drawImage(puff(rgb), x - r, y - r, 2 * r, 2 * r);
    c.globalAlpha = ga; c.globalCompositeOperation = op;
  }
  function token(c, n, x, y, s = 1, a = 1) { // zelfde fiche als renderToken in board.js
    if (!n || a <= 0.01) return;
    const hot = n === 6 || n === 8, p = 6 - Math.abs(7 - n);
    c.save(); c.globalAlpha *= a; c.translate(x, y); c.scale(s, s);
    c.fillStyle = "rgba(0,0,0,.38)"; c.beginPath(); c.arc(0.025, 0.04, 0.3, 0, TAU); c.fill();
    c.fillStyle = "#efe0bd"; c.strokeStyle = "#6b4a26"; c.lineWidth = 0.024; c.beginPath(); c.arc(0, 0, 0.3, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = hot ? "#a3261c" : "#2b2116";
    for (let k = 0; k < p; k++) { c.beginPath(); c.arc((k - (p - 1) / 2) * 0.05, 0.165, 0.017, 0, TAU); c.fill(); }
    c.scale(0.01, 0.01); c.font = `700 ${hot ? 30 : 27}px Georgia, "Times New Roman", serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(n, 0, -2.2);
    c.restore();
  }
  function pit(c, x, y, a) { // kuil van donkere aarde waar een tegel lag
    if (a <= 0.01) return;
    c.save(); c.globalAlpha *= a; const g = c.createRadialGradient(x, y, 0.1, x, y, 1);
    g.addColorStop(0, "#2c1c10"); g.addColorStop(0.75, "#1c1109"); g.addColorStop(1, "#0d0704");
    hexPath(c, x, y, 1); c.fillStyle = g; c.fill(); c.clip();
    c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 0.22; hexPath(c, x - 0.05, y - 0.07, 1.02); c.stroke();
    c.strokeStyle = "#6b4a2b"; c.lineWidth = 0.035; hexPath(c, x, y, 0.995); c.stroke();
    c.restore();
  }
  // ---------- De Kleireus: losse onderdelen (assets/reus/deel.webp) in een houding ----------
  const EYE = "255,170,50", DUST = "215,135,90", BITS = ["#b75a2f", "#8a3c1e", "#f0a26c", "#5a2210"];
  // onderdelen op het vel: [x, y, px, breedte in tegelstralen]
  const PART = { H: [0, 0, 448, 0.72], T: [448, 0, 448, 1.06], hand: [896, 0, 224, 0.4], foot: [896, 224, 224, 0.44], l0: [1120, 0, 224, 0.34], l1: [1120, 224, 224, 0.34] };
  const EX = 0.3, EY = -0.1; // ogen op het hoofd
  // Houding: H hoofd, T romp, L/R handen (links/rechts in beeld), F/G voeten: [x, y, schaal, draai]; K fiche; bow = bocht van de armen
  const LIE = { H: [0, -0.47, 0.92, 0], T: [0, 0.1, 0.86, 0], L: [-0.42, -0.62, 0.85, 2.5], R: [0.42, -0.62, 0.85, -2.5], F: [-0.33, 0.69, 0.8, 0.35], G: [0.33, 0.69, 0.8, -0.35], K: [0, 0], bow: 0.3 }; // slaapt met zijn handen achter zijn hoofd
  const UP = { H: [0, -0.5, 1.12, 0], T: [0, 0.02, 0.92, 0], L: [-0.78, 0.2, 1.08, 0.15], R: [0.78, 0.2, 1.08, -0.15], F: [-0.27, 0.6, 0.9, 0.12], G: [0.27, 0.6, 0.9, -0.12], K: [0, 0.06], bow: 0.16 };
  const SIZE = 1.7; // zo groot is hij als hij staat
  const lerp = (A, B, k) => { const o = {}; for (const q in A) o[q] = Array.isArray(A[q]) ? A[q].map((v, i) => mix(v, B[q][i], k)) : mix(A[q], B[q], k); return o; };
  const copy = (P) => lerp(P, P, 0);
  function part(c, S, name, x, y, s, rot, flip) {
    const [sx, sy, px, w] = PART[name];
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(flip ? -s : s, s); c.drawImage(S, sx, sy, px, px, -w / 2, -w / 2, w, w); c.restore();
  }
  function chain(c, S, x0, y0, x1, y1, bow, s0, s1) { // arm of been: vier keien langs een gebogen lijn
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, mx = (x0 + x1) / 2 - dy / L * bow, my = (y0 + y1) / 2 + dx / L * bow, n = Math.max(3, Math.min(9, Math.round(L / 0.16)));
    for (let i = 0; i < n; i++) { const k = (i + 0.35) / n, q = 1 - k; part(c, S, i % 2 ? "l0" : "l1", q * q * x0 + 2 * q * k * mx + k * k * x1, q * q * y0 + 2 * q * k * my + k * k * y1, mix(s0, s1, k), i * 1.7 * (i % 2), false); }
  }
  function eye(c, x, y, r, open, col, look) {
    c.save(); c.translate(x, y);
    if (open < 0.06) { c.strokeStyle = "rgba(8,6,4,.9)"; c.lineWidth = r * 0.28; c.lineCap = "round"; c.beginPath(); c.moveTo(-r, -r * 0.1); c.quadraticCurveTo(0, r * 0.75, r, -r * 0.1); c.stroke(); c.restore(); return; }
    blob(c, 0, 0, r * 3, col, 0.6 * open, true); c.scale(1, Math.min(1.1, open));
    c.fillStyle = "#0b0704"; c.beginPath(); c.ellipse(0, 0, r * 1.12, r * 1.02, 0, 0, TAU); c.fill();
    c.fillStyle = `rgb(${col})`; c.beginPath(); c.ellipse(0, 0, r * 0.94, r * 0.84, 0, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.ellipse(0, -r * 0.1, r * 0.6, r * 0.5, 0, 0, TAU); c.fill();
    c.fillStyle = "#160c04"; c.beginPath(); c.arc(look[0] * r * 0.42, look[1] * r * 0.3, r * 0.4, 0, TAU); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(look[0] * r * 0.42 - r * 0.14, look[1] * r * 0.3 - r * 0.16, r * 0.12, 0, TAU); c.fill(); c.restore();
  }
  /* De reus in zijn eigen ruimte (0,0 = midden van de tegel). Volgorde: benen, romp, fiche, mid() (losse fiches in de
     lucht), hoofd en als laatste altijd de armen: die komen dus nooit onder een cijfer (gebruikerswens).
     o.only: "body" = alles onder de armen, "arms" = alleen de armen (twee lagen rond de fiches van het bord) */
  function giant(c, S, P, o = {}) {
    const lift = o.lift ?? 0, eyes = o.eyes ?? [0, 0], look = o.look ?? [0, 0], mouth = o.mouth ?? 0;
    const ts = P.T[2], ca = Math.cos(P.T[3]), sa = Math.sin(P.T[3]), at = (x, y) => [P.T[0] + (x * ca - y * sa) * ts, P.T[1] + (x * sa + y * ca) * ts];
    if (o.only !== "arms") {
      if (lift > 0) for (const [q, r] of [[P.T, 0.62], [P.H, 0.42], [P.L, 0.26], [P.R, 0.26], [P.F, 0.27], [P.G, 0.27]]) blob(c, q[0] + lift * 0.2, q[1] + lift * 0.3, r * q[2] * (1.3 + lift * 0.3), "0,0,0", 0.62);
      for (const [q, x, flip] of [[P.F, -0.17, true], [P.G, 0.17, false]]) { const [hx, hy] = at(x, 0.32); chain(c, S, hx, hy, q[0], q[1], flip ? 0.1 : -0.1, 0.85, 0.75); part(c, S, "foot", ...q, flip); }
      part(c, S, "T", ...P.T, false);
      if (o.num) token(c, o.num, P.K[0], P.K[1], o.tokS ?? 1);
      o.mid?.();
      head(c, S, P.H, eyes, look, mouth);
      for (const [q, flip] of [[P.F, true], [P.G, false]]) if (q[2] > 1.05) part(c, S, "foot", ...q, flip); // opgetilde voet ligt bovenop
    }
    if (o.only === "body") return;
    for (const [q, x, flip] of [[P.L, -0.44, true], [P.R, 0.44, false]]) { const [hx, hy] = at(x, -0.22); chain(c, S, hx, hy, q[0], q[1], flip ? -P.bow : P.bow, 0.9, 0.7); part(c, S, "hand", ...q, flip); }
  }
  function head(c, S, H0, eyes, look, mouth) {
    c.save(); c.translate(H0[0], H0[1]); c.rotate(H0[3]); c.scale(H0[2], H0[2]);
    const w = PART.H[3]; c.drawImage(S, 0, 0, 448, 448, -w / 2, -w / 2, w, w);
    const h = w / 2;
    eye(c, -EX * h, EY * h, 0.052, eyes[0], EYE, look); eye(c, EX * h, EY * h, 0.052, eyes[1], EYE, look);
    if (mouth > 0.02) { const my = 0.5 * h; c.fillStyle = "#120603"; c.beginPath(); c.ellipse(0, my, 0.075 + 0.045 * mouth, 0.012 + 0.085 * mouth, 0, 0, TAU); c.fill();
      c.fillStyle = "#7a1f1a"; c.beginPath(); c.ellipse(0, my + 0.045 * mouth, 0.055 + 0.02 * mouth, 0.035 * mouth, 0, 0, TAU); c.fill();
      c.fillStyle = "#e9dcc0"; for (const x of [-0.045, 0.045]) { c.beginPath(); c.moveTo(x - 0.016, my - 0.078 * mouth); c.lineTo(x + 0.016, my - 0.078 * mouth); c.lineTo(x, my - 0.03 * mouth); c.fill(); } }
    c.restore();
  }

  // ---------- Slapen: m = onrust 0..2 (mag tussen twee standen in liggen) ----------
  function sleepPose(m, t) {
    const P = copy(LIE), br = Math.sin(t * 1.25), k = sm(1, 2, m);
    P.T[2] *= 1 + 0.018 * br * (1 - Math.min(1, m) * 0.3); P.H[1] += 0.008 * br;
    if (k > 0) { const q = [0.8 + Math.sin(t * 2.3) * 0.05, -0.18 + Math.sin(t * 2.3 + 1) * 0.045, 1, -0.6 + Math.sin(t * 4.1) * 0.2]; P.R = P.R.map((x, i) => mix(x, q[i], io(k))); } // zijn arm komt los en krabt
    return P;
  }
  const blink = (t, ph, per) => { const k = (t + ph) % per; return k < 0.24 ? Math.abs(k - 0.12) / 0.12 : 1; };
  // only = "body" (onder de fiches) of "arms" (erboven); de Z'jes gaan met de armen mee
  function sleep(c, S, m, t, only) {
    const a = sm(0.2, 1, m), b = sm(1.2, 2, m), P = sleepPose(m, t), look = [Math.sin(t * 0.8) * cl(Math.sin(t * 0.31) * 3, -1, 1), Math.sin(t * 0.5) * 0.6];
    giant(c, S, P, { eyes: [b * 0.55 * blink(t, 1, 4.1), a * (0.7 + 0.3 * b) * blink(t, 0, 5.3)], look, only });
    if (only !== "arms") return;
    const [hx, hy] = P.H, z = 1 - sm(1, 2, m); // Z'jes, tot hij echt onrustig wordt
    if (z > 0.01) for (let i = 0; i < 3; i++) { const k = (t * 0.2 + i / 3) % 1, e = Math.sin(Math.PI * k) * z, x = hx + 0.2 + k * 0.32 + Math.sin(k * 7 + i) * 0.03, y = hy - 0.02 - k * 0.36; c.save(); c.globalAlpha *= e; c.translate(x, y); c.rotate(0.2); const q = 0.055 + 0.07 * k; c.lineJoin = "round"; for (const [col, w] of [["rgba(20,12,6,.75)", 0.42], ["#fff8e2", 0.22]]) { c.strokeStyle = col; c.lineWidth = q * w; c.beginPath(); c.moveTo(-q / 2, -q / 2); c.lineTo(q / 2, -q / 2); c.lineTo(-q / 2, q / 2); c.lineTo(q / 2, q / 2); c.stroke(); } c.restore(); }
  }

  // ---------- Effecten ----------
  function dust(c, x, y, t, rgb, r0 = 0.5, pow = 1, dur = 1.1) { if (t < 0 || t > dur) return; const k = t / dur, e = 1 - (1 - k) ** 3; for (let i = 0; i < 22; i++) { const a = i / 22 * TAU + Math.sin(i * 5) * 0.12, r = r0 + e * (0.7 + 0.2 * Math.sin(i * 7)) * pow; blob(c, x + Math.cos(a) * r, y + Math.sin(a) * r, (0.13 + e * 0.24) * pow, rgb, 0.62 * (1 - k)); } }
  function shock(c, x, y, t, r1 = 2.6, dur = 0.8, w = 0.11) { if (t < 0 || t > dur) return; const k = t / dur; for (const [col, q] of [[`rgba(255,240,200,${0.8 * (1 - k)})`, 1], [`rgba(90,55,20,${0.35 * (1 - k)})`, 0.9]]) { c.strokeStyle = col; c.lineWidth = w * (1 - k) + 0.01; c.beginPath(); c.arc(x, y, (0.35 + r1 * (1 - (1 - k) ** 2)) * q, 0, TAU); c.stroke(); } }
  function bits(R, n, cols) { return Array.from({ length: n }, () => ({ a: R() * TAU, v: 0.6 + R() * 1.7, r: 0.025 + R() * 0.05, w: (R() - 0.5) * 12, col: cols[Math.floor(R() * cols.length)], l: 0.7 + R() * 0.7 })); }
  function drawBits(c, L, x, y, t, r0 = 0.4) { if (t < 0) return; for (const p of L) { const k = t / p.l; if (k > 1) continue; const d = r0 + p.v * k, h = Math.sin(Math.PI * k) * p.v * 0.35, X = x + Math.cos(p.a) * d, Y = y + Math.sin(p.a) * d; c.save(); c.globalAlpha *= 1 - k ** 4; c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.arc(X + h * 0.2, Y + h * 0.35, p.r, 0, TAU); c.fill(); c.translate(X, Y - h * 0.3); c.rotate(p.w * t); c.scale(1 + h, 1 + h); c.fillStyle = p.col; c.beginPath(); for (let i = 0; i < 5; i++) c.lineTo(Math.cos(i * 1.257) * p.r * (i % 2 ? 1 : 0.75), Math.sin(i * 1.257) * p.r); c.closePath(); c.fill(); c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = 0.008; c.stroke(); c.restore(); } }
  // fiche in de lucht: h = hoogte, f = kanteling
  function chip(c, n, x, y, h = 0, f = 1, s = 1) { if (h > 0.02) blob(c, x + h * 0.3, y + h * 0.5, 0.34 * s * (1 + h * 0.2), "0,0,0", 0.5 / (1 + h * 0.6)); c.save(); c.translate(x, y); const q = s * (1 + h * 0.42); c.scale(q * Math.max(0.08, Math.abs(f)), q); if (f < 0) { c.fillStyle = "#8a6236"; c.strokeStyle = "#4e3519"; c.lineWidth = 0.03; c.beginPath(); c.arc(0, 0, 0.3, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0, 0.19, 0, TAU); c.stroke(); } else token(c, n, 0, 0); c.restore(); }
  function hopTile(c, b, h, flip = 1) { // tegel springt los uit het bord (alleen het plaatje)
    if (!b.img || h <= 0.004 && flip === 1) return;
    pit(c, b.x, b.y, 1); for (let i = 0; i < 3; i++) { hexPath(c, b.x + h * 0.35, b.y + h * 0.5, 0.97 + i * 0.04); c.fillStyle = "rgba(0,0,0,.16)"; c.fill(); }
    c.save(); c.translate(b.x, b.y - h * 0.08); c.scale((1 + h * 0.3) * Math.max(0.03, Math.abs(flip)), 1 + h * 0.3); if (flip < 0) { hexPath(c); c.fillStyle = "#6b4826"; c.fill(); hexPath(c, 0, 0, 0.8); c.strokeStyle = "#4a2f16"; c.lineWidth = 0.05; c.stroke(); } else c.drawImage(b.img, -W / 2, -H / 2, W, H); c.restore();
  }
  const pos = (A, B, k) => ({ x: mix(A.x, B.x, k), y: mix(A.y, B.y, k) });
  // wegbocht: om de reus heen in plaats van er dwars doorheen
  const around = (C, A, B, k, bulge = 0.5) => { const a = Math.atan2(A.y - C.y, A.x - C.x); let d = Math.atan2(B.y - C.y, B.x - C.x) - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; const r = Math.hypot(A.x - C.x, A.y - C.y) + bulge * Math.sin(Math.PI * k), g = a + d * k; return { x: C.x + Math.cos(g) * r, y: C.y + Math.sin(g) * r }; };

  // ---------- Twee ontwakingen, om en om ----------
  // G = { C, nb: [{ x, y, num, img, to }] }: fiche i gaat van nb[i] naar nb[to].
  // act(t, P) past de houding aan → { eyes, look, mouth }; under = effecten onder hem; chips(c, t, top): top = alleen de
  // fiches hoog in de lucht (die gaan voor zijn romp langs, maar achter zijn hoofd en armen)
  const RISE = 1.9, REST = 1.7;
  const loc = (G, p) => [(p.x - G.C.x) / SIZE, (p.y - G.C.y) / SIZE]; // bordpunt → ruimte van de staande reus
  const setHand = (q, p, k, s = 1.1) => { q[0] = mix(q[0], p[0], k); q[1] = mix(q[1], p[1], k); q[2] = mix(q[2], s, k); };
  const MOVES = [
    { name: "Stampvoeten",
      make(G) {
        const ST = [0.75, 1.7, 2.75], end = 4.6, last = ST[2];
        return { dur: end, hits: [[ST[0], 0.6], [ST[1], 0.8], [ST[2], 1.5]],
          act(t, P) {
            ST.forEach((s, i) => { const q = i % 2 ? P.F : P.G, up = sm(s - 0.62, s - 0.16, t) * (1 - cl((t - s + 0.1) / 0.1)), g = i === 2 ? 1.35 : 1; q[1] -= up * 0.3 * g; q[2] += up * 0.75 * g; q[0] *= 1 + up * 0.35; P.H[1] -= up * 0.05; P.H[3] += up * (i % 2 ? 0.14 : -0.14); P.L[1] -= up * 0.45; P.R[1] -= up * 0.45; const d = t - s; if (d > 0 && d < 0.4) { const e = Math.sin(d / 0.4 * Math.PI); P.H[1] += 0.05 * e; P.T[2] *= 1 - 0.04 * e; } });
            return { eyes: [1, 1], look: [0, 0.6], mouth: t > last - 0.4 && t < last + 0.7 ? 0.9 : 0.15 };
          },
          under(c, t) { G.nb.forEach((b, i) => { let h = 0; ST.forEach((s, j) => { const d = t - s - 0.1 - (i % 3) * 0.03; if (d > 0 && d < 0.55) h = Math.max(h, Math.sin(d / 0.55 * Math.PI) * [0.16, 0.24, 0.42][j]); }); b.h = h; hopTile(c, b, h); });
            ST.forEach((s, j) => { const x = G.C.x + (j % 2 ? -1 : 1) * 0.46, y = G.C.y + 1.02; dust(c, x, y, t - s, DUST, 0.3, 0.8 + j * 0.35); shock(c, x, y, t - s, 2.4 + j * 0.8); }); },
          chips(c, t, top) { G.nb.forEach((b, i) => { const d = t - last - 0.08 - i * 0.03, T = 1.55, k = cl(d / T); let small = 0; ST.slice(0, 2).forEach((s) => { const e = t - s - 0.12; if (e > 0 && e < 0.45) small = Math.sin(e / 0.45 * Math.PI) * 0.35; }); const p = k ? around(G.C, b, G.nb[b.to], sm(0.1, 0.92, k), 0.35) : b; const h = k ? Math.sin(Math.PI * k) * 2.3 : small; if ((h > 0.4) === top) chip(c, b.num, p.x, p.y - (b.h || 0) * 0.1, h, k ? Math.cos(k * TAU * 3) : 1); }); } };
      } },
    { name: "Vuistslagen",
      make(G) {
        const n = G.nb.length, hit = (i) => 0.55 + i * 0.36 - i * i * 0.012, big = hit(n - 1) + 0.95, end = big + 1.25, hd = (i) => (G.nb[i].x < G.C.x - 0.05 || (Math.abs(G.nb[i].x - G.C.x) <= 0.05 && i % 2) ? "L" : "R");
        return { dur: end, hits: [...G.nb.map((b, i) => [hit(i), 0.5]), [big, 1.4]],
          act(t, P) { P.L[1] -= 0.25; P.R[1] -= 0.25; G.nb.forEach((b, i) => { const d = t - hit(i); if (d > -0.3 && d < 0.26) { const q = P[hd(i)], k = d < 0 ? sm(-0.3, -0.05, d) : 1 - sm(0.05, 0.26, d); setHand(q, loc(G, { x: mix(G.C.x, b.x, 0.88), y: mix(G.C.y, b.y, 0.88) }), k * 0.95, d < -0.08 ? 1.8 : 1.15); } });
            const u = sm(big - 0.5, big - 0.12, t) * (1 - cl((t - big + 0.1) / 0.1)), z = sm(big - 0.06, big, t) * (1 - sm(big + 0.25, big + 0.7, t)); for (const [q, s] of [[P.L, -1], [P.R, 1]]) { setHand(q, [s * 0.5, -0.5], u, 1.8); setHand(q, [s * 0.5, 0.6], z, 1.25); } return { eyes: [1, 1], look: [Math.sin(t * 5) * 0.5, 0.4], mouth: t > big - 0.45 && t < big + 0.5 ? 1 : 0.35 }; },
          under(c, t) { G.nb.forEach((b, i) => { const d = (t - hit(i)) / 0.62, e = t - big - 0.05; if (d > 0 && d < 1) hopTile(c, b, Math.sin(Math.PI * d) * 0.45, Math.cos(d * TAU)); else if (e > 0 && e < 0.4) hopTile(c, b, Math.sin(e / 0.4 * Math.PI) * 0.18); dust(c, b.x, b.y, t - hit(i), DUST, 0.4, 0.7, 0.8); }); shock(c, G.C.x, G.C.y + 0.8, t - big, 3.4, 0.9, 0.18); dust(c, G.C.x, G.C.y + 0.8, t - big, DUST, 0.8, 1.3); },
          chips(c, t, top) { G.nb.forEach((b, i) => { const u = cl((t - hit(i) - 0.02) / 0.45), dn = cl((t - big - 0.02 - i * 0.035) / 0.5), B = G.nb[b.to], up = 1 - (1 - u) ** 3, m = sm(big - 0.75, big - 0.1, t), p = around(G.C, b, B, m, 0.4), h = up * (1.55 + 0.12 * Math.sin(t * 3 + i)) * (1 - dn * dn); if ((h > 0.05) === top) chip(c, b.num, p.x, p.y, h, u > 0 && u < 1 ? Math.cos(u * TAU * 2) : 1); }); },
          over(c, t) { G.nb.forEach((b, i) => { const d = t - big - 0.5 - i * 0.035; dust(c, G.nb[b.to].x, G.nb[b.to].y, d, DUST, 0.25, 0.35, 0.5); }); } };
      } },
  ];

  /* De hele ontwaking: rommelen en opstaan (RISE), de actie, weer gaan liggen (REST).
     G = { C, S (onderdelen), num, bed (lege tegel), nb, m (onrust bij het begin), seed } → { dur, hits: [[t, kracht]], draw(c, t, clock, low) } */
  function awake(id, G) {
    const mv = MOVES[id].make(G), R = rng(G.seed), up = bits(R, 40, BITS), dur = RISE + mv.dur + REST, rest = RISE + mv.dur, m0 = G.m ?? 2;
    return { dur, hits: [[0.15, 0.4], [0.95, 0.7], ...mv.hits.map(([t, p]) => [t + RISE, p]), [rest + 1.05, 0.8]],
      draw(c, t, clock, low) { // low = laag onder de huisjes: bed, tegels, stof
        const C = G.C, a = t - RISE, k = io(cl((t - 0.55) / 0.95)) * (1 - io(cl((t - rest - 0.15) / 1.0))), over = Math.sin(cl((t - 1.0) / 0.7) * Math.PI) * 0.07, inAct = a > 0 && a < mv.dur;
        low.drawImage(G.bed, C.x - W / 2, C.y - H / 2, W, H);
        const base = t < rest ? sleepPose(m0, clock) : sleepPose(0, clock), P = lerp(base, UP, k);
        let o = { eyes: [Math.max(sm(0.1, 0.5, t), 0), 1], look: [0, 0], mouth: 0 };
        // brullen als hij overeind staat, handen gespreid
        const roar = sm(1.05, 1.3, t) * (1 - sm(1.7, 1.95, t)); if (roar > 0) { for (const [q, s] of [[P.L, -1], [P.R, 1]]) setHand(q, [s * 0.82, -0.45], roar, 1.2); P.H[2] *= 1 + 0.08 * roar; o.mouth = roar; P.H[3] += Math.sin(t * 34) * 0.025 * roar; }
        if (inAct) { const fade = sm(0, 0.2, a) * (1 - sm(mv.dur - 0.2, mv.dur, a)), Q = copy(P); o = { ...o, ...mv.act(a, Q) }; const M2 = lerp(P, Q, fade); for (const q in M2) P[q] = M2[q]; }
        if (a >= mv.dur) { const z = t - rest; const y = sm(0, 0.25, z) * (1 - sm(0.5, 0.8, z)); o.eyes = [1 - sm(0.3, 1.1, z), 1 - sm(0.5, 1.3, z)]; o.mouth = y; }
        mv.under && mv.under(low, a);
        mv.chips(c, a, false);
        const s = 1 + (SIZE - 1) * k + over, shake = t < 0.9 ? Math.sin(t * 46) * 0.02 * sm(0, 0.3, t) : 0;
        c.save(); c.translate(C.x + shake, C.y); c.scale(s, s);
        const mid = () => { c.save(); c.scale(1 / s, 1 / s); c.translate(-C.x - shake, -C.y); mv.chips(c, a, true); c.restore(); };
        giant(c, G.S, P, { lift: k, ...o, mid, num: G.num, tokS: mix(1, 1 / 1.25, k) }); c.restore();
        dust(c, C.x, C.y, t - 0.7, DUST, 0.6, 1.1, 1.3); drawBits(c, up, C.x, C.y, t - 0.6); dust(c, C.x, C.y, t - rest - 1.05, DUST, 0.7, 1, 1.1); shock(c, C.x, C.y, t - rest - 1.05, 1.4, 0.6);
        mv.over && mv.over(c, a);
      } };
  }
  // nieuwe volgorde: elke fiche een andere plek, geen 6 en 8 naast elkaar als het kan. ok(nieuweNummers) mag weigeren
  function shuffle(nums, ok, rnd = Math.random) {
    const n = nums.length; let best = null;
    for (let i = 0; i < 400; i++) { const to = nums.map((_, k) => k); for (let k = n - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [to[k], to[j]] = [to[j], to[k]]; } const out = []; to.forEach((d, k) => { out[d] = nums[k]; }); const same = out.filter((x, k) => x === nums[k]).length, good = ok(out); const sc = same + (good ? 0 : 1.5); if (!best || sc < best.sc) best = { sc, to }; if (!sc) break; }
    return best.to;
  }

  // ---------- Geluid (Web Audio, geen bestanden): dreunen en een brul ----------
  let audio = null;
  function tone(type, f0, f1, vol, sec, low = 0) {
    if (!api.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + sec);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.12, sec * 0.1)); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
      let end = o;
      if (low) { const f = audio.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = low; f.Q.value = 4; end = o.connect(f); }
      end.connect(g).connect(audio.destination); o.start(t); o.stop(t + sec);
    } catch { /* geen geluid */ }
  }
  const thud = (p) => tone("sine", 85, 28, Math.min(0.8, 0.35 + 0.35 * p), 0.45 + 0.4 * p);
  const roar = () => { tone("sawtooth", 105, 52, 0.3, 1, 420); tone("sawtooth", 78, 44, 0.3, 1.1, 300); };

  function shake(power) {
    const a = Math.min(innerWidth, innerHeight) * 0.009 * power;
    document.getElementById("table")?.animate([0, 1, -0.85, 0.65, -0.45, 0.25, -0.1, 0].map((v, i) => ({ transform: i === 7 ? "none" : `translate(${v * a * (i % 2 ? 1 : -0.6)}px, ${v * a}px)` })), { duration: 420 + power * 160, easing: "ease-out" });
  }

  // ---------- Slapend op het bord: per reus twee kleine canvassen ----------
  const REACH = 1.25; // zoveel tegelstralen rondom het midden past op zo'n canvas
  let svg, tokenSvg, napBox, armBox, fx, low, raf = 0, naps = [], lastFit = 0, turn = 0;
  const images = new Map();
  function image(src) {
    if (!images.has(src)) { const i = new Image(); i.src = src; images.set(src, i); }
    return images.get(src);
  }
  const parts = () => image("assets/reus/deel.webp"), bedOf = (v) => image(`assets/reus/bed_${v}.webp`);

  function init(o) {
    ({ svg, tokenSvg, napBox, armBox, fx, low } = o);
    fx.width = fx.height = low.width = low.height = 0;
    window.addEventListener("resize", () => { lastFit = 0; if (now) size(); });
  }
  // Nieuw potje: alle reuzen slapen diep; turn = welke ontwaking het eerst komt
  function start(model) {
    stop();
    turn = Math.floor(Math.random() * 2);
    naps = model.tiles.filter((t) => t.terrain === "reus").map((t) => {
      const make = (box) => { const c = document.createElement("canvas"); box.append(c); return c; };
      return { t, n: 0, m: 0, body: make(napBox), arms: make(armBox), g: svg.querySelector(`.tile[data-tile="${t.id}"]`) };
    });
    if (!naps.length) return;
    parts(); naps.forEach((s) => bedOf(s.t.variant));
    lastFit = 0;
    const mine = naps;
    setTimeout(() => { if (naps === mine) for (const s of naps) for (const c of [s.body, s.arms]) c.classList.add("on"); }, 3200); // na het opkomen van de tegels
    let prev = performance.now();
    const frame = (ms) => { const dt = Math.min(0.1, (ms - prev) / 1000); prev = ms; draw(ms, dt); raf = CalmClock.next(frame, 0); };
    raf = CalmClock.next(frame, 0);
  }
  function fit(ms) { // plek en maat van de canvassen volgen het bord
    lastFit = ms;
    const m = svg.getCTM(); if (!m) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), w = 2 * REACH * m.a, px = Math.round(w * dpr);
    for (const s of naps) for (const c of [s.body, s.arms]) {
      c.style.cssText = `left:${m.e + s.t.center.x * m.a - w / 2}px;top:${m.f + s.t.center.y * m.d - w / 2}px;width:${w}px;height:${w}px`;
      if (c.width !== px) c.width = c.height = px;
    }
  }
  function draw(ms, dt) {
    const S = parts(); if (!S.complete || !S.naturalWidth) return;
    if (!lastFit || ms - lastFit > 1000) fit(ms);
    for (const s of naps) {
      const B = bedOf(s.t.variant), goal = Math.min(2, s.n); if (!B.complete || !B.naturalWidth) continue;
      s.m += cl(goal - s.m, -dt / 1.2, dt / 1.2);
      const awakeNow = now?.t === s.t, dim = s.g?.classList.contains("dimmed"), deep = s.g?.classList.contains("dimmed-deep");
      for (const [c, only] of [[s.body, "body"], [s.arms, "arms"]]) {
        c.style.visibility = awakeNow || Burcht.broken === s.t.id ? "hidden" : ""; // ook als de Piratenburcht hem kapotschoot
        c.classList.toggle("dimmed", Boolean(dim)); c.classList.toggle("dimmed-deep", Boolean(deep));
        if (awakeNow) continue;
        const x = c.getContext("2d"), k = c.width / (2 * REACH);
        x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, c.width / 2, c.height / 2);
        if (only === "body") x.drawImage(B, -W / 2, -H / 2, W, H);
        sleep(x, S, s.m, ms / 1000, only);
      }
    }
  }
  // Er valt een 7: elke reus wordt onrustiger. Geeft de tegel-id's van wie nu wakker wordt (derde 7)
  function seven() {
    for (const s of naps) s.n++;
    if (naps.length) { shake(0.35); thud(0.2); }
    return naps.filter((s) => s.n >= 3).map((s) => s.t.id);
  }
  // Bewaard potje (js/autosave.js): gegooide zevens per reus terug
  const restore = (n) => naps.forEach((s) => { s.n = n[s.t.id] ?? 0; });
  const levels = () => Object.fromEntries(naps.map((s) => [s.t.id, Math.min(3, s.n)]));

  // ---------- Wakker worden op het bord ----------
  let now = null; // { t, raf, resolve, hidden: [elementen], ids }
  function size() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    for (const c of [fx, low]) { c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); }
  }
  // tile = tegel van de reus, nb = buurtegels met een fiche (met de klok mee), to[i] = index van de nieuwe plek van fiche i.
  // Geeft true als hij weer slaapt (dan de getallen omwisselen), false bij stop().
  async function wake({ tile, nb, to }) {
    finish(false);
    const s = naps.find((q) => q.t.id === tile.id); if (!s) return false;
    const id = api.debug.move ?? turn; turn = 1 - turn;
    const imgs = nb.map((t) => (t.terrain === "reus" ? null : image(`assets/tiles/land/${t.terrain}_${t.variant}.webp`))), S = parts(), bed = bedOf(tile.variant);
    const me = now = { s, t: null, raf: 0, hidden: [], ids: new Set(), resolve: null, name: MOVES[id].name };
    await Promise.all([S, bed, ...imgs].filter(Boolean).map((i) => i.decode().catch(() => {})));
    if (now !== me) return false;
    const act = awake(id, { C: tile.center, S, bed, num: tile.number, m: s.m, seed: (Math.random() * 1e9) | 0, nb: nb.map((t, i) => ({ x: t.center.x, y: t.center.y, num: t.number, img: imgs[i], to: to[i] })) });
    act.hits.sort((a, b) => a[0] - b[0]);
    me.t = s.t; size();
    for (const t of [tile, ...nb]) { me.ids.add(t.id); const n = tokenSvg.querySelector(`.token[data-tile="${t.id}"]`); if (n) { n.style.visibility = "hidden"; me.hidden.push(n); } }
    return new Promise((resolve) => {
      me.resolve = resolve; me.dur = act.dur;
      const t0 = performance.now(), cx = fx.getContext("2d"), cl2 = low.getContext("2d"); let hit = 0, roared = false;
      const frame = (ms) => {
        if (now !== me) return;
        const t = me.at ?? Math.max(0, (ms - t0) / 1000), k = fx.width / Math.max(1, innerWidth), m = svg.getCTM();
        if (t >= act.dur) { finish(true); return; }
        while (act.hits[hit] && t >= act.hits[hit][0]) { const p = act.hits[hit++][1]; shake(p); thud(p); }
        if (!roared && t > 1.05) { roared = true; roar(); }
        for (const c of [cx, cl2]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, fx.width, fx.height); if (m) c.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k); }
        if (m) act.draw(cx, t, ms / 1000, cl2);
        me.raf = requestAnimationFrame(frame);
      };
      me.raf = requestAnimationFrame(frame);
    });
  }
  // Canvassen leeg en fiches weer zichtbaar; main.js zet de nieuwe getallen in dezelfde microtask, dus geen flits
  function finish(ok) {
    const me = now; if (!me) return;
    now = null;
    cancelAnimationFrame(me.raf);
    me.hidden.forEach((n) => { n.style.visibility = ""; });
    if (ok) { me.s.n = me.s.m = 0; draw(performance.now(), 0); } // slaapt weer: opnieuw tellen
    for (const s of naps) for (const c of [s.body, s.arms]) c.style.visibility = "";
    fx.width = fx.height = low.width = low.height = 0; // geheugen vrij
    me.resolve?.(ok);
  }
  const skip = () => finish(true); // vangnet: within() in main.js
  function stop() { // menu of nieuw potje
    finish(false);
    CalmClock.cancel(raf);
    for (const s of naps) { s.body.remove(); s.arms.remove(); }
    naps = [];
  }

  const api = { init, start, stop, skip, seven, levels, restore, wake, shuffle, sleep, W, H, sound: true, debug: { move: null, set(n) { naps.forEach((s) => { s.n = n; }); }, get now() { return now; } },
    get busy() { return Boolean(now); }, get count() { return naps.length; } };
  return api;
})();
