// Grondstofkaarten na een worp: elke kaart vliegt van de gegooide tegel naar de speler die hem krijgt
// en blijft (per grondstof gestapeld, met "+n") boven het spelersvak liggen tot de beurt eindigt.
// Dorp = 1 kaart, stad = 2 kaarten per tegel met het gegooide getal; de rovertegel levert niets.
// Kaarten: assets/cards/<naam>.webp (eigen ontwerp). Goud levert een kaart met de achterkant (vrije keuze).
const Cards = (() => {
  const IMG = { hout: "hout", wol: "wol", graan: "graan", steen: "steen", erts: "erts", goud: "achterkant" };
  const ORDER = ["hout", "wol", "graan", "steen", "erts", "goud"];
  const PER_BUILD = { dorp: 1, stad: 2 };
  const FLY_MS = 1100;
  const STAGGER_MS = 140;
  const src = (type) => `assets/cards/${IMG[type]}.webp`;

  // Plaatjes alvast laden, zodat de eerste vlucht niet hapert
  Object.values(IMG).forEach((n) => { new Image().src = `assets/cards/${n}.webp`; });

  let layer = null;          // #cards: vliegende kaarten
  const hands = {};          // seat -> div boven het spelersvak
  let timers = [];

  function hand(seat) {
    if (hands[seat]) return hands[seat];
    const h = document.createElement("div");
    h.className = `card-hand hand-${seat}`;
    $("table").appendChild(h);
    return (hands[seat] = h);
  }

  // Wat krijgt wie? -> [{ seat, type, tileId }] in de volgorde van de tegels
  function gains(model, builds, sum, blockedTile) {
    const out = [];
    for (const t of model.tiles) {
      if (t.number !== sum || t.id === blockedTile || !IMG[t.terrain]) continue;
      for (const vid of t.vertexIds) {
        const b = builds.get(vid);
        const n = b && PER_BUILD[b.kind];
        for (let i = 0; i < (n || 0); i++) out.push({ seat: b.seat, type: t.terrain, tileId: t.id });
      }
    }
    return out;
  }

  function give(model, builds, sum, blockedTile) {
    clear(true);
    const list = gains(model, builds, sum, blockedTile);
    if (!list.length) return list;
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "cards";
      $("table").appendChild(layer);
    }

    // Eerst de handen opbouwen met onzichtbare kaarten: zo weten we precies waar elke kaart landt
    const bySeat = {};
    list.forEach((g) => { ((bySeat[g.seat] ||= {})[g.type] ||= []).push(g); });
    for (const seat in bySeat) {
      const h = hand(seat);
      h.replaceChildren();
      h.classList.remove("out");
      for (const type of ORDER) {
        const cards = bySeat[seat][type];
        if (!cards) continue;
        const grp = document.createElement("div");
        grp.className = "card-group";
        grp.style.setProperty("--n", cards.length);
        cards.forEach((g, i) => {
          const img = document.createElement("img");
          img.className = "card pending";
          img.src = src(type);
          img.alt = "";
          img.style.setProperty("--i", i);
          grp.appendChild(img);
          g.slot = img;
          g.group = grp;
        });
        const badge = document.createElement("span");
        badge.className = "card-count";
        badge.textContent = "+0";
        badge.dataset.n = "0";
        grp.appendChild(badge);
        h.appendChild(grp);
      }
    }

    const svg = $("board");
    const ctm = svg.getScreenCTM();
    const tiles = new Map(model.tiles.map((t) => [t.id, t]));
    list.forEach((g, k) => {
      timers.push(setTimeout(() => fly(g, tiles.get(g.tileId), ctm), k * STAGGER_MS));
    });
    return list;
  }

  function fly(g, tile, ctm) {
    if (!g.slot.isConnected) return;
    const from = new DOMPoint(tile.center.x, tile.center.y).matrixTransform(ctm);
    const r = g.slot.getBoundingClientRect();
    const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const top = g.seat === "tl" || g.seat === "tr";
    const endRot = top ? 180 : 0;
    // boog: middelpunt iets opzij van de rechte lijn, richting het midden van het scherm
    const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const bend = 0.18 * Math.hypot(to.x - from.x, to.y - from.y);
    const nx = -(to.y - from.y), ny = to.x - from.x;
    const nl = Math.hypot(nx, ny) || 1;
    const sgn = (nx * (cx - mx) + ny * (cy - my)) > 0 ? -1 : 1; // buiten om, weg van het midden
    const px = mx + sgn * bend * nx / nl, py = my + sgn * bend * ny / nl;

    const c = document.createElement("img");
    c.className = "card flying";
    c.src = g.slot.src;
    c.style.width = `${r.width}px`;
    c.style.height = `${r.height}px`;
    layer.appendChild(c);
    const at = (x, y, s, rot) => `translate(${x - r.width / 2}px, ${y - r.height / 2}px) rotate(${rot}deg) scale(${s})`;
    const anim = c.animate([
      { transform: at(from.x, from.y, 0.15, endRot - 25), opacity: 0 },
      { transform: at(from.x, from.y, 0.9, endRot - 12), opacity: 1, offset: 0.14 },
      { transform: at(px, py, 1.15, endRot + 8), opacity: 1, offset: 0.6 },
      { transform: at(to.x, to.y, 1, endRot), opacity: 1 },
    ], { duration: FLY_MS, easing: "cubic-bezier(0.45, 0.05, 0.35, 1)", fill: "forwards" });
    anim.onfinish = () => {
      c.remove();
      if (!g.slot.isConnected) return;
      g.slot.classList.remove("pending");
      g.slot.classList.add("landed");
      const badge = g.group.querySelector(".card-count");
      const n = Number(badge.dataset.n) + 1;
      badge.dataset.n = String(n);
      badge.textContent = `+${n}`;
      badge.classList.remove("bump");
      void badge.offsetWidth;
      badge.classList.add("bump");
    };
  }

  // Kaarten weg (beurt eindigen, nieuwe worp, menu). now = meteen, anders vervagen.
  function clear(now = false) {
    timers.forEach(clearTimeout);
    timers = [];
    layer?.replaceChildren();
    for (const seat in hands) {
      const h = hands[seat];
      if (now || !h.children.length) h.replaceChildren();
      else {
        h.classList.add("out");
        timers.push(setTimeout(() => { if (h.classList.contains("out")) { h.replaceChildren(); h.classList.remove("out"); } }, 700));
      }
    }
  }

  return { give, clear, gains };
})();
