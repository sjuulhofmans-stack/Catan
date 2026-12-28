// De Kraken grijpt af en toe naar een rondvarend bootje (js/boats.js) dat rakelings langs zijn vak vaart: 50/50 net mis
// of de diepte in, met dezelfde aanvallen als bij een echte boot (js/kraken.js). Alleen voor de sfeer: boten van spelers
// blijven buiten schot. Bewust zeldzaam, en alleen als het bord rustig is (calm uit main.js). Het spel gaat altijd voor:
// moet de Kraken verzet worden, dan breekt Kraken.moveTo dit af. Achter het menu regelt js/sea-life.js het zelf, vaker.
const Ambush = (() => {
  const FIRST = [4, 8], NEXT = [12, 20]; // minuten: nadat de Kraken er is, en daarna steeds
  const HIT_CHANCE = 0.5;
  let opts = null, timer = 0, due = 0, seen = false, prey = null, hit = false;
  const wait = ([a, b]) => { due = performance.now() + (a + Math.random() * (b - a)) * 60000; };

  function start(o) { // { calm(): is het bord rustig?, open(p): mag het bootje daar langs? }
    stop();
    opts = o;
    timer = setInterval(tick, 100);
  }
  function stop() { clearInterval(timer); prey = null; seen = false; }

  function tick() {
    if (document.hidden) return;
    if (!Kraken.hex) { seen = false; prey = null; return; }
    if (!seen) { seen = true; wait(FIRST); }
    if (prey) {
      const state = prey.hex !== Kraken.hex ? "weg" : Boats.ready(prey, hit);
      if (state === "wacht") return;
      if (state === "nu" && opts.calm() && !Kraken.busy) {
        const C = Kraken.center();
        Kraken.strike(Boats.grab(prey, hit, C), hit, true);
        wait(NEXT);
      } else wait([0.3, 0.8]); // ging niet door: het bootje vaart gewoon langs, straks nog eens
      prey = null;
      return;
    }
    if (performance.now() < due || !opts.calm() || Kraken.busy) return;
    due = performance.now() + 1000; // lukt het niet, dan zo weer (steeds een ander bootje of een andere kant)
    prey = Boats.lure(Kraken.center(), opts.open);
    if (!prey) return;
    prey.hex = Kraken.hex;
    hit = debug.hit ?? Math.random() < HIT_CHANCE;
  }

  // Testen: Ambush.debug.now() (zodra het kan), Ambush.debug.hit = true | false
  const debug = { hit: null, now() { seen = true; due = 0; }, get prey() { return prey; } };
  return { start, stop, debug };
})();
