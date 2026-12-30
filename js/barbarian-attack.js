// Aanval van de Noormannen (Burchten en Barbaren, stap 8): variant A "Krachtmeting" uit het plan-artifact.
// Het bord wordt donker (#bba-dark, onder de stukken), dan vliegt uit elke stad een rood Noormannenpenninkje
// en uit elke actieve ridder een goud penninkje per niveau naar twee rijen in een paneel midden op het bord
// ("Noormannen" en "Ridders" ervoor). De langste rij gloeit op, de andere dooft; zegel of gebroken schild +
// twee linten (onder gewoon, boven op z'n kop). Daarna de gevolgen (main.js barbarianAttack bepaalt ze):
// kaart(en) naar de beschermer(s), of het bord wordt weer licht en dan brandt de geplunderde stad (rode ringen om de
// steden als er gekozen wordt).
// Alles in #bba (SVG in schermpixels, boven de spelershoeken). Posities komen als clientX/Y binnen.
const BarbarianAttack = (() => {
  const SH_D = "M7 2H21V12C21 17 17.5 20.5 14 22.5C10.5 20.5 7 17 7 12Z";
  const STAR_D = "M0-7 2-2 7-2 3 1 5 7 0 3-5 7-3 1-7-2-2-2Z";
  const HELM = `<path d="M-11 4C-11 -9 11 -9 11 4Z" fill="#4a423c" stroke="#111" stroke-width="1.5"/><path d="M-9 -1C-15 -4 -16 -11 -14 -15C-12 -9 -9 -6 -6 -5ZM9 -1C15 -4 16 -11 14 -15C12 -9 9 -6 6 -5Z" fill="#efe2c4" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/><path d="M-1.5 4V-7h3V4Z" fill="#111"/><path d="M-12 3H12V8H-12Z" fill="#7a6650" stroke="#111" stroke-width="1.3"/>`;
  const SHIELD_I = `<path transform="translate(-14 -12)" d="${SH_D}" fill="#e8b84a" stroke="#5a3a10" stroke-width="1.6"/><path transform="translate(0 -1) scale(.5)" d="${STAR_D}" fill="#fff3c4" stroke="#5a3a10" stroke-width="1.5"/>`;
  const MK_RED = `<circle r="17" fill="#c8372d" stroke="#2a0a06" stroke-width="2.5"/><g transform="translate(0 3) scale(.95)">${HELM}</g>`;
  const MK_GOLD = `<circle r="17" fill="#e8b84a" stroke="#5a3a10" stroke-width="2.5"/><path transform="scale(.95) translate(-14 -12)" d="${SH_D}" fill="#8a5a1c" stroke="#3a2208" stroke-width="1.4"/><path transform="translate(0 -1) scale(.5)" d="${STAR_D}" fill="#fff3c4"/>`;
  const SEAL = `<circle r="46" fill="url(#bba-sealg)" stroke="#6b4512" stroke-width="3"/><circle r="37" fill="none" stroke="#8a6224" stroke-width="1.5"/><path d="M-20 0l13 13 28-29" fill="none" stroke="#2f6a22" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
  const BROKEN = `<g transform="scale(1.4)"><path class="bba-hl" d="M-30 -34H2L-6 -12L4 6L-4 24L0 40C-18 30 -30 14 -30 0Z" fill="#c8372d" stroke="#2a0a06" stroke-width="3" stroke-linejoin="round"/><path class="bba-hr" d="M2 -34H30V0C30 14 18 30 0 40L-4 24L4 6L-6 -12Z" fill="#a8221b" stroke="#2a0a06" stroke-width="3" stroke-linejoin="round"/></g>`;
  // Brand: ook op een licht bord te zien, dus met roet eronder, een donkere rand om de vlammen en rook die wegdrijft
  const flame = (x, y, d, fill, delay, edge = true) => `<g transform="translate(${x} ${y})"><path class="bba-flame" style="animation-delay:${delay}s" d="${d}" fill="${fill}"${edge ? ' stroke="#5a1206" stroke-width="2.5" stroke-linejoin="round"' : ""}/></g>`;
  const FLAMES = `<circle r="62" fill="url(#bba-sootg)"/>${[[-14, 30, 0], [10, 44, 0.4], [-4, 20, 0.8], [16, 36, 1.2]].map(([x, dx, d]) => `<circle class="bba-smoke" cx="${x}" cy="-14" r="13" style="--dx:${dx}px;--d:${d}s" fill="#2a2220"/>`).join("")}<circle r="46" fill="url(#bba-fireg)"/>`
    + flame(-13, 0, "M0 8C-15 4-14-15 0-36C14-15 15 4 0 8Z", "#ff7a1e", 0) + flame(13, -3, "M0 7C-12 4-12-12 0-29C12-12 12 4 0 7Z", "#ffb02e", 0.2) + flame(0, 9, "M0 5C-9 3-9-9 0-23C9-9 9 3 0 5Z", "#ffe07a", 0.35, false);
  const hexPts = (x, y, r) => [0, 1, 2, 3, 4, 5].map((k) => `${(x + r * Math.cos(k * Math.PI / 3)).toFixed(1)},${(y + r * Math.sin(k * Math.PI / 3)).toFixed(1)}`).join(" ");
  const CTXT = (y, s, t, c = "#f6d77e") => `<text x="62" y="${y}" text-anchor="middle" font-weight="800" font-size="${s}" fill="${c}">${t}</text>`;
  const CARD = (inner) => `<g transform="translate(-62 -86)"><rect width="124" height="172" rx="12" fill="#5a2a15" stroke="#1f0c05" stroke-width="3"/><rect x="6" y="6" width="112" height="160" rx="8" fill="none" stroke="#d9a93f" stroke-width="2.5"/>${inner}</g>`;
  // Beschermer van Gennep (1 punt) en, bij gelijkspel, een voortgangskaart naar keuze
  const PROT = CARD(`<circle cx="62" cy="68" r="40" fill="url(#bba-sealg)" stroke="#6b4512" stroke-width="2"/><path transform="translate(62 68) scale(2.2) translate(-14 -12)" d="${SH_D}" fill="#c8372d" stroke="#2a1208" stroke-width="1.2"/><path transform="translate(62 64) scale(1.1)" d="${STAR_D}" fill="#f6d77e" stroke="#111" stroke-width="1"/>${CTXT(132, 13, "BESCHERMER")}${CTXT(148, 10, "VAN GENNEP", "#e0c27a")}<polygon points="${hexPts(22, 24, 13)}" fill="#f6d77e" stroke="#6b4512" stroke-width="1.5"/><text x="22" y="29" text-anchor="middle" font-weight="800" font-size="14" fill="#2a1208">1</text>`);
  const PROG = CARD(`${[["#2d63c8", 34], ["#2f8f46", 62], ["#e0a91b", 90]].map(([c, x]) => `<circle cx="${x}" cy="70" r="15" fill="${c}" stroke="#2a1208" stroke-width="2"/>`).join("")}<path d="M30 104H94" stroke="#d9a93f" stroke-width="1.5"/>${CTXT(132, 12, "VOORTGANG")}${CTXT(148, 10, "NAAR KEUZE", "#e0c27a")}`);
  const DEFS = `<defs><radialGradient id="bba-sealg" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fbeaa8"/><stop offset="1" stop-color="#c9962f"/></radialGradient><radialGradient id="bba-sootg"><stop offset="0" stop-color="#140a06" stop-opacity=".8"/><stop offset=".6" stop-color="#140a06" stop-opacity=".55"/><stop offset="1" stop-color="#140a06" stop-opacity="0"/></radialGradient><radialGradient id="bba-fireg"><stop offset="0" stop-color="#ffb02e" stop-opacity=".9"/><stop offset="1" stop-color="#ff3a1e" stop-opacity="0"/></radialGradient></defs>`;

  // Tijdlijn (ms na start): donker, penningen vliegen, oordeel, gevolgen
  const T_FLY = 1200, T_VERDICT = 4500, T_DONE = 6300;
  const LIGHT_MS = 1300; // dan is het bord weer zo goed als licht (#bba-dark.off) en het paneel weg

  let svg = null, dark = null, geo = null, timers = [];
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const wait = (ms) => new Promise((res) => later(res, ms));
  const f = (n) => Math.round(n * 10) / 10;
  const local = (p) => ({ x: p.x - geo.ox, y: p.y - geo.oy });
  function add(markup) { svg.insertAdjacentHTML("beforeend", markup); return svg.lastElementChild; }

  function stop() {
    timers.forEach(clearTimeout); timers = [];
    svg = svg || document.getElementById("bba");
    dark = dark || document.getElementById("bba-dark");
    svg?.replaceChildren(); svg?.setAttribute("class", "");
    dark?.classList.remove("on", "off");
  }

  // Penning die van een stuk (p) naar zijn plek in de rij (tx, ty) vliegt
  function fly(p, tx, ty, delay, inner) {
    const s = local(p);
    return `<g transform="translate(${f(tx)} ${f(ty)})"><g class="bba-fly" style="--dx:${f(s.x - tx)}px;--dy:${f(s.y - ty)}px;--d:${delay}s"><g transform="scale(${f(geo.k)})">${inner}</g></g></g>`;
  }

  function panel(reds, golds, safe) {
    const { k, W } = geo, cx = geo.W / 2, cy = geo.H / 2;
    const n = Math.max(reds.length, golds.length, 1), mr = 17 * k, pad = 26 * k, labelW = 180 * k, iconW = 46 * k;
    const fixed = pad + labelW + 16 * k + iconW + 12 * k + 2 * mr + pad;
    const gap = n > 1 ? Math.min(46 * k, (W * 0.72 - fixed) / (n - 1)) : 0; // veel steden: dichter op elkaar
    const total = fixed + (n - 1) * gap;
    const left = cx - total / 2, xLab = left + pad + labelW, xIcon = xLab + 16 * k + iconW / 2, x0 = xIcon + iconW / 2 + 12 * k + mr;
    const yr = cy - 32 * k, yg = cy + 32 * k;
    const lab = (y, t) => `<text x="${f(xLab)}" y="${f(y + 7 * k)}" text-anchor="end" font-size="${f(21 * k)}" font-weight="800" letter-spacing="${f(0.5 * k)}" fill="#f6d77e">${t}</text>`;
    const icon = (y, m) => `<g transform="translate(${f(xIcon)} ${f(y)}) scale(${f(1.5 * k)})">${m}</g>`;
    const glowY = (safe ? yg : yr) - 25 * k, glowC = safe ? "#f6d77e" : "#ff4a3d";
    let o = `<g class="bba-out o4"><g class="bba-in i2">` +
      `<rect x="${f(left)}" y="${f(cy - 78 * k)}" width="${f(total)}" height="${f(156 * k)}" rx="${f(20 * k)}" fill="#1f0c05" fill-opacity=".88" stroke="#d9a93f" stroke-width="${f(3 * k)}"/>` +
      `<rect class="bba-in i3" style="--d:.3s" x="${f(x0 - 26 * k)}" y="${f(glowY)}" width="${f((n - 1) * gap + 52 * k)}" height="${f(50 * k)}" rx="${f(25 * k)}" fill="${glowC}" fill-opacity=".28" stroke="${glowC}" stroke-width="${f(2 * k)}"/>` +
      lab(yr, "Noormannen") + lab(yg, "Ridders") + icon(yr, HELM) + icon(yg, SHIELD_I);
    reds.forEach((p, i) => { o += fly(p, x0 + i * gap, yr, (0.1 + i * 0.16).toFixed(2), `<g class="${safe ? "bba-out o3" : ""}">${MK_RED}</g>`); });
    golds.forEach((p, j) => { o += fly(p, x0 + j * gap, yg, (0.5 + j * 0.16).toFixed(2), `<g class="${safe ? "" : "bba-out o3"}">${MK_GOLD}</g>`); });
    o += `</g></g>`;
    // Oordeel: gouden zegel of gebroken schild rechts van het paneel
    o += `<g transform="translate(${f(left + total + 56 * k)} ${f(cy)})"><g class="bba-out o4"><g class="bba-pop" style="--d:.25s"><g transform="scale(${f(k)})">${safe ? SEAL : BROKEN}</g></g></g></g>`;
    // Twee linten: onder voor de spelers onderaan, boven op z'n kop
    const txt = safe ? "Verdedigd!" : "Geplunderd!";
    const rib = (y, rot) => `<g transform="translate(${f(cx)} ${f(y)})${rot ? " rotate(180)" : ""}"><g class="bba-pop" style="--d:.5s"><g transform="scale(${f(k)})"><path d="M-210 -32H210L190 0L210 32H-210L-190 0Z" fill="${safe ? "#b8261e" : "#2a1208"}" stroke="${safe ? "#5a0d08" : "#c8372d"}" stroke-width="3"/><text y="12" text-anchor="middle" font-weight="800" font-size="34" fill="#f6d77e">${txt}</text></g></g></g>`;
    o += `<g class="bba-out o4">${rib(cy + 190 * k, false)}${rib(cy - 190 * k, true)}</g>`;
    return o;
  }

  // reds: een positie per stad, golds: een positie per niveau van elke actieve ridder (clientX/Y).
  // Klaar (Promise) als het oordeel er even gestaan heeft: dan volgen de gevolgen.
  async function start({ reds, golds, safe }) {
    stop();
    const r = document.getElementById("table").getBoundingClientRect();
    geo = { W: r.width, H: r.height, ox: r.left, oy: r.top, k: Math.min(r.width, r.height) / 900 };
    svg.setAttribute("viewBox", `0 0 ${f(geo.W)} ${f(geo.H)}`);
    svg.innerHTML = DEFS + panel(reds, golds, safe);
    later(() => dark.classList.add("on"), 30);
    later(() => svg.classList.add("p2"), T_FLY);
    later(() => svg.classList.add("p3"), T_VERDICT);
    await wait(T_DONE);
    svg.classList.add("p4"); // paneel, zegel en linten vervagen
  }

  // Kaarten verschijnen in het midden en vliegen naar de spelers: [{ kind: "beschermer"|"voortgang", target: {x,y}, rot }]
  async function cards(list) {
    const { k } = geo, cx = geo.W / 2, cy = geo.H / 2, n = list.length;
    const els = list.map((c, i) => {
      const x = cx + (i - (n - 1) / 2) * 150 * k, t = local(c.target);
      return add(`<g transform="translate(${f(x)} ${f(cy)})"><g class="bba-card" style="--dx:${f(t.x - x)}px;--dy:${f(t.y - cy)}px;--rot:${c.rot}deg"><g transform="scale(${f(k * 1.15)})">${c.kind === "beschermer" ? PROT : PROG}</g></g></g>`).firstElementChild;
    });
    await wait(40);
    els.forEach((e) => e.classList.add("show"));
    await wait(1500);
    els.forEach((e) => e.classList.add("fly"));
    await wait(1500);
  }

  // Geplunderd: eerst het bord weer licht, zodat iedereen ziet welke stad het is en wat ermee gebeurt
  async function light() {
    dark.classList.remove("on");
    dark.classList.add("off");
    await wait(LIGHT_MS);
  }

  // Brand op een stad; klaar als de stad een dorp mag worden (het vuur dooft daarna vanzelf)
  async function burn(p) {
    const q = local(p);
    const g = add(`<g transform="translate(${f(q.x)} ${f(q.y)})"><g class="bba-fire"><g transform="scale(${f(geo.k * 1.1)})">${FLAMES}</g></g></g>`);
    await wait(40);
    g.firstElementChild.classList.add("on");
    await wait(1700);
    later(() => { g.firstElementChild.classList.remove("on"); later(() => g.remove(), 700); }, 600);
  }

  // Rode ringen om de steden waaruit de speler kiest (net buiten een stadsmuur, donkere rand voor op een licht bord);
  // geeft een functie terug die ze weghaalt
  function mark(points) {
    const g = add(`<g>${points.map((p) => { const q = local(p); return `<g transform="translate(${f(q.x)} ${f(q.y)}) scale(${f(geo.k)})"><g class="bba-mark"><circle class="edge" r="40" stroke-width="12"/><circle r="40" stroke-width="6"/></g></g>`; }).join("")}</g>`);
    return () => g.remove();
  }

  // Afronden: overlay en donkerte vervagen
  function end() {
    svg?.classList.add("end");
    dark?.classList.remove("on");
    dark?.classList.add("off");
    later(() => { svg.replaceChildren(); svg.setAttribute("class", ""); dark.classList.remove("off"); }, 1700);
  }

  return { start, cards, light, burn, mark, end, stop };
})();
