// De eindes van het drakenscenario (samenwerken). Gekozen door de gebruiker: gewonnen = vuurwerk, goud of zonsopgang,
// verloren = tegels, vlucht of brand. Wie welk einde krijgt, kiest js/samen.js. Uitleg: docs/samen.md.
// Elk einde is een functie van de tijd t (seconden) op een vlak van 900 hoog; de breedte volgt het scherm.
// Geen eigen tekenlus: js/draak.js roept frame() aan vanuit de lus van de draken. De echte draken spelen mee via hun eigen
// stand (b.fade = zichtbaar, b.blow/b.spit/b.aim = vuur). In #draak-einde: canvas .dk-beeld (beweegt) en .dk-tekst (één keer getekend).
const DraakEinde = (() => {
  const H = 900, TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, ramp = (t, a, b) => ease((t - a) / (b - a)), out = (t) => 1 - (1 - clamp(t)) ** 3;
  const seed = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const calmUser = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- Plaatjes ----------
  const sprite = (stops, n = 64) => { const c = canvas(n, n), g = c.getContext("2d"), q = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); stops.forEach(([o, k]) => q.addColorStop(o, k)); g.fillStyle = q; g.fillRect(0, 0, n, n); return c; };
  const HOT = sprite([[0, "rgba(255,250,200,1)"], [0.3, "rgba(255,190,60,.9)"], [0.65, "rgba(255,80,10,.45)"], [1, "rgba(200,20,0,0)"]]);
  const GOLD = sprite([[0, "rgba(255,255,235,1)"], [0.25, "rgba(255,222,120,.9)"], [1, "rgba(255,170,30,0)"]]);
  const SUN = sprite([[0, "rgba(255,244,200,.95)"], [0.25, "rgba(255,206,110,.6)"], [1, "rgba(255,150,40,0)"]], 256);
  const dot = (g, img, x, y, r) => g.drawImage(img, x - r, y - r, 2 * r, 2 * r);
  const add = (g, f) => { g.save(); g.globalCompositeOperation = "lighter"; f(); g.restore(); };
  const dim = (g, color, a) => { if (a > 0) { g.globalAlpha = a; g.fillStyle = color; g.fillRect(0, 0, S.W, H); g.globalAlpha = 1; } };
  const hex = (g, x, y, r) => { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + Math.cos(i * Math.PI / 3) * r, y + Math.sin(i * Math.PI / 3) * r); g.closePath(); };
  const FLAME = [new Path2D("M0 .5C-.42 .5-.5 .1-.3-.2C-.27 0-.16 .02-.14-.12C-.2-.5 .04-.7 .14-.95C.16-.6 .46-.38 .42 .08C.4 .36 .24 .5 0 .5Z"), new Path2D("M.02 .46C-.2 .46-.26 .2-.1 0C-.04-.14 .06-.24 .08-.42C.24-.14 .3 .1 .22 .28C.18 .4 .12 .46 .02 .46Z")];
  function flame(g, x, y, s, t, i) {
    g.save(); g.translate(x, y); g.transform(s, 0, Math.sin(t * 6 + i) * 0.12 * s, s * (1 + 0.18 * Math.sin(t * 11 + i * 2.3)), 0, 0);
    g.fillStyle = "#ff6a1a"; g.fill(FLAME[0]); g.fillStyle = "#ffd84a"; g.fill(FLAME[1]); g.restore();
  }
  // Een tegel in lichterlaaie, k = 0..1
  function burning(g, h, k, t, i) {
    if (k <= 0) return;
    const R = S.R;
    g.globalAlpha = k * 0.78; g.fillStyle = "#1c0703"; hex(g, h.x, h.y, R * 0.97); g.fill(); g.globalAlpha = 1;
    add(g, () => { g.globalAlpha = k * (0.4 + 0.12 * Math.sin(t * 5 + i)); dot(g, HOT, h.x, h.y, R * 1.35); });
    for (let j = 0; j < 7; j++) { const a = j / 6 * TAU + 0.5, q = j === 6 ? 0 : 0.6; flame(g, h.x + Math.cos(a) * R * q, h.y + Math.sin(a) * R * q + 8, R * 0.36 * k * (j === 6 ? 1.35 : 1), t, i * 7 + j); }
  }
  function embers(g, t, a, n = 80) {
    if (a <= 0) return;
    const r = seed(77);
    add(g, () => { for (let i = 0; i < n; i++) {
      const x = r() * S.W, y = r() * H, v = 30 + r() * 70, q = r() * 6, size = 5 + r() * 9, yy = (((y - t * v) % (H + 40)) + H + 40) % (H + 40) - 20;
      g.globalAlpha = a * (0.5 + 0.5 * Math.sin(t * 5 + q)); dot(g, HOT, x + Math.sin(t * 1.2 + q) * 30, yy, size);
    } });
  }

  // ---------- Tekst: naar beide kanten van de tafel ----------
  const WON = ["De draak is verslagen!", "Jullie hebben samen gewonnen"], LOST = ["Gennep staat in brand", "De draak heeft gewonnen"];
  const FIRE = { fill: "#ffb347", glow: "rgba(255,70,0,.9)", blur: 32 };
  function lines(g, text, style) { // style null = alleen de vorm, wit
    const k = S.fit;
    g.textAlign = "center"; g.lineJoin = "round";
    for (const flip of [0, 1]) {
      g.save(); g.translate(S.W / 2, H / 2); if (flip) g.rotate(Math.PI);
      for (const [s, size, weight, y, line, fill] of [[text[0], 92, 800, 150, 9, style?.fill ?? "#ffe9a8"], [text[1], 38, 700, 150 + 58 * k, 6, style?.fill2 ?? "#fff6dc"]]) {
        g.font = `${weight} ${size * k}px Cinzel, Georgia, serif`;
        if (style) { g.shadowColor = style.glow ?? "rgba(0,0,0,.8)"; g.shadowBlur = (size > 50 ? style.blur ?? 18 : 6) * S.dpq; g.strokeStyle = style.line ?? "#1c0905"; g.lineWidth = line * k; g.strokeText(s, 0, y); }
        g.fillStyle = style ? fill : "#fff"; g.fillText(s, 0, y);
      }
      g.restore();
    }
  }

  // ---------- Gewonnen: vuurwerk ----------
  // Uit de hoeken van de spelers, in hun kleuren. Blijft doorgaan zolang het einde in beeld is
  function vuurwerk() {
    const r = seed(5), teams = S.players.map((p) => ({ x: p.seat[1] === "l" ? 60 : S.W - 60, y: p.seat[0] === "t" ? 60 : H - 60, img: sprite([[0, "#fff"], [0.3, p.color], [1, "transparent"]], 32) }));
    const shells = Array.from({ length: 22 }, (_, i) => ({ c: teams[i % teams.length], t: 1 + i * 0.3 + r() * 0.2, x: (0.11 + r() * 0.78) * S.W, y: 90 + r() * 720, n: Math.floor(40 + r() * 24), s: 120 + r() * 110, k: i % 3 }));
    return { text: 1.9, len: 7, draw(g, t) {
      dim(g, "#050818", 0.62 * ramp(t, 0.1, 1.5));
      add(g, () => shells.forEach((b) => {
        let u = t - b.t;
        if (u > 2) u = ((u + 0.7) % 7) - 0.7;
        if (u > -0.7 && u < 0) { const k = out((u + 0.7) / 0.7); for (let i = 0; i < 6; i++) { const q = clamp(k - i * 0.035); g.globalAlpha = 1 - i / 6; dot(g, GOLD, lerp(b.c.x, b.x, q), lerp(b.c.y, b.y, q), 11 - i); } }
        if (u < 0 || u >= 2) return;
        g.globalAlpha = clamp(1 - u * 4); dot(g, GOLD, b.x, b.y, 150);
        for (let i = 0; i < b.n; i++) {
          const a = i / b.n * TAU * (b.k === 1 ? 2 : 1), ring = b.k === 0 ? 1 : b.k === 1 ? (i % 2 ? 1 : 0.55) : 0.35 + (i * 7 % 10) / 14;
          for (let j = 0; j < 3; j++) { const d = b.s * ring * out((u - j * 0.05) * 0.75); g.globalAlpha = clamp((1 - u / 2) * 1.5) * (1 - j * 0.3) * (u > 1.1 && (i + Math.floor(t * 20)) % 3 ? 0.35 : 1); dot(g, b.c.img, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d + u * u * 8, 12 - j * 3); }
        }
      }));
    } };
  }

  // ---------- Gewonnen: de draak wordt goud ----------
  // De versteende draak barst en spat uiteen; het goudstof wordt de tekst
  function goud() {
    const w = Math.round(S.W / 2), h = H / 2, c = canvas(w, h), k = c.getContext("2d", { willReadFrequently: true }), r = seed(9), dust = [];
    k.scale(0.5, 0.5); lines(k, WON, null);
    const d = k.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 120 && r() < 0.42) {
      const a = r() * TAU, q = Math.sqrt(r()) * 0.85 * S.R, l = S.lairs[dust.length % S.lairs.length];
      dust.push([x * 2, y * 2, l.x + Math.cos(a) * q, l.y + Math.sin(a) * q, r(), r() * 2 - 1, r()]);
    }
    return { text: 3.9, len: 6, style: { fill: "#ffdf7c", glow: "rgba(255,170,40,.75)", blur: 26 }, draw(g, t) {
      const gone = ramp(t, 0.9, 1.6), cracks = ramp(t, 0.05, 0.9) * (1 - gone), R = S.R;
      S.beasts.forEach((b) => { b.fade = 1 - gone; });
      if (cracks > 0) for (const l of S.lairs) {
        const q = seed(4);
        g.save(); g.strokeStyle = "#ffe08a"; g.lineWidth = 3.2; g.shadowColor = "#ffb02a"; g.shadowBlur = 14;
        for (let i = 0; i < 11; i++) { let a = i / 11 * TAU + q(), x = l.x, y = l.y; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 5; j++) { a += (q() - 0.5) * 1.3; x += Math.cos(a) * R * 0.19 * cracks; y += Math.sin(a) * R * 0.19 * cracks; g.lineTo(x, y); } g.stroke(); }
        g.restore();
      }
      dim(g, "#150904", 0.66 * ramp(t, 0.9, 2.4));
      const flash = clamp(1 - Math.abs(t - 1.1) * 3), solid = ramp(t, 3.9, 4.8);
      if (flash > 0) add(g, () => { g.globalAlpha = flash; for (const l of S.lairs) dot(g, SUN, l.x, l.y, 480 * flash + 80); });
      if (t > 0.9 && solid < 1) add(g, () => { for (const p of dust) {
        const k = ease((t - 1 - p[4] * 0.9) / 2), b = Math.sin(k * Math.PI), s = k < 1 ? 7.5 : 6.4;
        g.globalAlpha = clamp((t - 0.9) * 3) * (1 - solid) * 0.9; g.drawImage(GOLD, lerp(p[2], p[0], k) + b * p[5] * 170 - s, lerp(p[3], p[1], k) - b * (p[6] - 0.5) * 330 - s, 2 * s, 2 * s);
      } });
      if (t > 4 && dust.length) add(g, () => { for (let i = 0; i < 14; i++) { const v = t * 0.7 + i * 0.37, u = v % 1.4; if (u < 0.6) { const p = dust[(i * 977 + Math.floor(v / 1.4) * 313) % dust.length]; g.globalAlpha = Math.sin(u / 0.6 * Math.PI); dot(g, GOLD, p[0], p[1], 20); } } });
    } };
  }

  // ---------- Gewonnen: zonsopgang ----------
  // Het nest groeit dicht met gras en bloemen. Dat staat op een eigen canvas in #draak-nest, dus onder de dorpen op de hoeken
  function zonsopgang() {
    const R = S.R, px = Math.min(700, Math.ceil(2 * R * S.dpq)), r = seed(21), at = () => { const a = r() * TAU, d = Math.sqrt(r()); return [Math.cos(a) * d * R, Math.sin(a) * d * R, d]; };
    const grass = Array.from({ length: 420 }, () => { const [x, y, d] = at(); return [x * 0.93, y * 0.9, 6 + r() * 9, r() - 0.5, 2 - d * 0.6 + r() * 1.6, r()]; });
    const bloom = Array.from({ length: 64 }, () => { const [x, y] = at(); return { x: x * 0.84, y: y * 0.84, s: 5 + r() * 6, c: ["#fff3f7", "#ffd34a", "#ff7aa8", "#b690ff", "#ff6a4a"][Math.floor(r() * 5)], t: 2.6 + r() * 2.4, q: r() * 6 }; });
    const petals = Array.from({ length: 70 }, (_, i) => ({ x: r() * S.W, y: r() * H, v: 0.5 + r(), at: 2.8 + r() * 2, q: r() * 6, c: ["#ffd6e4", "#fff4f7", "#ffb3cd"][i % 3] }));
    const fields = S.lairs.map((l) => { const c = canvas(px, px); Object.assign(c.style, { left: `${(l.x - R) * S.q}px`, top: `${(l.y - R) * S.q}px`, width: `${2 * R * S.q}px`, height: `${2 * R * S.q}px` }); S.nest.append(c); S.extra.push(c); return c.getContext("2d"); });
    let grown = false;
    function meadow(g, t) {
      const k = px / 2 / R;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.setTransform(k, 0, 0, k, px / 2, px / 2);
      g.save(); hex(g, 0, 0, R * 0.97); g.clip(); g.lineCap = "round"; g.lineWidth = 3.4;
      for (const p of grass) { const n = ramp(t, p[4], p[4] + 0.8); if (!n) continue; g.strokeStyle = p[5] < 0.33 ? "#3f8f2e" : p[5] < 0.66 ? "#5fb53c" : "#2f7428"; g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[0], p[1] - p[2] * n, p[0] + p[3] * 12 * n, p[1] - p[2] * n * 1.3); g.stroke(); }
      for (const b of bloom) {
        const n = out((t - b.t) / 0.6);
        if (n <= 0) continue;
        g.fillStyle = b.c;
        for (let i = 0; i < 5; i++) { const a = b.q + i / 5 * TAU; g.beginPath(); g.arc(b.x + Math.cos(a) * b.s * 0.62 * n, b.y + Math.sin(a) * b.s * 0.62 * n, b.s * 0.5 * n, 0, TAU); g.fill(); }
        g.fillStyle = b.c === "#ffd34a" ? "#c9641a" : "#ffcf3a"; g.beginPath(); g.arc(b.x, b.y, b.s * 0.36 * n, 0, TAU); g.fill();
      }
      g.restore();
    }
    return { text: 3, len: 6, style: { fill: "#fff8e0", line: "#6b3208", glow: "rgba(90,40,0,.75)", fill2: "#fff" }, draw(g, t) {
      if (!grown) { fields.forEach((f) => meadow(f, t)); grown = t > 5.7; } // volgroeid: blijft staan
      dim(g, "#0a1234", 0.72 * ramp(t, 0, 0.9) * (1 - ramp(t, 1.5, 4.2)));
      const s = ramp(t, 1.4, 4.4);
      add(g, () => {
        g.translate(S.W / 2, H / 2); g.globalAlpha = 0.42 * s; dot(g, SUN, 0, 0, 260 + 560 * s);
        g.rotate(t * 0.035); g.fillStyle = "rgba(255,214,130,.15)";
        for (let i = 0; i < 16; i++) { g.rotate(TAU / 16); g.beginPath(); g.moveTo(0, 0); g.lineTo(1100 * s, -75 * s * (1 + i % 3 * 0.5)); g.lineTo(1100 * s, 75 * s); g.fill(); }
      });
      for (const p of petals) {
        const k = ramp(t, p.at, p.at + 0.8);
        if (!k) continue;
        g.save(); g.globalAlpha = k * 0.95; g.translate((p.x + t * 42 * p.v) % (S.W + 60) - 30, (p.y + t * 20 * p.v + Math.sin(t * 1.3 + p.q) * 22 + 22) % (H + 60) - 30); g.rotate(p.q + t * p.v);
        g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, 9, 4 + 2 * Math.sin(t * 2 + p.q), 0, 0, TAU); g.fill(); g.restore();
      }
    } };
  }

  // ---------- Verloren: tegel voor tegel ----------
  // De draak spuwt vanaf zijn nest Gennep in brand, de dichtstbijzijnde tegel eerst
  function tegels() {
    const list = S.home.map((h) => ({ ...h, d: Math.min(...S.lairs.map((l) => Math.hypot(h.x - l.x, h.y - l.y))) })).sort((a, b) => a.d - b.d).map((h, i) => ({ ...h, by: i % S.lairs.length, at: 1.7 + i * 3.06 / S.home.length }));
    return { text: 5.3, len: 6.5, style: FIRE, draw(g, t) {
      const on = t > 0.1 && t < 5.1;
      S.beasts.forEach((b) => { b.blow = on; b.spit = on && t > 0.9; b.aim = on ? b.home + Math.sin(t * 1.3) * 0.3 : null; b.up = on ? Infinity : -9; });
      list.forEach((h, i) => burning(g, h, ramp(t, h.at, h.at + 0.5), t, i));
      add(g, () => list.forEach((h, i) => {
        const u0 = (t - h.at + 0.8) / 0.8;
        if (u0 <= 0 || u0 >= 1) return;
        h.from ??= mouth(h.by, i);
        for (let j = 0; j < 12; j++) { const u = clamp(u0 - j * 0.03); g.globalAlpha = 1 - j / 12; dot(g, HOT, lerp(h.from.x, h.x, u), lerp(h.from.y, h.y, u) - Math.sin(u * Math.PI) * 70, 34 - j * 2); }
      }));
      dim(g, "#140200", 0.6 * ramp(t, 4.9, 6.2)); embers(g, t, ramp(t, 3, 5));
    } };
  }
  function mouth(n, i) { const l = S.lairs[n], list = S.beasts[n]?.mouths, m = list?.[i % list.length] ?? { x: 0, y: 0 }; return { x: l.x + m.x * S.R, y: l.y + m.y * S.R }; }

  // ---------- Verloren: hij komt zelf ----------
  // Gestrekt in de vlucht, neus naar rechts: staart achter, vleugels wijd. De Driekoppige krijgt drie nekken, en vleugels
  function flying(g, look, t, flap, bek) {
    const A = DraakArt, p = A.PAL[look.color], tex = A.tex(look.color), three = look.kind === "drie", s = { open: 1, bek };
    const spine = Array.from({ length: 9 }, (_, i) => { const x = lerp(-1.75, three ? 0.15 : 0.7, i / 8); return [x, Math.sin(x * 2.6 - t * 5) * 0.11 * clamp(0.55 - x, 0, 1.6)]; }), pts = A.curve(spine, 110), e = pts[pts.length - 1];
    for (const q of [-1, 1]) A.wing(g, p, 0.02, q * 0.06, 0, 0.98, flap, q);
    A.body(g, tex, pts, (u) => 0.02 + 0.2 * Math.sin(clamp(u * (three ? 0.8 : 1.02)) * Math.PI * 0.86) ** 1.25);
    if (!three) { A.head(g, p, e.x, e.y, e.a, 0.42, s); return; }
    [[0.62, -0.5], [0.62, 0.5], [0.8, 0]].forEach(([x, y], i) => {
      const n = A.curve([[-0.05, y * 0.1], [0.2, y * 0.55], [0.42, y * 0.95 + Math.sin(t * 4 + i * 2) * 0.03], [x, y]], 40), h = n[40];
      A.body(g, tex, n, (u) => lerp(0.14, 0.09, u)); A.head(g, p, h.x, h.y, h.a * 0.6, 0.34, s);
    });
  }
  function vlucht() {
    const mid = S.home.reduce((n, h) => n + h.x, 0) / (S.home.length || 1), shade = canvas(190, 190), sg = shade.getContext("2d"), R = S.R;
    let shadeAt = -1;
    const birds = S.lairs.map((l, i) => { const dir = mid < l.x ? -1 : 1; return { ...l, look: S.beasts[i].look, dir, end: dir < 0 ? -560 : S.W + 560 }; });
    return { text: 4.8, len: 6, style: FIRE, draw(g, t) {
      const up = ramp(t, 0.15, 1.5), k = clamp((t - 1.3) / 3.9);
      for (const b of birds) b.now = lerp(b.x, b.end, k * k * 0.35 + k * 0.65);
      S.home.forEach((h, i) => burning(g, h, t > 1.5 ? Math.max(...birds.map((b) => clamp((Math.abs(b.now - b.x) - Math.abs(b.x - h.x) + 190) / 130))) : 0, t, i));
      dim(g, "#140200", 0.62 * ramp(t, 4.6, 5.8)); embers(g, t, ramp(t, 2.5, 4.5));
      S.beasts.forEach((b) => { b.fade = t > 0.15 ? 0 : 1; });
      if (t <= 0.15 || t > 5.4) return;
      for (const b of birds) {
        const x = b.now, y = b.y - Math.sin(k * Math.PI) * 30, size = R * lerp(1, 3.3, up), flap = 0.5 + 0.5 * up * (0.78 + 0.22 * Math.sin(t * 7)), bek = t > 1.4 ? 1 : 0, drop = 10 + 75 * up;
        // Schaduw: klein getekend en opgerekt, dat is vanzelf zacht. Om de paar beelden is genoeg (bij meer draken elk beeld)
        if (birds.length > 1 || shadeAt < 0 || t - shadeAt > 0.09) {
          shadeAt = t;
          sg.globalCompositeOperation = "source-over"; sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, 190, 190); sg.setTransform(b.dir * 34, 0, 0, 34, 95, 95); flying(sg, b.look, t, flap, bek);
          sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = "source-in"; sg.fillStyle = "#000"; sg.fillRect(0, 0, 190, 190);
        }
        const half = size * 95 / 34;
        g.globalAlpha = 0.4; g.drawImage(shade, x - half + drop, y - half + drop * 1.3, 2 * half, 2 * half); g.globalAlpha = 1;
        const on = ramp(t, 1.5, 1.9) * (1 - ramp(t, 4.1, 4.6)), r = seed(3), heads = b.look.kind === "drie" ? size * 0.42 : 0;
        if (on > 0) add(g, () => { for (let i = 0; i < 90; i++) { const u = (t * 1.9 + r()) % 1, s = r() - 0.5; g.globalAlpha = on * (1 - u) * 0.9; dot(g, HOT, x + b.dir * (size * 1.1 + u * 520), y + s * u * 360 + (i % 3 - 1) * heads, 26 + u * 95); } });
        g.save(); g.translate(x, y); g.scale(b.dir * size, size); flying(g, b.look, t, flap, bek); g.restore();
      }
    } };
  }

  // ---------- Verloren: het bord verbrandt als een oude kaart ----------
  function brand() {
    const gh = 180, gw = Math.round(gh * S.W / H), c = canvas(gw, gh), k = c.getContext("2d"), img = k.createImageData(gw, gh), field = new Float32Array(gw * gh), r = seed(12);
    const grid = Array.from({ length: 3 }, () => Float32Array.from({ length: 128 * 64 }, () => r()));
    const noise = (n, x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = ease(x - X), v = ease(y - Y), q = (a, b) => grid[n][(b % 64) * 128 + a % 128]; return lerp(lerp(q(X, Y), q(X + 1, Y), u), lerp(q(X, Y + 1), q(X + 1, Y + 1), u), v); };
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) field[y * gw + x] = Math.min(...S.lairs.map((l) => Math.hypot(x * 5 - l.x, y * 5 - l.y))) / 1250 + (noise(0, x / 40, y / 40) - 0.5) * 0.34 + (noise(1, x / 14, y / 14) - 0.5) * 0.15 + (noise(2, x / 5, y / 5) - 0.5) * 0.05;
    const top = field.reduce((a, b) => Math.max(a, b), 0) + 0.1;
    return { text: 4.6, len: 6, style: { fill: "#ff9a3a", glow: "rgba(255,70,0,.9)", blur: 34, line: "#000" }, draw(g, t) {
      const on = t > 0.05 && t < 1.9, th = lerp(-0.25, top, clamp((t - 0.8) / 4.6) ** 1.15), d = img.data, full = th >= top;
      S.beasts.forEach((b) => { b.blow = on; b.spit = on && t > 0.7; b.up = on ? Infinity : -9; });
      if (full) dim(g, "#050505", 235 / 255);
      else {
        for (let i = 0, j = 0; i < field.length; i++, j += 4) {
          const e = field[i] - th;
          if (e > 0.16) { d[j + 3] = 0; continue; }
          if (e < 0) { const q = clamp(1 + e / 0.035); d[j] = Math.max(5, 255 * q); d[j + 1] = Math.max(5, 120 * q * q); d[j + 2] = 5 + 15 * q * q * q; d[j + 3] = 235 + 20 * q; }
          else { const q = 1 - e / 0.16; d[j] = 60 * q; d[j + 1] = 24 * q; d[j + 2] = 5; d[j + 3] = 235 * q ** 1.6; }
        }
        k.putImageData(img, 0, 0); g.drawImage(c, 0, 0, S.W, H);
        add(g, () => { const q = seed(8); for (let i = 0; i < 500; i++) { const n = Math.floor(q() * field.length), o = q(); if (Math.abs(field[n] - th) < 0.03) { g.globalAlpha = 0.8 * (0.5 + 0.5 * Math.sin(t * 9 + o * 9)); dot(g, HOT, n % gw * 5, Math.floor(n / gw) * 5 - o * 14, 15 + o * 24); } } });
      }
      embers(g, t, ramp(t, 2, 4), 60);
    } };
  }

  // ---------- Afspelen ----------
  const MAKE = { vuurwerk, goud, zonsopgang, tegels, vlucht, brand };
  const ENDS = { won: ["vuurwerk", "goud", "zonsopgang"], lost: ["tegels", "vlucht", "brand"] };
  const MAX_W = 960, MAX_SHARP = 1280; // het bewegende beeld is hoogstens zo breed (de vliegende draak scherper); de tekst staat op een eigen, scherp canvas
  let S = null; // het lopende einde, null = niets

  // o: result ("won" | "lost"), end (naam uit ENDS), players ([{ seat, color }]), model, isle (tegels van het vuureiland), beasts (js/draak.js), nest (#draak-nest)
  function start(o) {
    stop();
    const box = document.getElementById("draak-einde"), text = o.result === "won" ? WON : LOST;
    const view = Object.assign(canvas(0, 0), { className: "dk-beeld" }), words = Object.assign(canvas(0, 0), { className: "dk-tekst" });
    words.style.opacity = 0;
    box.replaceChildren(view, words);
    box.setAttribute("aria-label", text.join(" – "));
    box.className = "on";
    S = { ...o, text, view, words, t: 0, key: "", extra: [], still: calmUser.matches };
  }
  // Maten van het scherm: opnieuw als het venster of het bord verandert
  function layout(m) {
    const cw = S.view.clientWidth, ch = S.view.clientHeight, key = [cw, ch, m.a, m.e, m.f].map((v) => v.toFixed(2)).join();
    if (key === S.key || !cw || !ch) return Boolean(S.key);
    const q = ch / H, dpr = Math.min(1.5, window.devicePixelRatio || 1), at = (t) => ({ x: (t.center.x * m.a + m.e) / q, y: (t.center.y * m.d + m.f) / q });
    Object.assign(S, { key, q, W: cw / q, R: S.model.size * m.a / q, dpq: q * dpr, lairs: S.beasts.map((b) => at(b.tile)), home: S.model.tiles.filter((t) => t.terrain !== "zee" && !S.isle.includes(t.id)).map(at) });
    S.fit = Math.min(1, (S.W - 60) / 1250);
    S.extra.splice(0).forEach((e) => e.remove());
    S.scale = Math.min(dpr, (S.end === "vlucht" ? MAX_SHARP : MAX_W) / cw) * q;
    S.view.width = Math.round(S.W * S.scale); S.view.height = Math.round(H * S.scale);
    S.words.width = Math.round(cw * dpr); S.words.height = Math.round(ch * dpr);
    S.play = MAKE[S.end]();
    const g = S.words.getContext("2d");
    g.scale(S.dpq, S.dpq); lines(g, S.text, S.play.style ?? {});
    if (S.still) S.t = S.play.len;
    S.painted = false;
    return true;
  }
  function frame(m, dt) {
    if (!S || document.body.classList.contains("win-board") || !layout(m)) return; // Bord bekijken: even niets te zien
    if (S.still && S.painted) return;
    if (!S.still) S.t += dt;
    const g = S.view.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, S.view.width, S.view.height);
    g.setTransform(S.scale, 0, 0, S.scale, 0, 0);
    S.play.draw(g, S.t);
    const a = ramp(S.t, S.play.text, S.play.text + 0.9);
    if (S.shown !== a) { S.shown = a; S.words.style.opacity = a; }
    S.painted = true;
  }
  function stop() {
    if (!S) return;
    S.extra.forEach((e) => e.remove());
    S.beasts.forEach((b) => { b.fade = 1; b.blow = b.spit = false; b.aim = null; b.up = -9; });
    S = null;
    const box = document.getElementById("draak-einde");
    box.className = ""; box.replaceChildren(); box.removeAttribute("aria-label");
  }

  return { ENDS, start, frame, stop, get on() { return Boolean(S); }, get busy() { return Boolean(S) && !S.still && !document.body.classList.contains("win-board") && S.t < (S.play?.len ?? 1); }, get time() { return S?.t ?? 0; } };
})();
