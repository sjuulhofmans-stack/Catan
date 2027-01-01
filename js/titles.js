// Prijsuitreiking: elke speler krijgt één titel, alleen te zien bij de statistieken (js/stats.js, blad Titels).
// Een titel is altijd waar: hij gaat alleen naar wie er echt de meeste (of minste) van heeft, niet bij gelijkspel.
// Is iemand ergens de beste in, dan telt hoe ver die boven de rest uitsteekt (z); de duidelijkste titels worden eerst verdeeld.
// Wie nergens in uitspringt, krijgt er een uit CALM.
//
// Nieuwe titel? Eén regel in LIST: { id, name, v: (stoel, g) => getal, min, text: (getal, g, stoel) => zin, w (gewicht) }.
//   low = de laagste wint, ratio = vergelijk als verhouding (tijd) in plaats van als aantal
// g = de gegevens uit view() in stats.js: { D, players, builds, knights, bb, ... }
const Titles = (() => {
  const sum = (o) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
  const card = (type) => (s, { D }) => D.cards[s]?.[type] ?? 0;
  const rolls = (f) => (s, { D }) => D.rolls.filter((r) => r[0] === s && f(r)).length;
  const built = (kind) => (s, { builds }) => builds.filter((b) => b.seat === s && b.kind === kind).length;
  const pace = (s, { D }) => { const t = D.time[s]; return t?.[1] >= 3 ? t[0] / t[1] : null; }; // null = nog niet te zeggen, dan krijgt niemand hem
  const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  const LIST = [
    { id: "zakkenroller", name: "De Zakkenroller", w: 1.4, min: 2, v: (s, { D }) => sum(D.stolen[s]), text: (n) => `stal ${n} kaarten van de anderen` },
    { id: "melkkoe", name: "De Melkkoe", w: 1.3, min: 2, v: (s, { D, players }) => players.reduce((n, p) => n + (D.stolen[p.seat]?.[s] ?? 0), 0), text: (n) => `werd ${n} keer bestolen` },
    { id: "pechvogel", name: "De Pechvogel", w: 1.3, min: 2, v: (s, { D }) => D.missed[s] ?? 0, text: (n) => `liep ${n} kaarten mis door de struikrover` },
    { id: "zeven", name: "Koning Zeven", w: 1.3, min: 2, v: rolls((r) => r[1] + r[2] === 7), text: (n) => `gooide ${n} keer een 7` },
    { id: "dubbel", name: "De Dubbelganger", w: 1.1, min: 2, v: rolls((r) => r[1] === r[2]), text: (n) => `gooide ${n} keer dubbel` },
    { id: "slak", name: "De Slak", w: 1.3, min: 30000, ratio: true, v: pace, text: (n) => `deed gemiddeld ${clock(n)} over een beurt` },
    { id: "bliksem", name: "De Bliksemschicht", w: 1.1, low: true, ratio: true, v: pace, text: (n) => `was gemiddeld in ${clock(n)} klaar` },
    { id: "hamster", name: "De Hamster", w: 1, min: 12, v: (s, { D }) => sum(D.cards[s]), text: (n) => `kreeg ${n} kaarten van de tegels` },
    { id: "kruimel", name: "De Kruimeldief", w: 1, low: true, v: (s, { D }) => sum(D.cards[s]), text: (n) => `moest het doen met ${n} kaarten` },
    { id: "goud", name: "De Goudzoeker", w: 1.1, min: 2, v: card("goud"), text: (n) => `mocht ${n} keer een kaart kiezen` },
    { id: "vis", name: "De Visboer", w: 1.1, min: 3, v: card("vis"), text: (n) => `ving ${n} keer vis` },
    { id: "hout", name: "De Houthakker", w: 0.8, min: 5, v: card("hout"), text: (n) => `kreeg ${n} keer hout` },
    { id: "wol", name: "De Schapenfluisteraar", w: 0.9, min: 5, v: card("wol"), text: (n) => `kreeg ${n} keer wol` },
    { id: "graan", name: "De Bakker", w: 0.8, min: 5, v: card("graan"), text: (n) => `kreeg ${n} keer graan` },
    { id: "steen", name: "De Metselaar", w: 0.8, min: 5, v: card("steen"), text: (n) => `kreeg ${n} keer steen` },
    { id: "erts", name: "De Mijnwerker", w: 0.8, min: 5, v: card("erts"), text: (n) => `kreeg ${n} keer erts` },
    { id: "straat", name: "De Stratenmaker", w: 1, min: 6, v: built("straat"), text: (n) => `legde ${n} straten` },
    { id: "boot", name: "De Admiraal", w: 1.2, min: 3, v: built("boot"), text: (n) => `heeft ${n} boten op zee` },
    { id: "stad", name: "De Burgemeester", w: 1, min: 2, v: built("stad"), text: (n) => `bestuurt ${n} steden` },
    { id: "ridder", name: "De Veldheer", w: 1.1, min: 3, v: (s, { knights }) => knights.reduce((a, k) => a + (k.seat === s ? k.l : 0), 0), text: (n) => `heeft ${n} sterren aan ridders` },
  ];
  const CALM = [
    { id: "kracht", name: "De Stille Kracht", text: () => "viel nergens op, en dat is ook een kunst" },
    { id: "midden", name: "De Gulden Middenweg", text: () => "deed van alles precies genoeg" },
    { id: "toerist", name: "De Toerist", text: () => "kwam vooral voor het uitzicht" },
    { id: "gezellig", name: "De Gezelligheid Zelve", text: () => "meedoen is belangrijker dan winnen" },
  ];
  const byId = new Map([...LIST, ...CALM].map((t) => [t.id, t]));

  // Map stoel → { id, name, text }, of null zolang er nog te weinig gegooid is
  function assign(g) {
    const seats = g.players.map((p) => p.seat);
    if (g.D.rolls.length < seats.length * 3) return null;
    const claims = [];
    for (const t of LIST) {
      const all = seats.map((seat) => ({ seat, n: t.v(seat, g) })).sort((a, b) => (t.low ? a.n - b.n : b.n - a.n));
      const [a, b] = all;
      if (!b || all.some((x) => x.n == null) || a.n === b.n || a.n < (t.min ?? 0)) continue;
      const hi = Math.max(a.n, b.n), lo = Math.min(a.n, b.n);
      claims.push({ t, seat: a.seat, n: a.n, z: t.w * (t.ratio ? 3 * Math.log(hi / Math.max(1, lo)) : (hi - lo) / Math.sqrt(hi + lo)) });
    }
    const out = new Map();
    for (const c of claims.sort((a, b) => b.z - a.z)) {
      if (!out.has(c.seat)) out.set(c.seat, { id: c.t.id, name: c.t.name, text: c.t.text(c.n, g, c.seat) });
    }
    let i = 0;
    for (const seat of seats) if (!out.has(seat)) { const t = CALM[i++]; out.set(seat, { id: t.id, name: t.name, text: t.text() }); }
    return out;
  }

  return { assign, name: (id) => byId.get(id)?.name ?? "" };
})();
