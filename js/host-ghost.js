// Spookstuk op de host: met de muis boven het bord zie je het gekozen stuk alvast liggen.
// Mag het daar: doorschijnend in de spelerskleur. Mag het niet: grijs met een rood kruis.
// Alleen met een muis (of pen die zweeft); een vinger op de telefoon heeft geen "erboven".
// De regels staan in js/rules.js, dezelfde als op het bord (dat blijft beslissen). Gebruikt verder de variabelen en
// functies van js/host.js.
window.HostGhost = (() => {
  let pos = null;     // laatste muisplek { clientX, clientY }
  let queued = false;

  const at = (id) => builds.find((b) => b.id === id);
  const may = (rule, args) => !Rules[rule](rulesView(), { seat: buildSeat, ...args });

  // Wat zou een klik op punt p neerzetten? -> { kind, id, ok, seat?, l?, a? } of null (niets te tonen)
  function find(p) {
    if (!started || !board || !buildSeat || !["setup", "roll", "rolled"].includes(phase)) return null;
    if (buildWait || barbarians?.plunder || metroPending || choosingNow() || numActive()) return null; // het bord neemt nu niets aan

    // Voortgangskaart met een plek op het bord
    const card = progActive() && progCard();
    if (card && !["dice", "seat", "none"].includes(card.how)) {
      if (card.how === "tile") {
        const t = board.tiles.find((x) => Math.hypot(x.x - p.x, x.y - p.y) < 0.75 * board.size);
        return t && t.id !== progArgs.tile ? { kind: "koopman", id: t.id, ok: progMerchantTiles().includes(t) } : null;
      }
      if (card.how === "desert" && progArgs.from) {
        const v = nearestVertex(p), k = knightAt(progArgs.from);
        return v && k && v.id !== progArgs.from ? { kind: "ridder", id: v.id, l: k.l, a: k.a, ok: progDesertSpots().includes(v) } : null;
      }
      return null;
    }

    // Weggeduwde ridder: in de kleur van zijn eigenaar
    if (knightPending) {
      const v = nearestVertex(p), k = knightPending.k;
      return v && { kind: "ridder", id: v.id, seat: knightPending.seat, l: k?.l ?? 1, a: k?.a, ok: may("knight", { action: "relocate", to: v.id }) };
    }

    if (tool === "ridder") {
      const v = nearestVertex(p);
      if (!v || knightAt(v.id)?.seat === buildSeat) return null;
      return { kind: "ridder", id: v.id, l: 1, ok: may("knight", { action: "build", id: v.id }) };
    }
    if (tool === "inzet" && knightPick) {
      const t = knightTargets(knightPick), k = knightAt(knightPick);
      // Boven de struikrover of zeerover: daar verjaagt hij, geen nieuwe plek
      const near = (h) => h && Math.hypot(h.x - p.x, h.y - p.y) < 0.55 * board.size;
      if ((t.rover && near(tileOf(rover.tile))) || (t.pirate && near(seaHexOf(rover.pirate)))) return null;
      const v = nearestVertex(p);
      return v && k && v.id !== knightPick ? { kind: "ridder", id: v.id, l: k.l, a: true, ok: may("knight", { action: "move", id: knightPick, to: v.id }) } : null;
    }
    if (tool === "verzet") {
      const e = movePick && nearestEdge(p, "boot");
      return e && e.id !== movePick ? { kind: "boot", id: e.id, ok: may("move", { from: movePick, to: e.id }) } : null;
    }
    if (EDGE_KINDS.has(tool)) {
      const e = nearestEdge(p, tool), b = e && at(e.id);
      return e && !(b?.kind === tool && b.seat === buildSeat) ? { kind: tool, id: e.id, ok: may("build", { kind: tool, id: e.id }) } : null;
    }
    if (tool === "muur" || (tool === "stad" && !setupCity())) {
      // De klik springt naar de dichtstbijzijnde eigen stad (muur) of het eigen dorp (stad)
      const want = tool === "muur" ? "stad" : "dorp";
      let best = null, bd = SNAP * (tool === "muur" ? 1.6 : 1.3) * board.size;
      for (const b of builds) {
        if (b.kind !== want || b.seat !== buildSeat) continue;
        const v = vById.get(b.id), d = Math.hypot(v.x - p.x, v.y - p.y);
        if (d < bd) { bd = d; best = b; }
      }
      if (best && tool === "muur") {
        if (best.wall != null) return null;
        return { kind: "muur", id: best.id, ok: may("wall", { id: best.id }) };
      }
      if (best) return { kind: "stad", id: best.id, ok: may("build", { kind: "stad", id: best.id }) };
      const v = nearestVertex(p), b = v && at(v.id);
      return v && !(b?.kind === "stad" && b.seat === buildSeat) ? { kind: tool, id: v.id, ok: false } : null;
    }
    if (tool === "dorp" || tool === "stad") {
      const v = nearestVertex(p), b = v && at(v.id);
      return v && !(b?.kind === tool && b.seat === buildSeat) ? { kind: tool, id: v.id, ok: may("build", { kind: tool, id: v.id }) } : null;
    }
    return null;
  }

  // ---------- Tekenen ----------
  function draw(g) {
    const layer = $("h-ghost");
    layer.replaceChildren();
    $("hboard").style.cursor = g ? (g.ok ? "pointer" : "not-allowed") : "";
    if (!g) return;
    const s = board.size, turn = rotated ? 180 : 0;
    const c = g.ok ? colorOf(g.seat ?? buildSeat) : "#8b8580";
    const fig = el("g", { class: `h-ghost${g.ok ? "" : " no"}` });
    let x, y;
    if (EDGE_KINDS.has(g.kind)) {
      const e = eById.get(g.id), a = vById.get(e.a), z = vById.get(e.b);
      x = (a.x + z.x) / 2; y = (a.y + z.y) / 2;
      fig.append(g.kind === "straat" ? roadFigure(a, z, c, g.ok) : boatFigure(a, z, c, g.ok));
    } else if (g.kind === "koopman") {
      const t = tileOf(g.id);
      x = t.x; y = t.y + (rotated ? 0.56 : -0.56) * s;
      fig.append(merchantFigure(t, c));
    } else {
      ({ x, y } = vById.get(g.id));
      if (g.kind === "ridder") fig.append(knightFigure({ x, y }, { l: g.l, a: g.a }, c, g.ok));
      else if (g.kind === "muur") {
        const w = el("g", { transform: `translate(${x} ${y}) scale(${s})` });
        w.innerHTML = hostWall();
        fig.append(w);
      } else fig.append(townFigure({ x, y }, g.kind, c, g.ok));
    }
    layer.append(fig);
    if (!g.ok) {
      const d = "M-0.13 -0.13 L0.13 0.13 M0.13 -0.13 L-0.13 0.13";
      const cross = el("g", { transform: `translate(${x} ${y}) rotate(${turn}) scale(${s})` });
      cross.append(el("path", { class: "h-ghost-cross edge", d }), el("path", { class: "h-ghost-cross", d }));
      layer.append(cross);
    }
  }

  function update() {
    queued = false;
    if (!board) return;
    const p = pos && !(pointers.size && moved) ? toLocal(pos) : null; // niet tijdens slepen
    draw(p && find(p));
  }
  // Na elke verandering (muis, zoom, bericht van het bord, ander gereedschap): hoogstens één keer per beeld
  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  }

  hboard.addEventListener("pointermove", (e) => {
    pos = e.pointerType === "touch" ? null : { clientX: e.clientX, clientY: e.clientY };
    refresh();
  });
  hboard.addEventListener("pointerleave", () => { pos = null; refresh(); });
  hboard.addEventListener("pointerup", refresh);
  hboard.addEventListener("wheel", refresh, { passive: true });

  return { refresh, find };
})();
