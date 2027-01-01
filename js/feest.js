// Dorpsfeest (aan of uit bij de spelregels, main.js sectie "Dorpsfeest"): wie vijf worpen lang niets kreeg, krijgt een feest bij
// een eigen dorp of stad. De avond valt, vlaggetjes, zeshoekig vuurwerk, en uit een tegel ernaast komt een kaart naar keuze.
//   Feest.play({ home, tile, color, model }, { onGift })   Promise, klaar als de kaart kan vliegen (js/cards.js doet dat);
//                                                          daarna wordt het vanzelf weer dag
//   Feest.skip() / stop()
// Ontwerpen: https://claude.ai/artifact/Fm6DYiEjU5qC6Bjnf5aArN. Maten in bordeenheden (een tegel heeft straal 1).
const Feest = (() => {
  const { TAU, clamp, mix, sm, rnd, glow, oval, poly, line, folk } = Teken;
  const COL = ["#e8432f", "#ffd257", "#3fb7a9", "#f78fb3", "#5b8def", "#9be15d"];
  const RGB = ["255,90,70", "255,214,100", "90,220,205", "255,150,200", "130,170,255", "170,240,110"];
  const FIRE = 2.2, SHOOT = 5;      // eerste pijl, en zo lang gaan er pijlen omhoog (seconden)
  const EVERY = 0.62, LIFE = 1.9;   // tussen twee pijlen, en zo lang bloeit er een
  const GIFT = 7.6, DAY = 10.4, END = 12; // kaart uit de tegel, het wordt weer dag, alles weg

  // ---------- Vlaggetjes, lampjes en dorpelingen ----------
  const bulb = (x, px, py, l, a = 0.8) => { glow(x, "255,205,110", px, py, 0.15, a); oval(x, l, px, py, 0.028); };
  function decor(x, F, c, k) {
    const N = 6, R = 0.72, P = Array.from({ length: N }, (_, i) => { const a = (i + 0.5) * TAU / N; return [F.x + Math.cos(a) * R, F.y + Math.sin(a) * R * 0.86]; }).sort((a, b) => a[1] - b[1]);
    const ring = Array.from({ length: N }, (_, i) => { const a = (i + 0.5) * TAU / N; return [F.x + Math.cos(a) * R, F.y + Math.sin(a) * R * 0.86]; });
    P.forEach((p) => { oval(x, "rgba(0,0,0,.4)", p[0] + 0.03, p[1] + 0.02, 0.06, 0.03); line(x, "#5c3a1c", 0.035, p, [p[0], p[1] - 0.42 * k]); oval(x, "#f0c65a", p[0], p[1] - 0.44 * k, 0.034); });
    for (let i = 0; i < 9; i++) { const a = i * TAU / 9 + 0.3, r = 0.5; folk(x, F.x + Math.cos(a) * r, F.y + Math.sin(a) * r * 0.86 + 0.06, COL[i % 6], 1.15 * k, Math.abs(Math.sin(c * 5 + i * 1.3)) * 0.06); }
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % N], f = (u) => [mix(p[0], q[0], u), mix(p[1], q[1], u) - 0.42 * k + Math.sin(u * Math.PI) * 0.13];
      line(x, "#3b2310", 0.012, ...Array.from({ length: 11 }, (_, j) => f(j / 10)));
      for (let j = 1; j < 6; j++) { const [a, b] = f(j / 6), w = Math.sin(c * 5 + j + i) * 0.02; poly(x, COL[(i * 2 + j) % 6], [[a - 0.05, b], [a + 0.05, b], [a + w, b + 0.12]]); }
      for (let j = 0; j < 5; j++) { const [a, b] = f((j + 0.5) / 5); bulb(x, a, b, "#fff2c4", 0.55 * k); }
    });
  }

  // ---------- Vuurwerk ----------
  function spark(x, rgb, a, b, c, d, w, k) { if (k <= 0.02) return; x.strokeStyle = `rgba(${rgb},${clamp(k)})`; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); }
  const rocketAt = (F, n) => ({ x: F.x + (rnd(n * 7 + 1) - 0.5) * 2.9, y: Math.max(F.top + 0.75, F.y - 1.25 - 1.15 * rnd(n * 7 + 2)), rgb: n % 3 ? RGB[Math.floor(rnd(n + 40) * 6)] : F.rgb }); // om de drie in de spelerskleur
  function rockets(x, F, t) {
    x.save(); x.globalCompositeOperation = "lighter"; x.lineCap = "round";
    for (let n = Math.max(0, Math.floor((t - LIFE - 0.7) / EVERY)); n * EVERY <= Math.min(t, SHOOT); n++) {
      const u = t - n * EVERY, R = rocketAt(F, n);
      if (u < 0.7) {
        const q = 1 - (1 - u / 0.7) ** 2, pt = (v) => [mix(F.x, R.x, v), mix(F.y - 0.2, R.y, v)];
        for (let j = 0; j < 7; j++) glow(x, "255,214,130", ...pt(Math.max(0, q - j * 0.035)), 0.08 - j * 0.008, 1 - j / 7);
        glow(x, "255,250,220", ...pt(q), 0.07);
      } else if (u < 0.7 + LIFE) {
        const q = (u - 0.7) / LIFE;
        glow(x, R.rgb, R.x, R.y, 1.5, 0.65 * (1 - q) ** 3);
        hexagon(x, R.x, R.y, q, R.rgb);
      }
    }
    x.restore();
  }
  function hexagon(x, px, py, q, rgb) { // twee zeshoeken in elkaar, net als de tegels
    const r = 1.15 * (1 - Math.exp(-4 * q)), g = q * q * 0.35, turn = q * 0.3;
    for (const [s, col] of [[1, rgb], [0.58, "255,236,180"]]) for (let i = 0; i < 48; i++) {
      const e = Math.floor(i / 8), f = (i % 8) / 8, A = e * TAU / 6 + turn, B = (e + 1) * TAU / 6 + turn;
      const a = mix(Math.cos(A), Math.cos(B), f) * s, b = mix(Math.sin(A), Math.sin(B), f) * s;
      spark(x, col, px + a * r * 0.86, py + b * r * 0.86 + g, px + a * r, py + b * r + g, f ? 0.026 : 0.045, 1.25 * (1 - q));
      if (!f) glow(x, col, px + a * r, py + b * r + g, 0.13, 1 - q);
    }
  }

  // ---------- De avond: een donkere laag met sterren boven zee (css: .feest-nacht) ----------
  function dusk(model) {
    const m = el.board.getScreenCTM(), T = el.table.getBoundingClientRect(), N = el.night;
    const px = (p) => [p.x * m.a + m.e - T.left, p.y * m.d + m.f - T.top], [fx, fy] = px(F);
    N.style.background = `radial-gradient(circle at ${fx}px ${fy}px, rgba(6,10,34,0) ${0.5 * m.a}px, rgba(6,10,34,.76) ${2.6 * m.a}px)`;
    const land = model.tiles.map((t) => px(t.center)), sky = [[], []];
    for (let i = 0; i < 160 && sky[1].length < 30; i++) {
      const x = Math.random() * T.width, y = Math.random() * T.height;
      if (land.every(([a, b]) => Math.hypot(a - x, b - y) > 1.15 * m.a)) sky[i % 2].push(`${x.toFixed()}px ${y.toFixed()}px ${i % 3 ? 0 : 1}px rgba(255,255,255,.8)`);
    }
    N.replaceChildren(...sky.map((s) => { const i = document.createElement("i"); i.style.boxShadow = s.join(","); return i; }));
    N.hidden = false;
    void N.offsetWidth; // zonder dit geen overgang
    N.classList.add("on");
  }

  // ---------- Verloop ----------
  let el = null, F = null, t = 0, clock = 0, last = 0, raf = 0, waiting = null, held = false, bangs = 0, gone = 0;
  function init(elements) { el = elements; } // { board, fx, night, table }
  function play({ home, tile, color, model }, { onGift } = {}) {
    stop();
    const m = el.board.getScreenCTM(), b = el.table.getBoundingClientRect(), n = parseInt(color.slice(1), 16);
    F = { x: home.x, y: home.y, rgb: [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, v + 50)).join(), top: m ? (b.top - m.f) / m.d : -9, tile };
    t = 0; bangs = 0; last = performance.now();
    clearTimeout(gone);
    dusk(model);
    CalmClock.hold(true); held = true; // bootjes en schapen staan even stil: dan blijft het vuurwerk vloeiend
    raf ||= requestAnimationFrame(frame);
    return new Promise((resolve) => { waiting = { resolve, onGift }; });
  }
  function give() { const w = waiting; waiting = null; w?.onGift?.(); w?.resolve(true); }
  function day() { // het wordt weer licht
    if (held) { held = false; CalmClock.hold(false); }
    el.night.classList.remove("on");
    clearTimeout(gone);
    gone = setTimeout(() => { el.night.hidden = true; el.night.replaceChildren(); }, 1700);
  }
  function skip() { give(); if (F) { t = Math.max(t, DAY); day(); } } // vangnet: meteen geven
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (F) day();
    F = null;
    if (el) Teken.fit(el, "fx", null);
    const w = waiting; waiting = null; w?.resolve(true);
  }
  function frame(now) {
    raf = 0;
    if (!F) return;
    const dt = clamp((now - last) / 1000, 0, 0.06);
    last = now; clock += dt; t += dt;
    try { draw(); } catch (err) { console.warn("Dorpsfeest tekenen mislukt", err); give(); stop(); return; }
    if (t >= END) { stop(); return; }
    raf ||= requestAnimationFrame(frame);
  }
  function draw() {
    const x = Teken.fit(el, "fx", [F.x - 2.9, F.y - 3.7, F.x + 2.9, F.y + 2]), k = sm(0.5, 1.6, t) * (1 - sm(DAY, END - 0.3, t));
    glow(x, "255,180,80", F.x, F.y, 1.5, 0.32 * k);
    if (k > 0.01) { x.globalAlpha = Math.min(1, k * 2); decor(x, F, clock, k); x.globalAlpha = 1; }
    const s = t - FIRE;
    if (s > 0 && s < SHOOT + LIFE + 0.8) {
      rockets(x, F, s);
      while (bangs * EVERY <= SHOOT && s > bangs * EVERY + 0.7) { bangs++; if (api.sound) { const a = Teken.sound(); a.noise(0, 0.5, 900, 0.2); a.noise(0.12, 0.8, 5200, 0.035); } }
    }
    glow(x, "255,222,120", F.tile.x, F.tile.y, 1.1, 0.8 * sm(GIFT - 0.6, GIFT, t) * (1 - sm(GIFT + 0.6, GIFT + 1.5, t)));
    if (waiting && t >= GIFT) give();
    if (held && t >= DAY) day();
  }

  const api = { init, play, skip, stop, sound: true, get busy() { return Boolean(F); } };
  return api;
})();
