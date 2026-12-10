// Worpanimatie "Inslag": het gegooide getal valt van grote hoogte op het midden van het bord,
// klapt neer met een schokgolf en een kleine schok, blijft even staan en vervaagt.
// Gekozen uit de kiespagina https://claude.ai/artifact/PdV6iT6rjCNL45eBtyNf3b (variant 2).
// Volgorde in main.js (afterRoll): stenen verdwijnen en tegelijk start RollFx.play(); als het getal
// wegvaagt (onDone) begint de lichtdans op de tegels (Glow.play).
const RollFx = (() => {
  const FALL = 1050;   // vallen tot de inslag
  const WAVE = 1700;   // schokgolf na de inslag
  const HOLD = 2300;   // vanaf de start: getal staat, daarna vervagen
  const FADE = 550;
  const SHAKE = 520;
  let cv = null, c = null, raf = 0, cur = null, dpr = 1;

  function pal(n) {
    if (n === 7) return { main: "#ff6a5c", glow: "rgba(255,40,30,.9)", light: "#ffd0c8" };
    if (n === 6 || n === 8) return { main: "#ff9466", glow: "rgba(255,110,60,.9)", light: "#ffe2d2" };
    return { main: "#ffe08a", glow: "rgba(255,196,70,.9)", light: "#fff6d8" };
  }
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const easeOut = (t) => 1 - (1 - t) ** 3;

  function init() {
    if (cv) return true;
    cv = document.getElementById("rollfx");
    if (!cv) return false;
    c = cv.getContext("2d");
    return true;
  }

  // Midden en tegelstraal van het bord in schermpixels (relatief aan het canvas)
  function geometry() {
    const svg = document.getElementById("board"), m = svg && svg.getScreenCTM();
    const r = cv.getBoundingClientRect();
    if (!m || !r.width) return null;
    return { x: m.e - r.left, y: m.f - r.top, R: Math.abs(m.a) };
  }

  // sum = gegooid getal; o.flip = op z'n kop (speler aan de bovenkant); o.onDone = als het getal wegvaagt
  function play(sum, o = {}) {
    stop();
    if (!init()) { o.onDone && o.onDone(); return; }
    dpr = Math.min(1.5, devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = geometry();
    if (!g) { o.onDone && o.onDone(); return; }
    cur = { sum, P: pal(sum), flip: !!o.flip, onDone: o.onDone, done: false, t0: null, g, W, H };
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    cancelAnimationFrame(raf); raf = 0; cur = null;
    if (c && cv) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); }
  }

  function loop(now) {
    const a = cur;
    if (!a) return;
    if (a.t0 == null) a.t0 = now;
    const t = now - a.t0, { g, P } = a, R = g.R, s = R * 3.1;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    const fadeK = 1 - cl((t - HOLD) / FADE);
    if (!a.done && t >= HOLD) { a.done = true; a.onDone && a.onDone(); }
    if (fadeK <= 0) { stop(); return; }

    // zachte donkere waas achter het getal, zodat het leesbaar is boven de tegels
    const dim = Math.min(cl(t / 300), fadeK) * 0.42;
    const vg = c.createRadialGradient(g.x, g.y, 0, g.x, g.y, R * 4.2);
    vg.addColorStop(0, `rgba(0,0,0,${dim})`);
    vg.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = vg;
    c.fillRect(g.x - R * 4.2, g.y - R * 4.2, R * 8.4, R * 8.4);

    // schokgolf
    const q = cl((t - FALL) / WAVE);
    if (q > 0 && q < 1) {
      c.strokeStyle = P.main;
      c.lineWidth = R * 0.25 * (1 - q);
      c.globalAlpha = (1 - q) * fadeK;
      c.beginPath();
      c.arc(g.x, g.y, R * (1 + 7 * easeOut(q)), 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }

    // het getal: valt van groot naar normaal, schudt bij de inslag
    const p = cl(t / FALL), st = t - FALL;
    const sh = st > 0 && st < SHAKE ? (1 - st / SHAKE) * R * 0.2 : 0;
    const sc = 1 + 4 * (1 - p) ** 2;
    c.save();
    c.translate(g.x + sh * Math.sin(t * 0.06), g.y + sh * Math.cos(t * 0.052));
    if (a.flip) c.rotate(Math.PI);
    c.scale(sc, sc);
    c.globalAlpha = p * fadeK;
    c.font = `900 ${s}px Cinzel, Georgia, serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.shadowColor = P.glow;
    c.shadowBlur = s * 0.25;
    c.fillStyle = P.main;
    c.fillText(String(a.sum), 0, s * 0.04);
    c.restore();

    raf = requestAnimationFrame(loop);
  }

  return { play, stop };
})();
