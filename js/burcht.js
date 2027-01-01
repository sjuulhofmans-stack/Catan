// Piratenburcht "Koningsvesting" (eigen regel): kusttegel met een havenpoort, geeft zelf niets. Op de twee kleine torens
// ligt elk een getal (4-10 zonder 7, altijd verschillend). Valt het eerste, dan wordt het zwart en komt het kanon uit de
// vloer van de grote toren; valt het tweede, dan schiet het kanon een tegel met een dorp of stad kapot. Die geeft de
// eerstvolgende keer dat zijn getal valt niets en is daarna weer heel. Nooit meer dan één kapotte tegel: bij een nieuw
// schot herstelt de vorige meteen. Na het schot liggen er direct twee nieuwe getallen. Wie er geraakt mag worden en
// wanneer, regelt main.js (sectie "Piratenburcht"); hier: tekenen, animaties, geluid en het piratenschip.
// Eigen ruimte van de burcht: 1 = tegelstraal, zee onderaan (+y), land bovenaan; variant d+1 = poort naar Board.DIRS[d].
const Burcht = (() => {
  const TAU = Math.PI * 2, HX = Math.sqrt(3) / 2, NUMS = [4, 5, 6, 8, 9, 10], B = 1.25; // B: halve maat van de lagen
  const BIG = { x: 0, y: -0.41, r: 0.34 }, SM = [{ x: -0.555, y: 0.1 }, { x: 0.555, y: 0.1 }], GATE = 0.805;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + Math.random() * (b - a);
  const hex2 = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, k) => { const p = hex2(a), q = hex2(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * k)).join()})`; };
  const hexPath = (c, r) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(r * Math.cos(i * TAU / 6), r * Math.sin(i * TAU / 6)); c.closePath(); };

  // ---------- Tekenen: bewegende delen (c staat al in de eigen ruimte) ----------
  const puffs = new Map();
  function blob(c, x, y, r, rgb, a, add) {
    if (a <= 0.004 || r <= 0) return;
    if (!puffs.has(rgb)) {
      const p = document.createElement("canvas"); p.width = p.height = 96;
      const q = p.getContext("2d"), g = q.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.4, `rgba(${rgb},.6)`); g.addColorStop(1, `rgba(${rgb},0)`);
      q.fillStyle = g; q.fillRect(0, 0, 96, 96); puffs.set(rgb, p);
    }
    const ga = c.globalAlpha, op = c.globalCompositeOperation;
    c.globalAlpha = ga * Math.min(1, a); if (add) c.globalCompositeOperation = "lighter";
    c.drawImage(puffs.get(rgb), x - r, y - r, 2 * r, 2 * r);
    c.globalAlpha = ga; c.globalCompositeOperation = op;
  }
  function gate(c, k) { // valhek: 0 = dicht, 1 = open
    const l = 0.13 * (1 - k); if (l <= 0.004) return;
    for (let i = 0; i < 7; i++) {
      const x = -0.186 + i * 0.062;
      c.fillStyle = "#23272d"; c.beginPath(); c.rect(x - 0.012, GATE - 0.01, 0.024, l * 0.75);
      c.moveTo(x - 0.018, GATE + l * 0.72); c.lineTo(x, GATE + l); c.lineTo(x + 0.018, GATE + l * 0.72); c.fill();
      c.fillStyle = "#8b939c"; c.fillRect(x - 0.008, GATE, 0.006, l * 0.7);
    }
    if (l > 0.03) { c.fillStyle = "#23272d"; c.fillRect(-0.21, GATE + l * 0.35, 0.42, 0.016); }
  }
  function disc(c, n, p, rot, dead, flip) { // getalschijf, altijd rechtop; dead 0..1 = zwart, flip = omdraaien
    const hot = n === 6 || n === 8, col = (a, b) => mix(a, b, dead), N = 6 - Math.abs(7 - n);
    c.save(); c.translate(p.x, p.y); c.rotate(-rot); c.scale(Math.max(0.03, flip), 1);
    c.fillStyle = "rgba(0,0,0,.45)"; c.beginPath(); c.arc(0.02, 0.03, 0.2, 0, TAU); c.fill();
    c.fillStyle = col("#efe0bd", "#0c0b0c"); c.strokeStyle = col("#6b4a26", "#5a4a2c"); c.lineWidth = 0.018; c.beginPath(); c.arc(0, 0, 0.195, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = col(hot ? "#a3261c" : "#2b2116", "#6d675e");
    for (let i = 0; i < N; i++) { c.beginPath(); c.arc((i - (N - 1) / 2) * 0.036, 0.118, 0.0125, 0, TAU); c.fill(); }
    c.scale(0.01, 0.01); c.font = '700 21px Georgia,"Times New Roman",serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(n, 0, -1.8);
    c.restore();
  }
  const STONE = ["#3d4148", "#7f858d", "#cfd2d2"], BRONZE = ["#4a2c0c", "#b07a2c", "#ffe09a"], FLOOR = BIG.r * 0.72;
  function hatch(c, open) { // twee halve luiken die onder de krans schuiven
    const f = FLOOR; c.save(); c.translate(BIG.x, BIG.y); c.beginPath(); c.arc(0, 0, f, 0, TAU); c.clip();
    for (const m of [-1, 1]) {
      c.save(); c.translate(m * open * f * 1.02, 0); c.beginPath(); c.arc(0, 0, f, m * -Math.PI / 2, m > 0 ? Math.PI / 2 : Math.PI * 1.5); c.closePath();
      c.fillStyle = mix(STONE[1], STONE[0], 0.25); c.fill(); c.clip();
      for (let i = 0; i < 6; i++) { c.fillStyle = mix(STONE[1], i % 2 ? STONE[0] : STONE[2], 0.22); c.fillRect(m > 0 ? 0 : -f, -f + i * f / 3, f, f / 3 - 0.006); }
      c.fillStyle = "#26201a"; for (const q of [-0.5, 0.42]) c.fillRect(m > 0 ? 0.01 : -f, q * f, f, 0.026);
      c.restore();
    }
    if (open < 0.02) { c.fillStyle = "rgba(0,0,0,.75)"; c.fillRect(-0.005, -f, 0.01, 2 * f); c.strokeStyle = "#17120e"; c.lineWidth = 0.02; c.beginPath(); c.arc(0, 0, 0.05, 0, TAU); c.stroke(); }
    c.restore();
  }
  function cannon(c) { // luik (F.open), draaischijf en kanon (F.up), richting F.ang, terugslag F.back, gloed F.hot
    const { open, up, ang, back, hot } = F, { x, y } = BIG, f = FLOOR;
    if (open > 0.001) {
      c.save(); c.translate(x, y); c.beginPath(); c.arc(0, 0, f, 0, TAU); c.clip();
      const g = c.createRadialGradient(0, 0, 0, 0, 0, f); g.addColorStop(0, "#1a0e08"); g.addColorStop(1, "#000"); c.fillStyle = g; c.fillRect(-f, -f, 2 * f, 2 * f);
      if (hot) blob(c, 0, 0, f, "255,120,30", hot * 0.7, true); c.restore();
    }
    hatch(c, open);
    if (up <= 0.01) return;
    const e = 0.45 + 0.55 * up; c.save(); c.translate(x, y);
    if (up < 0.6) { c.beginPath(); c.arc(0, 0, f, 0, TAU); c.clip(); }
    blob(c, 0.05 * up, 0.08 * up, f * 1.15 * e, "0,0,0", 0.6);
    c.globalAlpha *= Math.min(1, up * 2.5);
    c.fillStyle = "#2c2118"; c.beginPath(); c.arc(0, 0, f * 0.86 * e, 0, TAU); c.fill(); c.strokeStyle = BRONZE[1]; c.lineWidth = 0.014; c.stroke();
    c.fillStyle = "#6b4a28"; c.beginPath(); c.arc(0, 0, f * 0.78 * e, 0, TAU); c.fill(); c.strokeStyle = "#3c2411"; c.lineWidth = 0.007;
    for (let i = -3; i < 4; i++) { const q = i * 0.058 * e, h = Math.sqrt(Math.max(0, (f * 0.78 * e) ** 2 - q * q)); c.beginPath(); c.moveTo(q, -h); c.lineTo(q, h); c.stroke(); }
    c.rotate(ang); c.scale(e, e); c.translate(-back, 0);
    c.fillStyle = "rgba(0,0,0,.45)"; c.beginPath(); c.roundRect(-0.2, -0.06, 0.66, 0.2, 0.06); c.fill();
    c.fillStyle = "#1d130b"; for (const [a, b] of [[-0.14, -0.15], [0.1, -0.15], [-0.14, 0.1], [0.1, 0.1]]) c.fillRect(a, b, 0.09, 0.05); // wielen
    c.fillStyle = "#7a4e28"; c.beginPath(); c.roundRect(-0.2, -0.115, 0.42, 0.23, 0.025); c.fill(); c.strokeStyle = "#241408"; c.lineWidth = 0.01; c.stroke();
    const lg = c.createLinearGradient(0, -0.1, 0, 0.1); lg.addColorStop(0, BRONZE[0]); lg.addColorStop(0.3, BRONZE[2]); lg.addColorStop(0.52, BRONZE[1]); lg.addColorStop(1, BRONZE[0]);
    c.fillStyle = lg; c.strokeStyle = "#251606"; c.beginPath(); c.moveTo(-0.2, -0.085); c.quadraticCurveTo(-0.29, 0, -0.2, 0.085);
    for (const [a, b] of [[0.12, 0.078], [0.4, 0.06], [0.42, 0.085], [0.5, 0.082], [0.5, -0.082], [0.42, -0.085], [0.4, -0.06], [0.12, -0.078]]) c.lineTo(a, b);
    c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.arc(-0.275, 0, 0.032, 0, TAU); c.fill(); c.stroke();
    for (const [q, h] of [[-0.17, 0.092], [-0.02, 0.09], [0.14, 0.085], [0.27, 0.076]]) { c.beginPath(); c.roundRect(q, -h, 0.034, 2 * h, 0.008); c.fill(); c.stroke(); }
    c.fillStyle = "#050505"; c.beginPath(); c.ellipse(0.5, 0, 0.014, 0.058, 0, 0, TAU); c.fill();
    if (hot) { blob(c, -0.17, 0, 0.1 + 0.1 * hot, "255,200,90", hot, true); blob(c, 0.52, 0, 0.16 * hot, "255,110,20", hot, true); }
    c.restore();
  }
  function flag(c, x, y, rot, t) { // wappert naar rechts op het scherm
    c.save(); c.translate(x, y); c.rotate(-rot); const w = (k) => Math.sin(t * 5 - k * 5) * 0.022 * k;
    c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.ellipse(0.12, 0.09, 0.1, 0.05, 0.1, 0, TAU); c.fill();
    c.fillStyle = "#141414"; c.beginPath(); for (let i = 0; i <= 8; i++) c.lineTo(i / 8 * 0.22, -0.07 + w(i / 8)); for (let i = 8; i >= 0; i--) c.lineTo(i / 8 * 0.22, 0.07 + w(i / 8)); c.fill();
    const y0 = w(0.5); c.fillStyle = "#f1ece0"; c.beginPath(); c.arc(0.11, y0 - 0.008, 0.032, 0, TAU); c.rect(0.092, y0 + 0.012, 0.036, 0.022); c.fill();
    c.fillStyle = "#141414"; c.beginPath(); c.arc(0.099, y0 - 0.008, 0.009, 0, TAU); c.arc(0.121, y0 - 0.008, 0.009, 0, TAU); c.fill();
    c.fillStyle = "#e9c46a"; c.beginPath(); c.arc(0, 0, 0.016, 0, TAU); c.fill(); c.restore();
  }
  function drawShip(c, s, t) { // boeg naar -y (de burcht in); sail 1 = bol, 0 = gestreken
    c.save(); c.globalAlpha *= s.al; c.translate(s.x, s.y); c.rotate(s.a + Math.sin(t * 1.3) * 0.02);
    const hull = (k) => { c.beginPath(); c.moveTo(0, -0.36 * k); c.bezierCurveTo(0.09 * k, -0.24 * k, 0.12 * k, -0.05, 0.1 * k, 0.27 * k); c.lineTo(-0.1 * k, 0.27 * k); c.bezierCurveTo(-0.12 * k, -0.05, -0.09 * k, -0.24 * k, 0, -0.36 * k); };
    blob(c, 0.03, 0.05, 0.32, "0,10,25", 0.45);
    c.fillStyle = "#120b07"; hull(1); c.fill(); c.strokeStyle = "#a8241c"; c.lineWidth = 0.012; hull(0.93); c.stroke(); c.fillStyle = "#6e4826"; hull(0.82); c.fill();
    c.strokeStyle = "#3a2414"; c.lineWidth = 0.004; for (const q of [-0.045, -0.015, 0.015, 0.045]) { c.beginPath(); c.moveTo(q, -0.18); c.lineTo(q, 0.21); c.stroke(); }
    c.fillStyle = "#4a2c14"; c.fillRect(-0.07, 0.15, 0.14, 0.07); c.fillStyle = "#e9c46a"; c.fillRect(-0.075, 0.215, 0.15, 0.01);
    c.fillStyle = "#1a1a1a"; for (const m of [-1, 1]) for (const q of [-0.1, 0, 0.1]) c.fillRect(m * 0.085 - 0.022, q - 0.008, 0.044, 0.016);
    c.strokeStyle = "#3a2414"; c.lineWidth = 0.016; c.beginPath(); c.moveTo(0, -0.33); c.lineTo(0, -0.45); c.stroke();
    for (const [q, w] of [[-0.13, 0.15], [0.07, 0.18]]) {
      c.strokeStyle = "#8a5f36"; c.lineWidth = 0.014; c.beginPath(); c.moveTo(-w, q); c.lineTo(w, q); c.stroke(); const b = 0.02 + 0.075 * s.sail;
      c.fillStyle = "#0c0c0e"; c.beginPath(); c.moveTo(-w, q); c.quadraticCurveTo(0, q - b * 2, w, q); c.quadraticCurveTo(0, q - b * 0.6 + 0.03, -w, q); c.fill();
      c.strokeStyle = "#55555f"; c.lineWidth = 0.006; c.beginPath(); c.moveTo(-w * 0.9, q - b * 0.16); c.quadraticCurveTo(0, q - b * 1.75, w * 0.9, q - b * 0.16); c.stroke();
      c.fillStyle = "#6b4a28"; c.beginPath(); c.arc(0, q, 0.018, 0, TAU); c.fill();
    }
    c.restore();
  }
  function water(c, t) { // rimpels in de havenkom
    c.save(); c.beginPath(); c.rect(-0.2, 0.05, 0.4, 0.8); c.clip(); c.lineWidth = 0.007;
    for (let i = 0; i < 6; i++) { const k = (t * 0.07 + i / 6) % 1, y = 0.85 - k * 0.8; c.strokeStyle = `rgba(200,245,250,${0.32 * Math.sin(Math.PI * k)})`; c.beginPath(); for (let q = 0; q <= 8; q++) c.lineTo(-0.17 + q * 0.0425, y + Math.sin(q * 1.3 + t + i * 2) * 0.012); c.stroke(); }
    c.restore();
  }
  function alive(c, rot, t) { // vuurkorven en vlaggen
    for (const m of [-1, 1]) {
      const f = 0.8 + 0.2 * Math.sin(t * 9 + m * 3) * Math.sin(t * 5.3 + m), x = m * 0.42, y = -0.63;
      c.fillStyle = "#1c1410"; c.beginPath(); c.arc(x, y, 0.03, 0, TAU); c.fill(); blob(c, x, y, 0.15 * f, "255,150,50", 0.75, true); blob(c, x, y, 0.045 * f, "255,240,190", 1, true);
    }
    flag(c, -0.27, 0.74, rot, t); flag(c, 0.27, 0.74, rot, t + 1);
  }

  // ---------- Kapotte tegel ----------
  const COL = {
    hout: ["#2f7a28", "#1c4a1c", "#6b4320", "#4a2f18"], wol: ["#6fbf3f", "#4b8a2c", "#7a5530", "#9bd45f"], graan: ["#e8b93a", "#c98f1e", "#7a5530", "#f3d56a"],
    steen: ["#c9653a", "#9a4526", "#e08a5a", "#5a2a18"], erts: ["#6a678c", "#46435f", "#9a98b8", "#2f2c40"], goud: ["#f2c94c", "#b8861e", "#7a5530", "#fff0a0"], roulette: ["#d8b878", "#8a6230", "#6fae4a", "#4a3218"], vulkaan: ["#3a2f2c", "#6b2a22", "#1c1614", "#e2622a"],
  };
  COL.dwaalbos = COL.hout; COL.reus = COL.steen; COL.honing = COL.graan;
  function shards() { // binnenring puin, buitenring schollen
    const n = 9, a = Array.from({ length: n }, (_, i) => (i + rnd(-0.28, 0.28)) / n * TAU), ri = a.map(() => rnd(0.34, 0.52)), rc = 0.13, P = (r, q) => [Math.cos(q) * r, Math.sin(q) * r], out = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, b = a[j] + (j ? 0 : TAU), m = (a[i] + b) / 2, mid = P((ri[i] + ri[j]) / 2 + rnd(-0.06, 0.06), m);
      for (const inner of [true, false]) {
        const poly = inner ? [P(rc, a[i]), P(ri[i], a[i]), mid, P(ri[j], b), P(rc, b)] : [P(ri[i], a[i]), P(1.2, a[i]), P(1.2, m), P(1.2, b), P(ri[j], b), mid];
        const d = inner ? rnd(0.05, 0.13) : rnd(0.045, 0.1);
        out.push({ poly, c: P(inner ? 0.3 : 0.7, m), dx: Math.cos(m) * d + rnd(-0.03, 0.03), dy: Math.sin(m) * d + rnd(-0.03, 0.03), r: rnd(-0.13, 0.13) * (inner ? 2.2 : 0.7), sc: inner ? rnd(0.72, 0.9) : rnd(0.9, 0.96), sh: rnd(-0.14, 0.1) });
      }
    }
    return out;
  }
  function drawShards(c, b, k) { // k = 1 kapot, 0 heel; midden = (0, 0)
    c.save(); hexPath(c, 0.99); c.clip(); const g = c.createRadialGradient(0, 0, 0.05, 0, 0, 1); g.addColorStop(0, "#050303"); g.addColorStop(0.6, "#1a0f09"); g.addColorStop(1, "#2e1c10"); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
    for (const s of b.S) {
      const z = 1 + (s.sc - 1) * k, path = () => { c.beginPath(); s.poly.forEach((p) => c.lineTo(p[0], p[1])); c.closePath(); };
      c.save(); c.translate(s.c[0] + s.dx * k, s.c[1] + s.dy * k); c.rotate(s.r * k); c.scale(z, z); c.translate(-s.c[0], -s.c[1]);
      c.save(); c.translate(0.03 * k, 0.045 * k); path(); c.clip(); hexPath(c, 1); c.fillStyle = "rgba(60,38,22,.95)"; c.fill(); c.restore(); // dikte van de scherf
      c.save(); path(); c.clip(); if (b.im.naturalWidth) c.drawImage(b.im, -1.004, -HX * 1.004, 2.008, HX * 2.008); hexPath(c, 1);
      c.fillStyle = `rgba(${s.sh > 0 ? "255,255,255" : "0,0,0"},${Math.abs(s.sh) * k})`; c.fill(); c.fillStyle = `rgba(52,46,44,${0.5 * k})`; c.fill(); c.restore();
      c.save(); hexPath(c, 0.985); c.clip(); path(); c.strokeStyle = `rgba(255,235,200,${0.28 * k})`; c.lineWidth = 0.014; c.stroke(); c.restore();
      c.restore();
    }
  }
  function deadToken(c, n, k) { // fiche in twee grijze helften
    const N = 6 - Math.abs(7 - n), Z = [[0, -0.34], [0.05, -0.16], [-0.045, -0.03], [0.06, 0.1], [-0.02, 0.2], [0.02, 0.34]], m3 = (a, b) => Math.round(a + (b - a) * k);
    for (const m of [-1, 1]) {
      c.save(); c.translate(m * 0.02 * k, m * 0.014 * k); c.rotate(m * 0.05 * k); c.beginPath(); c.moveTo(m * 0.5, -0.34); Z.forEach((p) => c.lineTo(p[0], p[1])); c.lineTo(m * 0.5, 0.34); c.closePath(); c.clip();
      c.fillStyle = "rgba(0,0,0,.5)"; c.beginPath(); c.arc(0.025, 0.04, 0.3, 0, TAU); c.fill();
      c.fillStyle = `rgb(${m3(239, 172)},${m3(224, 163)},${m3(189, 148)})`; c.strokeStyle = "#3b3128"; c.lineWidth = 0.024; c.beginPath(); c.arc(0, 0, 0.3, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = `rgba(43,33,22,${1 - 0.1 * k})`; for (let i = 0; i < N; i++) { c.beginPath(); c.arc((i - (N - 1) / 2) * 0.05, 0.165, 0.017, 0, TAU); c.fill(); }
      c.scale(0.01, 0.01); c.font = '700 27px Georgia,"Times New Roman",serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(n, 0, -2.2); c.restore();
    }
  }
  function drawBroken(c, b) {
    const pop = cl((now - b.born) / 0.5);
    if (b.k === 1 && pop >= 1) {
      if (!b.cache) { const o = document.createElement("canvas"); o.width = o.height = 660; const p = o.getContext("2d"); p.setTransform(300, 0, 0, 300, 330, 330); drawShards(p, b, 1); deadToken(p, b.num, 1); b.cache = o; }
      c.drawImage(b.cache, -1.1, -1.1, 2.2, 2.2); blob(c, 0, 0.02, 0.16, "255,90,20", 0.05 + 0.04 * Math.sin(now * 2), true);
    } else { const k = b.k * (1 + 0.55 * Math.sin(Math.PI * pop) * (1 - pop * 0.4)); drawShards(c, b, k); deadToken(c, b.num, k); }
    if (b.glow <= 0) return;
    c.save(); c.globalCompositeOperation = "lighter"; hexPath(c, 1); c.clip(); c.strokeStyle = `rgba(255,196,70,${b.glow})`; c.lineWidth = 0.035; c.lineJoin = "round"; // gouden naden bij het herstel
    for (const s of b.S) { c.beginPath(); s.poly.forEach((p) => c.lineTo(p[0] + s.dx * b.k, p[1] + s.dy * b.k)); c.closePath(); c.stroke(); }
    c.restore();
  }

  // ---------- Geluid ----------
  let ac = null;
  const audio = () => { if (!api.sound) return null; try { ac ??= new AudioContext(); ac.resume(); return ac; } catch { return null; } };
  function noise(d, f0, f1, vol, type = "lowpass", when = 0) {
    const a = audio(); if (!a) return;
    const n = (a.sampleRate * d) | 0, b = a.createBuffer(1, n, a.sampleRate), v = b.getChannelData(0);
    for (let i = 0; i < n; i++) v[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + when;
    s.buffer = b; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.value = vol;
    s.connect(f).connect(g).connect(a.destination); s.start(t);
  }
  function tone(f0, f1, d, vol, type = "sine", when = 0) {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + d);
  }
  function shake(p) {
    const k = p * Math.min(innerWidth, innerHeight) * 0.009;
    document.getElementById("table")?.animate([0, 1, -0.85, 0.65, -0.45, 0.3, -0.15, 0].map((v, i) => ({ transform: i === 7 ? "none" : `translate(${v * k * (i % 2 ? 1 : -0.6)}px, ${v * k}px)` })), { duration: 380 + p * 220, easing: "ease-out" });
  }

  // ---------- Toestand en klok ----------
  let svg, tokenSvg, canvas, wreck, fx, canSail = () => true;
  let tile = null, rot = 0, F = null, broken = null, busy = false, shown = false, serial = 0, raf = 0, prev = 0, calm = false;
  let now = 0, waits = [], anims = [], flashes = [], box = null, lastFit = 0;
  const imgs = new Map(), image = (src) => { if (!imgs.has(src)) { const i = new Image(); i.src = src; imgs.set(src, i); } return imgs.get(src); };
  const ground = () => image(`assets/burcht/grond_${tile.variant}.webp`), top = () => image(`assets/burcht/boven_${tile.variant}.webp`);
  const wait = (s) => new Promise((r) => waits.push([now + s, r]));
  const smooth = (x) => x * x * (3 - 2 * x), back = (x) => { x -= 1; return 1 + 2.2 * x * x * x + 1.2 * x * x; };
  const to = (o, k, b, d, ease = smooth) => new Promise((r) => anims.push({ o, k, a: o[k], b, d, t0: now, ease, r }));
  const add = (d, f) => flashes.push({ t0: now, d, f });
  function step(dt) {
    now += dt;
    for (const a of [...anims]) { const k = cl((now - a.t0) / a.d); a.o[a.k] = a.a + (a.b - a.a) * (k >= 1 ? 1 : a.ease(k)); if (k >= 1) { anims.splice(anims.indexOf(a), 1); a.r(); } }
    for (const w of [...waits]) if (now >= w[0]) { waits.splice(waits.indexOf(w), 1); w[1](); }
  }
  const world = (x, y) => { const c = Math.cos(rot), s = Math.sin(rot); return { x: tile.center.x + x * c - y * s, y: tile.center.y + x * s + y * c }; };
  function draw2() { const a = NUMS[(Math.random() * 6) | 0]; let b; do b = NUMS[(Math.random() * 6) | 0]; while (b === a); return api.debug.numbers?.slice() ?? [a, b]; }

  function init(o) {
    ({ svg, tokenSvg, canvas, wreck, fx } = o);
    if (o.canSail) canSail = o.canSail;
    window.addEventListener("resize", () => { lastFit = 0; box = null; if (fx.width) sizeFx(); });
  }
  // Nieuw potje: twee nieuwe getallen, kanon onder de vloer, geen kapotte tegel
  function start(m) {
    stop();
    tile = m.tiles.find((t) => t.terrain === "burcht") ?? null;
    if (!tile) return;
    const n = Hex.toPixel({ q: Board.DIRS[tile.variant - 1][0], r: Board.DIRS[tile.variant - 1][1] }, 1);
    rot = Math.atan2(n.y, n.x) - Math.PI / 2;
    F = { n: draw2(), hit: [false, false], dead: [0, 0], flip: [1, 1], open: 0, up: 0, ang: -Math.PI / 2, back: 0, hot: 0, gate: 0, aim: false };
    ground(); top();
    planLane(m);
    const me = ++serial;
    // Eerst komt de tegel zelf op (plaatje met alles erop), daarna neemt het canvas het over en ligt eronder alleen de grond
    setTimeout(() => { if (serial === me) { shown = true; canvas.classList.add("on"); } }, 3200);
    setTimeout(() => {
      const im = serial === me && svg.querySelector(`.tile[data-tile="${tile.id}"] image`); if (!im) return;
      const s = 2 * B; im.setAttribute("href", ground().src);
      for (const [k, v] of [["x", tile.center.x - B], ["y", tile.center.y - B], ["width", s], ["height", s]]) im.setAttribute(k, v);
    }, 4300);
    prev = performance.now(); nextSail = now + 14; loop();
  }
  // Bewaard potje (js/autosave.js), na start(): zelfde getallen, kanon weer omhoog en de kapotte tegel weer kapot
  function restore(s, m) {
    if (!tile || !s) return;
    F.n = [...s.n]; F.hit = [...s.hit]; F.dead = s.hit.map(Number);
    if (s.hit.some(Boolean)) F.open = F.up = 1;
    const t = m.tiles.find((o) => o.id === s.broken);
    if (t) { token(t.id, false); wreckOf(t); }
  }
  function stop() {
    serial++; if (calm) CalmClock.cancel(raf); else cancelAnimationFrame(raf);
    if (broken) token(broken.t.id, true);
    waits = []; anims = []; flashes = []; tile = null; broken = null; busy = shown = false; box = null; lastFit = 0; S = null; wake = [];
    if (typeof Boats !== "undefined") Boats.guest = null;
    for (const c of [canvas, wreck, fx]) if (c) c.width = c.height = 0;
    canvas?.classList.remove("on");
  }
  function loop() { calm = !busy; raf = calm ? CalmClock.next(frame, 0) : requestAnimationFrame(frame); }
  function frame(ms) {
    if (!tile) return;
    const dt = Math.min(0.1, Math.max(0, (ms - prev) / 1000)) * (api.debug.speed ?? 1); prev = ms;
    step(dt); if (!tile) return; stepShip(dt); draw(); loop();
  }
  // Actie op het bord: tekent op volle snelheid tot het klaar is. Geeft false als het potje intussen gestopt is.
  async function run(f) {
    if (!tile) return false;
    const me = serial; busy = true;
    if (calm) { CalmClock.cancel(raf); loop(); }
    await f(() => serial === me);
    if (serial !== me) return false;
    busy = false; return true;
  }
  // Vangnet (within() in main.js): meteen naar de eindstand, zodat het spel en het bewaren doorgaan. mended = het was een herstel
  function skip(mended = false) {
    if (!tile || !busy) return;
    serial++; busy = false; waits = []; anims = []; flashes = [];
    if (broken && mended) { token(broken.t.id, true); broken = null; }
    if (F.hit.every(Boolean)) { F.n = draw2(); F.hit = [false, false]; }
    Object.assign(F, { dead: F.hit.map(Number), flip: [1, 1], hot: 0, back: 0, aim: false });
    F.open = F.up = F.hit.some(Boolean) ? 1 : 0;
    cancelAnimationFrame(raf); prev = performance.now(); loop();
  }

  // ---------- Canvassen ----------
  const dpr = () => Math.min(1.5, window.devicePixelRatio || 1);
  function place(c, b) { // canvas precies over het vak b (bordeenheden)
    const m = svg.getCTM(); if (!m) return;
    const w = b[2] - b[0], h = b[3] - b[1], W = Math.round(w * m.a * dpr()), H = Math.round(h * m.d * dpr());
    c.style.cssText = `left:${m.e + b[0] * m.a}px;top:${m.f + b[1] * m.d}px;width:${w * m.a}px;height:${h * m.d}px`;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  }
  function sizeFx() { const k = dpr(); fx.width = Math.round(innerWidth * k); fx.height = Math.round(innerHeight * k); }
  function open(c, b) { const x = c.getContext("2d"), k = c.width / (b[2] - b[0]); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, -b[0] * k, -b[1] * k); return x; }
  function dimLike(c, id) { const t = svg.querySelector(`.tile[data-tile="${id}"]`); for (const k of ["dimmed", "dimmed-deep"]) c.classList.toggle(k, Boolean(t?.classList.contains(k))); }
  function draw() {
    if (!shown || !top().naturalWidth) return;
    const C = tile.center, long = Boolean(S);
    if (!box || box.long !== long || now - lastFit > 1 || now < lastFit) {
      const b = [C.x - B, C.y - B, C.x + B, C.y + B];
      if (long) for (const x of [-0.7, 0.7]) { const p = world(x, lane + 0.6); b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); }
      box = b; box.long = long; lastFit = now; place(canvas, b);
      if (broken) place(wreck, broken.box); else if (wreck.width) wreck.width = wreck.height = 0;
    }
    dimLike(canvas, tile.id);
    const c = open(canvas, box); c.save(); c.translate(C.x, C.y); c.rotate(rot); water(c, now);
    if (S) {
      while (wake[0] && now - wake[0][2] > 2) wake.shift();
      for (const [x, y, z] of wake) if (y > 0.9) blob(c, x * (1 + (now - z) * 1.3), y, 0.05 + 0.05 * (now - z), "225,245,250", 0.2 * (1 - (now - z) / 2) * S.al);
      drawShip(c, S, now);
    }
    c.save(); c.rotate(-rot); c.drawImage(top(), -B, -B, 2 * B, 2 * B); c.restore();
    gate(c, F.gate); for (const i of [0, 1]) disc(c, F.n[i], SM[i], rot, F.dead[i], F.flip[i]);
    alive(c, rot, now); if (F.up > 0.95 && !F.aim) F.ang = -Math.PI / 2 + Math.sin(now * 0.55) * 0.5; // paraat: loert langzaam rond
    cannon(c); c.restore();
    if (broken && wreck.width) { dimLike(wreck, broken.t.id); const w = open(wreck, broken.box); w.translate(broken.t.center.x, broken.t.center.y); drawBroken(w, broken); }
    if (!flashes.length) { if (fx.width) fx.width = fx.height = 0; return; }
    if (!fx.width) sizeFx();
    const x = fx.getContext("2d"), k = fx.width / Math.max(1, innerWidth), m = svg.getCTM();
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, fx.width, fx.height); if (!m) return;
    x.setTransform(m.a * k, 0, 0, m.d * k, m.e * k, m.f * k);
    flashes = flashes.filter((f) => { const q = (now - f.t0) / f.d; if (q >= 1) return false; x.save(); f.f(x, Math.max(0, q)); x.restore(); return true; });
  }

  // ---------- Getallen, kanon en schot ----------
  const which = (sum) => (tile ? F.n.findIndex((n, i) => n === sum && !F.hit[i]) : -1);
  // Getal i is gegooid: eerste = zwart + kanon omhoog, tweede = vuur. targets() = tegels die geraakt kunnen worden.
  const strike = (i, targets, onImpact) => run(async (ok) => {
    F.hit[i] = true; const m = world(SM[i].x, SM[i].y); tone(520, 130, 0.5, 0.12, "triangle");
    add(0.9, (c, k) => { c.strokeStyle = `rgba(255,207,77,${1 - k})`; c.lineWidth = 0.06 * (1 - k) + 0.01; c.beginPath(); c.arc(m.x, m.y, 0.2 + 0.5 * k, 0, TAU); c.stroke(); });
    await to(F.dead, i, 1, 0.7); if (!ok()) return;
    if (F.hit.every(Boolean)) await shoot(targets, onImpact, ok); else await raise(ok);
  });
  async function raise(ok) {
    noise(1.6, 300, 120, 0.25); const p = world(BIG.x, BIG.y); await to(F, "open", 1, 0.7); if (!ok()) return;
    add(1.4, (c, k) => { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; blob(c, p.x + Math.cos(a) * (0.2 + 0.2 * k), p.y + Math.sin(a) * (0.2 + 0.2 * k), 0.14 + 0.12 * k, "150,135,115", 0.4 * (1 - k)); } });
    tone(90, 60, 1, 0.12, "square"); await to(F, "up", 1, 1.1, back); if (!ok()) return; shake(0.15); tone(140, 55, 0.25, 0.3);
  }
  async function shoot(targets, onImpact, ok) {
    const all = targets(), rest = all.filter((t) => t.id !== broken?.t.id), list = rest.length ? rest : all;
    const mend = broken && mendTile(ok); // nooit meer dan één kapotte tegel
    if (!list.length) { await mend; if (ok()) await reload(ok); return; }
    if (mend && !rest.length) { await mend; if (!ok()) return; }
    const t = list.find((o) => o.id === api.debug.target) ?? list[(Math.random() * list.length) | 0], b = world(BIG.x, BIG.y), aw = Math.atan2(t.center.y - b.y, t.center.x - b.x);
    let a = aw - rot; while (a - F.ang > Math.PI) a -= TAU; while (a - F.ang < -Math.PI) a += TAU;
    F.aim = true; noise(0.9, 500, 250, 0.12); await to(F, "ang", a, 1.1); if (!ok()) return;
    if (mend) { await mend; if (!ok()) return; }
    // richtkruis op de tegel en een sissend lont
    add(0.95, (c, k) => { const r = 1.25 - 0.5 * k; c.translate(t.center.x, t.center.y); c.rotate(k * 1.2); c.strokeStyle = `rgba(255,70,40,${0.9 * Math.sin(Math.PI * Math.min(1, k * 1.3))})`; c.lineWidth = 0.05; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(0, 0, r, i * TAU / 4 + 0.25, (i + 1) * TAU / 4 - 0.25); c.stroke(); } });
    noise(0.95, 3000, 6000, 0.1, "highpass"); const lont = { x: b.x - Math.cos(aw) * 0.28, y: b.y - Math.sin(aw) * 0.28 };
    add(0.95, (c) => { for (let i = 0; i < 7; i++) { const q = rnd(0, TAU), l = rnd(0, 0.14); c.fillStyle = i % 2 ? "#fff3b0" : "#ff9a2a"; c.beginPath(); c.arc(lont.x + Math.cos(q) * l, lont.y + Math.sin(q) * l, 0.012, 0, TAU); c.fill(); } });
    await to(F, "hot", 1, 0.95, (x) => x * x * x); if (!ok()) return;
    // knal: vuurtong, schokgolf, kruitdamp
    const mz = { x: b.x + Math.cos(aw) * 0.52, y: b.y + Math.sin(aw) * 0.52 }; F.hot = 0; F.back = 0.17; to(F, "back", 0, 0.7, (x) => 1 - (1 - x) ** 3); shake(1);
    noise(1.5, 2600, 60, 1.1); tone(130, 28, 0.9, 1); noise(0.12, 6000, 2000, 0.6, "highpass");
    add(0.28, (c, k) => {
      blob(c, mz.x, mz.y, 2.6 * (1 - k * 0.4), "255,190,90", 0.9 * (1 - k), true); c.translate(mz.x, mz.y); c.rotate(aw); c.globalAlpha = 1 - k;
      for (const [w, l, col] of [[0.34, 1.5, "#ff6a14"], [0.22, 1.15, "#ffc23c"], [0.11, 0.8, "#fffbe0"]]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, -w * 0.4); for (let i = 0; i < 5; i++) c.lineTo(l * (0.4 + 0.12 * i), (i % 2 ? -0.25 : -1) * w * (1 - i * 0.17)); c.lineTo(l, 0); for (let i = 4; i >= 0; i--) c.lineTo(l * (0.4 + 0.12 * i), (i % 2 ? 0.25 : 1) * w * (1 - i * 0.17)); c.lineTo(0, w * 0.4); c.fill(); }
    });
    add(0.6, (c, k) => { c.strokeStyle = `rgba(255,240,210,${0.7 * (1 - k)})`; c.lineWidth = 0.1 * (1 - k) + 0.01; c.beginPath(); c.arc(mz.x, mz.y, 0.2 + 2 * (1 - (1 - k) ** 2), 0, TAU); c.stroke(); });
    const smoke = Array.from({ length: 34 }, () => ({ a: aw + rnd(-0.75, 0.75), d: rnd(0.2, 1.5), r: rnd(0.16, 0.38), s: rnd(0.6, 1) }));
    add(2.8, (c, k) => { for (const p of smoke) { const e = 1 - (1 - cl(k / p.s)) ** 3; blob(c, mz.x + Math.cos(p.a) * p.d * e + k * 0.35, mz.y + Math.sin(p.a) * p.d * e - k * 0.2, p.r * (0.5 + 1.3 * e), k < 0.08 ? "255,170,80" : "205,200,192", 0.62 * (1 - k) ** 1.4); } });
    // de kogel in een boog
    const E = t.center, dur = 0.85 + Math.hypot(E.x - mz.x, E.y - mz.y) * 0.13, trail = []; tone(900, 240, dur, 0.09, "sine", 0.05);
    add(dur, (c, k) => {
      const x = mz.x + (E.x - mz.x) * k, y = mz.y + (E.y - mz.y) * k, h = 4 * k * (1 - k), r = 0.17 * (1 + h * 1.5), Y = y - h * 0.45; trail.push([x, Y, now]);
      blob(c, x + h * 0.6, y + h * 0.75, r * (1.5 + h * 0.6), "0,0,0", 0.55 - 0.25 * h);
      for (const [p, o, z] of trail) { const q = (now - z) / 0.55; if (q < 1) { blob(c, p, o, r * (0.7 + q * 0.8), "120,112,105", 0.4 * (1 - q)); blob(c, p, o, r * 0.6 * (1 - q), "255,140,40", 0.7 * (1 - q), true); } }
      const g = c.createRadialGradient(x - r * 0.4, Y - r * 0.45, 0, x, Y, r); g.addColorStop(0, "#c9ccd4"); g.addColorStop(0.35, "#4a4d57"); g.addColorStop(1, "#08080b"); c.fillStyle = g; c.beginPath(); c.arc(x, Y, r, 0, TAU); c.fill();
    });
    await wait(dur); if (!ok()) return;
    impact(t); onImpact?.(t);
    await wait(1.5); if (ok()) await reload(ok);
  }
  function wreckOf(t) { broken = { t, num: t.number, k: 1, glow: 0, S: shards(), im: image(`assets/tiles/land/${t.terrain}_${t.variant}.webp`), cache: null, born: now, box: [t.center.x - 1.3, t.center.y - 1.3, t.center.x + 1.3, t.center.y + 1.3] }; }
  function impact(t) {
    const E = t.center; token(t.id, false); wreckOf(t);
    place(wreck, broken.box);
    shake(1.5); noise(1.9, 1800, 40, 1.2); tone(95, 22, 1.3, 1); noise(0.5, 5000, 700, 0.4, "bandpass", 0.05);
    add(0.3, (c, k) => blob(c, E.x, E.y, 2.4, "255,225,170", 1 - k, true));
    for (let i = 0; i < 3; i++) add(0.7 + i * 0.18, (c, k) => { c.strokeStyle = `rgba(${i % 2 ? "110,75,45" : "255,238,205"},${0.75 * (1 - k)})`; c.lineWidth = 0.14 * (1 - k) + 0.01; c.beginPath(); c.arc(E.x, E.y, 0.3 + (1.6 + i * 0.6) * (1 - (1 - k) ** 2.2), 0, TAU); c.stroke(); });
    const col = COL[t.terrain] ?? COL.graan, dust = Array.from({ length: 30 }, () => ({ a: rnd(0, TAU), d: rnd(0.2, 1.5), r: rnd(0.2, 0.45) }));
    const bits = Array.from({ length: 60 }, () => ({ a: rnd(0, TAU), v: rnd(0.5, 2.3), r: rnd(0.03, 0.1), l: rnd(0.5, 1), w: rnd(-9, 9), c: col[(Math.random() * col.length) | 0] }));
    add(3, (c, k) => { for (const p of dust) { const e = 1 - (1 - cl(k * 1.6)) ** 3; blob(c, E.x + Math.cos(p.a) * p.d * e + k * 0.3, E.y + Math.sin(p.a) * p.d * e - k * 0.25, p.r * (0.5 + 1.2 * e), k < 0.06 ? "255,150,60" : "150,128,104", 0.6 * (1 - k) ** 1.5); } });
    add(1.5, (c, k) => {
      for (const p of bits) {
        const q = k / p.l; if (q > 1) continue;
        const h = Math.sin(Math.PI * q) * p.v * 0.45, x = E.x + Math.cos(p.a) * p.v * q, y = E.y + Math.sin(p.a) * p.v * q, z = p.r * (1 + h * 0.5);
        blob(c, x + h * 0.3, y + h * 0.5, p.r * 1.4, "0,0,0", 0.35);
        c.save(); c.translate(x, y - h * 0.4); c.rotate(p.a + p.w * q); c.fillStyle = p.c; c.beginPath(); c.moveTo(-z, -z * 0.5); c.lineTo(z * 0.4, -z * 0.8); c.lineTo(z, z * 0.3); c.lineTo(-z * 0.3, z * 0.8); c.fill(); c.restore();
      }
    });
  }
  async function reload(ok) { // kanon zakt weg, op de torens draaien meteen twee nieuwe getallen om
    noise(1.2, 250, 110, 0.2); await to(F, "up", 0, 0.9); if (!ok()) return; await to(F, "open", 0, 0.6); if (!ok()) return;
    shake(0.12); const nw = draw2();
    for (const i of [0, 1]) { tone(300, 500, 0.15, 0.1, "triangle"); await to(F.flip, i, 0, 0.2); if (!ok()) return; F.n[i] = nw[i]; F.dead[i] = 0; F.hit[i] = false; await to(F.flip, i, 1, 0.35, back); if (!ok()) return; }
    F.ang = -Math.PI / 2; F.aim = false;
  }

  // ---------- Herstel ----------
  function token(id, on) { const g = tokenSvg.querySelector(`.token[data-tile="${id}"]`); if (g) g.style.visibility = on ? "" : "hidden"; return g; }
  async function mendTile(ok) {
    const b = broken, E = b.t.center; tone(220, 660, 1.4, 0.12, "triangle"); await to(b, "glow", 0.9, 0.5); if (!ok()) return; shake(0.2);
    await to(b, "k", 0, 1.2, (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)); if (!ok()) return;
    tone(660, 990, 0.5, 0.14, "triangle"); noise(0.3, 900, 200, 0.3);
    const sp = Array.from({ length: 26 }, () => ({ a: rnd(0, TAU), d: rnd(0.4, 1.3), r: rnd(0.012, 0.03) }));
    add(1, (c, k) => { c.fillStyle = `rgba(255,220,120,${1 - k})`; for (const p of sp) { c.beginPath(); c.arc(E.x + Math.cos(p.a) * p.d * (0.4 + 0.6 * k), E.y + Math.sin(p.a) * p.d * (0.4 + 0.6 * k) - k * 0.2, p.r, 0, TAU); c.fill(); } });
    await to(b, "glow", 0, 0.45); if (!ok()) return;
    if (broken === b) { broken = null; wreck.width = wreck.height = 0; }
    token(b.t.id, true)?.querySelector(".token-inner")?.animate([{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 450, easing: "ease-out" });
  }
  const repair = () => (broken ? run(mendTile) : Promise.resolve(Boolean(tile)));

  // ---------- Piratenschip: vaart af en toe de poort in en weer weg ----------
  // Eigen klok (S.t), die stilstaat zolang er een bootje in de weg ligt. Bootjes wijken zelf ook uit (Boats.guest).
  let S = null, nextSail = 0, wake = [], lane = 0, turnAt = 2.1;
  const LANE = 4.6, SHIP = { len: 0.72, beam: 0.26 };
  function planLane(m) { // hoe ver is de zee voor de poort vrij?
    const land = m.tiles.filter((t) => t !== tile).map((t) => t.center);
    const free = (y) => [-0.3, 0, 0.3].every((x) => { const p = world(x, y); return land.every((c) => Math.hypot(c.x - p.x, c.y - p.y) > 1.02); });
    for (lane = 1.2; lane < LANE && free(lane + 0.45); lane += 0.1);
    turnAt = Math.min(2.1, lane);
  }
  const boats = () => (typeof Boats === "undefined" ? [] : Boats.list.filter((b) => b !== Boats.guest));
  const nearBoat = (y, r) => { const p = world(0, y); return boats().some((b) => Math.hypot(b.x - p.x, b.y - p.y) < r + b.len / 2); };
  function laneClear() {
    if (lane < 1.9) return false; // te krap voor de poort: dan komt er geen schip
    for (let y = 1.1; y <= lane; y += 0.5) { const p = world(0, y); if (nearBoat(y, 0.8) || (typeof SeaLife !== "undefined" && SeaLife.near(p, 1.6)) || !canSail(p)) return false; }
    return true;
  }
  // Is de vaarweg nog open? (niet dicht door de Kraken, de zeerover of een boot van een speler)
  function laneOpen() { for (let y = 1.1; y <= lane; y += 0.5) if (!canSail(world(0, y))) return false; return true; }
  // Vaarplan: [begin, duur, eigenschap, van, naar, versoepeling]
  const out = (x) => 1 - (1 - x) ** 1.5, inn = (x) => x * x * (1.6 - 0.6 * x);
  function sail() {
    if (S || !tile || !shown) return false;
    const L = lane, far = Math.max(1, (L - 1.55) / 3), T = 5.2 * Math.min(1, far + 0.25);
    const plan = [[0, 1.2, "al", 0, 1], [0, T, "y", L, 1.55, out], [T - 2.4, 1.5, "gate", 0, 1], [T, 1.4, "sail", 1, 0], [T + 1.4, 2.8, "y", 1.55, 0.45], [T + 4.2, 1.4, "gate", 1, 0]];
    const D = T + 10.2; // afgemeerd in de kom
    plan.push([D, 1.4, "gate", 0, 1], [D + 1, 3.6, "y", 0.45, turnAt], [D + 4.6, 1.4, "gate", 1, 0], [D + 4.6, 2, "sail", 0, 1], [D + 4.6, 2.8, "a", 0, Math.PI], [D + 7.4, 4.6, "y", turnAt, L, inn], [D + 10.6, 1.4, "al", 1, 0]);
    S = { x: 0, y: L, a: 0, sail: 1, al: 0, t: 0, rate: 1, stuck: 0, look: 0, shut: false, fade: 1, plan, leave: D, end: D + 12, turn: [D + 4.2, D + 7.4] }; box = null;
    return true;
  }
  function stepShip(dt) {
    if (!S) {
      if (!shown || now < nextSail || busy) return;
      if (laneClear()) sail(); else nextSail = now + 4;
      return;
    }
    // Komt de Kraken (of de zeerover, of een boot) in de vaarweg terwijl het schip er al is? Binnen wacht het afgemeerd
    // tot de weg vrij is, buiten vervaagt het: het vaart nooit door de Kraken heen
    if (now >= S.look) { S.look = now + 0.3; S.shut = !laneOpen(); }
    if (S.shut && S.fade === 1 && S.t >= S.leave - 0.5 && S.t < S.leave) return;
    if (S.fade < 1 || (S.shut && S.y > 0.9)) S.fade = cl(S.fade - dt / 0.8);
    // Ligt er een bootje in de vaarrichting (of in de draaicirkel)? Dan rustig afremmen en wachten
    const turning = S.t >= S.turn[0] && S.t < S.turn[1], dir = S.t < S.turn[0] - 3.6 ? -1 : 1, out1 = S.y > 0.9;
    const block = turning ? nearBoat(S.y, 0.5) : (out1 || dir > 0) && nearBoat(S.y + dir * 0.6, 0.35);
    S.rate = cl(S.rate + (block ? -2 : 1.2) * dt); S.stuck = block ? S.stuck + dt : 0; S.t += dt * S.rate;
    for (const [t0, d, k, a, b, e = smooth] of S.plan) if (S.t >= t0) (k === "gate" ? F : S)[k] = a + (b - a) * e(cl((S.t - t0) / d));
    if (S.fade < 1) S.al = Math.min(S.al, S.fade);
    if (S.rate > 0.3 && Math.random() < 0.6 * dt * 30 && (S.y > 1 && !(S.t < S.turn[0] && S.t > S.turn[0] - 0.1))) wake.push([rnd(-0.07, 0.07), S.y + (S.a > 1.5 ? -0.25 : 0.27), now]);
    if (S.t >= S.end || S.fade <= 0) { S = null; box = null; wake = []; to(F, "gate", 0, 0.8); nextSail = now + rnd(40, 80); if (typeof Boats !== "undefined") Boats.guest = null; return; }
    if (typeof Boats !== "undefined") { // bootjes zien het schip als een boot die altijd voorgaat
      const p = world(S.x, S.y);
      Boats.guest = S.y > 0.75 && S.al > 0.05 ? { x: p.x, y: p.y, heading: rot + S.a - Math.PI / 2, ...SHIP, stuck: S.stuck, legs: [{}] } : null;
    }
  }

  const api = {
    init, start, restore, stop, which, strike, repair, skip, sail,
    get id() { return tile?.id ?? null; }, get broken() { return broken?.t.id ?? null; }, get busy() { return busy; },
    // Voor de host: getallen, welke al gevallen zijn, de kapotte tegel
    get state() { return tile ? { id: tile.id, n: [...F.n], hit: [...F.hit], broken: broken?.t.id ?? null } : null; },
    sound: true,
    // Testen: numbers = [5, 9] (vaste getallen), target = tegel-id, speed = 4 (sneller), Burcht.sail() = schip
    debug: { numbers: null, target: null, speed: null, info: () => ({ F, S, lane, broken, tile }), step },
  };
  return api;
})();
