// Statistieken: het bord telt mee tijdens het spel, de knop in het zijmenu opent een kolom met zes bladen
// (Dobbel, Kaarten, Stelen, Bouwen, Tijd, Titels). Gekozen: optie 2 "Bladen", zie css/stats.css.
//
// In het hoofdmenu (zelfde knop) kies je bovenaan: "Alle potjes" (scope "alle", bladen uit js/profiles.js) of het laatst
// bewaarde potje: view() leest dan de autosave in plaats van het bord.
//
// Tellen: main.js roept roll/gains/missed/moved/stolen/boat aan; sync() (vanuit broadcastState) ziet zelf wanneer
// een beurt begint en eindigt. Wat al op het bord staat (punten, stukken, kaarten) wordt pas bij het tekenen gelezen.
// Bewaren: save() gaat mee in de autosave, start(saved) haalt het terug.
// Kan het bord niet weten: handkaarten, ruilen, inleveren bij een 7. Van wie gestolen is, zegt de host (askSteal in main.js).
const Stats = (() => {
  const RES = ["hout", "wol", "graan", "steen", "erts"];
  const EXTRA = ["goud", "papier", "doeken", "munten", "vis"]; // kolom pas als er zo'n kaart gevallen is
  const LABEL = { goud: "naar keuze", vis: "vis" };
  const TABS = ["Dobbel", "Kaarten", "Stelen", "Bouwen", "Tijd", "Titels"];
  // rolls: [stoel, rood, geel, gebeurtenis]; stolen: dief -> { slachtoffer: n }; time: stoel -> [ms samen, beurten, langste ms]
  const fresh = () => ({ rolls: [], cards: {}, missed: {}, stolen: {}, rover: 0, pirate: 0, boats: 0, time: {} });
  let D = fresh();
  let V = null;           // wat er getekend wordt, zie view()
  let run = null;         // lopende beurt: { key, seat, from }
  let counted = null;     // beurt die al meegeteld is (een winnaar onderbreekt hem, daarna kan hij verdergaan)
  let api = null;
  let tab = 0, scope = "potje", allTab = 0, isOpen = false, timer = null, shown = "", old = {}, oldTab = -1;

  // ---------- Tellen ----------
  const add = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
  function start(saved) {
    D = { ...fresh(), ...(saved ? JSON.parse(JSON.stringify(saved)) : {}) };
    run = counted = null;
    setOpen(false); // stond hij nog open in het hoofdmenu
  }
  const save = () => D;
  const roll = (seat, red, yellow, event) => { D.rolls.push([seat, red, yellow, event ?? null]); };
  const gains = (list) => { for (const c of list) add((D.cards[c.seat] ??= {}), c.type); };
  const missed = (list) => { for (const c of list) add(D.missed, c.seat); };
  const moved = (who) => { D[who]++; };
  const stolen = (thief, victim) => add((D.stolen[thief] ??= {}), victim);
  const boat = () => { D.boats++; };

  function sync() {
    const seat = gameStarted && (phase === "roll" || phase === "rolled") && !winBusy() ? curSeat() : null;
    const key = seat ? turnSerial : null;
    if (key === (run?.key ?? null)) return;
    if (run && gameStarted) {
      const ms = Math.round(performance.now() - run.from), t = (D.time[run.seat] ??= [0, 0, 0]);
      t[0] += ms; if (run.key !== counted) t[1]++; t[2] = Math.max(t[2], ms); counted = run.key;
    }
    run = seat ? { key, seat, from: performance.now() } : null;
  }

  // ---------- Tekenen ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const players = () => V.players;
  // Lopend potje, of in het hoofdmenu het laatst bewaarde (null = nog geen potje met statistieken)
  function view() {
    if (gameStarted) {
      const dev = DevCards.info();
      return { live: true, done: Boolean(winner), map: boardMap?.name || "", D, run, bb: isBB(), players: gameConfig.players, builds: [...builds.values()], knights: [...knights.values()],
        improvements: [...improvements.values()], metros, attacks: Barbarians.attacks, points: pointsOf,
        found: Treasures.list.filter((t) => t.found).length,
        played: (id) => dev.filter((c) => !id || c.id === id).reduce((a, c) => a + c.total - c.left, 0) };
    }
    const g = Autosave.list().find((x) => x.now.stats);
    if (!g) return null;
    const s = g.now, d = s.dev ?? {}, cfg = g.base.config;
    return { live: false, done: Boolean(s.winner) || Profiles.has(g.started), // tijdens de kroning wordt het potje niet bewaard, de uitslag wel
      savedAt: g.savedAt, D: { ...fresh(), ...s.stats }, run: null, bb: cfg.expansion === "bb", players: cfg.players,
      builds: s.builds.map((x) => x[1]), knights: s.knights.map((x) => x[1]), improvements: s.improvements.map((x) => x[1]), metros: s.metros,
      attacks: s.barbarians.attacks, points: (seat) => s.points[seat] ?? 0, found: s.treasures.list.filter((t) => t.found).length,
      played: (id) => (d.active ? Object.keys(d.total).filter((k) => !id || k === id).reduce((a, k) => a + d.total[k] - (d.deck[k] ?? 0), 0) : 0) };
  }
  const each = (f) => players().map(f).join("");
  const total = (o) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
  const num = (k, v) => `<span><span data-k="${k}">${v}</span></span>`; // data-k: springt op als het getal verandert
  const name = (p) => `<span class="st-name" style="--c:${p.color}"><span>${esc(p.name)}</span></span>`;
  const fact = (k, v, label) => `<div><b${k ? ` data-k="${k}"` : ""}>${v}</b><span>${label}</span></div>`;
  const facts = (list) => `<section><div class="st-facts${list.length > 3 ? " six" : ""}">${list.map((f) => fact(...f)).join("")}</div></section>`;
  const section = (title, note, body, cls = "") => `<section class="${cls}"><h3>${title}<small>${note}</small></h3>${body}</section>`;
  const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const cols = (n, first = "1.7fr", last = "") => `style="grid-template-columns:${first} repeat(${n}, 1fr) ${last}"`;

  function bars(k, f, show = (v) => v) {
    const top = Math.max(1, ...players().map((p) => f(p.seat)));
    return `<div class="st-tb" style="grid-template-columns:6.2em 1fr 3.2em;column-gap:.5em">${each((p) => {
      const v = f(p.seat);
      return `${name(p)}<div class="st-bar"><i style="width:${(v / top) * 100}%"></i></div>${k ? num(k + p.seat, show(v)) : `<span>${show(v)}</span>`}`;
    })}</div>`;
  }

  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 3, 6, 2, 5, 8] };
  const die = (n, bg, fg) => `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="5" fill="${bg}"/>${PIPS[n].map((i) => `<circle cx="${6 + (i % 3) * 6}" cy="${6 + Math.floor(i / 3) * 6}" r="2.2" fill="${fg}"/>`).join("")}</svg>`;

  const PAGES = [
    function dobbel({ D }) {
      const n = D.rolls.length, count = Array(13).fill(0);
      for (const r of D.rolls) count[r[1] + r[2]]++;
      const now = n ? D.rolls[n - 1][1] + D.rolls[n - 1][2] : 0, top = Math.max(4, n / 6, ...count) * 1.04;
      const hist = count.slice(2).map((c, i) => {
        const s = i + 2, want = (n * (6 - Math.abs(7 - s))) / 36;
        return `<div${s === now ? ' class="now"' : ""} title="${s}: ${c} keer gegooid, verwacht ${want.toFixed(1).replace(".", ",")}"><span><span data-k="h${s}">${c}</span></span><span class="plot"><i style="height:${(c / top) * 100}%"></i>${n ? `<u style="bottom:${(want / top) * 100}%"></u>` : ""}</span><b>${s}</b></div>`;
      }).join("");
      const last = D.rolls.slice(-5).reverse().map((r) => `<span class="st-pair" title="${esc(players().find((p) => p.seat === r[0])?.name ?? "")}: ${r[1] + r[2]}">${die(r[1], "#c22b2b", "#fff")}${die(r[2], "#f0c23c", "#2a140a")}</span>`).join("");
      const since = n - 1 - D.rolls.map((r) => r[1] + r[2]).lastIndexOf(7);
      const list = [["f7", count[7], "keer een 7"], ["fd", D.rolls.filter((r) => r[1] === r[2]).length, "keer dubbel"], ["fs", count[7] ? since : n, count[7] ? "worpen sinds de laatste 7" : "worpen, nog geen 7"]];
      if (V.bb) {
        const ev = (f) => D.rolls.filter((r) => r[3] && f(r[3])).length;
        list.push(["fe", ev((e) => e === "schip"), "keer het schip"], ["fp", ev((e) => e !== "schip"), "keer een poort"],
          ["fa", V.attacks, "aanvallen van de Noormannen"]);
      }
      return section("Elk getal", "", `<div class="st-hist">${hist}</div><div class="st-key"><u></u>wat je zou verwachten</div>`, "grow")
        + section("Laatste worpen", "nieuwste links", `<div class="st-last">${last || "Nog niet gegooid"}</div>`) + facts(list);
    },
    function kaarten({ D }) {
      const types = [...RES, ...EXTRA.filter((t) => players().some((p) => D.cards[p.seat]?.[t]))], many = types.length > 6;
      return section("Kaarten van de tegels", "", `<div class="st-tb${many ? " many" : ""}" ${many ? cols(types.length, "5.2em", "3.5em") : cols(types.length, "1.8fr", "1.7fr")}><span></span>${types.map((t) => `<img src="${Cards.src(t)}" alt="${LABEL[t] ?? t}" title="${LABEL[t] ?? t}">`).join("")}<span class="st-tot">Totaal</span>${each((p) => name(p) + types.map((t) => num(`c${p.seat}${t}`, D.cards[p.seat]?.[t] ?? 0)).join("") + `<span class="st-tot"><span data-k="c${p.seat}">${total(D.cards[p.seat])}</span></span>`)}</div>`, "grow")
        + section("Gemist door de struikrover", "hij stond op de tegel", bars("m", (s) => D.missed[s] ?? 0));
    },
    function stelen({ D }) {
      const lost = (s) => players().reduce((n, p) => n + (D.stolen[p.seat]?.[s] ?? 0), 0);
      const list = [["f7", D.rolls.filter((r) => r[1] + r[2] === 7).length, "keer een 7"], ["fr", D.rover, "keer struikrover verzet"]];
      if (V.bb) list.push(["fz", D.pirate, "keer zeerover verzet"]);
      else list.push(["fk", V.played("ridder"), "ridders gespeeld"]);
      return section("Wie stal van wie", "rij stal van kolom", `<div class="st-tb" ${cols(players().length, "2fr", "1.5fr")}><span></span>${each((p) => `<b class="st-head" style="--c:${p.color}" title="${esc(p.name)}">${esc([...p.name][0] ?? "?")}</b>`)}<span class="st-tot">Totaal</span>${each((p) => name(p) + each((v) => (v === p ? '<span class="st-none">–</span>' : num(`s${p.seat}${v.seat}`, D.stolen[p.seat]?.[v.seat] ?? 0))) + `<span class="st-tot"><span data-k="s${p.seat}">${total(D.stolen[p.seat])}</span></span>`)}</div>`, "grow")
        + section("Bestolen", "kaarten kwijt aan anderen", bars("l", lost)) + facts(list);
    },
    function bouwen({ D }) {
      const n = (seat, kind) => V.builds.filter((b) => b.seat === seat && b.kind === kind).length;
      const all = (f) => players().reduce((a, p) => a + f(p.seat), 0);
      const kinds = [["dorpen", (s) => n(s, "dorp")], ["steden", (s) => n(s, "stad")], ["straten", (s) => n(s, "straat")]];
      if (all((s) => n(s, "boot"))) kinds.push(["boten", (s) => n(s, "boot")]);
      if (V.bb) kinds.push(["ridder ★", (s) => V.knights.reduce((a, k) => a + (k.seat === s ? k.l : 0), 0)]);
      const list = V.bb
        ? [["bi", V.improvements.flat().reduce((a, b) => a + b, 0), "stads­verbeteringen"], ["bw", V.builds.filter((b) => b.kind === "stad" && b.wall != null).length, "stadsmuren"], ["bm", V.metros.filter(Boolean).length, "metropolen"]]
        : [["bd", V.played(), "ontwikkelings­kaarten"], ["bk", V.played("ridder"), "waarvan ridders"], ["bs", all((s) => n(s, "straat")), "straten samen"]];
      const { found } = V;
      if (found || D.boats) list.push(["bt", found, "schatten gevonden"], ["bo", D.boats, "boten gepakt door de Kraken"]);
      return section("Punten", "", bars("p", V.points))
        + section("Op het bord", "", `<div class="st-tb" ${cols(kinds.length, "1.8fr")}><span></span>${kinds.map(([k]) => `<small>${k}</small>`).join("")}${each((p) => name(p) + kinds.map(([k, f]) => num(`b${k}${p.seat}`, f(p.seat))).join(""))}</div>`, "grow") + facts(list);
    },
    function tijd({ D, run }) {
      const live = (s) => (run?.seat === s ? performance.now() - run.from : 0); // de lopende beurt telt door
      const t = (s) => D.time[s] ?? [0, 0, 0];
      return section("Gemiddeld per beurt", "minuten", bars("", (s) => (t(s)[1] ? t(s)[0] / t(s)[1] : live(s)), clock))
        + section("Langste beurt", "minuten", bars("", (s) => Math.max(t(s)[2], live(s)), clock), "grow")
        + section("Totaal aan de beurt", "minuten", bars("", (s) => t(s)[0] + live(s), clock));
    },
    function titels(g) {
      const list = Titles.assign(g);
      if (!list) return '<p class="st-empty">De titels komen na een paar rondes</p>';
      return section("Prijsuitreiking", g.done ? "einduitslag" : "tussenstand", `<div class="tt-list">${each((p) => {
        const t = list.get(p.seat);
        return `<div>${medal(p.color)}${name(p)}<b>${esc(t.name)}</b><p>${esc(t.text)}</p></div>`;
      })}</div>`, "grow");
    },
  ];
  // Gouden medaille aan een lint in de spelerskleur
  const medal = (c) => `<svg viewBox="0 0 54 66" aria-hidden="true"><path d="M12 2h12l8 26-10 6zM42 2H30l-8 26 10 6z" fill="${c}" stroke="#1e0c07" stroke-width="2" stroke-linejoin="round"/><circle cx="27" cy="44" r="18" fill="#d9a63a" stroke="#1e0c07" stroke-width="2"/><circle cx="27" cy="44" r="13" fill="none" stroke="#8a5e17" stroke-width="2"/><path d="M27 35l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z" fill="#fff0ac"/></svg>`;

  // Uitslag van het potje dat nu gewonnen is, voor de profielen (js/profiles.js)
  function result(id, winnerSeat) {
    const g = V = view(), { D } = g, titles = Titles.assign(g);
    return { id, at: Date.now(), bb: g.bb, goal: gameConfig.targetPoints, map: g.map, rolls: D.rolls.length, ms: Object.values(D.time).reduce((a, t) => a + t[0], 0),
      players: g.players.map((p) => ({ name: p.name, color: p.color, win: p.seat === winnerSeat, points: g.points(p.seat), cards: total(D.cards[p.seat]), stole: total(D.stolen[p.seat]),
        robbed: g.players.reduce((n, o) => n + (D.stolen[o.seat]?.[p.seat] ?? 0), 0), missed: D.missed[p.seat] ?? 0, sevens: D.rolls.filter((r) => r[0] === p.seat && r[1] + r[2] === 7).length,
        ms: D.time[p.seat]?.[0] ?? 0, turns: D.time[p.seat]?.[1] ?? 0, title: titles?.get(p.seat).id ?? null })) };
  }

  const el = document.getElementById("stats"), body = el.querySelector(".st-body"), info = el.querySelector(".st-top small");
  const tabs = el.querySelector(".st-tabs");
  const scopes = el.querySelector(".st-scope");
  const all = () => scope === "alle" && !gameStarted;
  function renderTabs() {
    const names = all() ? Profiles.TABS : TABS, now = all() ? allTab : tab;
    tabs.innerHTML = names.map((t, i) => `<button type="button" data-tab="${i}" aria-pressed="${i === now}">${t}</button>`).join("");
    scopes.hidden = gameStarted;
    el.classList.toggle("st-menu", !gameStarted); // knop van de groep (js/group.js)
    for (const b of scopes.children) b.setAttribute("aria-pressed", String(b.dataset.scope === scope));
  }

  function render() {
    if (!isOpen) return;
    if (all()) { info.textContent = Profiles.summary(); shown = ""; oldTab = -1; body.innerHTML = Profiles.page(allTab); return; }
    V = view();
    if (!V) { info.textContent = ""; shown = ""; body.innerHTML = '<p class="st-empty">Nog geen potje gespeeld</p>'; return; }
    const { D, run } = V;
    const ms = Object.values(D.time).reduce((a, t) => a + t[0], 0) + (run ? performance.now() - run.from : 0), min = Math.floor(ms / 60000);
    info.textContent = V.live ? `Worp ${D.rolls.length} · ${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")} uur`
      : `Potje van ${new Date(V.savedAt).toLocaleDateString("nl-NL", { day: "numeric", month: "long" })} · worp ${D.rolls.length}`;
    const html = PAGES[tab](V);
    if (html === shown) return;
    shown = html;
    body.innerHTML = html;
    const now = {};
    for (const n of body.querySelectorAll("[data-k]")) {
      const k = n.dataset.k;
      now[k] = n.textContent;
      if (oldTab === tab && k in old && old[k] !== now[k]) n.classList.add("st-pop");
    }
    old = now; oldTab = tab;
  }

  function setTab(i) {
    if (all()) allTab = i; else tab = i;
    renderTabs();
    render();
    api?.onChange?.();
  }

  // Open blijft open tot ×, Esc of het menu; elke halve seconde bijwerken, dicht kost het niets
  function setOpen(on) {
    if (on === isOpen) return;
    isOpen = on;
    el.classList.toggle("open", on);
    clearInterval(timer);
    if (on) {
      if (!gameStarted) scope = Profiles.any() || Profiles.code ? "alle" : "potje";
      shown = ""; oldTab = -1; renderTabs(); render();
    }
    if (on) { if (gameStarted) timer = setInterval(render, 500);
    }
    api?.onChange?.();
  }
  tabs.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { setTab(Number(b.dataset.tab)); b.blur(); } }); // blur: spatie blijft de dobbelknop
  scopes.addEventListener("click", (e) => { const b = e.target.closest("[data-scope]"); if (b) { scope = b.dataset.scope; shown = ""; oldTab = -1; renderTabs(); render(); } });
  body.addEventListener("click", (e) => { if (all() && Profiles.click(e.target)) setTab(1); });
  document.getElementById("stats-close").addEventListener("click", (e) => { e.currentTarget.blur(); setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  // Hoofdmenu: ernaast klikken sluit (tijdens het spel blijft hij open)
  document.addEventListener("pointerdown", (e) => { if (isOpen && !gameStarted && !el.contains(e.target) && e.target.id !== "btn-menu-stats" && !e.target.closest?.("#screen-group")) setOpen(false); });

  // onChange: open, dicht of een ander blad (js/winner.js meldt het aan de host)
  api = { start, save, roll, gains, missed, moved, stolen, boat, sync, result, refresh: () => { if (isOpen && all()) render(); }, showAll: () => { scope = "alle"; if (isOpen) { renderTabs(); render(); } }, setOpen, setTab, TABS, onChange: null, get tab() { return tab; }, get isOpen() { return isOpen; } };
  return api;
})();
