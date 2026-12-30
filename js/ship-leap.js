// Schip op de gebeurtenissteen (Burchten en Barbaren; gebruikerskeuze 2026-12-30: variant 1 "Uit de steen" uit
// https://claude.ai/artifact/AvKiSivwkn23kvyDX3mwLi): de steen springt op, het drakenschip komt eruit los en vaart
// over het bord naar het schip op het Noormannenspoor. Pas daarna doet dat schip zijn stap (js/barbarians.js).
// Alleen kleine elementen met CSS-transform en dekking (geen canvas over het hele scherm), daarna alles weer weg.
// Het verloop hangt aan setTimeout, niet aan het tekenen: een worp kan hier niet blijven hangen.
const ShipLeap = (() => {
  const UP = 250, FREE = 950, GO = 1050, ARRIVE = 2250; // ms na het landen: steen omhoog, schip los, varen, bij het spoor
  const BIG = 2.5;      // zo veel groter wordt de steen
  const SHIP_W = 3.1;   // lengte van het schip op zijn grootst (stralen van een tegel)
  const STEPS = 30;
  const ease = (k) => k * k * (3 - 2 * k);
  const back = "cubic-bezier(0.3, 1.6, 0.5, 1)";

  let under = null, over = null, timers = [], finish = null;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function add(host, cls, size, x, y) {
    const el = document.createElement("div");
    el.className = cls;
    if (size) Object.assign(el.style, { width: `${size}px`, height: `${size}px`, left: `${x - size / 2}px`, top: `${y - size / 2}px` });
    host.append(el);
    return el;
  }
  const anim = (el, frames, duration, easing = "linear") => el.animate(frames, { duration, easing, fill: "both" });

  function rings(x, y, size, colors) {
    colors.forEach((c, i) => {
      const el = add(over, "sl-ring", size, x, y);
      el.style.borderColor = c;
      el.animate([{ transform: "scale(0.1)", opacity: 0.95 }, { transform: "scale(1)", opacity: 0 }], { duration: 900, delay: i * 120, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)", fill: "both" });
    });
  }

  // De vaart als sleutelbeelden: bocht van de steen naar het spoor, daar met de boeg naar de poort (naar beneden)
  function voyage(a, b, r, big, small) {
    const p1 = [a.x - 2.2 * r, a.y + (b.y > a.y ? -1.6 : 1.6) * r], p2 = [b.x + 0.9 * r, b.y - 2.6 * r];
    const at = (k) => [0, 1].map((i) => (1 - k) ** 3 * [a.x, a.y][i] + 3 * k * (1 - k) ** 2 * p1[i] + 3 * k * k * (1 - k) * p2[i] + k ** 3 * [b.x, b.y][i]);
    let turn = null;
    return Array.from({ length: STEPS + 1 }, (_, i) => {
      const k = ease(i / STEPS), [x, y] = at(k), q = at(Math.max(0, k - 0.02)), n = at(Math.min(1, k + 0.02));
      let ang = Math.atan2(n[1] - q[1], n[0] - q[0]);
      if (turn != null) ang = turn + Math.atan2(Math.sin(ang - turn), Math.cos(ang - turn));
      turn = ang;
      const down = Math.PI / 2 + Math.round((ang - Math.PI / 2) / (2 * Math.PI)) * 2 * Math.PI, w = Math.max(0, (k - 0.75) / 0.25);
      const s = (big + (small - big) * k ** 1.6) / big;
      return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(ang + (down - ang) * w).toFixed(3)}rad) scale(${s.toFixed(3)})` };
    });
  }

  // die: wat Dice.lift() teruggeeft. Promise: true = schip is bij het spoor, false = afgebroken of niets te tonen
  function play(die) {
    stop();
    under = document.getElementById("shipleap"); over = document.getElementById("shipleap-top");
    const goal = Barbarians.shipOnScreen();
    if (!under || !over || !die || !goal) { die?.el.remove(); return Promise.resolve(false); }
    const box = under.getBoundingClientRect(), to = { x: goal.x - box.left, y: goal.y - box.top };
    const r = die.unit / 0.7; // steen = 0,35 tegelbreedte (DIE_SIZE_IN_TILES), dus dit is de straal van een tegel
    const big = SHIP_W * r, small = goal.length;

    const dim = add(under, "sl-dim"), glow = add(under, "sl-glow", 4.4 * r, die.x, die.y);
    anim(dim, [{ opacity: 0 }, { opacity: 1 }], 350);
    anim(glow, [{ opacity: 0, transform: "scale(0.3)" }, { opacity: 1, transform: "scale(1)" }], 400, "ease-out");
    const el = die.el;
    el.className = "sl-die";
    Object.assign(el.style, { left: `${die.x - die.size / 2}px`, top: `${die.y - die.size / 2}px`, transform: "" });
    under.append(el);
    el.animate([{ transform: `scale(${1 / BIG})` }, { transform: `scale(${1 / BIG})` }], { duration: UP, fill: "both" });
    sound.drum(0.35, UP / 1000);

    later(() => anim(el, [{ transform: `scale(${1 / BIG})` }, { transform: "scale(1)" }], 400, back), UP);
    later(() => el.animate([-4, 4, -3, 3, 0].map((d) => ({ transform: `scale(1) rotate(${d}deg)` })), { duration: FREE - UP - 400, fill: "both" }), UP + 400);
    later(() => {
      for (const x of [el, glow]) anim(x, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.75)" }], 600, "ease-in");
      rings(die.x, die.y, 4.8 * r, ["#eafaff", "#ffd34d", "#eafaff"]);
      sound.horn();
      const frames = voyage(die, to, r, big, small), ms = ARRIVE - GO;
      // kielzog: lichte vlekken die een paar tellen achter het schip aan varen
      for (let i = 1; i <= 7; i++) {
        const w = add(over, "sl-wake", 0.9 * r, 0, 0);
        w.animate(frames, { duration: ms, delay: GO - FREE + i * 38, fill: "both" });
        w.animate([{ opacity: 0 }, { opacity: 0.6 - i * 0.07, offset: 0.15 }, { opacity: 0.6 - i * 0.07, offset: 0.85 }, { opacity: 0 }], { duration: ms, delay: GO - FREE + i * 38, fill: "both" });
      }
      const ship = add(over, "sl-ship");
      Object.assign(ship.style, { width: `${big}px`, height: `${big * 0.52}px`, left: `${-big / 2}px`, top: `${-big * 0.26}px` });
      ship.innerHTML = `<svg viewBox="-50 -26 100 52">${Barbarians.art}</svg>`;
      ship.firstChild.animate([{ transform: "scale(0.2)" }, { transform: "scale(1)" }], { duration: 380, easing: back, fill: "both" });
      ship.animate(frames, { duration: ms, delay: GO - FREE, fill: "both" });
      sound.splash((GO - FREE) / 1000);
    }, FREE);
    later(() => {
      over.replaceChildren();
      rings(to.x, to.y, 2.6 * r, ["#fff3c4", "#ffd34d"]);
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], 900);
      sound.drum(0.7);
      const done = finish; finish = null;
      done?.(true); // nu mag het schip op het spoor zijn stap doen
      later(clear, 1200);
    }, ARRIVE);
    return new Promise((res) => { finish = res; });
  }

  function clear() { under?.replaceChildren(); over?.replaceChildren(); }
  // Terug naar het menu of een nieuw potje: meteen weg
  function stop() {
    timers.forEach(clearTimeout); timers = [];
    clear();
    const done = finish; finish = null;
    done?.(false);
  }

  // ---------- Geluid (Web Audio, geen bestanden): trom, hoorn, plons ----------
  let audio = null;
  function out(level, at, len) {
    if (!api.sound) return null;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const g = audio.createGain(), t = audio.currentTime + at;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      g.connect(audio.destination);
      return { g, t };
    } catch { return null; }
  }
  function tone(type, from, to, level, at, len) {
    const o = out(level, at, len); if (!o) return;
    const s = audio.createOscillator(); s.type = type;
    s.frequency.setValueAtTime(from, o.t); s.frequency.exponentialRampToValueAtTime(to, o.t + len);
    s.connect(o.g); s.start(o.t); s.stop(o.t + len);
  }
  const sound = {
    drum: (level = 0.7, at = 0) => tone("sine", 82, 38, level, at, 0.35),
    horn: () => { for (const m of [1, 1.5, 2.01]) tone("sawtooth", 98 * m, 110 * m, 0.08 / m, 0, 1.1); },
    splash(at) {
      const o = out(0.3, at, 0.8); if (!o) return;
      const n = Math.floor(audio.sampleRate * 0.8), buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const s = audio.createBufferSource(), f = audio.createBiquadFilter();
      s.buffer = buf; f.type = "lowpass"; f.frequency.setValueAtTime(2600, o.t); f.frequency.exponentialRampToValueAtTime(300, o.t + 0.8);
      s.connect(f).connect(o.g); s.start(o.t); s.stop(o.t + 0.8);
    },
  };

  const api = { play, stop, BIG, MS: ARRIVE, sound: true };
  return api;
})();
