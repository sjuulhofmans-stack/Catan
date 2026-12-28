// Visgronden (eigen mechaniek): een haakvormig stuk ondiep water ("punthaak") dat om de buitenhoek van een
// landtegel ligt, langs twee kustranden. De drie hoekpunten van die randen zijn de plekken waar een dorp of
// stad aan de visgrond ligt. Elke visgrond heeft een getal (4 5 6 8 9 10); valt dat getal, dan krijgt elk dorp
// erop 1 en elke stad 2 viskaarten (net als het meer).
//
// Opslag in een editorkaart: map.fishgrounds = [{ q, r, dir }]: landtegel (q, r), haak om de hoek tussen
// de randen in richting Board.DIRS[dir] en Board.DIRS[(dir + 1) % 6].
// Binnenhoek (inner: true, "180° gedraaid"): de haak ligt in een inham van de kust. Zelfde hoekpunt van tegel
// (q, r) (tussen rand dir en dir+1), maar daar ligt aan één kant nog een landtegel: de haak loopt langs de
// kustrand van (q, r) en de kustrand van die buurtegel, in het zeevak ertussen.
// Het water zelf tekent de zee-shader (js/sea.js); hier: model, fiche, markering en de vissen (vanuit tile-life.js).
const FishGrounds = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const NUMBERS = [4, 5, 6, 8, 9, 10];
  const WIDTH = 0.46;   // breedte van de band (× tegelstraal)
  const ROUND = 0.05;   // ronding van de hoeken
  const COUNT = 6;      // standaardbord

  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
  const unit = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };

  // Rand-index (hoek i → i+1) van tegel t die naar Board.DIRS[dir] wijst
  function edgeIndex(dir, size = 1) {
    const [dq, dr] = Board.DIRS[dir];
    const v = Hex.toPixel({ q: dq, r: dr }, size);
    const a = (Math.atan2(v.y, v.x) * 180) / Math.PI;
    return ((Math.round((a - 30) / 60) % 6) + 6) % 6;
  }

  // Vorm van een visgrond uit de drie kustpunten P0-P1-P2 (P1 = de buitenhoek) en het tegelmidden.
  //   band:  hoekpunten van de haak (zonder ronding)
  //   inset: dezelfde haak ROUND kleiner; met afstand − ROUND geeft dat afgeronde hoeken (shader, SVG)
  //   at(s, off): punt op de band (s 0..1 langs de haak, off 0..1 van kust naar buiten) + richting
  //   token: plek van het getalfiche (in de knik)
  // toward (binnenhoek): de normalen wijzen naar dit punt (midden van het zeevak) in plaats van weg van center
  function shape(P, center, size = 1, toward = null) {
    const B = WIDTH * size, r = ROUND * size;
    const out = (a, b) => { // normaal van rand a-b, weg van het tegelmidden (of naar het zeevak)
      const d = unit(sub(b, a));
      let n = { x: -d.y, y: d.x };
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const side = toward ? (toward.x - m.x) * n.x + (toward.y - m.y) * n.y : (m.x - center.x) * n.x + (m.y - center.y) * n.y;
      if (side < 0) n = { x: -n.x, y: -n.y };
      return n;
    };
    const n1 = out(P[0], P[1]), n2 = out(P[1], P[2]);
    const nk = { x: (n1.x + n2.x) / 1.5, y: (n1.y + n2.y) / 1.5 }; // knik: lengte 2/√3, dus precies op de schuine naad
    const u1 = unit(sub(P[1], P[0])), u2 = unit(sub(P[1], P[2]));
    const band = [P[0], P[1], P[2], add(P[2], n2, B), add(P[1], nk, B), add(P[0], n1, B)];
    const inset = [
      add(add(P[0], u1, r), n1, r), add(P[1], nk, r), add(add(P[2], u2, r), n2, r),
      add(add(P[2], u2, r), n2, B - r), add(P[1], nk, B - r), add(add(P[0], u1, r), n1, B - r),
    ];
    const at = (s, off) => {
      const w = B * off;
      if (s < 0.5) { const k = s * 2; const p = add(add(P[0], sub(P[1], P[0]), k), n1, w); return { ...p, a: Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x) }; }
      const k = (s - 0.5) * 2; const p = add(add(P[1], sub(P[2], P[1]), k), n2, w);
      return { ...p, a: Math.atan2(P[2].y - P[1].y, P[2].x - P[1].x) };
    };
    return { n1, n2, band, inset, at, token: add(P[1], nk, B * 0.58), r };
  }

  // Havenranden (edge-ids): gegenereerde havens hebben edgeId, havens uit de editor alleen een plek op de rand
  function harborEdges(model) {
    const vById = new Map(model.vertices.map((v) => [v.id, v]));
    const tById = new Map(model.tiles.map((t) => [t.id, t]));
    const eById = new Map(model.edges.map((e) => [e.id, e]));
    const set = new Set();
    for (const h of model.harbors || []) {
      if (h.edgeId) { set.add(h.edgeId); continue; }
      const t = tById.get(h.tileId);
      if (!t) continue;
      let best = null, bd = Infinity;
      for (const eid of t.edgeIds) {
        const e = eById.get(eid), a = vById.get(e.a), b = vById.get(e.b);
        const d = Math.hypot((a.x + b.x) / 2 - h.x, (a.y + b.y) / 2 - h.y);
        if (d < bd) { bd = d; best = eid; }
      }
      if (best) set.add(best);
    }
    return set;
  }

  // Kan er een visgrond op tegel t in richting dir? (beide randen kust, geen haven, tegel geen mist)
  function candidate(model, t, dir, ctx) {
    if (!t || !t.terrain || t.terrain === Board.MIST) return null;
    const i = edgeIndex(dir, model.size);
    const e1 = ctx.eById.get(t.edgeIds[i]), e2 = ctx.eById.get(t.edgeIds[(i + 1) % 6]);
    if (!e1 || !e2 || e1.tileIds.length !== 1 || e2.tileIds.length !== 1) return null;
    if (ctx.harbor.has(e1.id) || ctx.harbor.has(e2.id)) return null;
    const vertexIds = [t.vertexIds[i], t.vertexIds[(i + 1) % 6], t.vertexIds[(i + 2) % 6]];
    if (vertexIds.some((id) => ctx.fort.has(id))) return null;
    return { tileId: t.id, dir, vertexIds, edgeIds: [e1.id, e2.id] };
  }

  // Binnenhoek: hoekpunt tussen rand dir en dir+1 van tegel t, waar precies één van die twee randen aan een
  // andere landtegel L grenst; de haak loopt langs de kustrand van t en de kustrand van L bij dat hoekpunt.
  function candidateInner(model, t, dir, ctx) {
    if (!t || !t.terrain || t.terrain === Board.MIST) return null;
    const i = edgeIndex(dir, model.size);
    const eA = ctx.eById.get(t.edgeIds[i]), eB = ctx.eById.get(t.edgeIds[(i + 1) % 6]);
    if (!eA || !eB) return null;
    const vid = t.vertexIds[(i + 1) % 6];
    let shared, coastA;
    if (eA.tileIds.length === 2 && eB.tileIds.length === 1) { shared = eA; coastA = eB; }
    else if (eA.tileIds.length === 1 && eB.tileIds.length === 2) { shared = eB; coastA = eA; }
    else return null;
    const L = ctx.tById.get(shared.tileIds.find((id) => id !== t.id));
    if (!L || L.terrain === Board.MIST) return null;
    const coastL = L.edgeIds.map((id) => ctx.eById.get(id)).find((e) => e && e.id !== shared.id && (e.a === vid || e.b === vid));
    if (!coastL || coastL.tileIds.length !== 1) return null;
    if (ctx.harbor.has(coastA.id) || ctx.harbor.has(coastL.id)) return null;
    const other = (e) => (e.a === vid ? e.b : e.a);
    const vertexIds = [other(coastA), vid, other(coastL)];
    if (vertexIds.some((id) => ctx.fort.has(id))) return null;
    return { tileId: t.id, dir, inner: true, landId: L.id, vertexIds, edgeIds: [coastA.id, coastL.id] };
  }

  function context(model) {
    return { eById: new Map(model.edges.map((e) => [e.id, e])), tById: new Map(model.tiles.map((t) => [t.id, t])), harbor: harborEdges(model),
      fort: new Set(model.tiles.filter((t) => t.terrain === "burcht").flatMap((t) => t.vertexIds)) }; // niet tegen de Piratenburcht
  }

  function finish(model, list) {
    const vById = new Map(model.vertices.map((v) => [v.id, v]));
    const tById = new Map(model.tiles.map((t) => [t.id, t]));
    return list.map((c, k) => {
      const t = tById.get(c.tileId);
      const P = c.vertexIds.map((id) => { const v = vById.get(id); return { x: v.x, y: v.y }; });
      // Binnenhoek: het zeevak ligt tegenover beide landtegels (midden = 3·hoekpunt − beide tegelmiddens)
      const L = c.inner ? tById.get(c.landId) : null;
      const toward = L ? { x: 3 * P[1].x - t.center.x - L.center.x, y: 3 * P[1].y - t.center.y - L.center.y } : null;
      return { id: `f${k}`, ...c, P, ...shape(P, t.center, model.size, toward) };
    });
  }

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Getallen: 4 5 6 8 9 10 door elkaar, bij meer dan zes opnieuw de reeks
  function numbers(n) {
    const out = [];
    while (out.length < n) out.push(...shuffle([...NUMBERS]));
    return out.slice(0, n);
  }

  // Standaardbord: COUNT visgronden gelijkmatig rond het eiland, geen gedeelde hoekpunten, niet op een haven
  function auto(model, count = COUNT) {
    const ctx = context(model);
    const all = [];
    const seen = new Set(); // een binnenhoek is vanaf beide landtegels te vinden: één keer
    for (const t of model.tiles) for (let d = 0; d < 6; d++) {
      for (const c of [candidate(model, t, d, ctx), candidateInner(model, t, d, ctx)]) {
        if (!c || (c.inner && seen.has(c.vertexIds[1]))) continue;
        if (c.inner) seen.add(c.vertexIds[1]);
        const v = model.vertices.find((x) => x.id === c.vertexIds[1]);
        all.push({ ...c, angle: Math.atan2(v.y, v.x) });
      }
    }
    let best = [], bestScore = -Infinity;
    for (let attempt = 0; attempt < 120; attempt++) {
      const used = new Set(), pick = [];
      const start = Math.random() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const want = start + (k * Math.PI * 2) / count;
        const free = all.filter((c) => !c.vertexIds.some((v) => used.has(v)));
        if (!free.length) break;
        const gap = (c) => Math.abs(Math.atan2(Math.sin(c.angle - want), Math.cos(c.angle - want)));
        free.sort((a, b) => gap(a) - gap(b));
        const c = free[Math.floor(Math.random() * Math.min(2, free.length))];
        c.vertexIds.forEach((v) => used.add(v));
        pick.push(c);
      }
      // Score: zoveel mogelijk visgronden, dan de kleinste hoek ertussen zo groot mogelijk
      const ang = pick.map((c) => c.angle).sort((a, b) => a - b);
      let minGap = Math.PI * 2;
      ang.forEach((a, i) => { minGap = Math.min(minGap, ((ang[(i + 1) % ang.length] - a + Math.PI * 2) % (Math.PI * 2)) || Math.PI * 2); });
      const score = pick.length * 10 + minGap;
      if (score > bestScore) { bestScore = score; best = pick; }
    }
    const nums = numbers(best.length);
    return best.map((c, k) => ({ tileId: c.tileId, dir: c.dir, inner: c.inner, landId: c.landId, vertexIds: c.vertexIds, edgeIds: c.edgeIds, number: nums[k] }));
  }

  // Uit een editorkaart: ongeldige (geen kust meer, op een haven, hoekpunt al bezet) vallen weg
  function fromMap(model, map) {
    const ctx = context(model);
    const tById = new Map(model.tiles.map((t) => [`${t.q},${t.r}`, t]));
    const used = new Set(), out = [];
    for (const f of map.fishgrounds || []) {
      const c = (f.inner ? candidateInner : candidate)(model, tById.get(`${f.q},${f.r}`), f.dir, ctx);
      if (!c || c.vertexIds.some((v) => used.has(v))) continue;
      c.vertexIds.forEach((v) => used.add(v));
      out.push({ ...c, number: NUMBERS.includes(f.number) ? f.number : null });
    }
    const nums = numbers(out.length);
    out.forEach((c, k) => { if (c.number == null) c.number = nums[k]; });
    return out;
  }

  // model.fishgrounds vullen (na de havens; bij het standaardbord na MapGen, want die zet havens niet om)
  function build(model, map = null) {
    model.fishgrounds = finish(model, map ? fromMap(model, map) : auto(model));
    return model.fishgrounds;
  }

  // Bewaard potje (js/autosave.js): raw = lijst zonder de berekende vorm; die volgt hier weer uit het bord
  const KEEP = ["tileId", "dir", "inner", "landId", "vertexIds", "edgeIds", "number"];
  const raw = (model) => (model.fishgrounds ?? []).map((f) => Object.fromEntries(KEEP.map((k) => [k, f[k]])));
  const restore = (model, list) => { model.fishgrounds = finish(model, list); };

  const hits = (f, sum) => f.number === sum;

  // ---------- SVG ----------
  function el(name, attrs = {}) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }

  // Pad met afgeronde hoeken (straal r) door de punten
  function roundPath(pts, r) {
    const n = pts.length, mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const s = mid(pts[n - 1], pts[0]);
    let d = `M${s.x} ${s.y}`;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], prev = i ? mid(pts[i - 1], p) : s;
      const a = unit(sub(prev, p)), b = unit(sub(q, p));
      const ang = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)));
      const t = Math.min(r / Math.tan(ang / 2), Math.hypot(q.x - p.x, q.y - p.y) / 2);
      const p1 = add(p, a, t), p2 = add(p, b, t);
      const sweep = a.x * b.y - a.y * b.x < 0 ? 1 : 0;
      d += ` L${p1.x} ${p1.y} A${r} ${r} 0 0 ${sweep} ${p2.x} ${p2.y}`;
    }
    return d + "Z";
  }

  const pips = (n) => 6 - Math.abs(7 - n);

  function renderToken(f, size = 1) {
    const g = el("g", { class: "token token-fish", "data-fish": f.id, transform: `translate(${f.token.x} ${f.token.y})` });
    const inner = el("g", { class: "token-inner" });
    const R = 0.19 * size, hot = f.number === 6 || f.number === 8;
    inner.append(el("circle", { class: "token-shadow", cx: 0.016 * size, cy: 0.026 * size, r: R }));
    inner.append(el("circle", { class: "fish-ring", r: R + 0.045 * size }));
    inner.append(el("circle", { class: "token-disc fish-disc", r: R }));
    const num = el("text", { class: `token-num fish-text${hot ? " hot" : ""}`, x: 0, y: -0.025 * size });
    num.textContent = f.number;
    inner.append(num);
    const p = pips(f.number);
    for (let k = 0; k < p; k++) inner.append(el("circle", { class: `token-pip${hot ? " hot" : ""}`, cx: (k - (p - 1) / 2) * 0.042 * size, cy: 0.115 * size, r: 0.013 * size }));
    g.append(inner);
    return g;
  }

  // Fiches in de fiche-SVG (zelfde laag als de tegelfiches). boardSvg (optioneel): de haak ook als SVG onder
  // de tegels, alleen zichtbaar zonder WebGL-zee (body.sea-fallback), anders ziet niemand waar hij ligt.
  function render(tokenSvg, model, boardSvg = null) {
    if (boardSvg) {
      boardSvg.querySelector("#layer-fish-bands")?.remove();
      const bands = el("g", { id: "layer-fish-bands" });
      for (const f of model.fishgrounds || []) bands.append(el("path", { class: "fish-band", d: roundPath(f.band, f.r) }));
      boardSvg.querySelector("#layer-tiles")?.before(bands);
    }
    const layer = tokenSvg.querySelector("#layer-tokens");
    if (!layer) return;
    layer.querySelectorAll(".token-fish").forEach((n) => n.remove());
    for (const f of model.fishgrounds || []) {
      const tok = renderToken(f, model.size);
      tok.style.setProperty("--ring", 3);
      layer.append(tok);
    }
  }

  // Markering na een worp: zelfde gloed als bij gegooide tegels (Board.setRolled maakt de laag leeg)
  function setRolled(tokenSvg, model, sum) {
    tokenSvg.querySelectorAll(".token-fish").forEach((n) => n.classList.remove("hit"));
    if (sum == null) return [];
    const layer = tokenSvg.querySelector("#layer-rolled");
    const hit = (model.fishgrounds || []).filter((f) => hits(f, sum));
    for (const f of hit) {
      tokenSvg.querySelector(`.token-fish[data-fish="${f.id}"]`)?.classList.add("hit");
      if (!layer) continue;
      const d = roundPath(f.band, f.r);
      const ring = el("g", { class: "rolled-ring rolled-fish", "data-fish": f.id });
      ring.append(el("path", { class: "rolled-fill", d }), el("path", { class: "rolled-glow", d }), el("path", { class: "rolled-line", d }));
      layer.append(ring);
    }
    return hit;
  }

  // ---------- Vissen (getekend door tile-life.js op het levenscanvas, in bordcoördinaten) ----------
  // Drie vissen per visgrond zwemmen traag heen en weer langs de haak; bij de uiteinden remmen ze af en
  // keren ze om (sinus), en de koers draait rustig bij: nooit een sprong.
  function school(f) {
    return [0, 1, 2].map((i) => ({ ph: Math.random() * 6.28 + i * 2.1, sp: 0.09 + Math.random() * 0.04, off: 0.3 + i * 0.2, a: null }));
  }

  function drawFish(ctx, x, y, ang, len, t, ph) {
    const w = Math.sin(t * 6 + ph) * 0.35;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = "rgba(10,50,60,0.35)"; // schaduw op de bodem
    ctx.beginPath(); ctx.ellipse(len * 0.06, len * 0.1, len * 0.44, len * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#b9ccd4";
    ctx.beginPath();
    ctx.moveTo(-len * 0.42, 0);
    ctx.lineTo(-len * 0.72, -len * 0.18 + w * len * 0.2);
    ctx.lineTo(-len * 0.66, w * len * 0.12);
    ctx.lineTo(-len * 0.72, len * 0.18 + w * len * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, len * 0.46, len * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3b5560";
    ctx.beginPath(); ctx.ellipse(-len * 0.02, 0, len * 0.4, len * 0.05, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath(); ctx.ellipse(len * 0.05, -len * 0.07, len * 0.25, len * 0.03, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSchool(ctx, f, fishes, t, dt, size = 1) {
    for (const s of fishes) {
      const u = 0.5 + 0.4 * Math.sin(t * s.sp + s.ph), u2 = 0.5 + 0.4 * Math.sin((t + 0.15) * s.sp + s.ph);
      const off = s.off + 0.1 * Math.sin(t * 0.5 + s.ph);
      const p = f.at(u, off), q = f.at(u2, off);
      const want = Math.hypot(q.x - p.x, q.y - p.y) > 1e-4 ? Math.atan2(q.y - p.y, q.x - p.x) : s.a ?? p.a;
      if (s.a == null) s.a = want;
      s.a += Math.atan2(Math.sin(want - s.a), Math.cos(want - s.a)) * Math.min(1, dt * 2.5);
      drawFish(ctx, p.x, p.y, s.a, 0.2 * size, t, s.ph);
    }
  }

  return { build, raw, restore, render, setRolled, hits, shape, edgeIndex, candidate, candidateInner, context, roundPath, school, drawSchool, NUMBERS, WIDTH, ROUND };
})();
