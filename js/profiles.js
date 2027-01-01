// Profielen: vaste namen die je bij de instellingen kiest, en hun uitslagen over alle potjes ("Alle potjes" in js/stats.js).
//
// Opslag (localStorage van deze browser): KEY = { v, names: [naam], games: [uitslag], out }
//   in een groep (js/group.js) KEY + "-" + code: elke groep zijn eigen kopie, zodat groepen nooit door elkaar lopen
//   out = wat nog online moet: { names: { naam: { t, v } }, games: { id: { t, v } } }, v leeg = weghalen, t = kenmerk van de wijziging
//   uitslag = { id (begin van het potje), at, bb, goal, map, rolls, ms, players: [{ name, color, win, points, cards, stole, robbed, missed, sevens, ms, turns, title }] }
// Een naam komt in de lijst via het namenvenster, of vanzelf als er een potje met die naam begint.
// Een uitslag komt erbij zodra er een winnaar is (js/winner.js); hetzelfde potje nog eens uitspelen vervangt de oude uitslag.
// Hoofdletters en spaties maken niet uit. Een naam weghalen laat de uitslagen staan: dezelfde naam opnieuw erbij = alles terug.
const Profiles = (() => {
  const KEY = "hexbord-profielen", VERSION = 1, MAX_ROWS = 10;
  const $ = (id) => document.getElementById(id);
  const norm = (name) => String(name).trim().replace(/\s+/g, " ").toLowerCase();
  const tidy = (name) => String(name).trim().replace(/\s+/g, " ").slice(0, 16);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // ---------- Opslag ----------
  const GROUP_KEY = "hexbord-groep";
  const api = { onChange: null }; // onChange: er staat iets klaar voor de groep (js/group.js)
  const code = () => { try { return localStorage.getItem(GROUP_KEY) || null; } catch { return null; } };
  const keyOf = (group) => (group ? `${KEY}-${group}` : KEY);
  // Steeds opnieuw lezen: er kan een tweede tabblad open staan
  function load(group = code()) {
    try {
      const d = JSON.parse(localStorage.getItem(keyOf(group)));
      if (d?.v === VERSION && Array.isArray(d.names) && Array.isArray(d.games)) return { ...d, out: d.out ?? { names: {}, games: {} } };
    } catch { /* geen of kapotte opslag */ }
    return { v: VERSION, names: [], games: [], out: { names: {}, games: {} } };
  }
  function save(d, group = code()) {
    try { localStorage.setItem(keyOf(group), JSON.stringify(d)); return true; } catch (err) { console.warn("Profielen niet bewaard:", err); return false; }
  }
  // Onthouden wat er nog online moet; buiten een groep niet nodig
  function queue(d, kind, key, v = null, group = code()) { if (group) d.out[kind][key] = { t: `${Date.now()}-${Math.random()}`, v }; }
  function commit(d) { save(d); if (code()) api.onChange?.(); }
  const names = () => load().names.sort((a, b) => a.localeCompare(b, "nl"));
  // Lege naam = de kleur ("Rood"): dat is geen profiel
  const isName = (name) => Boolean(norm(name)) && !Settings.COLORS.some((c) => norm(c.label) === norm(name));

  function add(...list) {
    const d = load(), fresh = list.filter((n, i) => isName(n) && !d.names.some((x) => norm(x) === norm(n)) && list.findIndex((x) => norm(x) === norm(n)) === i).map(tidy);
    if (!fresh.length) return;
    for (const n of fresh) { d.names.push(n); queue(d, "names", norm(n), n); }
    commit(d);
  }
  function remove(name) {
    const d = load();
    d.names = d.names.filter((n) => norm(n) !== norm(name));
    queue(d, "names", norm(name));
    commit(d);
  }

  // ---------- Uitslagen ----------
  function record(game) {
    // Zit dezelfde naam twee keer aan tafel, dan is niet te zeggen wie wie is
    const count = (n) => game.players.filter((p) => norm(p.name) === norm(n)).length;
    game.players = game.players.filter((p) => isName(p.name) && count(p.name) === 1);
    if (!game.players.length) return;
    const d = load();
    d.games = [...d.games.filter((g) => g.id !== game.id), game];
    queue(d, "games", game.id, game);
    commit(d);
  }
  function drop(id) { // de winst is met Terug teruggedraaid
    const d = load();
    d.games = d.games.filter((g) => g.id !== id);
    queue(d, "games", id);
    commit(d);
  }

  // ---------- Groep (js/group.js) ----------
  // Meedoen: de namen en potjes die nog niet in een groep zaten gaan mee (en staan daarna alleen nog in de groep)
  function join(group) {
    const own = load(null), d = load(group);
    for (const n of own.names) if (!d.names.some((x) => norm(x) === norm(n))) { d.names.push(n); queue(d, "names", norm(n), n, group); }
    for (const g of own.games) if (!d.games.some((x) => x.id === g.id)) { d.games.push(g); queue(d, "games", g.id, g, group); }
    if (!save(d, group)) throw new Error("opslag vol");
    localStorage.setItem(GROUP_KEY, group);
    localStorage.removeItem(KEY);
  }
  function leave() { localStorage.removeItem(GROUP_KEY); } // de kopie blijft staan voor als je terugkomt
  // Verstuurd; is het intussen weer veranderd (ander kenmerk), dan moet het nog een keer
  function sent(group, kind, key, op) {
    const d = load(group);
    if (d.out[kind][key]?.t === op.t) { delete d.out[kind][key]; save(d, group); }
  }
  // Wat anderen insturen is niet te vertrouwen en komt in de pagina: alleen getallen, korte teksten en echte kleuren
  function clean(g) {
    const num = (x) => (Number.isFinite(x) ? x : 0);
    if (!g || !Number.isFinite(g.id) || !Number.isFinite(g.at) || !Array.isArray(g.players)) return null;
    return { id: g.id, at: g.at, bb: Boolean(g.bb), goal: num(g.goal), map: String(g.map ?? "").slice(0, 60), rolls: num(g.rolls), ms: num(g.ms),
      players: g.players.slice(0, 4).filter((p) => p && isName(p.name ?? "")).map((p) => ({ name: tidy(p.name), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "#8d837a", win: p.win === true, title: p.title && Titles.name(p.title) ? p.title : null,
        ...Object.fromEntries(["points", "cards", "stole", "robbed", "missed", "sevens", "ms", "turns"].map((k) => [k, num(p[k])])) })) };
  }
  // Opgehaald: dat is nu de stand, met daaroverheen wat hier nog klaarstaat
  function replace(group, gotNames, gotGames) {
    const d = load(group);
    d.names = [...new Map(gotNames.filter((n) => typeof n === "string" && isName(n)).map((n) => [norm(n), tidy(n)])).values()];
    d.games = gotGames.map(clean).filter(Boolean);
    for (const [key, { v }] of Object.entries(d.out.names)) { d.names = d.names.filter((n) => norm(n) !== key); if (v) d.names.push(v); }
    for (const [id, { v }] of Object.entries(d.out.games)) { d.games = d.games.filter((g) => String(g.id) !== id); if (v) d.games.push(v); }
    save(d, group);
  }

  // Per naam in de lijst alles opgeteld, de beste bovenaan
  function table() {
    const d = load(), games = [...d.games].sort((a, b) => a.at - b.at);
    return d.names.map((name) => {
      const mine = games.map((g) => g.players.find((p) => norm(p.name) === norm(name))).filter(Boolean);
      const add = (k) => mine.reduce((n, p) => n + (p[k] ?? 0), 0), titles = {};
      let run = 0, best = 0;
      for (const p of mine) {
        run = p.win ? run + 1 : 0;
        best = Math.max(best, run);
        if (p.title) titles[p.title] = (titles[p.title] ?? 0) + 1;
      }
      const wins = mine.filter((p) => p.win).length, n = mine.length;
      return { name, n, wins, run, best, rate: n ? wins / n : 0, points: n ? add("points") / n : 0, color: mine[n - 1]?.color ?? "#8d837a",
        cards: add("cards"), stole: add("stole"), robbed: add("robbed"), missed: add("missed"), sevens: add("sevens"), pace: add("turns") ? add("ms") / add("turns") : 0,
        titles: Object.entries(titles).sort((a, b) => b[1] - a[1]) };
    }).sort((a, b) => b.wins - a.wins || b.rate - a.rate || b.points - a.points || b.n - a.n || a.name.localeCompare(b.name, "nl"));
  }

  // ---------- Bladen "Alle potjes" (getekend door js/stats.js) ----------
  const TABS = ["Ranglijst", "Speler", "Records"];
  let chosen = null; // naam op het blad Speler
  const dec = (x) => x.toFixed(1).replace(".", ",");
  const clock = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const hours = (ms) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} uur`; };
  const day = (at) => new Date(at).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
  const tag = (name, color) => `<span class="st-name" style="--c:${esc(color)}"><span>${esc(name)}</span></span>`;
  const section = (title, note, body, cls = "") => `<section class="${cls}"><h3>${title}<small>${note}</small></h3>${body}</section>`;
  const facts = (list) => `<div class="st-facts six">${list.map(([v, label]) => `<div><b>${v}</b><span>${label}</span></div>`).join("")}</div>`;
  const empty = (text) => `<p class="st-empty">${text}</p>`;

  const PAGES = [
    function ranglijst(rows) {
      const played = rows.filter((r) => r.n), rest = played.length - MAX_ROWS;
      if (!played.length) return empty("Kies bij Nieuw spel jullie namen.<br>Na het eerste uitgespeelde potje staat hier de ranglijst.");
      return section("Ranglijst", "", `<div class="st-tb pf-rank"><span></span><small>gewonnen</small><small>gespeeld</small><small>winst</small><small>punten</small>${played.slice(0, MAX_ROWS).map((r) =>
        `<button type="button" class="pf-open" data-name="${esc(r.name)}" title="Bekijk ${esc(r.name)}">${tag(r.name, r.color)}</button><span class="st-tot">${r.wins}</span><span>${r.n}</span><span>${Math.round(r.rate * 100)}%</span><span>${dec(r.points)}</span>`).join("")}</div>`)
        + `<p class="pf-note">${rest > 0 ? `En nog ${rest} ${rest === 1 ? "speler" : "spelers"}, zie het blad Speler. ` : ""}Punten zijn gemiddeld per potje. Alleen potjes met een winnaar tellen mee.</p>`;
    },
    function speler(rows) {
      if (!rows.length) return empty("Nog geen namen bewaard.<br>Dat doe je bij Nieuw spel, met het pijltje in het naamveld.");
      const i = Math.max(0, rows.findIndex((r) => r.name === chosen)), r = rows[i];
      const head = `<div class="pf-head"><button type="button" class="pf-step" data-step="-1" aria-label="Vorige speler"${rows.length < 2 ? " disabled" : ""}>‹</button>${tag(r.name, r.color)}<button type="button" class="pf-step" data-step="1" aria-label="Volgende speler"${rows.length < 2 ? " disabled" : ""}>›</button></div>`;
      if (!r.n) return head + empty("Nog geen potje uitgespeeld");
      const titles = r.titles.slice(0, 4).map(([id, n]) => `<div><b>${esc(Titles.name(id))}</b><span>${n}×</span></div>`).join("");
      return head + section("Potjes", "", facts([[r.wins, "gewonnen"], [r.n, "gespeeld"], [`${Math.round(r.rate * 100)}%`, "winst"], [dec(r.points), "punten gemiddeld"], [r.run, "op rij gewonnen nu"], [r.best, "langste winreeks"]]))
        + section("Titels", "hoe vaak gekregen", `<div class="pf-titles">${titles || "Nog geen titel"}</div>`, "grow")
        + section("Alles bij elkaar", "", facts([[r.cards, "kaarten van tegels"], [r.stole, "kaarten gestolen"], [r.robbed, "keer bestolen"], [r.missed, "gemist door rover"], [r.sevens, "keer een 7"], [r.pace ? clock(r.pace) : "–", "gemiddelde beurt"]]));
    },
    function records(rows, games) {
      const known = new Set(rows.map((r) => norm(r.name)));
      const all = games.flatMap((g) => g.players.filter((p) => known.has(norm(p.name))).map((p) => ({ g, p })));
      if (!all.length) return empty("Nog geen records");
      const top = (list, v, low) => list.map((x) => ({ ...x, v: v(x) })).filter((x) => x.v > 0).sort((a, b) => (low ? a.v - b.v : b.v - a.v) || a.g.at - b.g.at)[0];
      const wins = all.filter((x) => x.p.win), streak = [...rows].sort((a, b) => b.best - a.best)[0];
      const line = (label, x, show) => (x ? `<div><small>${label}</small>${tag(x.p.name, x.p.color)}<b>${show(x.v)}</b><em>${day(x.g.at)}</em></div>` : "");
      return section("Records", "", `<div class="pf-records">${[
        line("Snelste winst", top(wins, (x) => x.g.rolls, true), (v) => `${v} worpen`),
        line("Langste gewonnen potje", top(wins, (x) => x.g.ms), hours),
        streak?.best > 1 ? `<div><small>Langste winreeks</small>${tag(streak.name, streak.color)}<b>${streak.best} op rij</b><em></em></div>` : "",
        line("Meeste punten", top(all, (x) => x.p.points), (v) => v),
        line("Meeste kaarten", top(all, (x) => x.p.cards), (v) => v),
        line("Meest gestolen", top(all, (x) => x.p.stole), (v) => v),
        line("Meest bestolen", top(all, (x) => x.p.robbed), (v) => v),
        line("Meeste zevens", top(all, (x) => x.p.sevens), (v) => v),
      ].join("")}</div>`, "grow");
    },
  ];
  const page = (tab) => PAGES[tab](table(), load().games);
  // Tik in een blad: true = het andere blad (Speler) moet open
  function click(target) {
    const open = target.closest(".pf-open"), step = target.closest(".pf-step");
    if (open) chosen = open.dataset.name;
    if (step) {
      const rows = table(), i = Math.max(0, rows.findIndex((r) => r.name === chosen));
      chosen = rows[(i + Number(step.dataset.step) + rows.length) % rows.length]?.name ?? null;
    }
    return Boolean(open || step);
  }

  // ---------- Namenvenster (instellingen, pijltje in het naamveld) ----------
  const box = $("screen-names"), list = $("names-list"), input = $("names-new");
  let ask = null; // { seats: stoelen met een naam [{ name, hex }], pick(naam) }

  function renderList() {
    const all = names();
    list.replaceChildren(...all.map((name) => {
      const li = document.createElement("li"), pick = document.createElement("button"), del = document.createElement("button");
      const seat = ask.seats.find((s) => norm(s.name) === norm(name));
      pick.type = del.type = "button";
      pick.className = "mm-btn pf-pick";
      pick.textContent = name;
      if (seat) { pick.style.setProperty("--c", seat.hex); pick.classList.add("seated"); pick.title = "Zit al aan tafel: dan wisselen jullie van plek"; }
      pick.addEventListener("click", () => choose(name));
      // Weghalen: twee keer tikken, net als bij Verder spelen
      del.className = "mm-btn pf-del";
      del.textContent = "×";
      del.title = "Uit de lijst halen";
      del.setAttribute("aria-label", `${name} uit de lijst halen`);
      let sure = 0;
      del.addEventListener("click", () => {
        if (sure) { clearTimeout(sure); remove(name); renderList(); return; }
        del.textContent = "Weg?";
        sure = setTimeout(() => { sure = 0; del.textContent = "×"; }, 3000);
      });
      li.append(pick, del);
      return li;
    }));
    $("names-empty").hidden = all.length > 0;
  }
  function choose(name) { const { pick } = ask; close(); pick(name); }
  function close() { box.classList.add("hidden"); ask = null; }
  function openPicker(title, seats, pick, typed = "") {
    ask = { seats, pick };
    $("names-title").textContent = title;
    input.value = isName(typed) && !names().some((n) => norm(n) === norm(typed)) ? tidy(typed) : ""; // al getypt: één tik en hij staat erin
    $("names-add").disabled = !isName(input.value);
    renderList();
    box.classList.remove("no-fade", "hidden");
  }
  input.addEventListener("input", () => { $("names-add").disabled = !isName(input.value); });
  $("names-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!isName(input.value)) return;
    add(input.value);
    choose(names().find((n) => norm(n) === norm(input.value)) ?? tidy(input.value));
  });
  $("names-close").addEventListener("click", close);
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ask) close(); });

  Object.assign(api, { TABS, page, click, add, remove, record, drop, openPicker, has: (id) => load().games.some((g) => g.id === id), same: (a, b) => norm(a) === norm(b), any: () => load().games.length > 0,
    summary: () => { const n = load().games.length; return n ? `${n} ${n === 1 ? "potje" : "potjes"} samen` : "Nog geen potjes"; }, // onder de titel
    join, leave, sent, replace, out: () => load().out });
  Object.defineProperty(api, "code", { get: code });
  return api;
})();
