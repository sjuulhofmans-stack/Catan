// De zeerover (uitbreiding Burchten en Barbaren): een zwart kaperschip op een zeevak.
// Ontwerp gekozen in het plan-artifact: schip A "Kaperschip", rand R2 "Ketting", verzetten K3 "Diepe trechter".
// Eigen SVG-laag (#pirate) boven de fiches en onder de rover en de stukken, met dezelfde viewBox als het bord.
// - Begin van het spel: nog niet op het bord. De eerste keer vaart hij van buiten aan.
// - Na een 7: kiesmodus samen met de struikrover (main.js moveRover); zeevakken lichten op, de host kiest
//   en bevestigt (place), of klik op het bord. Verzetten: het schip tolt en zakt weg in een donkere trechter,
//   op het nieuwe vak borrelen belletjes op en komt het er weer uit; daarna trekken de trechters weg.
// - Blokkade: op de zes randen van zijn vak geen boot bouwen of verzetten (main.js, via vertexIds()).
// Stelen doen de spelers zelf; de host laat zien wie er aan zijn vak woont.
const Pirate = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const SAIL_MS = 2600; // eerste keer: aanvaren van buiten het bord
  // Verzetten (ms): trechter bij het oude vak open/dicht, schip zinkt; trechter bij het nieuwe vak, schip komt op
  const T = { srcOpen: [0, 700], sink: [400, 2100], srcBub: [1500, 2900], srcClose: [2200, 2900],
    dstOpen: [2700, 3400], dstBub: [2700, 4100], rise: [3200, 4900], dstClose: [4900, 5600], end: 5600 };

  let svg, boardSvg, model;
  let layerHits, chain, layerKolk, shipPos, shipPose, layerFx;
  let hex = null;          // "q,r" van het zeevak waar hij ligt (null = nog niet op het bord)
  let choosing = false, onPlaced = null, onCancel = null, onPicked = null;
  let anim = 0, moving = false, heading = 0;
  let lane = null;         // [van, naar] terwijl hij de eerste keer aanvaart: bootjes maken plaats (js/boats.js)

  const f3 = (n) => +n.toFixed(3);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const seg = (t, [a, b]) => clamp01((t - a) / (b - a));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const keyOf = (h) => `${h.q},${h.r}`;
  const hexOf = (key) => model?.seaHexes?.find((h) => keyOf(h) === key) ?? null;

  function el(name, attrs = {}) {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  // ---------- Tekening (bordeenheden: tegelstraal 1) ----------
  const hull = (L, W) => {
    const a = f3(L / 2), b = f3(L * 0.3), c = f3(-L * 0.32), d = f3(-L / 2), w = f3(W), w2 = f3(W * 0.72);
    return `M${a} 0C${b} ${-w} ${c} ${-w} ${d} ${-w2}L${d} ${w2}C${c} ${w} ${b} ${w} ${a} 0Z`;
  };
  const band = (x, h, t, fill) => `<path d="M${f3(x)} ${f3(-h)}Q${f3(x + 0.1)} 0 ${f3(x)} ${f3(h)}L${f3(x - t)} ${f3(h)}Q${f3(x + 0.1 - t)} 0 ${f3(x - t)} ${f3(-h)}Z" fill="${fill}" stroke="#000" stroke-opacity=".6" stroke-width=".01"/>`;
  const skull = (x, y, r) => `<circle cx="${f3(x)}" cy="${f3(y)}" r="${f3(r)}" fill="#f1ece0" stroke="#111" stroke-width="${f3(r * 0.12)}"/><circle cx="${f3(x - r * 0.36)}" cy="${f3(y - r * 0.12)}" r="${f3(r * 0.24)}" fill="#111"/><circle cx="${f3(x + r * 0.36)}" cy="${f3(y - r * 0.12)}" r="${f3(r * 0.24)}" fill="#111"/><path d="M${f3(x - r * 0.32)} ${f3(y + r * 0.5)}H${f3(x + r * 0.32)}" stroke="#111" stroke-width="${f3(r * 0.16)}"/>`;
  const hexD = (R) => "M" + [0, 1, 2, 3, 4, 5].map((i) => `${f3(R * Math.cos(i * Math.PI / 3))} ${f3(R * Math.sin(i * Math.PI / 3))}`).join("L") + "Z";

  // Kaperschip: zwarte romp met rode streep, twee zwarte zeilen, wapperende vlag met doodshoofd, kielzog
  const SHIP = `<path d="M-.5 -.07Q-.75 -.13 -1.05 -.28M-.5 .07Q-.75 .13 -1.05 .28" fill="none" stroke="#e8f6ff" stroke-width=".03" stroke-linecap="round" class="pr-wake"/>
    <g class="pr-bob"><path d="${hull(1, 0.2)}" transform="translate(.04 .06)" fill="#000" opacity=".45" filter="url(#pr-sh)"/>
    <path d="${hull(1, 0.2)}" fill="#2a1d16" stroke="#0b0705" stroke-width=".02"/><path d="${hull(0.84, 0.15)}" fill="#5a3a22"/>
    <path d="${hull(0.92, 0.17)}" fill="none" stroke="#a8241c" stroke-width=".018"/><path d="M-.34 -.04H.3M-.34 .04H.32" stroke="#3a2414" stroke-width=".008"/>
    ${band(0.24, 0.3, 0.07, "#181818")}${band(-0.08, 0.35, 0.08, "#181818")}<path d="M.5 0H.66" stroke="#3a2414" stroke-width=".02" stroke-linecap="round"/>
    <g transform="translate(-.44 0)"><g class="pr-flag"><rect x="-.3" y="-.09" width=".3" height=".18" fill="#141414" stroke="#000" stroke-width=".01"/>${skull(-0.15, -0.005, 0.055)}</g><circle r=".025" fill="#6b4a2b"/></g></g>`;

  // Ketting om het vak: zware ijzeren schakels, met een ring op elke hoek
  const CHAIN = `<path d="${hexD(0.97)}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width=".07" transform="translate(.02 .03)" filter="url(#pr-sh)"/>
    <path d="${hexD(0.97)}" fill="none" stroke="#2e3338" stroke-width=".055" stroke-dasharray=".07 .03" stroke-linecap="round"/>
    <path d="${hexD(0.97)}" fill="none" stroke="#a7b0b9" stroke-width=".016" stroke-dasharray=".05 .05" stroke-dashoffset=".01" stroke-linecap="round"/>` +
    [0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${f3(0.97 * Math.cos(i * Math.PI / 3))}" cy="${f3(0.97 * Math.sin(i * Math.PI / 3))}" r=".05" fill="#2e3338" stroke="#a7b0b9" stroke-width=".012"/>`).join("");

  // Diepe trechter: donkere kuil met twee ringen en vier draaiende armen
  const ARMS = (rot) => `<g transform="rotate(${f3(rot)})">` + [0, 90, 180, 270].map((r) => `<path d="M.1 0Q.36 -.04 .46 -.28Q.52 -.56 .28 -.78" transform="rotate(${r})" fill="none" stroke="#9fd0ee" stroke-width=".035" stroke-linecap="round" opacity=".55"/>`).join("") + "</g>";
  function funnel(c, open, rot) {
    if (!c || open <= 0.001) return "";
    const s = model.size;
    return `<g transform="translate(${f3(c.x)} ${f3(c.y)}) scale(${f3(s * (0.25 + 0.75 * open))})" opacity="${f3(Math.min(1, open * 1.3))}">` +
      `<circle r=".85" fill="url(#pr-funnel)"/><circle r=".62" fill="none" stroke="#bfe6ff" stroke-opacity=".35" stroke-width=".03"/>` +
      `<circle r=".36" fill="none" stroke="#bfe6ff" stroke-opacity=".25" stroke-width=".025"/>${ARMS(rot)}</g>`;
  }
  function bubbles(c, p) {
    if (!c || p <= 0 || p >= 1) return "";
    const s = model.size;
    let o = "";
    for (let i = 0; i < 9; i++) {
      const q = clamp01(p * 1.5 - i * 0.06);
      if (q <= 0 || q >= 1) continue;
      const a = i * 2.4, d = (0.08 + 0.4 * q) * s;
      o += `<circle cx="${f3(c.x + d * Math.cos(a))}" cy="${f3(c.y + d * Math.sin(a))}" r="${f3((0.02 + 0.05 * q) * s)}" fill="none" stroke="#e8f6ff" stroke-width="${f3(0.014 * s)}" opacity="${f3(1 - q)}"/>`;
    }
    return o;
  }
  // Stand van het schip tijdens het wegzinken (u 0 -> 1): tolt om zijn as, krimpt en vervaagt
  function pose(u) {
    const a = u * Math.PI * 5, r = 0.06 * Math.sin(Math.PI * Math.min(1, u * 1.1));
    return { dx: r * Math.cos(a), dy: r * Math.sin(a), rot: (a * 180 / Math.PI + 90) * clamp01(u * 5), sc: 1 - 0.82 * Math.pow(u, 1.3), op: 1 - clamp01((u - 0.72) / 0.28) };
  }

  // ---------- Opbouw ----------
  function init(pirateSvg, board, boardModel) {
    svg = pirateSvg;
    boardSvg = board;
    model = boardModel;
    svg.innerHTML = `<defs>
      <filter id="pr-sh" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.02"/></filter>
      <radialGradient id="pr-funnel"><stop offset="0" stop-color="#000" stop-opacity="1"/><stop offset=".35" stop-color="#031420" stop-opacity=".85"/><stop offset=".7" stop-color="#0a2b40" stop-opacity=".4"/><stop offset="1" stop-color="#0a2b40" stop-opacity="0"/></radialGradient>
    </defs>`;
    layerHits = el("g", { class: "pirate-hits" });
    chain = el("g", { class: "pirate-chain" });
    chain.innerHTML = `<g class="pirate-chain-in">${CHAIN}</g>`;
    layerKolk = el("g", { class: "pirate-kolk" });
    shipPos = el("g", { class: "pirate-ship" });
    shipPose = el("g");
    shipPose.innerHTML = SHIP;
    shipPos.append(shipPose);
    layerFx = el("g", { class: "pirate-fx" });
    svg.append(layerHits, chain, layerKolk, shipPos, layerFx);
    hideAll();
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && choosing) cancel(); });
  }

  function syncViewBox() {
    const vb = boardSvg.getAttribute("viewBox");
    if (vb) svg.setAttribute("viewBox", vb);
  }

  function hideAll() {
    shipPos.style.display = "none";
    chain.classList.remove("on");
    layerKolk.replaceChildren();
    layerFx.replaceChildren();
  }

  function setShip(c, { dx = 0, dy = 0, rot = 0, sc = 1, op = 1 } = {}) {
    const s = model.size;
    shipPos.style.display = "";
    shipPos.setAttribute("transform", `translate(${f3(c.x + dx * s)} ${f3(c.y + dy * s)}) rotate(${f3(heading + rot)}) scale(${f3(s * sc)})`);
    shipPos.setAttribute("opacity", f3(op));
  }

  function setChain(c, on) {
    if (c) chain.setAttribute("transform", `translate(${f3(c.x)} ${f3(c.y)}) scale(${model.size})`);
    chain.classList.toggle("on", on);
  }

  // ---------- Openbaar ----------
  // Begin van een spel: nog niet op het bord (vaart bij de eerste keer verzetten aan)
  // savedHex: bewaard potje, dan ligt hij meteen weer op zijn zeevak
  function reset(savedHex = null) {
    cancel(true);
    cancelAnimationFrame(anim);
    moving = false;
    syncViewBox();
    hex = null;
    heading = 0;
    hideAll();
    const h = hexOf(savedHex);
    if (h) { hex = savedHex; setShip(h.center); setChain(h.center, true); }
  }

  function hide() { reset(); }

  // Kiesmodus: zeevakken (behalve zijn eigen) pulseren in de kleur van de speler.
  // picked() meteen bij de keuze (de struikrover hoeft dan niet meer), done() als het schip er ligt.
  function choose({ color = "#ff5a5a", picked, done, cancelled } = {}) {
    if (!model?.seaHexes?.length) return false;
    cancel(true);
    syncViewBox();
    choosing = true;
    onPicked = picked || null;
    onPlaced = done || null;
    onCancel = cancelled || null;
    svg.style.setProperty("--c", color);
    const s = model.size;
    for (const h of model.seaHexes) {
      const k = keyOf(h);
      if (k === hex || k === Kraken.hex) continue;
      const pts = [0, 1, 2, 3, 4, 5].map((i) => `${f3(h.center.x + 0.94 * s * Math.cos(i * Math.PI / 3))},${f3(h.center.y + 0.94 * s * Math.sin(i * Math.PI / 3))}`).join(" ");
      const hit = el("polygon", { class: "pirate-hit", points: pts });
      hit.style.setProperty("--d", `${Math.random() * 600}ms`);
      hit.addEventListener("click", () => moveTo(k));
      layerHits.append(hit);
    }
    return true;
  }

  // silent: geen cancelled()-melding (bij verzetten zelf, of als de struikrover gekozen is)
  function cancel(silent = false) {
    if (!choosing) return;
    const cb = onCancel;
    choosing = false;
    onPlaced = null;
    onCancel = null;
    onPicked = null;
    layerHits.replaceChildren();
    if (!silent) cb?.();
  }

  // Van buitenaf (hosttelefoon): alleen in kiesmodus, op een ander zeevak
  function place(key) {
    if (!choosing || moving || key === hex || key === Kraken.hex || !hexOf(key)) return false;
    moveTo(key);
    return true;
  }

  function moveTo(key) {
    const to = hexOf(key);
    if (!to || moving || key === hex) return;
    const done = onPlaced, picked = onPicked;
    cancel(true);
    const from = hexOf(hex);
    hex = key;
    picked?.(to);
    syncViewBox();
    cancelAnimationFrame(anim);
    moving = true;
    const t0 = performance.now();
    if (!from) {
      // Eerste keer: van buiten het bord aanvaren, recht op het vak af
      const b = model.bounds;
      const mx = b ? (b.minX + b.maxX) / 2 : 0, my = b ? (b.minY + b.maxY) / 2 : 0;
      let ux = to.center.x - mx, uy = to.center.y - my;
      const len = Math.hypot(ux, uy) || 1;
      ux /= len; uy /= len;
      const start = { x: to.center.x + ux * 5 * model.size, y: to.center.y + uy * 5 * model.size };
      heading = Math.atan2(-uy, -ux) * 180 / Math.PI;
      setChain(to.center, false);
      lane = [start, to.center];
      const step = (now) => {
        const k = Math.min(1, (now - t0) / SAIL_MS);
        const e = 1 - Math.pow(1 - k, 3);
        setShip({ x: start.x + (to.center.x - start.x) * e, y: start.y + (to.center.y - start.y) * e }, { op: Math.min(1, k * 4) });
        if (k < 1) { anim = requestAnimationFrame(step); return; }
        moving = false;
        lane = null;
        setChain(to.center, true);
        done?.(to);
      };
      anim = requestAnimationFrame(step);
      return;
    }
    // Verzetten: weg in een trechter, terug uit een trechter
    setChain(null, false); // ketting vervaagt met het schip
    let landed = false;
    const step = (now) => {
      const t = now - t0;
      const rot = -(t / 1000) * 140;
      const openF = Math.min(ease(seg(t, T.srcOpen)), 1 - ease(seg(t, T.srcClose)));
      const openT = Math.min(ease(seg(t, T.dstOpen)), 1 - ease(seg(t, T.dstClose)));
      layerKolk.innerHTML = funnel(from.center, openF, rot) + funnel(to.center, openT, rot);
      layerFx.innerHTML = bubbles(from.center, seg(t, T.srcBub)) + bubbles(to.center, seg(t, T.dstBub));
      if (t < T.sink[1]) setShip(from.center, pose(ease(seg(t, T.sink))));
      else if (t < T.rise[0]) shipPos.style.display = "none";
      else setShip(to.center, pose(1 - ease(seg(t, T.rise))));
      if (!landed && t >= T.rise[1] - 200) {
        landed = true;
        setChain(to.center, true);
      }
      if (t >= T.rise[1] && moving) {
        moving = false;
        done?.(to);
      }
      if (t < T.end) { anim = requestAnimationFrame(step); return; }
      layerKolk.replaceChildren();
      layerFx.replaceChildren();
      setShip(to.center);
    };
    anim = requestAnimationFrame(step);
  }

  // Hoekpunt-ids (land en zee) op de zes hoeken van zijn vak: blokkade en wie er bestolen kan worden
  function vertexIds() {
    const h = hexOf(hex);
    if (!h) return [];
    const s = model.size, eps = 0.02 * s;
    const corners = [0, 1, 2, 3, 4, 5].map((i) => ({ x: h.center.x + s * Math.cos(i * Math.PI / 3), y: h.center.y + s * Math.sin(i * Math.PI / 3) }));
    return [...model.vertices, ...(model.seaVertices ?? [])]
      .filter((v) => corners.some((c) => Math.abs(c.x - v.x) < eps && Math.abs(c.y - v.y) < eps))
      .map((v) => v.id);
  }

  return {
    init, reset, hide, choose, cancel, place, vertexIds,
    art: SHIP, // ook achter het menu (js/menu-sea.js)
    get choosing() { return choosing; },
    get hex() { return hex; },
    get lane() { return moving ? lane : null; },
    get moving() { return moving; },
  };
})();
