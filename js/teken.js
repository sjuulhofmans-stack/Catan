// Gedeeld tekengereedschap voor het koopmansschip en het dorpsfeest (js/koopschip.js, js/feest.js).
// Maten in bordeenheden (een tegel heeft straal 1), licht van linksboven.
//   Teken.fit(el, naam, vak)  canvas el[naam] precies over dat stuk bord [x0, y0, x1, y1]; null = 0x0 (rust)
//   Teken.sound()             geluid: { noise, tone }, zonder bestanden
const Teken = (() => {
  const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const sm = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  const rnd = (i) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const KINDS = ["hout", "wol", "graan", "steen", "erts"], cards = {};
  const loadCards = () => { for (const k of KINDS) if (!cards[k]) { cards[k] = new Image(); cards[k].src = `assets/cards/${k}.webp`; } };
  const cache = {};
  function glow(x, rgb, px, py, r, a = 1, flat = 1) {
    if (a <= 0.005) return;
    if (!cache[rgb]) {
      const c = cache[rgb] = document.createElement("canvas"); c.width = c.height = 64;
      const y = c.getContext("2d"), g = y.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.35, `rgba(${rgb},.5)`); g.addColorStop(1, `rgba(${rgb},0)`);
      y.fillStyle = g; y.fillRect(0, 0, 64, 64);
    }
    const o = x.globalAlpha; x.globalAlpha = o * clamp(a); x.drawImage(cache[rgb], px - r, py - r * flat, r * 2, r * 2 * flat); x.globalAlpha = o;
  }
  const at = (x, px, py, rot, s, f) => { x.save(); x.translate(px, py); x.rotate(rot); x.scale(s, s); f(x); x.restore(); };
  const oval = (x, c, a, b, r, r2 = r, rot = 0) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, r, r2, rot, 0, TAU); x.fill(); };
  const box = (x, c, a, b, w, h, r = 0.02) => { x.fillStyle = c; x.beginPath(); x.roundRect(a, b, w, h, r); x.fill(); };
  const poly = (x, c, p) => { x.fillStyle = c; x.beginPath(); p.forEach((q) => x.lineTo(...q)); x.closePath(); x.fill(); };
  const line = (x, c, w, ...p) => { x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = "round"; x.beginPath(); p.forEach((q) => x.lineTo(...q)); x.stroke(); };
  function card(x, kind, px, py, h, rot = 0, flip = 1, a = 1, lit = 0) {
    const i = cards[kind]; if (!i?.naturalWidth || a <= 0.01) return;
    const w = h * 0.714;
    if (lit) glow(x, "255,222,120", px, py, h * 1.1, lit * a);
    x.save(); x.globalAlpha *= clamp(a); x.translate(px, py); x.rotate(rot); x.scale(Math.max(0.05, Math.abs(flip)), 1);
    box(x, "rgba(15,8,0,.4)", -w / 2 + 0.03, -h / 2 + 0.04, w, h, 0.05); x.drawImage(i, -w / 2, -h / 2, w, h); x.restore();
  }
  // Poppetje van schuin boven; c = kleur van de kleren, j = sprong
  function folk(x, px, py, c, s = 1, j = 0) {
    oval(x, "rgba(0,0,0,.35)", px + 0.015 * s, py + 0.02 * s, 0.055 * s, 0.03 * s);
    at(x, px, py - j, 0, s, () => {
      line(x, "#e8b98f", 0.022, [-0.05, -0.1 - j], [-0.03, -0.06], [0.03, -0.06], [0.05, -0.1 - j]);
      box(x, c, -0.036, -0.085, 0.072, 0.09, 0.03); oval(x, "#eabf95", 0, -0.115, 0.034); x.fillStyle = "#5a3519"; x.beginPath(); x.arc(0, -0.122, 0.035, Math.PI, 0); x.fill();
    });
  }
  // ---------- Canvas ----------
  const around = (P, l, u, r, d) => [Math.min(...P.map((p) => p.x)) - l, Math.min(...P.map((p) => p.y)) - u, Math.max(...P.map((p) => p.x)) + r, Math.max(...P.map((p) => p.y)) + d];
  // Zo groot als het stuk bord dat het nodig heeft, hoogstens 1280 beeldpunten breed
  function fit(el, name, area) {
    const c = el[name];
    if (!area) { if (c.width) { c.width = c.height = 0; c.dataset.k = ""; } return null; }
    const m = el.board.getScreenCTM();
    if (!m) return null;
    const T = el.table.getBoundingClientRect(), x = c.getContext("2d");
    const l = Math.max(0, Math.floor(area[0] * m.a + m.e - T.left)), o = Math.max(0, Math.floor(area[1] * m.d + m.f - T.top));
    const w = Math.max(1, Math.min(innerWidth, Math.ceil(area[2] * m.a + m.e - T.left)) - l), h = Math.max(1, Math.min(innerHeight, Math.ceil(area[3] * m.d + m.f - T.top)) - o);
    const d = Math.min(1.25, devicePixelRatio || 1, 1280 / w), k = [l, o, w, h, d].join();
    if (c.dataset.k !== k || !c.width) {
      c.dataset.k = k;
      Object.assign(c.style, { left: `${l}px`, top: `${o}px`, width: `${w}px`, height: `${h}px` });
      c.width = Math.round(w * d); c.height = Math.round(h * d);
    }
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height);
    x.setTransform(m.a * d, 0, 0, m.d * d, (m.e - T.left - l) * d, (m.f - T.top - o) * d);
    return x;
  }

  // ---------- Geluid ----------
  let audio = null, hiss = null;
  // noise(na, duur, toonhoogte, sterkte): doffe knal of geknetter; tone(na, hoogte, duur, sterkte, vorm): bel of noot
  function sound() {
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const a = audio, t0 = a.currentTime + 0.02;
      if (!hiss) { hiss = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const env = (g, at, len, vol) => { g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len); };
      return {
        noise(after, len, freq, vol) {
          const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), at = t0 + after;
          s.buffer = hiss; s.loop = true; f.type = "lowpass"; f.frequency.setValueAtTime(freq, at); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.25), at + len);
          env(g, at, len, vol); s.connect(f).connect(g).connect(a.destination); s.start(at); s.stop(at + len + 0.05);
        },
        tone(after, freq, len, vol, type = "sine") {
          const o = a.createOscillator(), g = a.createGain(), at = t0 + after;
          o.type = type; o.frequency.value = freq; env(g, at, len, vol); o.connect(g).connect(a.destination); o.start(at); o.stop(at + len + 0.05);
        },
      };
    } catch { return { noise() {}, tone() {} }; } // geen geluid
  }

  return { TAU, clamp, mix, sm, rnd, loadCards, glow, at, oval, box, poly, line, card, folk, around, fit, sound };
})();
