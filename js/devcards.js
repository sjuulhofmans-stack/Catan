// Ontwikkelingskaarten (eigen ontwerp, assets/devcards/<id>.webp).
// - Menu "Ontwikkelingskaarten": kiezen welke kaarten meedoen (actiekaarten met aantal, overwinningspunten aan/uit).
//   Bewaard in localStorage (KEY).
// - In het spel: de host kiest op de telefoon een kaart voor de speler aan de beurt; main.js roept play() aan.
//   De kaart vliegt dicht van het spelersvak naar het midden van het eiland, draait om en schittert (stralen,
//   gloed, glansstreep, sterretjes). Na een paar seconden vliegt hij naar de stapel naast het spelersvak.
//   Elke overwinningspuntkaart bestaat één keer (+1 punt); van de actiekaarten zoveel als ingesteld.
// - Speciale kaarten (assets/specials/<id>.webp, +2 punten): Grootste riddermacht, Langste handelsroute,
//   Havenmeester. main.js bepaalt wie ze heeft en roept award() aan; dezelfde animatie, en bij overpakken
//   vliegt de kaart van de stapel van de vorige houder via het midden naar de nieuwe.
const DevCards = (() => {
  const DEFS = [
    { id: "ridder", name: "Ridder", count: 14 },
    { id: "monopolie", name: "Monopolie", count: 2 },
    { id: "stratenbouw", name: "Stratenbouw", count: 2 },
    { id: "overvloed", name: "Jaar van overvloed", count: 2 },
    { id: "bibliotheek", name: "Bibliotheek", vp: true },
    { id: "markt", name: "Markt", vp: true },
    { id: "parlement", name: "Parlement", vp: true },
    { id: "aartsbisschop", name: "Aartsbisschop", vp: true },
    { id: "universiteit", name: "Universiteit", vp: true },
  ];
  const SPECIALS = [
    { id: "riddermacht", name: "Grootste riddermacht", special: true },
    { id: "handelsroute", name: "Langste handelsroute", special: true },
    { id: "havenmeester", name: "Havenmeester", special: true },
  ];
  const SPECIAL_POINTS = 2;
  // Voortgangskaarten (Burchten en Barbaren, js/progress.js) die via de host gespeeld worden. De spelers hebben
  // de echte kaarten; het bord speelt alleen de animatie (assets/progress/<id>.svg). Punten (vp) gaan naar de stapel.
  const PROG = [
    { id: "goudmaker", name: "Goudmaker", prog: "groen" },
    { id: "uitvinder", name: "Uitvinder", prog: "groen" },
    { id: "drukpers", name: "Drukpers", prog: "groen", vp: true },
    { id: "abt", name: "Abt", prog: "blauw" },
    { id: "overloper", name: "Overloper", prog: "blauw" },
    { id: "gezant", name: "Gezant", prog: "blauw" },
    { id: "samenzwering", name: "Samenzwering", prog: "blauw" },
    { id: "handvest", name: "Handvest", prog: "blauw", vp: true },
    { id: "koopman", name: "Koopman", prog: "geel" },
  ];
  const BY_ID = Object.fromEntries([...DEFS, ...SPECIALS, ...PROG].map((d) => [d.id, d]));
  const KEY = "hexbord-devcards";
  const MAX_COUNT = 20;
  const src = (id) => (BY_ID[id]?.special ? `assets/specials/${id}.webp` : BY_ID[id]?.prog ? `assets/progress/${id}.svg` : `assets/devcards/${id}.webp`);
  [...DEFS, ...SPECIALS, ...PROG].forEach((d) => { new Image().src = src(d.id); }); // vooraf laden: de eerste vlucht hapert niet

  // Tijden van de animatie (ms)
  const FLY_IN = 1150, HOLD = 3600, FLY_OUT = 1100;

  // ---------- Instellingen ----------
  const defaults = () => Object.fromEntries(DEFS.map((d) => [d.id, d.vp ? 1 : d.count]));
  let config = load();

  function load() {
    const c = defaults();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved) for (const d of DEFS) if (Number.isFinite(saved[d.id])) c[d.id] = Math.max(0, Math.min(d.vp ? 1 : MAX_COUNT, saved[d.id]));
    } catch { /* kapotte opslag: standaard */ }
    return c;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(config)); } catch { /* opslag geblokkeerd */ }
  }

  // Keuzescherm in het menu: per kaart het plaatje, actiekaarten met − n +, overwinningspunten aan/uit
  function renderMenu(box) {
    box.replaceChildren();
    for (const d of DEFS) {
      const n = config[d.id];
      const item = document.createElement("div");
      item.className = `dev-opt${n ? "" : " off"}${d.vp ? " vp" : ""}`;
      item.innerHTML = `<button type="button" class="dev-opt-card" aria-label="${d.name} aan/uit"><img src="${src(d.id)}" alt=""></button>`;
      const ctl = document.createElement("div");
      ctl.className = "dev-opt-ctl";
      if (d.vp) {
        ctl.innerHTML = `<button type="button" class="dev-toggle">${n ? "Doet mee" : "Uit"}</button>`;
      } else {
        ctl.innerHTML = `<button type="button" class="dev-step" data-d="-1" aria-label="Minder">−</button>
          <span class="dev-count">${n}</span>
          <button type="button" class="dev-step" data-d="1" aria-label="Meer">+</button>`;
        ctl.querySelector('[data-d="-1"]').disabled = n <= 0;
        ctl.querySelector('[data-d="1"]').disabled = n >= MAX_COUNT;
      }
      item.append(ctl);
      // Klik op de kaart: aan/uit (actiekaart uit = 0, weer aan = standaardaantal)
      item.querySelector(".dev-opt-card").addEventListener("click", () => {
        config[d.id] = config[d.id] ? 0 : (d.vp ? 1 : d.count);
        save(); renderMenu(box);
      });
      item.querySelector(".dev-toggle")?.addEventListener("click", () => {
        config[d.id] = config[d.id] ? 0 : 1;
        save(); renderMenu(box);
      });
      item.querySelectorAll(".dev-step").forEach((b) => b.addEventListener("click", () => {
        config[d.id] = Math.max(0, Math.min(MAX_COUNT, config[d.id] + Number(b.dataset.d)));
        save(); renderMenu(box);
      }));
      // Actiekaarten op de eerste rij, overwinningspunten op de tweede
      if (d.vp && !box.querySelector(".dev-break")) box.append(Object.assign(document.createElement("div"), { className: "dev-break" }));
      box.append(item);
    }
  }

  function resetConfig() { config = defaults(); save(); }
  function summary() {
    const action = DEFS.filter((d) => !d.vp).reduce((s, d) => s + config[d.id], 0);
    const vp = DEFS.filter((d) => d.vp).reduce((s, d) => s + config[d.id], 0);
    return `${action} actiekaarten · ${vp} overwinningspunten`;
  }

  // ---------- Spelstand ----------
  let total = {};    // id -> hoeveel er dit potje meedoen (de keuze in het menu bij het begin)
  let deck = {};     // id -> nog te spelen
  let played = {};   // seat -> [id] in volgorde van spelen (geland)
  let busy = false;  // er vliegt/schittert een kaart
  let model = null;
  let stage = null;  // laag voor de vliegende kaart
  const piles = {};  // seat -> div naast het spelersvak
  let timers = [];
  let holder = {};   // speciale kaart -> stoel die hem heeft (zodra hij op de stapel ligt)
  let target = {};   // speciale kaart -> stoel die hem krijgt (al bij het toekennen, ook als hij nog vliegt)
  let queue = [];    // wacht tot de lopende kaart klaar is

  let active = true; // false = dit potje zonder ontwikkelingskaarten (uitbreiding Burchten en Barbaren)

  function newGame(boardModel, opts = {}) {
    model = boardModel;
    active = opts.enabled !== false;
    total = { ...config };
    if (opts.noPoints) for (const d of DEFS) if (d.vp) total[d.id] = 0; // samenwerken: geen overwinningspunten
    deck = active ? { ...total } : {};
    played = {};
    holder = {};
    target = {};
    clear();
  }

  // Bewaard potje (js/autosave.js). De stapels bij de spelershoeken tekent relayout() zodra die op hun plek staan
  const saveGame = () => JSON.parse(JSON.stringify({ active, total, deck, played, holder }));
  function restore(s) {
    ({ active, total, deck, played, holder } = JSON.parse(JSON.stringify(s)));
    target = { ...holder };
  }

  // Iets pas doen als er geen kaart meer vliegt (volgende speciale kaart, of de struikrover na een ridder)
  function whenIdle(fn) {
    if (busy) queue.push(fn); else fn();
  }
  function next() {
    while (!busy && queue.length) queue.shift()();
  }

  // Waarom (niet) spelen? -> foutmelding of null
  function check(id) {
    const d = BY_ID[id];
    if (!d) return "Onbekende kaart";
    if (!active) return "In dit spel doen geen ontwikkelingskaarten mee";
    if (!deck[id]) return d.vp ? `${d.name} is al gespeeld` : `${d.name}: alle kaarten zijn al gespeeld`;
    if (busy) return "Er wordt al een kaart gespeeld";
    return null;
  }

  // Punten uit kaarten: overwinningspunten (+1) en speciale kaarten (+2) die op de stapel liggen
  function vpOf(seat) {
    const vp = (played[seat] || []).filter((id) => BY_ID[id].vp).length;
    return vp + SPECIALS.filter((s) => holder[s.id] === seat).length * SPECIAL_POINTS;
  }
  // Dezelfde punten per kaart, voor de telling aan het einde (js/winner.js)
  const pointCards = (seat) => [...(played[seat] || []).filter((id) => BY_ID[id].vp).map((id) => ({ id, n: 1 })), ...SPECIALS.filter((s) => holder[s.id] === seat).map((s) => ({ id: s.id, n: SPECIAL_POINTS }))];
  function knightsOf(seat) { return (played[seat] || []).filter((id) => id === "ridder").length; }

  // Voor de hosttelefoon
  function info() {
    if (!active) return []; // host: knop Kaart blijft uit
    return DEFS.filter((d) => total[d.id] > 0).map((d) => ({ id: d.id, name: d.name, vp: Boolean(d.vp), left: deck[d.id] ?? 0, total: total[d.id] }));
  }

  // ---------- Animatie ----------
  const isTop = (seat) => seat === "tl" || seat === "tr";
  const isLeft = (seat) => seat === "tl" || seat === "bl";
  const vmin = () => Math.min(innerWidth, innerHeight) / 100;

  function ensureStage() {
    if (stage) return stage;
    stage = document.createElement("div");
    stage.id = "dev-stage";
    $("table").appendChild(stage);
    return stage;
  }

  // Midden en hoogte van het eiland op het scherm
  function islandBox() {
    const ctm = $("board").getScreenCTM();
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const tile of model.tiles) {
      for (const c of tile.corners) {
        const p = new DOMPoint(c.x, c.y).matrixTransform(ctm);
        l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y);
      }
    }
    return { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t, l, r, t, b };
  }

  // Stapel naast het spelersvak (richting het midden van de tafelrand); groepen: per actiekaart, alle punten samen.
  // Past het niet tot de eerste tegel, dan schuiven de kaarten over elkaar en daarna worden ze kleiner.
  function groupsOf(seat, extra) {
    const held = SPECIALS.filter((s) => holder[s.id] === seat && s.id !== extra).map((s) => s.id);
    const list = [...(played[seat] || []), ...held, ...(extra ? [extra] : [])];
    const order = ["ridder", "monopolie", "stratenbouw", "overvloed", "vp", ...SPECIALS.map((s) => s.id)];
    const g = {};
    for (const id of list) {
      const key = BY_ID[id].vp ? "vp" : id;
      (g[key] ||= { key, ids: [] }).ids.push(id);
    }
    return order.filter((k) => g[k]).map((k) => g[k]);
  }

  function tileBoxes() {
    const ctm = $("board").getScreenCTM();
    return model.tiles.map((t) => {
      const ps = t.corners.map((c) => new DOMPoint(c.x, c.y).matrixTransform(ctm));
      const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
      return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
    });
  }

  // Bouwt de stapel van één speler; pending = id dat nog aan komt vliegen (plek bestaat al, kaart nog onzichtbaar)
  function buildPile(seat, pending = null) {
    const panelEl = document.querySelector(`.player-panel[data-seat="${seat}"]`);
    if (!panelEl || !model) return null;
    const groups = groupsOf(seat, pending);
    let el = piles[seat];
    if (!el) {
      el = piles[seat] = document.createElement("div");
      el.className = `dev-pile pile-${seat}`;
      $("table").appendChild(el);
    }
    el.replaceChildren();
    if (!groups.length) return null;
    // Vaste plek boven de plank van de spelershoek naast de zeshoek, zo breed als 3 kaarten; meer groepen
    // schuiven over elkaar (de hand van deze beurt schuift erachter, cards.js)
    const slotEl = panelEl.querySelector(".pc-pile-anchor") || panelEl;
    const area = slotEl.getBoundingClientRect();
    const G = groups.length;
    const left = isLeft(seat);
    const width = area.width, h = area.height; // 180° gedraaid vak: de rechthoek blijft gelijk
    const w = h / 1.4;
    const step = G > 1 ? Math.min((width - w) / 2, (width - w) / (G - 1)) : 0;
    Object.assign(el.style, {
      left: `${area.left}px`,
      top: `${area.top}px`,
      width: `${width}px`,
      height: `${h}px`,
    });
    let slot = null;
    groups.forEach((g, k) => {
      const grp = document.createElement("div");
      grp.className = "dev-group";
      // De eerste groep (ridders) ligt het dichtst bij het vak; bij de bovenste spelers staat de stapel
      // op z'n kop (180°), dus daar gespiegeld
      const x = left !== isTop(seat) ? k * step : width - w - k * step;
      Object.assign(grp.style, { left: `${x}px`, width: `${w}px`, height: `${h}px`, zIndex: String(10 - k) });
      const ids = g.ids;
      const last = ids[ids.length - 1];
      const shownBefore = pending && last === pending ? ids[ids.length - 2] : last;
      // De onderste kaart (wat er al lag) + bij een binnenvliegende kaart de nieuwe erbovenop (nog onzichtbaar)
      if (shownBefore) grp.append(cardImg(shownBefore, "dev-pcard"));
      if (pending && last === pending) {
        slot = cardImg(pending, "dev-pcard pending");
        grp.append(slot);
      }
      const n = ids.length - (pending && last === pending ? 1 : 0);
      const badge = document.createElement("span");
      badge.className = "dev-count-badge";
      badge.dataset.key = g.key;
      badge.textContent = badgeText(g.key, n);
      badge.dataset.n = String(n);
      if (g.key === "vp" || BY_ID[g.key]?.special) badge.classList.add("vp");
      grp.append(badge);
      el.append(grp);
    });
    return slot;
  }

  // Badge: ×n voor actiekaarten, +n voor punten, +2 voor een speciale kaart
  const badgeText = (key, n) => (key === "vp" ? `+${n}` : BY_ID[key]?.special ? `+${n * SPECIAL_POINTS}` : `×${n}`);

  function cardImg(id, cls) {
    const img = document.createElement("img");
    img.className = cls;
    img.src = src(id);
    img.alt = BY_ID[id].name;
    img.dataset.id = id;
    return img;
  }

  function relayout() {
    for (const seat of new Set([...Object.keys(piles), ...Object.keys(played), ...Object.values(holder).filter(Boolean)])) buildPile(seat);
  }

  // Einde van de beurt: alleen ridders en overwinningspunten blijven liggen (en de speciale kaarten);
  // monopolie, stratenbouw en jaar van overvloed vervagen en zijn weg.
  const KEEP = (id) => id === "ridder" || Boolean(BY_ID[id]?.vp);
  function endTurn() {
    for (const seat in played) {
      if (played[seat].every(KEEP)) continue;
      played[seat] = played[seat].filter(KEEP);
      const el = piles[seat];
      if (!el) continue;
      el.querySelectorAll("img[data-id]").forEach((img) => { if (!KEEP(img.dataset.id) && !BY_ID[img.dataset.id]?.special) img.parentElement.classList.add("out"); });
      timers.push(setTimeout(() => buildPile(seat), 650)); // daarna schuiven de overgebleven stapels aan
    }
  }
  window.addEventListener("resize", () => { if (model) relayout(); });

  // Speel kaart `id` voor speler `player` ({seat, name, color}). onLanded(def) als hij op de stapel ligt.
  function play(player, id, { onLanded } = {}) {
    const err = check(id);
    if (err) return err;
    const d = BY_ID[id];
    deck[id]--;
    const panel = (document.querySelector(`.player-panel[data-seat="${player.seat}"] .pc-score`)
      || document.querySelector(`.player-panel[data-seat="${player.seat}"]`)).getBoundingClientRect();
    showCard({
      id, seat: player.seat, color: player.color,
      caption: `${player.name} speelt ${d.vp ? "een overwinningspunt" : d.name}`,
      fromRect: panel,
      onLand: () => { (played[player.seat] ||= []).push(id); },
      onLanded: () => onLanded?.(d),
    });
    return null;
  }

  // Voortgangskaart `id` (PROG) voor `player`: dicht (kaartrug in de kleur van de stapel) vanuit de spelershoek
  // naar het midden, omdraaien en schitteren. Puntenkaart: daarna naar de stapel (+1 punt via vpOf); anders
  // verdwijnt hij in het midden. onLanded(def) als hij klaar is; main.js doet dan wat de kaart doet.
  function playProgress(player, id, { onLanded } = {}) {
    const d = BY_ID[id];
    if (!d?.prog) return "Onbekende kaart";
    if (busy) return "Er wordt al een kaart gespeeld";
    const panel = (document.querySelector(`.player-panel[data-seat="${player.seat}"] .pc-score`)
      || document.querySelector(`.player-panel[data-seat="${player.seat}"]`)).getBoundingClientRect();
    showCard({
      id, seat: d.vp ? player.seat : null, fromSeat: player.seat, color: player.color,
      caption: `${player.name} speelt ${d.name}`,
      fromRect: panel, backSrc: `assets/cards/vg-${d.prog}.svg`,
      onLand: () => { if (d.vp) (played[player.seat] ||= []).push(id); },
      onLanded: () => onLanded?.(d),
    });
    return null;
  }

  // Speciale kaart `id` naar `player` (of null = niemand meer). prevSeat = wie hem nu heeft (target).
  // Wacht als er al een kaart vliegt. onLanded() als hij ligt (punten bijwerken).
  function award(id, player, { onLanded } = {}) {
    const d = BY_ID[id];
    const seat = player?.seat ?? null;
    if ((target[id] ?? null) === seat) return;
    target[id] = seat;
    whenIdle(() => {
      // Van de stapel van de vorige houder (als die hem echt al had), anders uit het niets in het midden
      let fromRect = null;
      const prev = holder[id] ?? null;
      if (prev) {
        fromRect = piles[prev]?.querySelector(`img[data-id="${id}"]`)?.getBoundingClientRect() || null;
        holder[id] = null;
        buildPile(prev);
      }
      const prevName = prev ? document.querySelector(`.player-panel[data-seat="${prev}"] .player-name`)?.textContent : null;
      showCard({
        id, seat, color: player?.color ?? "#d9a93b",
        caption: !player ? `${d.name}: niemand meer` : prevName ? `${player.name} pakt ${d.name} af van ${prevName}` : `${player.name} krijgt ${d.name}`,
        fromRect, faceUp: Boolean(fromRect), fromSeat: prev,
        onLand: () => { if (seat) holder[id] = seat; },
        onLanded,
      });
    });
  }

  // De animatie: dicht (of open, bij overpakken) naar het midden van het eiland, omdraaien en schitteren,
  // dan naar de stapel van `seat` (seat null: verdwijnt in het midden).
  function showCard({ id, seat, color, caption, fromRect = null, faceUp = false, fromSeat = null, backSrc = null, onLand, onLanded }) {
    busy = true;
    ensureStage();
    const v = vmin();
    const isl = islandBox();
    const H = Math.min(56 * v, isl.h * 0.78), W = H / 1.4;
    const rot = isTop(seat ?? fromSeat) ? 180 : 0;
    const rot0 = fromSeat ? (isTop(fromSeat) ? 180 : 0) : rot;
    const mid = { x: isl.x, y: isl.y };
    const from = fromRect ? { x: fromRect.left + fromRect.width / 2, y: fromRect.top + fromRect.height / 2 } : mid;
    const startScale = fromRect ? Math.max(0.08, (faceUp ? fromRect.height : fromRect.height * 0.8) / H) : 0.15;

    // Achtergrond: stralen + gloed (los van de kaart, zodat ze niet meedraaien met de flip)
    const fx = document.createElement("div");
    fx.className = "dev-fx";
    fx.style.setProperty("--c", color);
    fx.style.left = `${mid.x}px`;
    fx.style.top = `${mid.y}px`;
    fx.style.setProperty("--size", `${H * 2.1}px`);
    fx.innerHTML = `<div class="dev-rays"></div><div class="dev-rays slow"></div><div class="dev-halo"></div><div class="dev-burst"></div>`;
    stage.append(fx);

    // De kaart: voorkant + achterkant (draait om bij aankomst), glansstreep over de voorkant
    const card = document.createElement("div");
    card.className = `dev-fly${BY_ID[id].special ? " special" : ""}`;
    Object.assign(card.style, { width: `${W}px`, height: `${H}px` });
    card.innerHTML = `
      <div class="dev-flip">
        <div class="dev-face dev-front">
          <img src="${src(id)}" alt="">
          <div class="dev-shine" style="-webkit-mask-image:url(${src(id)});mask-image:url(${src(id)})"></div>
        </div>
        ${backSrc ? `<div class="dev-face dev-back-img"><img src="${backSrc}" alt=""></div>` : `<div class="dev-face dev-back"><span class="dev-back-hex"></span></div>`}
      </div>
      <div class="dev-caption"></div>`;
    card.querySelector(".dev-caption").textContent = caption;
    card.style.setProperty("--c", color);
    stage.append(card);
    const flip = card.querySelector(".dev-flip");
    const at = (p, s, r) => `translate(${p.x - W / 2}px, ${p.y - H / 2}px) rotate(${r}deg) scale(${s})`;

    // 1. Naar het midden (in een boog), en daar omdraaien; zonder beginplek groeit hij uit het licht
    if (fromRect) {
      const ctrl = { x: (from.x + mid.x) / 2 + (mid.y - from.y) * 0.25, y: (from.y + mid.y) / 2 - (mid.x - from.x) * 0.12 };
      card.animate([
        { transform: at(from, startScale, rot0 - (faceUp ? 0 : 30)), opacity: faceUp ? 1 : 0 },
        { transform: at(from, startScale * 1.1, rot0 - (faceUp ? 4 : 24)), opacity: 1, offset: 0.1 },
        { transform: at(ctrl, 0.7, (rot0 + rot) / 2 - 8), offset: 0.55 },
        { transform: at(mid, 1.08, rot + 2), offset: 0.88 },
        { transform: at(mid, 1, rot) },
      ], { duration: FLY_IN, easing: "cubic-bezier(0.4, 0.05, 0.3, 1)", fill: "forwards" });
    } else {
      card.animate([
        { transform: at(mid, 0.1, rot - 40), opacity: 0 },
        { transform: at(mid, 0.6, rot - 14), opacity: 1, offset: 0.4 },
        { transform: at(mid, 1.1, rot + 3), offset: 0.85 },
        { transform: at(mid, 1, rot) },
      ], { duration: FLY_IN, easing: "cubic-bezier(0.3, 0.1, 0.3, 1)", fill: "forwards" });
    }
    flip.animate(faceUp
      ? [{ transform: "rotateY(0deg)" }, { transform: "rotateY(360deg)" }]
      : [{ transform: "rotateY(180deg)" }, { transform: "rotateY(180deg)", offset: 0.5 }, { transform: "rotateY(0deg)" }],
    { duration: FLY_IN, easing: "cubic-bezier(0.5, 0, 0.3, 1.2)", fill: "forwards" });

    // 2. In het midden: flits, stralen, glans, sterretjes, rustig zweven
    timers.push(setTimeout(() => {
      fx.classList.add("on");
      card.classList.add("shining");
      card.animate([
        { transform: at(mid, 1, rot) },
        { transform: at(mid, 1.035, rot + 0.6) },
        { transform: at(mid, 1, rot) },
      ], { duration: 1800, iterations: 2, easing: "ease-in-out" });
      sparkle(stage, mid, W, H, HOLD - 400);
    }, FLY_IN * 0.9));

    // 3. Naar de stapel naast het spelersvak (of verdwijnen in het midden)
    timers.push(setTimeout(() => {
      fx.classList.remove("on");
      fx.classList.add("off");
      card.classList.remove("shining");
      card.classList.add("leaving");
      const slot = seat ? buildPile(seat, id) : null;
      let frames;
      if (seat) {
        const r = slot ? slot.getBoundingClientRect() : { left: mid.x, top: mid.y, width: 0, height: 0 };
        const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const s = Math.max(0.05, r.height / H);
        frames = [
          { transform: at(mid, 1, rot) },
          { transform: at(mid, 1.1, rot - 4), offset: 0.15 },
          { transform: at(to, s, rot) },
        ];
      } else {
        frames = [
          { transform: at(mid, 1, rot), opacity: 1 },
          { transform: at(mid, 0.2, rot + 25), opacity: 0 },
        ];
      }
      const out = card.animate(frames, { duration: FLY_OUT, easing: "cubic-bezier(0.5, 0, 0.25, 1)", fill: "forwards" });
      let landed = false;
      const land = () => {
        if (landed) return;
        landed = true;
        card.remove();
        fx.remove();
        onLand?.();
        if (slot?.isConnected) {
          slot.classList.remove("pending");
          slot.classList.add("landed");
          const badge = slot.parentElement.querySelector(".dev-count-badge");
          const n = Number(badge.dataset.n) + 1;
          badge.dataset.n = String(n);
          badge.textContent = badgeText(badge.dataset.key, n);
          badge.classList.add("bump");
        } else if (seat) buildPile(seat); // tussendoor opnieuw opgebouwd (bijv. venstermaat): gewoon opnieuw tekenen
        busy = false;
        onLanded?.();
        next();
      };
      out.onfinish = land;
      timers.push(setTimeout(land, FLY_OUT + 800)); // meldt de browser het einde niet, dan toch verder: het spel wacht hierop
    }, FLY_IN + HOLD));
  }

  // Vierpuntige sterretjes rond en op de kaart
  function sparkle(layer, mid, W, H, ms) {
    const end = performance.now() + ms;
    const spawn = () => {
      if (performance.now() > end || !layer.isConnected) return;
      for (let i = 0; i < 2; i++) {
        const s = document.createElement("span");
        s.className = "dev-spark";
        const onCard = Math.random() < 0.45;
        const x = mid.x + (Math.random() - 0.5) * W * (onCard ? 0.95 : 1.7);
        const y = mid.y + (Math.random() - 0.5) * H * (onCard ? 0.95 : 1.4);
        const size = (0.8 + Math.random() * 1.8) * vmin();
        Object.assign(s.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px`, animationDuration: `${700 + Math.random() * 700}ms` });
        s.addEventListener("animationend", () => s.remove());
        layer.append(s);
      }
      timers.push(setTimeout(spawn, 70));
    };
    spawn();
  }

  // Menu / nieuw potje: alles weg
  function clear() {
    timers.forEach(clearTimeout);
    timers = [];
    busy = false;
    queue = [];
    stage?.replaceChildren();
    for (const seat in piles) { piles[seat].remove(); delete piles[seat]; }
  }

  return {
    DEFS, renderMenu, resetConfig, summary,
    count: (id) => config[id] || 0, // hoeveel van deze kaart meedoen (menu)
    SPECIALS, PROG, newGame, save: saveGame, restore, relayout, check, play, playProgress, award, whenIdle, clear, endTurn, info, vpOf, pointCards, knightsOf,
    holderOf: (id) => target[id] ?? null, // wie hem heeft of krijgt
    get busy() { return busy; },
    get played() { return played; },
  };
})();
