// Leven op de zee achter de menuschermen: dezelfde bootjes (js/boats.js) en dieren (js/sea-life.js) als in het spel,
// maar op eigen canvassen in #menu-sea en zonder eiland: de bootjes steken gewoon over. Begint het potje, dan
// vervaagt alles (fade); startGame() laat Boats en SeaLife daarna op het bord beginnen, dan zijn deze canvassen weer leeg.
const MenuSea = (() => {
  const VIEW = 17; // zoveel bordeenheden is de langste kant van het scherm (ongeveer de maat van het standaardbord)
  // Doet zich voor als de bord-SVG: midden van het scherm = (0,0)
  const view = {
    getScreenCTM() {
      const k = Math.max(innerWidth, innerHeight) / VIEW;
      return { a: k, d: k, e: innerWidth / 2, f: innerHeight / 2 };
    },
  };
  const model = { size: 1, tiles: [], harbors: [], seaHexes: [] };
  const el = () => document.getElementById("menu-sea");
  const scene = (id) => ({ canvas: document.getElementById(id), svg: view, model, specials: ["zeerover", "noormannen"] });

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

  function start() {
    addShips();
    Boats.start(scene("menu-boats"));
    SeaLife.start(scene("menu-life"));
    el().classList.add("on");
  }

  const fade = () => el().classList.remove("on");

  return { start, fade };
})();
