// Noormannenspoor (Burchten en Barbaren, stap 3): de geul in de plaquette links (#bb-overview, variant E
// uit het plan-artifact). Het drakenschip vaart bij elk schip op de gebeurtenissteen één plek dichterbij;
// op plek 7 valt het aan (bij de burchtpoort), daarna vaart het terug naar het begin.
// Getekend in ontwerp-eenheden van de lat (viewBox 332 x 47, liggend); de balk zelf is 90° tegen de
// klok in gedraaid, dus op het scherm vaart het schip van boven (x groot) naar beneden (x klein, de poort).
// Wat er bij de aanval gebeurt (krachtmeting, steden verliezen) doet main.js in onAttack (barbarianAttack,
// js/barbarian-attack.js). Tot de eerste aanval slapen struikrover en zeerover (main.js vraagt Barbarians.awake).
const Barbarians = (() => {
  const STEPS = 7;
  const START_X = 309, END_X = 55, GATE_X = 25, MID_Y = 23.5;
  const SHIP_SCALE = 0.56; // schip + rondje moeten binnen één stap (36) passen, anders vaart het over het volgende heen
  const HOLE_R = 7;
  const SAIL_MS = 1400, TURN_MS = 600, BACK_MS = 2400, ATTACK_MS = 2800;
  const xAt = (k) => START_X + (END_X - START_X) * k / STEPS;
  const NS = "http://www.w3.org/2000/svg";

  // Drakenschip van bovenaf (zelfde als in het artifact), wijst naar +x
  const SHIP = `${[-14, -3, 8, 19].map((x) => `<path class="bb-oar" d="M${x} -10L${x - 7} -23M${x} 10L${x - 7} 23" stroke="#4a2a14" stroke-width="2.6" stroke-linecap="round"/>`).join("")}` +
    `<path d="M32 0C22 -11 -18 -12 -30 -5L-35 0L-30 5C-18 12 22 11 32 0Z" fill="#6b3d1c" stroke="#1a0d06" stroke-width="2.2"/>` +
    `<path d="M27 0C18 -7 -16 -8 -26 -3L-29 0L-26 3C-16 8 18 7 27 0Z" fill="#8a5a2a"/>` +
    [-20, -10, 0, 10, 20].map((x, i) => `<circle cx="${x}" cy="-8.4" r="3.6" fill="${i % 2 ? "#e0b13a" : "#c8372d"}" stroke="#1a0d06" stroke-width="1.3"/><circle cx="${x}" cy="8.4" r="3.6" fill="${i % 2 ? "#c8372d" : "#e0b13a"}" stroke="#1a0d06" stroke-width="1.3"/>`).join("") +
    `<path d="M-4 -18h9v36h-9Z" fill="#f0e2bd" stroke="#1a0d06" stroke-width="1.6"/><path d="M-4 -12h9v6h-9ZM-4 0h9v6h-9ZM-4 12h9v6h-9Z" fill="#c8372d"/>` +
    `<path d="M31 0q5-8 13-7q-2 4-6 5q4 0 6 4q-7 2-13-2Z" fill="#6b3d1c" stroke="#1a0d06" stroke-width="1.6" stroke-linejoin="round"/><circle cx="39" cy="-2.6" r="1.2" fill="#f6d77e"/>` +
    `<path d="M-35 0q-7-5-4-10q3-2 5 1" fill="none" stroke="#1a0d06" stroke-width="2.2" stroke-linecap="round"/>`;
  // Burchtpoort (rechtop in de plaquette: voet naar het bord)
  const GATE = `<g transform="translate(${GATE_X} ${MID_Y}) scale(1.05)"><path d="M-15 14V-6h30v20Z" fill="#c8372d" stroke="#2a1208" stroke-width="2"/>` +
    [-15, -5, 5].map((x) => `<rect x="${x + 2}" y="-12" width="6" height="7" fill="#c8372d" stroke="#2a1208" stroke-width="1.6"/>`).join("") +
    `<path d="M-6 14V4a6 6 0 0 1 12 0V14Z" fill="#2a1208"/></g>`;

  let root = null, ship = null;
  let pos = 0, attacks = 0, busy = false, queued = 0, timers = [], gen = 0;
  let onAttackCb = null;

  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }

  function mount(host) {
    root = host;
    if (!host) { ship = null; return; }
    const holes = Array.from({ length: STEPS - 1 }, (_, i) => {
      const k = i + 1;
      return `<g class="bb-hole" data-k="${k}"><circle cx="${xAt(k).toFixed(1)}" cy="${MID_Y}" r="${HOLE_R}" class="bb-hole-off"/><circle cx="${xAt(k).toFixed(1)}" cy="${MID_Y}" r="${HOLE_R}" class="bb-hole-on"/></g>`;
    }).join("");
    // Stippellijntje van het begin langs de rondjes naar de poort (stipjes om de 5, vrij van de rondjes)
    const dots = Array.from({ length: STEPS }, (_, k) => {
      const from = xAt(k) - (k ? HOLE_R + 6 : 0), to = k === STEPS - 1 ? GATE_X + 21 : xAt(k + 1) + HOLE_R + 5;
      return `M${from.toFixed(1)} ${MID_Y}H${to.toFixed(1)}`;
    }).join("");
    host.innerHTML = `<svg class="bb-track" viewBox="0 0 332 47" aria-hidden="true">` +
      `<rect x="1" y="1" width="330" height="45" rx="12" class="bb-water"/>` +
      `<path d="M52 9H316M60 38H306" class="bb-wave"/>` +
      `<g class="bb-gate">${GATE}<circle cx="${GATE_X}" cy="${MID_Y}" r="22" class="bb-gate-glow"/></g>` +
      `<path d="${dots}" class="bb-dots"/>` +
      holes +
      `<circle class="bb-next" cy="${MID_Y}" r="12"/>` +
      `<g class="bb-rings">${`<circle cx="${GATE_X + 6}" cy="${MID_Y}" r="13"/>`.repeat(3)}</g>` +
      `<g class="bb-ship"><g class="bb-ship-bob"><g class="bb-ship-size"><g transform="scale(${SHIP_SCALE})">${SHIP}</g></g></g></g>` +
      `</svg>`;
    ship = host.querySelector(".bb-ship");
    render(true);
  }

  // Schip op zijn plek; heading 180 = op weg naar de poort, 0 = terug naar het begin
  function place(x, heading, ms) {
    if (!ship) return;
    ship.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.45, 0, 0.3, 1)` : "none";
    ship.style.transform = `translate(${x}px, ${MID_Y}px) rotate(${heading}deg)`;
  }

  function lightHoles() {
    root?.querySelectorAll(".bb-hole").forEach((h) => h.classList.toggle("lit", pos >= +h.dataset.k));
  }

  function render(instant) {
    lightHoles();
    place(xAt(pos), 180, instant ? 0 : SAIL_MS);
  }

  // Tijdens een stap: schip groter en een ring om de volgende plek (css/ship-leap.css)
  function stepping(on) {
    if (on && pos < STEPS) root?.querySelector(".bb-next")?.setAttribute("cx", xAt(pos).toFixed(1));
    root?.classList.toggle("bb-stepping", on);
    root?.querySelector(".bb-next")?.style.setProperty("display", pos < STEPS ? "" : "none");
  }

  // Midden van het schip op het scherm en de lengte die het tijdens een stap heeft (voor js/ship-leap.js)
  function shipOnScreen() {
    const svg = root?.querySelector(".bb-track"), m = svg?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(xAt(pos), MID_Y).matrixTransform(m);
    return { x: p.x, y: p.y, length: 100 * SHIP_SCALE * 1.7 * Math.hypot(m.a, m.b) };
  }

  function reset() {
    timers.forEach(clearTimeout); timers = [];
    stepping(false);
    pos = 0; attacks = 0; busy = false; queued = 0; gen++;
    document.getElementById("bb-overview")?.classList.remove("bb-attack");
    render(true);
  }

  // Bewaard potje (js/autosave.js): schip meteen op zijn plek
  function restore(s) {
    pos = s.pos; attacks = s.attacks;
    render(true);
  }

  // Eén plek dichterbij. onAttack(nr) wordt aangeroepen als het schip de poort bereikt; mag een Promise
  // teruggeven (de krachtmeting), dan wacht het schip daarop. advance() geeft een Promise terug als deze
  // stap de aanval inluidt (klaar als de aanval afgehandeld is), anders null.
  function advance({ onAttack } = {}) {
    if (onAttack) onAttackCb = onAttack;
    if (busy) { queued++; return null; } // een aanval (of de terugvaart) loopt nog: daarna alsnog
    pos = Math.min(STEPS, pos + 1);
    render(false);
    stepping(true);
    later(() => stepping(false), SAIL_MS + 200);
    if (pos < STEPS) return null;
    busy = true;
    return new Promise((res) => later(() => attack(res), SAIL_MS));
  }

  async function attack(done) {
    attacks++;
    const panel = document.getElementById("bb-overview");
    panel?.classList.add("bb-attack");
    root?.querySelector(".bb-gate")?.classList.add("lit");
    const t0 = performance.now();
    const myGen = gen;
    try { await onAttackCb?.(attacks); } catch (e) { console.error(e); }
    done?.();
    if (myGen !== gen) return; // intussen reset (terug naar het menu)
    later(() => {
      panel?.classList.remove("bb-attack");
      root?.querySelector(".bb-gate")?.classList.remove("lit");
      pos = 0;
      lightHoles(); // de gaten doven
      // keren, terugvaren, weer keren
      place(xAt(STEPS), 0, TURN_MS);
      later(() => place(xAt(0), 0, BACK_MS), TURN_MS);
      later(() => place(xAt(0), 180, TURN_MS), TURN_MS + BACK_MS);
      later(() => {
        busy = false;
        if (queued > 0) { queued--; advance(); }
      }, TURN_MS * 2 + BACK_MS);
    }, Math.max(0, ATTACK_MS - (performance.now() - t0)));
  }

  return {
    mount,
    art: SHIP, // ook achter het menu (js/menu-sea.js)
    reset,
    restore,
    advance,
    shipOnScreen,
    SAIL_MS,
    get pos() { return pos; },
    get attacks() { return attacks; },
    get busy() { return busy; },
    // Struikrover en zeerover slapen tot de eerste aanval (ook als het schip net bij de poort is)
    get awake() { return attacks > 0 || pos >= STEPS; },
    // Testen in de console: Barbarians.debug.ship = true (gebeurtenissteen gooit altijd een schip),
    // Barbarians.debug.step() (één plek verder), Barbarians.debug.to(6)
    debug: {
      ship: false,
      step() { advance(); },
      to(k) { if (busy) return; pos = Math.max(0, Math.min(STEPS - 1, k)); render(false); },
    },
  };
})();
