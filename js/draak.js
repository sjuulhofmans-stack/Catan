// De Draak van Gennep (samenwerken): de kaart en alles wat je van de draak ziet. De regels staan in js/samen.js.
// Lagen: #draak (svg boven de struikrover, onder de stukken) = draak op zijn nest en brandende tegels, in rust stilstaand;
// #draak-spoor (links) = hoe ver hij is, #draak-levens (rechts) = zijn levens; #draak-einde = gewonnen of verloren.
// Dit is de eerste, eenvoudige tekening: de echte draak komt na het proefpotje.
const Draak = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const $id = (id) => document.getElementById(id);
  let svg, board, model, nest, fires, fx;
  let run = 0; // telt op bij stop(): lopende animaties houden dan op

  // ---------- De kaart ----------
  // Thuiseiland links (18 tegels), vuureiland rechts met het nest in het midden. Er liggen precies drie boten tussen.
  // Het thuiseiland wordt elke keer anders gehusseld. map.draak = { lair, isle } reist mee met de kaart (ook bij het bewaren).
  const COLS = { 1: 4, 2: 5, 3: 4, 4: 5 }, ISLE = { 7: 4, 8: 3, 9: 2 }; // kolom → aantal tegels, verticaal gecentreerd
  const WIDTH = 11, HEIGHT = 7;
  function cells(cols) { // oneven kolommen liggen een halve tegel lager (js/scenarios.js)
    return Object.entries(cols).flatMap(([q, n]) => {
      const top = Math.round((HEIGHT - 1) / 2 - (n - 1) / 2 - (q % 2 ? 0.5 : 0));
      return Array.from({ length: n }, (_, i) => ({ q: +q, row: top + i }));
    });
  }
  const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  function map() {
    const home = cells(COLS), isle = cells(ISLE);
    const at = new Set(home.map((c) => `${c.q},${c.row}`));
    const rows = Array.from({ length: HEIGHT }, (_, r) => Array.from({ length: WIDTH }, (_, q) => (at.has(`${q},${r}`) ? "#" : ".")).join(""));
    const m = Scenarios.build({
      name: "De Draak van Gennep", seed: 1 + Math.floor(Math.random() * 1e9), rows,
      mix: { hout: 4, wol: 4, graan: 4, steen: 3, erts: 3 },
      harbors: ["algemeen", "algemeen", "algemeen", "hout", "wol", "graan", "steen", "erts"],
    });
    const mid = isle.filter((c) => c.q === 8)[1], kinds = shuffled(["erts", "erts", "wol", "wol", "graan", "graan", "hout", "steen"]);
    const key = (c) => `${c.q},${c.row - Math.floor(c.q / 2)}`;
    for (const c of isle) {
      const t = m.tiles.find((o) => `${o.q},${o.r}` === key(c));
      t.terrain = c === mid ? "woestijn" : kinds.pop();
      t.variant = 1 + Math.floor(Math.random() * 6);
    }
    m.draak = { lair: key(mid), isle: isle.map(key) };
    return m;
  }

  // ---------- Hulp ----------
  const el = (name, attrs = {}, html = "") => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (html) n.innerHTML = html; return n; };
  const tile = (id) => model.tiles?.find((t) => t.id === id);
  const hex = (r) => [0, 1, 2, 3, 4, 5].map((i) => `${(Math.cos(i * Math.PI / 3) * r).toFixed(3)},${(Math.sin(i * Math.PI / 3) * r).toFixed(3)}`).join(" ");
  const FLAME = '<path d="M0 .1C-.13 .1-.15-.04-.08-.13C-.07-.07-.03-.06-.03-.1C-.05-.2 .01-.26 .04-.33C.05-.22 .14-.15 .13-.02C.12 .07 .07 .1 0 .1Z" fill="#ff6a1a" stroke="#7a1c05" stroke-width=".015"/><path d="M.01 .09C-.06 .09-.07 .01-.02-.05C0 -.1 .03-.12 .03-.17C.08-.09 .09 .08 .01 .09Z" fill="#ffd84a"/>';

  function init(els) {
    ({ svg, board, model } = els);
    nest = el("g"); fires = el("g"); fx = el("g");
    svg.append(fires, nest, fx);
  }

  // Draak opgerold op zijn nest; boos = ogen open en gloeiende keel
  const art = (angry) => `
    <polygon points="${hex(0.97)}" fill="#241a1c" stroke="#0e0909" stroke-width=".03"/>
    <path d="M-.8 .15L-.5 .3-.42 .6M.75-.3L.5-.45 .45-.75M-.3-.8L-.42-.55M.35 .8L.5 .52 .8 .38" fill="none" stroke="#ff5a1a" stroke-width=".035" stroke-linecap="round"/>
    <path d="M-.1-.42C-.5-.85-.85-.5-.8-.08C-.62-.25-.48-.18-.42 .02C-.35-.15-.2-.2-.1-.15ZM.12-.42C.5-.85 .85-.5 .8-.08C.62-.25 .48-.18 .42 .02C.35-.15 .2-.2 .12-.15Z" fill="#7d1f1a" stroke="#2a0705" stroke-width=".03" stroke-linejoin="round"/>
    <path d="M.02-.3C.5-.28 .58 .32 .12 .46C-.32 .58-.6 .2-.42-.05" fill="none" stroke="#2a0705" stroke-width=".31" stroke-linecap="round"/>
    <path d="M.02-.3C.5-.28 .58 .32 .12 .46C-.32 .58-.6 .2-.42-.05" fill="none" stroke="#b3322a" stroke-width=".25" stroke-linecap="round"/>
    <path d="M.02-.3C.5-.28 .58 .32 .12 .46C-.32 .58-.6 .2-.42-.05" fill="none" stroke="#e0752f" stroke-width=".07" stroke-dasharray=".05 .06"/>
    <path d="M-.36-.12L-.62-.3-.5 .06Z" fill="#b3322a" stroke="#2a0705" stroke-width=".03" stroke-linejoin="round"/>
    <g transform="translate(0 -.02)">
      <path d="M-.15-.24L-.25-.5-.05-.33ZM.15-.24L.25-.5 .05-.33Z" fill="#f0d9a0" stroke="#2a0705" stroke-width=".025" stroke-linejoin="round"/>
      <path d="M0-.38C.2-.38 .24-.2 .19-.06C.16 .06 .1 .2 0 .2S-.16 .06-.19-.06C-.24-.2-.2-.38 0-.38Z" fill="#c93d31" stroke="#2a0705" stroke-width=".03"/>
      ${angry ? '<path d="M-.14-.17L-.03-.11-.13-.08ZM.14-.17L.03-.11 .13-.08Z" fill="#ffe34a" stroke="#2a0705" stroke-width=".015"/>' : '<path d="M-.14-.12Q-.09-.08-.04-.12M.14-.12Q.09-.08 .04-.12" fill="none" stroke="#2a0705" stroke-width=".028" stroke-linecap="round"/>'}
      <circle cx="-.05" cy=".09" r=".02" fill="${angry ? "#ffb02a" : "#2a0705"}"/><circle cx=".05" cy=".09" r=".02" fill="${angry ? "#ffb02a" : "#2a0705"}"/>
    </g>`;

  // ---------- De stand tonen ----------
  // s = draak (main.js): { pos, track, life, max, lair, fires }
  let drawn = "";
  function show(s) {
    hud(s);
    svg.setAttribute("viewBox", board.getAttribute("viewBox"));
    const t = tile(s.lair), k = model.size, angry = s.pos * 2 >= s.track, key = `${s.lair} ${angry} ${s.life > 0}`;
    if (t && key !== drawn) {
      drawn = key;
      nest.setAttribute("transform", `translate(${t.center.x} ${t.center.y}) scale(${k})`);
      nest.innerHTML = s.life > 0 ? art(angry) : `<polygon points="${hex(0.97)}" fill="#241a1c" stroke="#0e0909" stroke-width=".03"/>`;
    }
    for (const g of [...fires.children]) if (!s.fires.includes(g.dataset.tile)) g.remove();
    for (const id of s.fires) {
      const f = tile(id);
      if (!f || fires.querySelector(`[data-tile="${id}"]`)) continue;
      // Vlammen langs de randen: de hoeken (dorpen) en het getal blijven vrij
      const g = el("g", { "data-tile": id, transform: `translate(${f.center.x} ${f.center.y}) scale(${k})` }, `<polygon points="${hex(0.97)}" fill="rgba(25,6,2,.45)" stroke="#ff6a1a" stroke-width=".04"/>`
        + [30, 90, 150, 210, 270, 330].map((a) => `<g transform="translate(${Math.cos(a * Math.PI / 180) * 0.6} ${Math.sin(a * Math.PI / 180) * 0.6 + 0.08})">${FLAME}</g>`).join(""));
      fires.append(g);
    }
  }

  // Links het spoor (van onder naar boven, dan brandt Gennep), rechts de levens
  const HEART = "M0 9C-14-1-9-11-4-10C-1-10 0-7 0-6C0-7 1-10 4-10C9-11 14-1 0 9Z";
  function hud(s) {
    const a = $id("draak-spoor"), b = $id("draak-levens");
    a.hidden = b.hidden = !s;
    if (!s) return;
    const y = (i) => 545 - (i / s.track) * 480;
    if (a.dataset.n !== String(s.track)) {
      a.dataset.n = s.track;
      a.innerHTML = `<svg viewBox="0 0 65 575"><path d="M32.5 ${y(0)}V${y(s.track)}" stroke="#d9ae48" stroke-width="3"/>
        ${Array.from({ length: s.track + 1 }, (_, i) => `<circle class="dk-stap" cx="32.5" cy="${y(i)}" r="${i * 2 === s.track ? 8 : 5}"/>`).join("")}
        <g transform="translate(32.5 34)"><path d="M-20 16V-2L-8-13 4-2V16ZM4 16V-10H8V-16H12V-10H19V16Z" fill="#e8d6b3" stroke="#1a0d06" stroke-width="2"/><g transform="translate(-4 10) scale(62)">${FLAME}</g></g>
        <g class="dk-kop"><circle r="19" fill="#b3322a" stroke="#f6dc8c" stroke-width="3"/><path d="M-13-13L-19-25-5-18ZM13-13L19-25 5-18Z" fill="#f0d9a0" stroke="#2a0705" stroke-width="1.5"/><text class="dk-rest" y="1"></text></g></svg>`;
    }
    a.querySelectorAll(".dk-stap").forEach((c, i) => c.classList.toggle("on", i <= s.pos));
    a.querySelector(".dk-kop").style.transform = `translate(32.5px, ${y(Math.min(s.pos, s.track))}px)`;
    a.querySelector(".dk-rest").textContent = Math.max(0, s.track - s.pos);
    a.classList.toggle("boos", s.pos * 2 >= s.track);
    if (b.dataset.n !== String(s.max)) {
      b.dataset.n = s.max;
      const gap = Math.min(40, 540 / s.max), top = 287.5 - (gap * (s.max - 1)) / 2;
      b.innerHTML = `<svg viewBox="0 0 65 575">${Array.from({ length: s.max }, (_, i) => `<path class="dk-hart" transform="translate(32.5 ${top + i * gap}) scale(${Math.min(1.5, gap / 23)})" d="${HEART}"/>`).join("")}</svg>`;
    }
    b.querySelectorAll(".dk-hart").forEach((h, i) => h.classList.toggle("weg", i < s.max - s.life)); // van boven naar beneden leeg
  }

  // ---------- Animaties (WAAPI op losse vormen, daarna weg) ----------
  // Vuurspuwen: voor elke tegel een vuurbal vanaf het nest. onHit(id) als hij landt
  async function breathe(lair, ids, onHit) {
    const me = run, from = tile(lair), k = model.size;
    if (!from) return;
    nest.firstElementChild?.parentNode.animate([{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }], { duration: 350, iterations: 2 });
    for (const id of ids) {
      const to = tile(id);
      if (!to || me !== run) continue;
      const a = Math.atan2(to.center.y - from.center.y, to.center.x - from.center.x) * 180 / Math.PI;
      const ball = el("g", {}, '<path d="M.25 0C.25 .2-.1 .25-.95 0C-.1-.25 .25-.2 .25 0Z" fill="#ff6a1a"/><circle cx=".05" r=".13" fill="#fff0a0"/>');
      fx.append(ball);
      const at = (p, s) => `translate(${p.x}px, ${p.y}px) rotate(${a}deg) scale(${s * k})`;
      const mid = { x: (from.center.x + to.center.x) / 2, y: (from.center.y + to.center.y) / 2 };
      await ball.animate([{ transform: at(from.center, 0.3) }, { transform: at(mid, 1.5) }, { transform: at(to.center, 1) }], { duration: 1000, easing: "ease-in" }).finished.catch(() => {});
      ball.remove();
      if (me !== run) return;
      const ring = el("circle", { r: 1, fill: "none", stroke: "#ffd84a", "stroke-width": 0.14 });
      fx.append(ring);
      onHit(id);
      await ring.animate([{ transform: `translate(${to.center.x}px, ${to.center.y}px) scale(0.1)`, opacity: 1 }, { transform: `translate(${to.center.x}px, ${to.center.y}px) scale(${1.5 * k})`, opacity: 0 }], { duration: 550, easing: "ease-out" }).finished.catch(() => {});
      ring.remove();
    }
  }

  // Treffer: een houw in de kleur van de speler over de draak
  function strike(lair, color) {
    const t = tile(lair), k = model.size;
    if (!t) return;
    const g = el("g", { transform: `translate(${t.center.x} ${t.center.y}) scale(${k})` }, `<path d="M-.8-.7Q.2-.2 .8 .7Q-.1 .2-.8-.7Z" fill="#fff" stroke="${color}" stroke-width=".07"/>`);
    fx.append(g);
    g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 900 }).onfinish = () => g.remove();
    nest.animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 220, iterations: 3 });
  }

  // Gewonnen of verloren: twee keer de tekst, zodat beide kanten van de tafel hem kunnen lezen. null = weg
  function finish(result) {
    const box = $id("draak-einde");
    box.className = result ? `on ${result}` : "";
    if (!result) return;
    const html = result === "won" ? "<b>De draak is verslagen!</b><span>Jullie hebben samen gewonnen</span>" : "<b>Gennep staat in brand</b><span>De draak heeft gewonnen</span>";
    box.innerHTML = `<div class="boven">${html}</div><div>${html}</div>`;
  }

  // Lopende animaties weg (vangnet en nieuw potje); hide() haalt ook de draak zelf weg
  function stop() { run++; fx?.replaceChildren(); }
  function hide() { stop(); drawn = ""; nest.replaceChildren(); fires.replaceChildren(); hud(null); finish(null); }

  return { map, init, show, hud, breathe, strike, finish, stop, hide };
})();
