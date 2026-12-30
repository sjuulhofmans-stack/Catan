// De laars (gebruikerswens 2026-12-30): tussen de echte viskaartjes zit één oude laars. Wie hem heeft, moet 1 punt meer
// halen om te winnen (goalOf in main.js). Wie hem trekt en aan wie hij doorgegeven wordt, meldt de host.
// Hier alleen het uiterlijk: het laarsje bij de spelershoek en de animatie. Eén klein element met CSS-transform,
// en het verloop hangt aan setTimeout, dus het spel kan hier niet op blijven hangen.
const Boot = (() => {
  // Afgetrapte laars van opzij, viewBox 0 0 60 60
  const ART = '<g stroke="#1c0f07" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M14 7Q25 3 36 7L35 28Q37 33 47 35Q57 38 56 48L13 49Q12 40 15 31Z" fill="#8a5630"/>' +
    '<path d="M15 31Q24 27 35 28Q36 33 42 34Q34 41 27 48L13 49Q12 40 15 31Z" fill="#a56a3c" stroke="none"/>' +
    '<path d="M12 7Q25 1 38 7L37.5 14Q25 10 13 14Z" fill="#c08a55"/>' +
    '<path d="M12 48H57V54H31L29 51L27 57H12Z" fill="#3a2010"/>' +
    '<path d="M27 19L37 17M27 25L36 23M29 31L38 29" fill="none" stroke="#f0dcae" stroke-width="2.4"/>' +
    '<path d="M47 40l5-1 1 5-5 1Z" fill="#c9a24a"/><circle cx="20" cy="39" r="2.6" fill="#1c0f07"/></g>';
  const svg = (cls = "") => `<svg class="${cls}" viewBox="0 0 60 60" aria-hidden="true">${ART}</svg>`;

  let fly = null, timers = [], shown = null;
  const panel = (seat) => document.querySelector(`.player-panel[data-seat="${seat}"]`);

  // Laarsje bij de spelershoek van wie hem heeft (blijft staan)
  function mark(seat) {
    shown = seat;
    document.querySelectorAll(".player-panel").forEach((el) => {
      const on = el.dataset.seat === seat && !fly, have = el.querySelector(".pc-laars");
      if (on && !have) el.insertAdjacentHTML("beforeend", `<div class="pc-laars" title="De laars: 1 punt meer nodig om te winnen">${svg()}<b>+1</b></div>`);
      if (!on) have?.remove();
    });
  }

  function centerOf(el) {
    const r = el?.getBoundingClientRect();
    return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }
  // Waar het laarsje bij deze speler komt te staan
  function spotOf(seat) {
    const el = panel(seat);
    if (!el) return null;
    mark(seat);
    const p = centerOf(el.querySelector(".pc-laars"));
    return p ?? centerOf(el);
  }

  // from: stoel van de vorige eigenaar, of een schermpunt {x, y} waar hij uit het water komt; to: nieuwe eigenaar
  function give(from, to) {
    stop();
    const mid = { x: innerWidth / 2, y: innerHeight / 2 }, b = spotOf(to) ?? mid;
    const a = (typeof from === "string" ? spotOf(from) : from) ?? mid;
    fly = document.createElement("div");
    fly.className = "laars-fly";
    fly.innerHTML = svg();
    document.getElementById("table").append(fly);
    mark(to); // zolang hij onderweg is staat hij nergens
    const flip = to[0] === "t" ? 180 : 0, turn0 = typeof from === "string" && from[0] === "t" ? 180 : flip;
    const at = (p, s, r) => ({ transform: `translate(${p.x}px, ${p.y}px) rotate(${r}deg) scale(${s})` });
    // Klein vandaan, groot in het midden, even wiebelen, dan stampend naar zijn nieuwe eigenaar
    const hop = (k, up) => ({ x: mid.x + (b.x - mid.x) * k, y: mid.y + (b.y - mid.y) * k - up * innerHeight });
    const s = (k) => 1 - 0.75 * k;
    fly.animate([
      { ...at(a, 0.2, turn0), opacity: 0, offset: 0 },
      { ...at(a, 0.35, turn0), opacity: 1, offset: 0.06 },
      { ...at(mid, 1, flip), offset: 0.26, easing: "ease-in-out" },
      { ...at(mid, 1, flip - 13), offset: 0.33 }, { ...at(mid, 1, flip + 13), offset: 0.41 },
      { ...at(mid, 1, flip - 8), offset: 0.48 }, { ...at(mid, 1, flip), offset: 0.55 },
      ...[1, 2, 3, 4].flatMap((i) => {
        const o = 0.55 + 0.45 * (i - 0.5) / 4, k = i / 4;
        return [{ ...at(hop(k - 0.125, 0.07 * s(k)), s(k - 0.125), flip + (i % 2 ? 14 : -14)), offset: o, easing: "ease-in" },
          { ...at(hop(k, 0), s(k), flip), offset: Math.min(1, 0.55 + 0.45 * k), easing: "ease-out" }];
      }),
    ], { duration: MS, easing: "ease-out", fill: "both" });
    timers.push(setTimeout(() => { stop(); mark(to); }, MS));
  }
  const MS = 3000;

  function stop() {
    timers.forEach(clearTimeout); timers = [];
    fly?.remove(); fly = null;
  }

  return { give, mark, stop, svg, get busy() { return Boolean(fly); }, get seat() { return shown; } };
})();
