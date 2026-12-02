// Bootjes op de zee (2D-canvas tussen de zee en het bord, eigen code).
// Maximaal MAX_BOATS tegelijk. Een boot komt van de zijkant van het scherm, vaart om het eiland
// heen naar een vrije haven, legt aan naast de steiger, laadt/lost even en vaart achteruit weg.
// Daarna soms door naar een andere haven, anders terug naar de zijkant.
// De bootjes zelf (20 typen, tekenfuncties) staan in js/boat-types.js.
// Alles wordt in bordcoördinaten gerekend (1 = straal van een tegel) en per frame via de
// schermmatrix van de SVG omgezet, zodat het altijd klopt met het bord (ook na resize/fullscreen).
//
// Aanleggen zonder door de steiger te varen:
//  - De vaarcirkel ligt buiten alle steigerkoppen; rechte stukken die dichterbij komen gaan via die cirkel.
//  - Binnenkomen gebeurt recht, evenwijdig aan de steiger, aan de kant waar de boot vandaan komt.
//  - Wegvaren: eerst recht achteruit tot de boeg voorbij de steigerkop is, dan achteruit indraaien
//    (de boeg blijft buiten de steiger) en pas daarna vooruit weg.
const Boats = (() => {
  const MAX_BOATS = 5;
  // Vaarcirkel om het eiland: net buiten de verste kust en steigerkop (standaardbord: 4,95).
  // Wordt bij start() uit het bord berekend, zodat ook grotere kaarten uit de editor kloppen.
  let COAST_R = 4.95;
  let CLEAR_R = 4.85;        // een recht stuk dat dichter bij het midden komt, gaat via de vaarcirkel
  const ARC_STEP = (15 * Math.PI) / 180;
  const WAKE_LIFE = 4.5;     // seconden dat het kielzog zichtbaar blijft
  const PIER_LEN = 0.36;     // steiger vanaf de kustrand (zie board.js)
  const PIER_HALF = 0.07;    // halve breedte op de kop (paal)
  const PIER_T = 0.46;       // twee steigers per haven, op ±PIER_T van het randmidden (zie board.js)
  const BACK_SPEED = 0.08;

  let canvas, ctx, svg, model;
  let boats = [];
  let running = false, raf = 0, last = 0, nextSpawn = 0, clock = 0;
  const reserved = new Set(); // havens waar een boot naartoe vaart of ligt

  const rand = (a, b) => a + Math.random() * (b - a);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function init(el, boardSvg, boardModel) {
    canvas = el;
    ctx = canvas.getContext("2d");
    svg = boardSvg;
    model = boardModel;
    window.addEventListener("resize", resize);
    resize();
  }

  function resize() {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
  }

  function start() {
    if (running || !canvas) return;
    running = true;
    const s = model.size || 1;
    const far = Math.max(
      2,
      ...model.tiles.map((t) => Math.hypot(t.center.x, t.center.y) / s + 1),
      ...model.harbors.map((h) => Math.hypot(h.x / s + h.nx * PIER_LEN, h.y / s + h.ny * PIER_LEN) + 0.1),
    );
    COAST_R = far + 0.25;
    CLEAR_R = far + 0.15;
    boats = [];
    reserved.clear();
    nextSpawn = clock + 3.5; // eerst de tegels laten verschijnen
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    boats = [];
    reserved.clear();
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  // ---------- Geometrie ----------
  function screenBox() {
    const m = svg.getScreenCTM();
    if (!m || !m.a) return null;
    return { m, x0: -m.e / m.a, x1: (innerWidth - m.e) / m.a, y0: -m.f / m.d, y1: (innerHeight - m.f) / m.d };
  }

  // Punt net buiten beeld, in richting `angle` vanaf het midden
  function offscreen(angle) {
    const b = screenBox();
    const pad = 0.9;
    const x0 = (b ? b.x0 : -9) - pad, x1 = (b ? b.x1 : 9) + pad;
    const y0 = (b ? b.y0 : -5) - pad, y1 = (b ? b.y1 : 5) + pad;
    const c = Math.cos(angle), s = Math.sin(angle);
    let t = Infinity;
    if (c > 1e-6) t = Math.min(t, x1 / c);
    if (c < -1e-6) t = Math.min(t, x0 / c);
    if (s > 1e-6) t = Math.min(t, y1 / s);
    if (s < -1e-6) t = Math.min(t, y0 / s);
    return { x: c * t, y: s * t };
  }

  function segDist(p, q) {
    const dx = q.x - p.x, dy = q.y - p.y;
    const t = Math.max(0, Math.min(1, -(p.x * dx + p.y * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x + t * dx, p.y + t * dy);
  }

  // Vaarroute van p naar q zonder over het eiland of langs steigerkoppen: zo nodig via een boog
  function route(p, q, r) {
    if (segDist(p, q) >= CLEAR_R) return [p, q];
    const a0 = Math.atan2(p.y, p.x);
    const d = wrap(Math.atan2(q.y, q.x) - a0);
    const n = Math.max(2, Math.ceil(Math.abs(d) / ARC_STEP));
    const pts = [p];
    for (let i = 1; i < n; i++) {
      const a = a0 + (d * i) / n;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    pts.push(q);
    return pts;
  }

  // Catmull-Rom door de punten, als polylijn met afgelegde afstand
  function spline(points) {
    const P = [points[0], ...points, points[points.length - 1]];
    const out = [];
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      const steps = Math.max(4, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 0.05));
      for (let j = 0; j < steps; j++) {
        const t = j / steps, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    out.push({ ...points[points.length - 1] });
    let len = 0;
    out[0].s = 0;
    for (let i = 1; i < out.length; i++) {
      len += Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y);
      out[i].s = len;
    }
    return { pts: out, len };
  }

  function sample(path, s) {
    const pts = path.pts;
    let i = 1;
    while (i < pts.length - 1 && pts[i].s < s) i++;
    const a = pts[i - 1], b = pts[i];
    const t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dir: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  // ---------- Havens ----------
  // Coördinaten t.o.v. de steiger: n = afstand vanaf de kustrand de zee in, t = zijwaarts langs de kust.
  function dockGeo(h, side, boat) {
    const T = { x: -h.ny, y: h.nx };
    const at = (n, t) => ({ x: h.x + h.nx * n + T.x * t, y: h.y + h.ny * n + T.y * t });
    return {
      T, at,
      ts: side * (PIER_T + PIER_HALF + boat.beam / 2 + 0.012), // buitenkant van de steiger aan die kant
      dockN: Math.max(0.2, 0.08 + boat.len / 2),            // boeg net van de kant
      clearN: PIER_LEN + boat.len / 2 + 0.12,               // hier is de boeg vrij van de steigerkop
      heading: Math.atan2(-h.ny, -h.nx),                    // met de neus naar het land
    };
  }

  // Route naar de steiger: via de vaarcirkel naar een punt recht voor de ligplaats, dan recht naar binnen
  function approachPath(boat, startPts, h) {
    const g = dockGeo(h, boat.side, boat);
    let nFar = g.clearN + 0.35;
    while (nFar < COAST_R + 1 &&Math.hypot(g.at(nFar, g.ts).x, g.at(nFar, g.ts).y) < boat.lane) nFar += 0.05;
    const A = g.at(nFar, g.ts);
    const pts = [...startPts.slice(0, -1), ...route(startPts[startPts.length - 1], A, boat.lane)];
    pts.push(g.at((nFar + g.clearN) / 2, g.ts), g.at(g.clearN, g.ts), g.at(g.dockN, g.ts));
    return spline(pts);
  }

  // Vrije haven, bij voorkeur aan de kant waar de boot vandaan komt
  function chooseHarbor(from, exclude) {
    const free = model.harbors.filter((h) => !reserved.has(h.id) && h.id !== exclude);
    if (!free.length) return null;
    const a = Math.atan2(from.y, from.x);
    const weights = free.map((h) => 1.3 + Math.cos(wrap(h.angle - a)));
    let r = Math.random() * weights.reduce((x, y) => x + y, 0);
    for (let i = 0; i < free.length; i++) if ((r -= weights[i]) <= 0) return free[i];
    return free[free.length - 1];
  }

  // ---------- Boten ----------
  function pickType() {
    const ids = BoatTypes.enabled.length ? BoatTypes.enabled : BoatTypes.list.map((t) => t.id);
    // niet twee keer hetzelfde type tegelijk als het anders kan
    const fresh = ids.filter((id) => !boats.some((b) => b.type === id));
    const pool = fresh.length ? fresh : ids;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function spawn() {
    const type = BoatTypes.byId[pickType()];
    // Vanaf links of rechts, op een plek waar nog geen boot ligt (anders deze keer overslaan)
    let sideAngle, start;
    for (let tries = 0; tries < 8 && !start; tries++) {
      sideAngle = (Math.random() < 0.5 ? 0 : Math.PI) + rand(-0.45, 0.45);
      const p = offscreen(sideAngle);
      if (boats.every((b) => Math.hypot(b.x - p.x, b.y - p.y) > (b.len + type.len) / 2 + 0.8)) start = p;
    }
    if (!start) return;
    const harbor = chooseHarbor(start);
    if (!harbor) return;
    const boat = Object.assign(BoatTypes.make(type.id), {
      len: type.len,
      beam: type.beam,
      cruise: type.speed * rand(0.9, 1.1),
      lane: COAST_R + type.beam / 2 + rand(0, 0.3), // eigen vaarbaan, zodat boten niet over elkaar varen
      id: nextId++,
      x: start.x, y: start.y, px: start.x, py: start.y, ox: 0, oy: 0, speedFactor: 1,
      heading: sideAngle + Math.PI,
      visits: 0, speedNow: 0,
      wake: [], wakeTimer: 0,
      bob: rand(0, 10),
      legs: [],
    });
    sailToHarbor(boat, [start], harbor, false);
    boats.push(boat);
  }

  function sailToHarbor(boat, startPts, harbor, fromStop) {
    reserved.add(harbor.id);
    boat.harbor = harbor;
    const from = startPts[startPts.length - 1];
    // Aanleggen aan de kant waar de boot vandaan komt, dan hoeft hij niet voor de steiger langs te kruisen
    boat.side = Math.sign((from.x - harbor.x) * -harbor.ny + (from.y - harbor.y) * harbor.nx) || 1;
    boat.legs.push({ path: approachPath(boat, startPts, harbor), easeIn: fromStop, easeOut: true, speed: boat.cruise, arrive: true });
    boat.legs.push({ wait: rand(5, 10), heading: dockGeo(harbor, boat.side, boat).heading });
    boat.legs.push({ then: "depart" });
  }

  // Na het laden/lossen: achteruit vrij van de steiger, indraaien, dan naar een andere haven of de zijkant
  function depart(boat) {
    const h = boat.harbor, g = dockGeo(h, boat.side, boat);
    boat.visits++;
    const next = boat.visits < 3 && Math.random() < 0.45 ? chooseHarbor(h, h.id) : null;
    if (next) reserved.add(next.id);
    const target = next ? { x: next.x + next.nx * 1.5, y: next.y + next.ny * 1.5 }
      : offscreen((h.x >= 0 ? 0 : Math.PI) + rand(-0.4, 0.4));

    // Indraaien naar de kant van het doel: e = +1 / -1 langs de kust
    const R = 0.25 + boat.len * 0.5;
    const probe = g.at(g.clearN + R, g.ts);
    const pr = route(probe, target, boat.lane);
    const e = Math.sign((pr[1].x - probe.x) * g.T.x + (pr[1].y - probe.y) * g.T.y) || boat.side;

    // Achteruit: recht tot clearN, dan een kwartcirkel; de achtersteven zwaait naar -e, de boeg wijst daarna naar +e
    const back = [g.at(g.dockN, g.ts), g.at((g.dockN + g.clearN) / 2, g.ts), g.at(g.clearN, g.ts)];
    for (let i = 1; i <= 5; i++) {
      const th = (i / 5) * (Math.PI / 2);
      back.push(g.at(g.clearN + R * Math.sin(th), g.ts - e * R * (1 - Math.cos(th))));
    }
    boat.legs.push({ path: spline(back), reverse: true, easeIn: true, easeOut: true, speed: BACK_SPEED });
    boat.legs.push({ then: "release", id: h.id });

    const E = back[back.length - 1];
    const E2 = g.at(g.clearN + R, g.ts - e * R + e * 0.4);
    if (next) {
      sailToHarbor(boat, [E, E2], next, true);
      return;
    }
    boat.harbor = null;
    boat.legs.push({ path: spline([E, ...route(E2, target, boat.lane)]), easeIn: true, speed: boat.cruise });
    boat.legs.push({ then: "gone" });
  }

  // ---------- Botsingen vermijden ----------
  // Elke boot is een capsule: lijnstuk boeg–achtersteven met de halve breedte eromheen.
  // Elk frame voorspelt elke boot zijn positie HORIZON s vooruit. Boten met voorrang (aan het
  // aanleggen/aangemeerd/achteruit, daarna de oudste) varen door; de rest kiest de hoogste snelheid
  // zonder botsing. Lukt dat niet, dan schuift de boot met minder voorrang opzij (weg van het eiland).
  const HORIZON = 2.5, STEP = 0.25, IMMINENT = 0.75;
  const GAP = 0.05;          // minimale ruimte tussen twee rompen
  const DODGE_SPEED = 0.16;  // opzij schuiven (bordeenheden/s)
  const DODGE_MAX = 0.9;
  const SPEEDS = [1, 0.6, 0.3, 0];
  let nextId = 1;

  function segPointDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }

  function hullDist(a, b) {
    // a, b: { x, y, h, len, beam } -> vrije ruimte tussen de twee rompen (negatief = overlap)
    const ha = a.len * 0.5, hb = b.len * 0.5;
    const ca = Math.cos(a.h), sa = Math.sin(a.h), cb = Math.cos(b.h), sb = Math.sin(b.h);
    const a1x = a.x + ca * ha, a1y = a.y + sa * ha, a2x = a.x - ca * ha, a2y = a.y - sa * ha;
    const b1x = b.x + cb * hb, b1y = b.y + sb * hb, b2x = b.x - cb * hb, b2y = b.y - sb * hb;
    // Snijden de lijnstukken elkaar?
    const cross = (ox, oy, px, py, qx, qy) => (px - ox) * (qy - oy) - (py - oy) * (qx - ox);
    const d1 = cross(a1x, a1y, a2x, a2y, b1x, b1y), d2 = cross(a1x, a1y, a2x, a2y, b2x, b2y);
    const d3 = cross(b1x, b1y, b2x, b2y, a1x, a1y), d4 = cross(b1x, b1y, b2x, b2y, a2x, a2y);
    const seg = (d1 * d2 < 0 && d3 * d4 < 0) ? 0 : Math.min(
      segPointDist(a1x, a1y, b1x, b1y, b2x, b2y), segPointDist(a2x, a2y, b1x, b1y, b2x, b2y),
      segPointDist(b1x, b1y, a1x, a1y, a2x, a2y), segPointDist(b2x, b2y, a1x, a1y, a2x, a2y));
    return seg - (a.beam + b.beam) / 2;
  }

  // Afhandelen van de "then"-stappen; false = boot is weg
  function advanceLegs(boat) {
    let leg = boat.legs[0];
    while (leg && leg.then) {
      boat.legs.shift();
      if (leg.then === "gone") return false;
      if (leg.then === "release") reserved.delete(leg.id);
      if (leg.then === "depart") depart(boat);
      leg = boat.legs[0];
    }
    return Boolean(leg);
  }

  // Gewenste snelheid langs het huidige stuk (met optrekken/afremmen)
  function baseSpeed(leg) {
    if (leg.wait !== undefined) return 0;
    const s = leg.s || 0, len = leg.path.len;
    let v = leg.speed;
    if (leg.easeOut) v *= Math.max(0.1, Math.min(1, Math.sqrt((len - s) / (leg.reverse ? 0.3 : 1.1))));
    if (leg.easeIn) v *= Math.max(0.15, Math.min(1, Math.sqrt((s + 0.02) / (leg.reverse ? 0.15 : 0.6))));
    return v;
  }

  // Bezig bij een haven: die boten gaan voor (ze kunnen niet opzij)
  function maneuvering(boat) {
    const leg = boat.legs[0];
    return leg.wait !== undefined || leg.reverse || (leg.arrive && leg.path.len - (leg.s || 0) < 1.6);
  }

  // Voorspelde rompen over de horizon bij snelheid v
  function predict(boat, v) {
    const leg = boat.legs[0];
    const out = [];
    for (let t = STEP; t <= HORIZON + 1e-6; t += STEP) {
      if (leg.wait !== undefined || v === 0) {
        out.push({ x: boat.x, y: boat.y, h: boat.heading, len: boat.len, beam: boat.beam, t });
        continue;
      }
      const p = sample(leg.path, Math.min(leg.path.len, (leg.s || 0) + v * t));
      out.push({ x: p.x + boat.ox, y: p.y + boat.oy, h: p.dir, len: boat.len, beam: boat.beam, t });
    }
    return out;
  }

  const hullNow = (b) => ({ x: b.x, y: b.y, h: b.heading, len: b.len, beam: b.beam });

  // Kleinste vrije ruimte tussen een voorspelling en een andere boot (voorspeld of stilliggend)
  function clearance(traj, other, otherTraj, upTo = HORIZON) {
    let min = Infinity;
    for (let i = 0; i < traj.length && traj[i].t <= upTo + 1e-6; i++) {
      min = Math.min(min, hullDist(traj[i], otherTraj ? otherTraj[i] : hullNow(other)));
    }
    return min;
  }

  // Per frame: snelheid per boot kiezen en zo nodig opzij laten schuiven
  function avoid(dt) {
    const order = [...boats].sort((a, b) => (maneuvering(b) - maneuvering(a)) || (a.id - b.id));
    const planned = [];
    for (const b of order) b.dodgeFrom = null;

    order.forEach((b, rank) => {
      const v0 = baseSpeed(b.legs[0]);
      const lower = order.slice(rank + 1);
      let best = null;
      for (const f of v0 > 0 ? SPEEDS : [0]) {
        const traj = predict(b, v0 * f);
        let score = Infinity, blocker = null;
        // Boten met voorrang: over de hele horizon vrij blijven
        for (const o of planned) {
          const c = clearance(traj, o.boat, o.traj) - GAP;
          if (c < score) { score = c; blocker = o.boat; }
        }
        // Boten zonder voorrang: niet tegen een stilliggende boot aan varen (die schuift opzij)
        for (const o of lower) {
          const c = clearance(traj, o, null, IMMINENT) - GAP;
          if (c < score) { score = c; blocker = o; }
        }
        if (!best || score > best.score + 1e-4) best = { f, traj, score, blocker };
        if (score >= 0) { best = { f, traj, score, blocker: null }; break; }
      }
      b.speedFactor = best.f;
      planned.push({ boat: b, traj: best.traj });
      if (best.blocker) {
        // De boot met minder voorrang van het paar wijkt uit
        const yielder = order.indexOf(best.blocker) > rank ? best.blocker : b;
        const other = yielder === b ? best.blocker : b;
        if (!maneuvering(yielder)) yielder.dodgeFrom = other;
      }
    });

    for (const b of boats) {
      if (b.dodgeFrom) {
        // Opzij: weg van de andere boot, nooit richting het eiland
        const r = Math.hypot(b.x, b.y) || 1;
        const rx = b.x / r, ry = b.y / r;
        let ax = b.x - b.dodgeFrom.x, ay = b.y - b.dodgeFrom.y;
        const al = Math.hypot(ax, ay) || 1;
        ax = ax / al + rx * 0.6;
        ay = ay / al + ry * 0.6;
        if (ax * rx + ay * ry < 0.2) { ax = rx; ay = ry; }
        const l = Math.hypot(ax, ay);
        b.ox += (ax / l) * DODGE_SPEED * dt;
        b.oy += (ay / l) * DODGE_SPEED * dt;
        const m = Math.hypot(b.ox, b.oy);
        if (m > DODGE_MAX) { b.ox *= DODGE_MAX / m; b.oy *= DODGE_MAX / m; }
      } else if (b.ox || b.oy) {
        // Rustig terug naar de eigen route, maar alleen als daar ruimte is
        const m = Math.hypot(b.ox, b.oy);
        const leg = b.legs[0];
        const fast = leg.arrive || leg.wait !== undefined || leg.reverse; // bij de steiger moet hij precies liggen
        const k = Math.max(0, m - (fast ? 0.3 : 0.09) * dt) / m;
        const nx = b.x - b.ox * (1 - k), ny = b.y - b.oy * (1 - k);
        const room = fast || boats.every((o) => o === b ||
          hullDist({ x: nx, y: ny, h: b.heading, len: b.len, beam: b.beam }, hullNow(o)) > GAP * 2);
        if (room) { b.ox *= k; b.oy *= k; if (m < 1e-3) b.ox = b.oy = 0; }
      }
    }
  }

  function update(boat, dt) {
    const leg = boat.legs[0];
    let v = 0, furl = 0;
    if (leg.wait !== undefined) {
      // Aangemeerd: eerst lossen, dan laden
      leg.t = (leg.t || 0) + dt;
      const slots = BoatTypes.byId[boat.type].cargo;
      if (slots) {
        const half = leg.wait / 2;
        leg.start ??= boat.cargo;
        if (leg.t < half) boat.cargo = Math.min(leg.start, Math.floor((1 - leg.t / half) * (leg.start + 1)));
        else {
          leg.load ??= Math.floor(rand(Math.ceil(slots / 2), slots + 1));
          boat.cargo = Math.min(leg.load, Math.floor(((leg.t - half) / half) * (leg.load + 1)));
        }
      }
      boat.heading += wrap(leg.heading - boat.heading) * Math.min(1, dt * 2);
      furl = 1;
      boat.x = boat.px + boat.ox;
      boat.y = boat.py + boat.oy;
      if (leg.t >= leg.wait) boat.legs.shift();
    } else {
      const { path } = leg;
      leg.s = leg.s || 0;
      v = baseSpeed(leg) * (boat.speedFactor ?? 1);
      leg.s = Math.min(path.len, leg.s + v * dt);
      const p = sample(path, leg.s);
      boat.px = p.x;
      boat.py = p.y;
      boat.x = p.x + boat.ox;
      boat.y = p.y + boat.oy;
      const target = leg.reverse ? p.dir + Math.PI : p.dir;
      const turn = wrap(target - boat.heading);
      const maxTurn = 1.6 * dt;
      boat.heading += Math.max(-maxTurn, Math.min(maxTurn, turn * Math.min(1, dt * 6)));
      // Zeil strijken op het laatste stuk naar de steiger en tijdens het achteruitvaren
      furl = leg.reverse || (leg.arrive && path.len - leg.s < 1.0) ? 1 : 0;
      if (leg.reverse) v = -v;
      if (leg.s >= path.len) boat.legs.shift();
      if (Math.abs(v) < 1e-4) v = 0; // wachten voor een andere boot: geen kielzog
    }
    boat.speedNow = v;
    boat.furl += (furl - boat.furl) * Math.min(1, dt * 1.2);
    boat.oarRest += ((leg.wait !== undefined ? 1 : 0) - boat.oarRest) * Math.min(1, dt * 2);
    boat.row += dt * Math.min(4, Math.abs(v) * 12 + (Math.abs(v) > 0.01 ? 1.5 : 0));

    // Kielzog: punten achter de boot die uitwaaieren en vervagen
    boat.wake.forEach((w) => (w.age += dt));
    while (boat.wake.length && boat.wake[0].age > WAKE_LIFE) boat.wake.shift();
    boat.wakeTimer -= dt;
    if (v > 0.03 && boat.wakeTimer <= 0) {
      boat.wakeTimer = 0.12;
      const back = boat.len * 0.48;
      boat.wake.push({
        x: boat.x - Math.cos(boat.heading) * back,
        y: boat.y - Math.sin(boat.heading) * back,
        h: boat.heading, age: 0, strength: Math.min(1, v / 0.3), w: boat.beam,
      });
    }
    return true;
  }

  // ---------- Tekenen ----------
  function drawWake(boat) {
    const pts = boat.wake;
    if (pts.length < 2) return;
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const spread = (w) => w.w * 0.35 + w.age * 0.07;
        const pa = { x: a.x - Math.sin(a.h) * spread(a) * side, y: a.y + Math.cos(a.h) * spread(a) * side };
        const pb = { x: b.x - Math.sin(b.h) * spread(b) * side, y: b.y + Math.cos(b.h) * spread(b) * side };
        const alpha = (1 - b.age / WAKE_LIFE) * 0.42 * b.strength;
        ctx.strokeStyle = `rgba(235,248,255,${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.024 + b.age * 0.008;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
    }
    // Schuimspoor recht achter de boot
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const alpha = Math.max(0, 1 - b.age / (WAKE_LIFE * 0.45)) * 0.35 * b.strength;
      if (alpha <= 0) continue;
      ctx.strokeStyle = `rgba(220,240,250,${alpha.toFixed(3)})`;
      ctx.lineWidth = b.w * 0.5 + b.age * 0.025;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function drawBoat(boat) {
    boat.sway = Math.sin(clock * 1.3 + boat.bob) * Math.min(0.05, 0.008 / boat.len);
    boat.t = clock;
    ctx.save();
    ctx.translate(boat.x, boat.y);
    ctx.rotate(boat.heading + boat.sway);
    BoatTypes.draw(ctx, boat);
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += dt;

    if (clock >= nextSpawn) {
      if (boats.length < MAX_BOATS) spawn();
      nextSpawn = clock + rand(4, 12);
    }
    boats = boats.filter(advanceLegs);
    avoid(dt);
    boats.forEach((b) => update(b, dt));

    const dpr = canvas.width / Math.max(1, innerWidth);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const m = svg.getScreenCTM();
    if (m) {
      ctx.setTransform(m.a * dpr, 0, 0, m.d * dpr, m.e * dpr, m.f * dpr);
      for (const b of boats) drawWake(b); // lijndiktes in bordeenheden
      for (const b of boats) drawBoat(b);
    }
    raf = requestAnimationFrame(frame);
  }

  // debug: in de console bijv. Boats.debug.spawn() of Boats.debug.boats()
  return { init, start, stop, debug: { boats: () => boats, spawn, hullDist } };
})();
