// Leven op de zee achter de menuschermen: dezelfde bootjes (js/boats.js) en dieren (js/sea-life.js) als in het spel,
// maar op eigen canvassen in #menu-sea: de bootjes steken gewoon over. Langs de randen liggen een paar eilandjes van
// gewone tegels (islands), met dezelfde kust (Sea.shoreLayer) en schapen (TileLife) als het bord; af en toe komt er
// om en om een tornado of een tsunami langs (js/tornado.js, js/tsunami.js, zonder geluid). Begint het potje, dan
// vervaagt alles (fade); startGame() laat Boats, SeaLife en TileLife daarna op het bord beginnen, dan zijn deze canvassen weer leeg.
const MenuSea = (() => {
  const VIEW = 17; // zoveel bordeenheden is de langste kant van het scherm (ongeveer de maat van het standaardbord)
  // Telefoon: reken met de hoogte zónder de balken van de browser (#menu-sea is daar 100lvh, css/phone.css). Schuift de
  // balk in of uit, dan verandert er dus niets en blijven dezelfde eilandjes liggen.
  const phone = matchMedia("(max-aspect-ratio: 4/5) and (max-width: 600px), (max-height: 500px) and (min-aspect-ratio: 4/5)");
  const wide = () => innerWidth, high = () => (phone.matches ? Math.max(innerHeight, el().offsetHeight) : innerHeight);
  let laid = "";
  // Doet zich voor als de bord-SVG: midden van het scherm = (0,0)
  const view = {
    getScreenCTM() {
      const k = Math.max(wide(), high()) / VIEW;
      return { a: k, d: k, e: wide() / 2, f: high() / 2 };
    },
  };
  const model = { size: 1, tiles: [], vertices: [], harbors: [], seaHexes: [] };
  const $ = (id) => document.getElementById(id);
  const el = () => $("menu-sea");
  const scene = (id) => ({ canvas: $(id), svg: view, model, specials: ["zeerover", "noormannen"], skipTile: (t) => Tsunami.hides(t) });
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const between = (a, b) => a + Math.random() * (b - a);

  // ---------- Eilandjes ----------
  // Hoekeilanden steken buiten beeld; het kleine eiland ligt los in zee en valt weg als er geen plek voor is.
  // at(W, H) = plek van tegel (0, 0) in bordeenheden, W en H = halve breedte en hoogte van het scherm.
  const KINDS = ["hout", "wol", "graan", "steen", "erts"];
  const ISLANDS = [
    { at: (W, H) => [-W + 0.45, H - 0.35], hexes: [[0, 0], [0, -1], [1, -1], [1, 0], [0, -2], [2, -1], [-1, 0], [-1, -1]] }, // linksonder
    { at: (W, H) => [W - 0.45, -H + 0.35], hexes: [[0, 0], [0, 1], [-1, 1], [-1, 0], [0, 2], [-2, 1], [1, 0], [1, 1]] },    // rechtsboven
    { at: (W, H) => [W - 3.3, H - 2.3], hexes: [[0, 0], [1, 0], [1, -1]], loose: true },                                    // klein, rechts
  ];
  const looks = new Map(); // tegel-id -> { terrain, variant }
  function islands() {
    const { a: k } = view.getScreenCTM(), W = wide() / k / 2, H = high() / k / 2;
    const tiles = [], vertices = new Map();
    let bag = [];
    ISLANDS.forEach(({ at, hexes, loose }, n) => {
      const [ox, oy] = at(W, H), pos = hexes.map((h) => { const p = Hex.toPixel({ q: h[0], r: h[1] }, 1); return { x: p.x + ox, y: p.y + oy }; });
      if (loose && (W < 6 || pos.some((p) => tiles.some((t) => Math.hypot(t.center.x - p.x, t.center.y - p.y) < 2.9)))) return;
      pos.forEach((center, i) => {
        if (!bag.length) bag = KINDS.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((e) => e[1]); // alle soorten om de beurt
        const q = hexes[i][0] + n * 50, r = hexes[i][1], id = `${q},${r}`; // elk eiland ver uit elkaar in het raster
        const vertexIds = Hex.corners(center, 1).map((p) => {
          const v = `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
          if (!vertices.has(v)) vertices.set(v, { id: v, x: p.x, y: p.y, tileIds: [] });
          vertices.get(v).tileIds.push(id);
          return v;
        });
        const look = (phone.matches && looks.get(id)) || { terrain: bag.pop(), variant: 1 + Math.floor(Math.random() * 6) };
        looks.set(id, look); // telefoon: na een andere schermhoogte of draaien liggen er dezelfde tegels
        // number: er ligt geen fiche, maar Tsunami.pick ziet een tegel zonder getal als woestijn
        tiles.push({ id, q, r, s: -q - r, island: n, ...look, number: 5, center, corners: Hex.corners(center, 1), vertexIds,
          seen: Math.abs(center.x) < W - 0.3 && Math.abs(center.y) < H - 0.3 });
      });
    });
    Object.assign(model, { tiles, vertices: [...vertices.values()] });
    const svg = $("menu-tiles"), w = 2.008, h = Hex.SQRT3 * 1.004;
    svg.setAttribute("viewBox", `${-W} ${-H} ${2 * W} ${2 * H}`);
    svg.innerHTML = phone.matches ? "" : tiles.map((t) => `<image href="assets/tiles/land/${t.terrain}_${t.variant}.webp" x="${t.center.x - w / 2}" y="${t.center.y - h / 2}" width="${w}" height="${h}" preserveAspectRatio="none"/>`).join("");
  }

  // Telefoon: alle tegels op één canvas. Losse plaatjes in de SVG laadt Safari zelf nog eens, en dan ploppen ze na elkaar op
  function paint(images) {
    const c = document.createElement("canvas"), dpr = Math.min(3, devicePixelRatio || 1), m = view.getScreenCTM();
    c.width = Math.round(wide() * dpr); c.height = Math.round(high() * dpr);
    c.id = "menu-tiles-flat"; c.style.height = "100%"; // even hoog als #menu-sea, niet als het venster (css/phone.css)
    const ctx = c.getContext("2d"), w = 2.008, h = Hex.SQRT3 * 1.004;
    ctx.setTransform(m.a * dpr, 0, 0, m.a * dpr, m.e * dpr, m.f * dpr);
    model.tiles.forEach((t, i) => { if (images[i].naturalWidth) ctx.drawImage(images[i], t.center.x - w / 2, t.center.y - h / 2, w, h); });
    $("menu-tiles-flat")?.remove();
    $("menu-tiles").after(c);
  }
  // Telefoon: pas invagen als het scherm zijn maat heeft (een app op de iPhone verandert vlak na het openen nog van hoogte)
  // en de telefoon even niets anders doet, anders is de overgang al halverwege bij het eerste beeldje
  async function calm(alive) {
    el().classList.add("warm"); // bijna onzichtbaar: alle lagen staan dan al klaar
    let last = performance.now(), smooth = 0;
    const end = last + 1500, from = last + 350;
    while (alive() && last < end && (smooth < 6 || last < from)) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      smooth = now - last < 40 ? smooth + 1 : 0;
      last = now;
    }
  }

  // ---------- Tornado en tsunami ----------
  const FIRST = [35, 60], EVERY = [70, 130], OMEN = 6500; // s tot de eerste en tussen twee; ms voorteken
  let timer = 0, serial = 0, turn = 0, shore = null;
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const plan = (range) => { clearTimeout(timer); timer = setTimeout(event, between(...range) * 1000); };
  async function event(kind = turn++ % 2 ? "tsunami" : "tornado") {
    clearTimeout(timer);
    const mine = serial, alive = () => mine === serial;
    if (!document.hidden) await (kind === "tsunami" ? tsunami : tornado)(alive);
    if (alive()) plan(EVERY);
  }
  async function tsunami(alive) {
    const ids = Tsunami.pick(model, [], (id) => !model.tiles.find((t) => t.id === id).seen);
    if (!ids) return;
    Tsunami.omen(model, ids);
    await pause(OMEN);
    if (!alive()) return;
    await Tsunami.strike(model, ids);
    for (const left of [2, 1]) { await pause(6000); if (alive()) Tsunami.level(left, 3); }
    await pause(5000);
    if (alive()) Tsunami.drain();
  }
  async function tornado(alive) {
    // drie tegels in beeld, aan elkaar
    const seen = model.tiles.filter((t) => t.seen), next = (a, b) => Hex.distance(a, b) === 1, ways = [];
    for (const a of seen) for (const b of seen) for (const c of seen) if (a !== c && next(a, b) && next(b, c)) ways.push([a, b, c]);
    if (!ways.length) return;
    const way = pick(ways), P = way[0].center, l = Math.hypot(P.x, P.y) || 1, end = pick(way.slice(0, 2)).id;
    Tornado.omen(model, way.map((t) => t.id));
    await pause(OMEN);
    if (!alive()) return;
    // hij komt van zee, uit het midden van het scherm
    await Tornado.strike(model, { start: { x: P.x - (P.x / l) * 2.6, y: P.y - (P.y / l) * 2.6 }, stops: way.map((t) => ({ id: t.id, kind: t.terrain })), end, homes: [], stacks: [] });
  }
  // Wat js/tsunami.js en js/tornado.js van het bord willen weten: er zijn geen fiches, en het menu schudt niet
  const board = { ...view, querySelector: () => null, querySelectorAll: () => [] };
  const stage = () => ({ board, tokens: board, quiet: true, table: { getBoundingClientRect: () => el().getBoundingClientRect(), animate() {} } });

  // ---------- Zeerover en Noormannen ----------
  // Dezelfde tekeningen als in het spel (Pirate.art, Barbarians.art), één keer omgezet naar plaatjes. Wat beweegt
  // (vlag, riemen) is een los plaatje. Ze staan alleen in BoatTypes.byId, niet in de lijst: op het bord varen ze niet rond.
  function picture(box, inner) {
    const [x, y, w, h] = box, px = 480;
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${Math.round(px * h / w)}" viewBox="${box.join(" ")}">` +
      `<defs><filter id="pr-sh" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.02"/></filter></defs>${inner}</svg>`);
    return (ctx) => { if (img.complete && img.naturalWidth) ctx.drawImage(img, x, y, w, h); };
  }

  // Haalt de stukken met deze klasse uit de tekening: { rest, part }
  function split(art, cls, drop) {
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.innerHTML = art;
    if (drop) g.querySelectorAll(drop).forEach((n) => n.remove());
    const part = [...g.querySelectorAll(cls)].map((n) => { n.remove(); return n.outerHTML; }).join("");
    return { rest: g.innerHTML, part };
  }

  function addShips() {
    if (BoatTypes.byId.zeerover) return;
    const pirate = split(Pirate.art, ".pr-flag", ".pr-wake"); // het kielzog tekent js/boats.js al
    const pBody = picture([-0.8, -0.45, 1.6, 0.9], pirate.rest), pFlag = picture([-0.32, -0.12, 0.34, 0.24], pirate.part);
    BoatTypes.byId.zeerover = {
      id: "zeerover", len: 1.05, beam: 0.42, hull: 0.24, speed: 0.3, palettes: [{}],
      draw({ ctx }, b) {
        ctx.scale(0.75, 0.75);
        ctx.translate(0.04, 0);
        pBody(ctx);
        ctx.translate(-0.44, 0); // vlag wappert aan de achtersteven
        ctx.transform(0.95 + 0.05 * Math.sin(b.t * 4.2), 0.14 * Math.sin(b.t * 4.2 + 1), 0, 1, 0, 0);
        pFlag(ctx);
      },
    };
    const viking = split(Barbarians.art, ".bb-oar");
    const vBody = picture([-50, -28, 100, 56], viking.rest), vOars = picture([-50, -28, 100, 56], viking.part);
    BoatTypes.byId.noormannen = {
      id: "noormannen", len: 0.96, beam: 0.5, hull: 0.18, speed: 0.34, palettes: [{}],
      draw(k, b) {
        const { ctx } = k;
        k.shadow(0.03, () => { ctx.beginPath(); ctx.ellipse(0, 0, 0.36, 0.1, 0, 0, Math.PI * 2); });
        ctx.scale(0.0109, 0.0109);
        ctx.save();
        ctx.transform(1, 0, 0, 0.95 + 0.05 * Math.cos(b.row * 1.6), 2.6 * Math.sin(b.row * 1.6), 0); // roeislag
        vOars(ctx);
        ctx.restore();
        vBody(ctx);
      },
    };
  }

  let on = false, sizing = 0, ready = null;
  function start() {
    addShips();
    on = true; serial++;
    laid = `${wide()}x${high()}`;
    Tsunami.use({ ...stage(), sand: $("menu-sand"), water: $("menu-water"), fx: $("menu-wave") });
    Tornado.use({ ...stage(), low: $("menu-storm-low"), fx: $("menu-storm") });
    clear();
    islands();
    shore = Sea.shoreLayer($("menu-shore"), view, model);
    Boats.start(scene("menu-boats"));
    SeaLife.start(scene("menu-life"));
    TileLife.stop();
    TileLife.start(scene("menu-tile-life"));
    // Pas opkomen als de tegels geladen zijn, anders ploppen ze een voor een in beeld
    const mine = serial, alive = () => mine === serial;
    ready = Promise.all(model.tiles.map((t) => {
      const img = new Image();
      img.src = `assets/tiles/land/${t.terrain}_${t.variant}.webp`;
      return img.decode().catch(() => {}).then(() => img);
    })).then(async (images) => {
      if (phone.matches && alive()) { paint(images); await calm(alive); }
      if (alive()) el().classList.add("on");
      el().classList.remove("warm");
    });
    plan(FIRST);
  }

  function clear() {
    shore?.clear(); shore = null;
    $("menu-tiles").replaceChildren();
    $("menu-tiles-flat")?.remove();
    el().querySelectorAll(".still").forEach((c) => c.remove());
  }

  // Ander venster: de eilandjes liggen aan de randen, dus opnieuw neerleggen
  // (telefoon: eerst vervagen, dan pas opnieuw; ready wijst intussen al naar de nieuwe)
  addEventListener("resize", () => {
    clearTimeout(sizing);
    const again = () => on && !(phone.matches && laid === `${wide()}x${high()}`);
    if (phone.matches && again()) { serial++; el().classList.remove("on", "warm"); }
    sizing = setTimeout(() => { if (again() || (on && phone.matches && !el().classList.contains("on") && !el().classList.contains("warm"))) start(); }, 250);
  });

  // Tsunami en tornado gaan meteen terug naar het bord; wat ervan te zien was blijft als stilstaand plaatje mee vervagen
  function fade() {
    on = false; serial++;
    clearTimeout(timer);
    for (const id of ["menu-sand", "menu-water", "menu-storm-low", "menu-wave", "menu-storm"]) {
      const c = $(id);
      if (!c.width) continue;
      const still = c.cloneNode();
      still.removeAttribute("id"); still.className = "still";
      still.getContext("2d").drawImage(c, 0, 0);
      c.after(still);
    }
    Tsunami.use(); Tornado.use();
    el().classList.remove("on");
    setTimeout(() => { if (!on) clear(); }, 900); // onzichtbaar: geen lagen laten staan tijdens het spel
  }

  // shown(): pas klaar als de eilandjes echt opkomen, ook als ze intussen opnieuw neergelegd zijn
  async function shown() {
    while (on && !el().classList.contains("on")) { await ready; if (!el().classList.contains("on")) await pause(60); }
  }

  return { start, fade, event, shown, get ready() { return ready; } }; // ready = de eilandjes komen op; event("tornado" | "tsunami") = nu laten zien (testen)
})();
