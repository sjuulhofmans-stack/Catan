// Het tekenwerk van de draken (samenwerken), van bovenaf gezien zodat ze voor elke kant van de tafel kloppen.
// Gebruikerskeuze 2027-01-01 uit zes varianten (https://claude.ai/artifact/Sf1LvvCX9bdRtMdEk1MAb3): de Oude Rode en de
// Driekoppige, elk potje in een andere kleur. Waar, wanneer en hoeveel: js/draak.js. Plaatjes zijn er niet, alles is code.
//   KINDS, COLORS          soorten ("oud", "drie") en kleuren; een draak is { kind, color }
//   ground(g, kind)        het nest (één keer tekenen)
//   skin(color)            de huid van een kleur (bewaard)
//   draw(g, look, s)       s = { t, a wakker, f vleugels open, open ogen, bek, lost koppen weg, lostT [0-1 per kop] }
//                          geeft de bekken terug: [{ x, y, a }]. Eenheid = tegelstraal, de draak kijkt naar hoek AIM
const DraakArt = (() => {
  const PI = Math.PI, TAU = PI * 2, AIM = PI / 6;
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (t) => t * t * (3 - 2 * t);
  const seed = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const cv = (w, h = w) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const hexPath = (c, r) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(Math.cos(i * PI / 3) * r, Math.sin(i * PI / 3) * r); c.closePath(); };


  // ---------- Huid: een strook van 128 breed (dwars op het lijf) en 256 lang, loopt rond ----------
  function skin(p) {
    const L = 256, W = 160, m = 16, c = cv(L, W), g = c.getContext("2d"), H = W - 2 * m, mid = W / 2;
    // zachte slagschaduw naast het lijf, daarna de donkere rand
    let q = g.createLinearGradient(0, 0, 0, W); q.addColorStop(0, "rgba(0,0,0,0)"); q.addColorStop(m / W, "rgba(0,0,0,.5)"); q.addColorStop(1 - m / W, "rgba(0,0,0,.5)"); q.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = q; g.fillRect(0, 0, L, W); g.fillStyle = p.line; g.fillRect(0, m, L, H);
    g.save(); g.beginPath(); g.rect(0, m + 7, L, H - 14); g.clip();
    q = g.createLinearGradient(0, m, 0, W - m); q.addColorStop(0, p.dark); q.addColorStop(.25, p.base); q.addColorStop(.5, p.light); q.addColorStop(.75, p.base); q.addColorStop(1, p.dark);
    g.fillStyle = q; g.fillRect(0, 0, L, W);
    {
      // schubben: rijen dakpannen, punt naar de staart
      for (let i = 17; i >= -1; i--) for (let k = -3; k <= 3; k++) {
        const x = i * 16, y = mid + (k + (i % 2 ? .5 : 0)) * 19, e = Math.abs(y - mid) / (H / 2);
        g.fillStyle = e > .72 ? p.dark : e > .3 ? p.base : p.light; g.strokeStyle = p.seam; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(x + 15, y - 10); g.quadraticCurveTo(x - 5, y - 9, x - 7, y); g.quadraticCurveTo(x - 5, y + 9, x + 15, y + 10); g.fill(); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.14)"; g.beginPath(); g.moveTo(x + 9, y - 6); g.quadraticCurveTo(x, y - 5, x - 2, y - 1); g.stroke();
      }
      q = g.createLinearGradient(0, m, 0, W - m); q.addColorStop(0, "rgba(0,0,0,.6)"); q.addColorStop(.3, "rgba(0,0,0,0)"); q.addColorStop(.7, "rgba(0,0,0,.05)"); q.addColorStop(1, "rgba(0,0,0,.65)"); g.fillStyle = q; g.fillRect(0, 0, L, W);
    }
    g.restore();
    // rugkam
    for (let x = 0; x < L; x += 64) for (const dx of [0, L]) { g.fillStyle = p.line; g.beginPath(); g.moveTo(x + 56 + dx - L * 0, mid - 15); g.lineTo(x + dx + 2, mid); g.lineTo(x + dx + 56, mid + 15); g.fill(); g.fillStyle = p.ridge; g.beginPath(); g.moveTo(x + dx + 52, mid - 9); g.lineTo(x + dx + 12, mid); g.lineTo(x + dx + 52, mid); g.fill(); g.fillStyle = p.ridge2; g.beginPath(); g.moveTo(x + dx + 52, mid); g.lineTo(x + dx + 12, mid); g.lineTo(x + dx + 52, mid + 9); g.fill(); }
    return c;
  }

  // Vloeiende lijn door punten: [x, y] → N stukjes met richting
  function curve(P, N) {
    const out = [], n = P.length - 1, at = (i) => P[clamp(i, 0, n)];
    for (let k = 0; k <= N; k++) {
      const u = k / N * n, i = Math.min(n - 1, Math.floor(u)), t = u - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      out.push([0, 1].map((m) => .5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t ** 3)));
    }
    let s = 0;
    return out.map((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(N, i + 1)], l = Math.hypot(p[0] - a[0], p[1] - a[1]); s += l; return { x: p[0], y: p[1], a: Math.atan2(b[1] - a[1], b[0] - a[0]), l, s, u: i / N }; });
  }
  // width(u) = halve breedte
  function body(g, tex, pts, width) {
    const pxl = 330;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      const w = width(p.u) * 160 / 128, sw = Math.max(2, Math.min(40, p.l * pxl)), sx = (p.s * pxl) % (256 - sw);
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.drawImage(tex, sx, 0, sw, 160, -p.l - .006, -w, p.l + .03, 2 * w); g.restore();
    }
  }
  const taper = (w, neck = .6, peak = .55) => (u) => w * (u < peak ? .1 + .9 * ease(u / peak) : lerp(1, neck, ease((u - peak) / (1 - peak))));


  // ---------- Kop van bovenaf ----------
  function head(g, p, x, y, a, s, o) { // o: open (ogen), bek, gloed
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.lineJoin = g.lineCap = "round";
    g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(.42, .1, .85, .5, 0, 0, TAU); g.fill();
    const both = (f) => { f(); g.save(); g.scale(1, -1); f(); g.restore(); };
    const shape = (d, fill, line = p.line, w = .07) => { const q = new Path2D(d); g.fillStyle = fill; g.fill(q); if (w) { g.strokeStyle = line; g.lineWidth = w; g.stroke(q); } };
    // horens
    both(() => {
      if (p.horn === "ram") shape("M.02 .3C-.25 .5-.62 .58-.7 .95C-.45 .98-.1 .85 .2 .48Z", p.hornC);
      else if (p.horn === "gewei") { shape("M0 .28C-.4 .36-.7 .5-1.05 .44C-.75 .66-.3 .62 .1 .42Z", p.hornC); shape("M-.35 .42C-.5 .62-.55 .8-.8 .9C-.5 .92-.25 .74-.15 .48Z", p.hornC); }
      else shape("M.02 .24C-.3 .3-.72 .34-1.08 .66C-.62 .66-.2 .64 .16 .46Z", p.hornC);
      shape("M.0 .36C-.14 .5-.24 .54-.38 .56C-.22 .66 .05 .62 .22 .44Z", p.base);
      g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = .035; for (const k of [.2, .36, .52]) { g.beginPath(); g.moveTo(-k, .28 + k * .2); g.lineTo(-k + .05, .52 + k * .16); g.stroke(); }
    });
    // onderkaak
    const j = o.bek * .2;
    if (o.bek > .02) {
      shape(`M.2 .24C.6 .3 .9 .24 ${1.05 + j} .14Q${1.14 + j} 0 ${1.05 + j}-.14C.9-.24 .6-.3 .2-.24Z`, "#5a0f0a");
      shape(`M.5 .1Q.9 .12 ${1.05 + j} 0Q.9-.12 .5-.1Z`, o.vuur || "#ff8a2a", "#5a0f0a", .02);
    }
    // schedel
    const top = g.createLinearGradient(0, -.5, 0, .5); top.addColorStop(0, p.base); top.addColorStop(.42, p.light); top.addColorStop(.62, p.base); top.addColorStop(1, p.dark);
    const k = -o.bek * .06;
    shape(`M-.3 0C-.3-.3-.12-.42 .08-.46C.24-.48 .32-.42 .42-.3C.54-.22 .68-.2 ${.8 + k}-.24C${.98 + k}-.28 ${1.1 + k}-.16 ${1.1 + k} 0C${1.1 + k} .16 ${.98 + k} .28 ${.8 + k} .24C.68 .2 .54 .22 .42 .3C.32 .42 .24 .48 .08 .46C-.12 .42-.3 .3-.3 0Z`, top);
    // wenkbrauwen, neusrug, schubben
    both(() => { shape("M-.02 .2C.14 .42 .3 .36 .5 .2C.34 .2 .2 .12 .04 .08Z", p.light, p.seam, .03); });
    for (const [x0, w0] of [[-.16, .1], [.04, .09], [.24, .075], [.44, .06], [.62, .05]]) shape(`M${x0 - .1} 0L${x0 + .08}-${w0}L${x0 + .12} 0L${x0 + .08} ${w0}Z`, p.ridge, p.seam, .025);
    both(() => { g.fillStyle = p.line; g.beginPath(); g.ellipse(.94 + k, .11, .055, .03, .5, 0, TAU); g.fill();
      // oog
      if (o.open > .08) {
        g.save(); g.translate(.31, .28); g.rotate(-.5);
        g.fillStyle = p.line; g.beginPath(); g.ellipse(0, 0, .15, .1 * o.open + .03, 0, 0, TAU); g.fill();
        g.fillStyle = p.eye; g.beginPath(); g.ellipse(0, 0, .11, .075 * o.open, 0, 0, TAU); g.fill();
        g.fillStyle = "#170502"; g.beginPath(); g.ellipse(.01, 0, .025, .072 * o.open, 0, 0, TAU); g.fill();
        g.restore();
      } else { g.strokeStyle = p.line; g.lineWidth = .05; g.beginPath(); g.moveTo(.18, .3); g.quadraticCurveTo(.3, .35, .44, .23); g.stroke(); } });
    if (o.bek > .1) both(() => { g.fillStyle = "#fff4d8"; for (const x0 of [.7, .84, .97]) { g.beginPath(); g.moveTo(x0 + k, .22 - (x0 - .7) * .25); g.lineTo(x0 + .08 + k, .32 - (x0 - .7) * .5); g.lineTo(x0 + .09 + k, .18 - (x0 - .7) * .25); g.fill(); } });
    g.restore();
  }


  // Vleugel: f = 0 dicht langs het lijf, 1 helemaal open. side = ±1
  function wing(g, p, x, y, a, s, f, side) {
    g.save(); g.translate(x, y); g.rotate(a); s *= lerp(.62, 1, clamp(f * 1.3)); g.scale(s, s * side);
    const at = (o, r, t) => [o[0] + Math.cos(t) * r, o[1] + Math.sin(t) * r];
    const elbow = at([0, 0], .5, lerp(2.5, 1.2, f)), wrist = at(elbow, .55, lerp(3.0, .75, f));
    const tips = [0, 1, 2, 3].map((i) => at(wrist, [1.15, 1.2, 1.1, .9][i] * lerp(.82, 1, f), lerp(2.95 + i * .09, 1.15 + i * .5, f)));
    const last = at([0, 0], lerp(.75, .6, f), lerp(3.0, 2.75, f));
    const m = new Path2D(); m.moveTo(0, 0); m.lineTo(...elbow); m.lineTo(...wrist);
    let prev = wrist;
    tips.forEach((t, i) => { if (!i) m.lineTo(...t); else { const c = [(prev[0] + t[0]) / 2 * .8 + wrist[0] * .2, (prev[1] + t[1]) / 2 * .8 + wrist[1] * .2]; m.quadraticCurveTo(...c, ...t); } prev = t; });
    m.quadraticCurveTo((prev[0] + last[0]) / 2 * .85, (prev[1] + last[1]) / 2 * .85, ...last); m.closePath();
    g.lineJoin = g.lineCap = "round";
    g.save(); g.translate(.03, .07 * side); g.fillStyle = "rgba(0,0,0,.35)"; g.fill(m); g.restore();
    const q = g.createRadialGradient(...wrist, .05, ...wrist, 1.25); q.addColorStop(0, p.mem2); q.addColorStop(1, p.mem); g.fillStyle = q; g.fill(m); g.strokeStyle = p.line; g.lineWidth = .05; g.stroke(m);
    g.save(); g.clip(m); g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = .03; for (let i = 0; i < 3; i++) for (const k of [.45, .7]) { g.beginPath(); g.moveTo(lerp(wrist[0], tips[i][0], k), lerp(wrist[1], tips[i][1], k)); g.quadraticCurveTo(lerp(wrist[0], (tips[i][0] + tips[i + 1][0]) / 2, k * .75), lerp(wrist[1], (tips[i][1] + tips[i + 1][1]) / 2, k * .75), lerp(wrist[0], tips[i + 1][0], k), lerp(wrist[1], tips[i + 1][1], k)); g.stroke(); } g.restore();
    const bone = (A, B, w) => { for (const [lw, col] of [[w + .05, p.line], [w, p.base], [w * .4, p.light]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke(); } };
    tips.slice().reverse().forEach((t) => bone(wrist, t, .035)); bone([0, 0], elbow, .13); bone(elbow, wrist, .1);
    g.fillStyle = p.hornC; g.strokeStyle = p.line; g.lineWidth = .03; g.beginPath(); g.moveTo(wrist[0] - .05, wrist[1]); g.lineTo(wrist[0] + .17, wrist[1] + .1); g.lineTo(wrist[0] + .03, wrist[1] + .1); g.fill(); g.stroke();
    g.restore();
  }
  function leg(g, p, x, y, a, s, side) {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s * side); g.lineCap = "round"; g.lineJoin = "round";
    for (const [w, c] of [[.34, p.line], [.25, p.base]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-.15, .45, .18, .62); g.stroke(); }
    for (const t of [-.5, 0, .5]) { const d = t + .35; for (const [w, c] of [[.16, p.line], [.09, p.base]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(.18, .62); g.lineTo(.18 + Math.cos(d) * .24, .62 + Math.sin(d) * .24); g.stroke(); }
      g.fillStyle = p.hornC; g.strokeStyle = p.line; g.lineWidth = .025; g.save(); g.translate(.18 + Math.cos(d) * .27, .62 + Math.sin(d) * .27); g.rotate(d); g.beginPath(); g.moveTo(-.03, -.06); g.lineTo(.17, 0); g.lineTo(-.03, .06); g.fill(); g.stroke(); g.restore(); }
    g.restore();
  }


  // ---------- Nesten (vast plaatje) ----------
  function rocks(g, r, n, cols, R0, R1, s0, s1) {
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = lerp(R0, R1, r()), s = lerp(s0, s1, r()), x = Math.cos(a) * d, y = Math.sin(a) * d, k = 5 + (r() * 3 | 0), ro = r() * 6, pts = Array.from({ length: k }, (_, j) => [Math.cos(ro + j / k * TAU) * s * lerp(.7, 1, r()), Math.sin(ro + j / k * TAU) * s * lerp(.7, 1, r())]);
      g.save(); g.translate(x, y); for (const [dx, dy, sc, col] of [[.025, .035, 1, "rgba(0,0,0,.45)"], [0, 0, 1, cols[0]], [-s * .1, -s * .14, .7, cols[1 + (i % (cols.length - 1))]]]) { g.fillStyle = col; g.beginPath(); pts.forEach(([a, b]) => g.lineTo(dx + a * sc, dy + b * sc)); g.fill(); } g.restore(); }
  }
  function crack(g, r, x, y, a, len, glow) { const P = [[x, y]]; for (let i = 0; i < 5; i++) { a += (r() - .5) * 1.1; x += Math.cos(a) * len / 5; y += Math.sin(a) * len / 5; P.push([x, y]); } g.lineCap = g.lineJoin = "round"; for (const [w, c] of [[.07, glow[0]], [.035, glow[1]], [.012, glow[2]]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); P.forEach((p) => g.lineTo(...p)); g.stroke(); } }
  const ORANGE = ["rgba(150,30,5,.8)", "#ff6a1a", "#ffe08a"];
  const GROUND = {
    oud(g, r) { fillHex(g, "#3b2c2b", "#1c1314"); for (let i = 0; i < 9; i++) crack(g, r, Math.cos(i * .7) * .9, Math.sin(i * .7) * .9, i * .7 + PI, .6, ORANGE); rocks(g, r, 46, ["#120c0d", "#4b3a3a", "#5d4946", "#3e3031"], .74, .95, .05, .12); },
    drie(g, r) { fillHex(g, "#4b5330", "#20261a"); for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * .6; g.fillStyle = "rgba(14,30,30,.75)"; g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, .1 + r() * .14, .06 + r() * .08, r() * 3, 0, TAU); g.fill(); } rocks(g, r, 60, ["#141a10", "#5b6540", "#6f7a4c", "#454d32"], .7, .95, .05, .12); },
  };
  function fillHex(g, a, b) { const q = g.createRadialGradient(0, 0, .1, 0, 0, 1); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; hexPath(g, 1); g.fill(); g.clip(); }

  // ---------- Kleuren ----------
  // h = tint, s = kracht, l = licht; kam, oog en vlies (mem) zijn eigen tinten
  const pal = (h, s, l, kam, oog, mh = h, ms = s) => { const c = (hh, ss, ll) => `hsl(${hh},${ss}%,${ll}%)`; return {
    line: c(h, s * .7, 8), dark: c(h, s, l * .55), base: c(h, s, l), light: c(h, s * .85, Math.min(88, l * 1.42)), seam: c(h, s, l * .4),
    ridge: c(kam, 88, 62), ridge2: c(kam, 72, 40), hornC: "#efdfb6", eye: oog, mem: c(mh, ms, l * .62), mem2: c(mh, ms, Math.min(78, l * 1.3)) }; };
  const COLORS = {
    rood: pal(6, 73, 40, 36, "#ffe23a"), blauw: pal(212, 52, 38, 26, "#ffdf3a"), groen: pal(150, 58, 30, 46, "#ffcf2a"), paars: pal(282, 46, 42, 48, "#ffe23a"),
    zwart: { ...pal(262, 18, 23, 268, "#ff3b2f", 345, 62), hornC: "#d8d0e4" }, goud: pal(41, 78, 44, 8, "#7af0ff"), ijs: { ...pal(196, 42, 66, 205, "#1668ff"), line: "#17303c", seam: "#4d8299" }, roze: pal(330, 58, 46, 190, "#fff07a"),
  };
  const skins = new Map();
  const tex = (color) => skins.get(color) ?? (skins.set(color, skin(COLORS[color])), skins.get(color));

  // ---------- De draken ----------
  const mix = (A, B, t) => A.map((p, i) => [lerp(p[0], B[i][0], t), lerp(p[1], B[i][1], t)]);
  const sway = (P, t, k, from = 0) => P.map(([x, y], i) => i < from ? [x, y] : [x + Math.sin(t * .9 + i * .7) * k, y + Math.cos(t * .75 + i * .8) * k]);
  const spiral = (a0, turns, r0, r1, n) => Array.from({ length: n }, (_, i) => { const u = i / (n - 1), a = a0 + u * turns * TAU, r = lerp(r0, r1, u); return [Math.cos(a) * r, Math.sin(a) * r]; });
  const end = (pts) => pts[pts.length - 1];
  function plain(g, p, tex, pts, w, hs, s) { body(g, tex, pts, w); const e = end(pts); head(g, p, e.x, e.y, e.a, hs, s); return [{ x: e.x + Math.cos(e.a) * hs, y: e.y + Math.sin(e.a) * hs, a: e.a }]; }
  const KINDS = {
    oud: {
      draw(g, s, d) { // opgerold om zijn eigen staart
        const S = spiral(-.5, 1.42, .66, .2, 13), A = S.slice(); A[9] = [-.44, -.16]; A[10] = [-.34, -.3]; A[11] = [-.12, -.26]; A[12] = [.1, -.1];
        const pts = curve(sway(mix(S, A, s.a), s.t, .008, 8), 130), b = pts[78], w = taper(.165 + Math.sin(s.t * 1.6) * .004, .62, .5);
        body(g, d.tex, pts.slice(0, 79), (u) => w(u)); leg(g, d.p, b.x, b.y, b.a, .3, 1);
        for (const q of [-1, 1]) wing(g, d.p, b.x, b.y, b.a, .44 + s.f * .3, .05 + s.a * .07 + s.f * .88, q);
        return plain(g, d.p, d.tex, pts.slice(76), (u) => w(lerp(pts[76].u, 1, u)), .34 + s.a * .06 + s.f * .04, s);
      } },
    drie: {
      draw(g, s, d) { // elke kop is een derde van de levens
        const T = curve(sway([[.02, -.8], [-.36, -.72], [-.62, -.44], [-.56, -.1], [-.3, .06], [-.06, .06]], s.t, .006), 70);
        for (const q of [-1, 1]) { leg(g, d.p, -.3, .04 + q * .06, .2, .42, q); }
        body(g, d.tex, T, (u) => .03 + .19 * ease(u));
        const N = [ // slapend, wakker
          [[[-.18, .02], [-.1, -.28], [.12, -.44], [.36, -.42]], [[-.18, .02], [-.12, -.26], [.06, -.42], [.3, -.4]]],
          [[[-.18, .1], [-.3, .38], [-.14, .6], [.1, .62]], [[-.18, .1], [-.16, .34], [0, .5], [.2, .58]]],
          [[[-.2, .06], [.02, .1], [.2, .2], [.32, .08]], [[-.2, .06], [.0, .02], [.16, .04], [.34, .12]]]], out = [];
        N.forEach(([S, A], i) => {
          const dead = s.lost > i ? clamp(s.lostT[i] ?? 1) : 0, pts = curve(sway(mix(S, A, s.a), s.t + i * 2, .014 * (1 - dead), 1), 44), cut = 1 - dead * .55, P = pts.slice(0, Math.max(6, Math.round(pts.length * cut)));
          body(g, d.tex, P, (u) => lerp(.13, .085, u)); const e = end(P);
          if (dead < .9) { g.globalAlpha = 1 - dead; head(g, d.p, e.x, e.y, e.a, (.3 + s.a * .03 + s.f * .03) * (1 - dead * .4), s); g.globalAlpha = 1; if (!dead) out.push({ x: e.x + Math.cos(e.a) * .32, y: e.y + Math.sin(e.a) * .32, a: e.a }); }
          else { g.fillStyle = d.p.line; g.beginPath(); g.ellipse(e.x, e.y, .05, .1, e.a, 0, TAU); g.fill(); g.fillStyle = "#c9482e"; g.beginPath(); g.ellipse(e.x, e.y, .032, .072, e.a, 0, TAU); g.fill(); }
        });
        return out;
      } },
  };

  const draw = (g, look, s) => KINDS[look.kind].draw(g, s, { p: COLORS[look.color], tex: tex(look.color) });
  const ground = (g, kind) => { g.save(); GROUND[kind](g, seed(kind === "oud" ? 11 : 16)); g.restore(); };

  return { AIM, KINDS: Object.keys(KINDS), COLORS: Object.keys(COLORS), ground, draw, PAL: COLORS, tex, curve, body, head, wing }; // vanaf PAL: voor de vliegende draak (js/draak-einde.js)
})();
