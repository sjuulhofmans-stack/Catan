// Bouwregels: mag dit stuk hier? De enige plek waar ze staan. Het bord (main.js) keurt er elk bericht van de host mee
// goed of af, de host (host.js, host-ghost.js) laat er alvast mee zien wat kan. Testen: tests.html (dubbelklik).
//
// Deze functies veranderen niets en weten niets van het scherm. Ze krijgen de stand S, die bord en host elk op hun eigen
// manier vullen (rulesView() in main.js en in host.js):
//   bb, phase, turn        uitbreiding aan? · fase · nummer van deze beurt (stukken onthouden in `turn` wanneer ze kwamen)
//   setup                  opbouw: { dorp, stad, ways } wat er deze beurt moet komen, anders null
//   edges, edge(id)        alle randen { id, a, b }, ook in zee
//   seaEdge(e), landEdge(e)  waar een boot, waar een straat mag (kust = allebei; mist telt als zee)
//   wetEdge(e)             rand tussen twee tegels die door de tsunami onder water staan
//   land(vid)              hoekpunt aan land (niet alleen mist of zee)
//   volcanoAt, rouletteAt, pirateAt, roverAt(vid)  hoekpunt aan een vulkaan, een roulettetegel, het vak van de zeerover, de tegel van de struikrover
//   isleAt(vid)            hoekpunt op het vuureiland (samenwerken, js/samen.js)
//   build(id), builds()    stuk op een hoekpunt of rand { kind, seat, turn, ... } · alle stukken
//   knight(id), knights()  ridder op een hoekpunt { seat, l, a, act, prom, turn } · alle ridders
//   pending                weggeduwde ridder { seat, options } of null
//   roverBusy              struikrover of zeerover wordt al verzet
//   shipMoved              deze beurt al een boot verzet
//   metro(id), politics(seat), name(seat)
//   tiles(), broken        alle tegels { id: "q,r", number (null = geen fiche), terrain } · id van de kapotgeschoten tegel of null
//
// build, move, lift, remove, wall, knight en number geven null (mag) of de reden waarom niet.
const Rules = (() => {
  const EDGE_KINDS = new Set(["straat", "boot"]);
  const NAMES = { dorp: "een dorp", stad: "een stad", straat: "een straat", boot: "een boot" };
  const PLURAL = { dorp: "dorpen", stad: "steden", straat: "straten", boot: "boten" };
  // Voorraad per speler: zoveel stukken mogen tegelijk op het bord staan (een stad maakt zijn dorp weer vrij)
  const MAX = { dorp: 5, stad: 4, straat: 15, boot: 15 };
  const WALL_MAX = 3;
  const KNIGHT_PER_LEVEL = 2; // per speler max. 2 gewone, 2 sterke en 2 machtige ridders
  const KNIGHT_NAMES = ["", "gewone", "sterke", "machtige"];

  // ---------- Hulp ----------
  const playing = (S) => S.phase === "roll" || S.phase === "rolled";
  const isTown = (b) => b?.kind === "dorp" || b?.kind === "stad";
  const count = (S, seat, kind) => S.builds().filter((b) => b.seat === seat && b.kind === kind).length;
  const wallCount = (S, seat) => S.builds().filter((b) => b.kind === "stad" && b.seat === seat && b.wall != null).length;
  const knightCount = (S, seat, level) => S.knights().filter((k) => k.seat === seat && k.l === level).length;
  const free = (S, vid) => !S.build(vid) && !S.knight(vid);
  // Dorp, stad of ridder van een ander onderbreekt straten en boten
  const foreignAt = (S, vid, seat) => [S.build(vid), S.knight(vid)].some((x) => x && x.seat !== seat);

  // Eigen stukken van soort `kind` (zonder soort: straten én boten) aan hoekpunt vid, zonder de randen in `except`
  function ownEdgesAt(S, vid, seat, kind = null, ...except) {
    return S.edges.filter((e) => {
      if ((e.a !== vid && e.b !== vid) || except.includes(e.id)) return false;
      const b = S.build(e.id);
      return Boolean(b) && b.seat === seat && (!kind || b.kind === kind);
    });
  }

  // Sluit rand e aan op een eigen dorp of stad, of op een eigen stuk van dezelfde soort? Straat en boot sluiten alleen
  // via een dorp of stad op elkaar aan. except: de boot die verzet wordt telt niet mee.
  function connects(S, e, seat, kind, except = null) {
    return [e.a, e.b].some((vid) => {
      if (S.build(vid)?.seat === seat) return true;
      if (foreignAt(S, vid, seat)) return false;
      return ownEdgesAt(S, vid, seat, kind, e.id, except).length > 0;
    });
  }

  // Eigen dorp, stad of ridder op een hoekpunt: daar is een straat of boot niet open (anders staat de ridder straks los)
  const heldBy = (S, vid, seat) => S.build(vid)?.seat === seat || S.knight(vid)?.seat === seat;
  // Boot aan het open einde van een vaarroute: aan een van zijn hoekpunten niets van zichzelf en geen andere eigen boot
  const openEnd = (S, e, seat) => [e.a, e.b].some((vid) => !heldBy(S, vid, seat) && !ownEdgesAt(S, vid, seat, "boot", e.id).length);
  // Straat of boot die aan één kant open is (Gezant): daar niets van zichzelf, ook geen andere straat of boot
  const wayOpen = (S, e, seat) => [e.a, e.b].some((vid) => !heldBy(S, vid, seat) && !ownEdgesAt(S, vid, seat, null, e.id).length);
  // Rand van het vak van de zeerover: daar geen boot bouwen of verzetten
  const pirateBlocks = (S, e) => S.pirateAt(e.a) && S.pirateAt(e.b);

  // ---------- Dorp, stad, straat, boot ----------
  function build(S, { kind, id, seat }) {
    const isEdge = EDGE_KINDS.has(kind), have = S.build(id), setup = S.setup;
    const setupCity = Boolean(setup) && kind === "stad"; // Burchten en Barbaren: stad uit de opbouw komt op een lege plek
    const newTown = kind === "dorp" || setupCity;
    if (have && have.seat !== seat) return `Daar staat al iets van ${S.name(have.seat)}`;
    if (isEdge) {
      const e = S.edge(id);
      if (have) return `Daar ligt al ${NAMES[have.kind]}`; // een rand heeft een straat óf een boot
      if (kind === "boot" && !S.seaEdge(e)) return "Een boot komt op een rand aan of in zee";
      if (kind === "boot" && pirateBlocks(S, e)) return "De zeerover blokkeert die rand: daar geen boot";
      if (kind === "straat" && !S.landEdge(e)) return "Een straat komt op het land (of langs de kust)";
      if (kind === "straat" && S.wetEdge(e)) return "Die rand staat onder water: wacht tot de tsunami weg is";
    } else {
      if (S.knight(id)) return "Daar staat een ridder"; // eerst de ridder verplaatsen
      if (newTown && !S.land(id)) return "Onder de mist ligt nog niets: eerst ontdekken";
      // In de opbouw niet aan een vulkaan (later mag het, op eigen risico)
      if (setup && S.volcanoAt(id)) return "In de opbouw niet op een hoek van de vulkaan";
      if (setup && S.isleAt(id)) return "In de opbouw alleen op het thuiseiland";
      if (setup && S.rouletteAt(id)) return "In de opbouw niet aan de roulettetegel";
      if (kind === "stad" && !setupCity && have?.kind !== "dorp") return "Een stad komt op een eigen dorp";
      if (kind === "dorp" && have?.kind === "stad") return "Een stad kan geen dorp meer worden";
      if (have?.kind === kind) return `Daar staat al ${NAMES[kind]}`;
    }
    if (count(S, seat, kind) >= MAX[kind]) return `${S.name(seat)} heeft geen ${PLURAL[kind]} meer (max. ${MAX[kind]})`;
    // Afstandsregel: geen dorp direct naast een ander dorp of een stad (van wie dan ook), ook niet over een rand in zee
    if (newTown && !have) {
      const close = S.edges.filter((e) => e.a === id || e.b === id).map((e) => S.build(e.a === id ? e.b : e.a)).find(isTown);
      if (close) return `Te dicht bij ${close.kind === "stad" ? "de stad" : "het dorp"} van ${S.name(close.seat)}: minstens één rand ertussen`;
    }
    if (setup) return setupBuild(S, { kind, id, seat, isEdge, have });
    // Gewoon spel: alles moet aansluiten op het eigen wegennet
    if (kind === "straat" && !connects(S, S.edge(id), seat, kind)) return "Een straat moet aansluiten op een eigen straat, dorp of stad";
    if (kind === "boot" && !connects(S, S.edge(id), seat, kind)) return "Een boot moet aan een eigen dorp of stad aan zee liggen, of aan een eigen boot (niet aan een straat)";
    if (kind === "dorp" && !ownEdgesAt(S, id, seat).length) return "Een dorp moet aan een eigen straat of boot liggen";
    return null;
  }

  // Opbouw: precies de stukken die deze beurt moeten komen, elke straat of boot aan een dorp of stad van deze beurt.
  // Basis: alleen dorpen. Burchten en Barbaren: heen een dorp, terug een stad.
  function setupBuild(S, { kind, id, seat, isEdge, have }) {
    const need = S.setup;
    if (kind === "stad" && !need.stad) return S.bb ? "Deze opbouwbeurt zet je een dorp" : "In de opbouw alleen dorpen, straten en boten";
    if (kind === "dorp" && !need.dorp) return "Deze opbouwbeurt zet je een stad (kies Stad)";
    if (have) return "Daar staat al iets";
    const fresh = S.builds().filter((b) => b.seat === seat && b.turn === S.turn);
    if (kind === "dorp" && fresh.filter((b) => b.kind === "dorp").length >= need.dorp) return need.dorp === 1 ? "Het dorp staat er al" : "Beide dorpen staan er al";
    if (kind === "stad" && fresh.filter((b) => b.kind === "stad").length >= need.stad) return "De stad staat er al";
    if (!isEdge) return null;
    if (fresh.filter((b) => EDGE_KINDS.has(b.kind)).length >= need.ways) return need.ways === 1 ? "De straat of boot ligt er al" : "Beide straten/boten liggen er al";
    // Aan een dorp of stad van deze beurt dat nog geen straat of boot heeft
    const isFresh = (b) => Boolean(b) && b.seat === seat && b.turn === S.turn;
    const e = S.edge(id);
    if ([e.a, e.b].some((vid) => isFresh(S.build(vid)) && !ownEdgesAt(S, vid, seat).some((x) => isFresh(S.build(x.id))))) return null;
    if (!fresh.some(isTown)) return need.dorp ? "Zet eerst het dorp" : "Zet eerst de stad";
    const where = need.dorp && need.stad ? "het nieuwe dorp of de nieuwe stad" : need.dorp ? "het nieuwe dorp" : "de nieuwe stad";
    return `De ${kind} moet aan ${where} liggen`;
  }

  // Boot verzetten, eerste helft: mag deze boot weg? Eén per beurt, aan het open einde, niet van deze beurt.
  function lift(S, id, seat) {
    if (!playing(S)) return "Boten verzetten kan pas na de opbouw";
    const b = S.build(id), e = S.edge(id);
    if (!e || b?.kind !== "boot") return "Kies eerst een eigen boot";
    if (b.seat !== seat) return `Alleen boten van ${S.name(seat)} (aan de beurt)`;
    if (S.shipMoved) return "Er is deze beurt al een boot verzet";
    if (b.turn === S.turn) return "Een boot van deze beurt mag nog niet verzet worden";
    if (!openEnd(S, e, seat)) return "Alleen een boot aan het open einde van een vaarroute";
    if (pirateBlocks(S, e)) return "Deze boot ligt aan de ketting van de zeerover en kan niet verzet worden";
    return null;
  }
  // Boot verzetten: de nieuwe plek volgt de gewone regels voor een boot (zonder de boot zelf mee te tellen)
  function move(S, { from, to, seat }) {
    const no = lift(S, from, seat);
    if (no) return no;
    const e = S.edge(to);
    if (!e || to === from) return "Kies een nieuwe plek voor de boot";
    if (S.build(to)) return `Daar ligt al ${NAMES[S.build(to).kind]}`;
    if (!S.seaEdge(e)) return "Een boot komt op een rand aan of in zee";
    if (pirateBlocks(S, e)) return "De zeerover blokkeert die rand";
    if (!connects(S, e, seat, "boot", from)) return "De boot moet aan een eigen boot of een eigen dorp/stad aan zee komen";
    return null;
  }

  // Eigen straten en boten die (via stukken van dezelfde soort) aan een eigen dorp of stad vastzitten
  function anchored(S, seat) {
    const own = S.edges.filter((e) => { const b = S.build(e.id); return b && b.seat === seat; });
    const found = new Set();
    for (let grew = true; grew;) {
      grew = false;
      for (const e of own) {
        if (found.has(e.id)) continue;
        const kind = S.build(e.id).kind;
        if (![e.a, e.b].some((vid) => S.build(vid)?.seat === seat
          || (!foreignAt(S, vid, seat) && ownEdgesAt(S, vid, seat, kind, e.id).some((x) => found.has(x.id))))) continue;
        found.add(e.id);
        grew = true;
      }
    }
    return found;
  }

  // Zou er iets los komen te liggen als stuk `id` weggaat? Alleen wat nu wel vastzit telt.
  function holdsOthers(S, id, seat) {
    const after = { ...S, build: (x) => (x === id ? undefined : S.build(x)) };
    const was = anchored(S, seat), still = anchored(after, seat);
    for (const e of S.edges) {
      const b = S.build(e.id);
      if (!b || b.seat !== seat || e.id === id) continue;
      if (was.has(e.id) && !still.has(e.id)) return true;
      if (connects(S, e, seat, b.kind) && !connects(after, e, seat, b.kind)) return true;
    }
    const e = S.edge(id);
    if (!e) return false;
    return [e.a, e.b].some((vid) => {
      if (ownEdgesAt(after, vid, seat).length) return false;
      if (S.knight(vid)?.seat === seat) return true;
      // Een dorp van een eerdere beurt lag er al voordat deze straat kwam, dat mag dus zonder
      const town = S.build(vid);
      return isTown(town) && town.seat === seat && (town.from ?? town).turn === S.turn;
    });
  }

  // Weghalen: alleen wat deze beurt gebouwd is, nog niets in gang heeft gezet en niets anders vasthoudt
  function remove(S, { id, seat }) {
    const b = S.build(id);
    if (!b) return "Daar staat niets";
    if (b.seat !== seat) return `Alleen stukken van ${S.name(seat)} (aan de beurt)`;
    if (b.turn !== S.turn) return S.setup ? "In de opbouw alleen stukken van deze beurt" : "Alleen stukken die deze beurt gebouwd zijn";
    if (b.explored) return `Deze ${NAMES[b.kind].replace("een ", "")} heeft mist ontdekt en blijft liggen`;
    if (b.found) return "Deze boot heeft een schat gevonden en blijft liggen";
    if (S.metro(id)) return "Op deze stad staat een metropool: gebruik Terug";
    // In de opbouw gaat de straat vanzelf mee met zijn dorp, en een stad wordt eerst weer het dorp dat er stond
    if (!S.setup && !b.from && holdsOthers(S, id, seat)) return "Haal eerst weg wat eraan vastzit";
    return null;
  }

  // Stadsmuur om een eigen stad, of (remove, of nog eens dezelfde stad) een muur van deze beurt weer weg
  function wall(S, { id, seat, remove: off = false }) {
    if (!S.bb) return "Stadsmuren horen bij Burchten en Barbaren";
    if (!playing(S)) return "Muren bouwen kan pas na de opbouw";
    const b = S.build(id);
    if (b?.kind !== "stad") return "Een muur komt om een stad";
    if (b.seat !== seat) return `Alleen om steden van ${S.name(seat)} (aan de beurt)`;
    if (off || b.wall != null) return b.wall === S.turn ? null : off ? "Alleen een muur van deze beurt" : "Deze stad heeft al een muur";
    if (wallCount(S, seat) >= WALL_MAX) return `${S.name(seat)} heeft geen muren meer (max. ${WALL_MAX})`;
    return null;
  }

  // ---------- Ridders ----------
  // Hoekpunten die een ridder van `seat` vanaf `from` over eigen straten en boten bereikt. Een dorp, stad of ridder
  // van een ander is een eindpunt (daar kan hij wegduwen), maar hij komt er niet langs.
  function reach(S, from, seat) {
    const own = S.edges.filter((e) => S.build(e.id)?.seat === seat);
    const seen = new Set([from]), queue = [from];
    while (queue.length) {
      const v = queue.shift();
      if (v !== from && foreignAt(S, v, seat)) continue;
      for (const e of own) {
        if (e.a !== v && e.b !== v) continue;
        const w = e.a === v ? e.b : e.a;
        if (!seen.has(w)) { seen.add(w); queue.push(w); }
      }
    }
    seen.delete(from);
    return seen;
  }
  // Lege hoekpunten waar een weggeduwde ridder van `seat` (vanaf `from`) heen kan
  const refuge = (S, from, seat) => [...reach(S, from, seat)].filter((v) => free(S, v) && S.land(v));

  // action: build, remove, activate, promote, move (id → to), chase (target "pirate" of de struikrover), relocate (→ to)
  function knight(S, { action, id, to, target, seat }) {
    if (!S.bb) return "Ridders horen bij Burchten en Barbaren";
    if (!playing(S)) return "Ridders pas na de opbouw";
    if (action === "relocate") {
      if (!S.pending) return "Er hoeft geen ridder neergezet te worden";
      return S.pending.options.includes(to) && free(S, to) ? null : "Kies een lege plek aan het wegennet van die speler";
    }
    if (S.pending) return `Zet eerst de weggeduwde ridder van ${S.name(S.pending.seat)} neer`;
    const none = (l) => `${S.name(seat)} heeft geen ${KNIGHT_NAMES[l]} ridders meer (max. ${KNIGHT_PER_LEVEL})`;
    if (action === "build") {
      if (!S.land(id)) return "Een ridder komt op een hoekpunt op het land";
      if (!free(S, id)) return "Daar staat al iets";
      if (!ownEdgesAt(S, id, seat).length) return "Een ridder moet aan een eigen straat staan";
      return knightCount(S, seat, 1) >= KNIGHT_PER_LEVEL ? none(1) : null;
    }
    const k = S.knight(id);
    if (!k) return "Tik op een ridder";
    if (k.seat !== seat) return `Alleen ridders van ${S.name(seat)} (aan de beurt)`;
    if (action === "remove") return k.turn === S.turn ? null : "Alleen een ridder die deze beurt gebouwd is";
    if (action === "activate") return k.a ? "Deze ridder is al actief" : null;
    if (action === "promote") {
      if (k.l >= 3) return "Deze ridder is al machtig";
      if (k.prom === S.turn) return "Een ridder promoveert één keer per beurt";
      // Machtig kan pas met de burcht: politiek (blauw) niveau 3
      if (k.l === 2 && S.politics(seat) < 3) return "Een machtige ridder kan pas met politiek niveau 3";
      return knightCount(S, seat, k.l + 1) >= KNIGHT_PER_LEVEL ? none(k.l + 1) : null;
    }
    // Inzetten: alleen een actieve ridder die niet deze beurt geactiveerd is
    if (!k.a) return "Alleen een actieve ridder kan iets doen";
    if (k.act === S.turn) return "Deze ridder is deze beurt geactiveerd: pas volgende beurt inzetten";
    if (action === "chase") {
      if (S.roverBusy) return "De struikrover of zeerover wordt al verzet";
      if (target === "pirate") return S.pirateAt(id) ? null : "De ridder staat niet aan het zeevak van de zeerover";
      return S.roverAt(id) ? null : "De ridder staat niet aan de tegel van de struikrover";
    }
    if (action !== "move") return "Onbekende actie";
    if (!to || to === id) return "Kies een nieuwe plek voor de ridder";
    if (!S.land(to)) return "Een ridder komt op een hoekpunt op het land";
    if (!reach(S, id, seat).has(to)) return "Alleen over eigen straten naar die plek";
    const other = S.knight(to);
    if (other?.seat === seat) return "Daar staat al een eigen ridder";
    if (other) return other.l < k.l ? null : "Alleen een zwakkere ridder kan weggeduwd worden";
    return S.build(to) ? "Daar staat al iets" : null;
  }

  // ---------- Getal van een tegel aanpassen (host, instellingen) ----------
  // Zonder n: mag deze tegel een ander getal krijgen? Met n: mag het dit getal worden? Een 6 of 8 nooit naast een 6 of 8.
  const NUMBERS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12];
  const hot = (n) => n === 6 || n === 8;
  function touching(a, b) { // buurtegels, aan de id's "q,r" te zien
    const [q, r] = a.split(",").map(Number), [q2, r2] = b.split(",").map(Number), dq = q - q2, dr = r - r2;
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 1;
  }
  const fits = (t, n) => (t.terrain !== "roulette" && t.terrain !== "dwaalbos") || (n >= 4 && n <= 10); // roulettetegel en Dwaalbos hebben altijd 4 t/m 10 (ook voor de Uitvinder)
  const fitsText = (t) => `${t.terrain === "dwaalbos" ? "Het Dwaalbos" : "De roulettetegel"} heeft een getal van 4 tot en met 10`;
  function number(S, { id, n = null }) {
    const t = S.tiles().find((o) => o.id === id);
    if (!t || t.number == null) return "Op deze tegel ligt geen getal";
    if (S.broken === id) return "Die tegel is kapotgeschoten: wacht tot hij weer heel is";
    if (n === null) return null;
    if (!NUMBERS.includes(n)) return "Kies een getal van 2 tot en met 12, geen 7";
    if (!fits(t, n)) return fitsText(t);
    if (hot(n) && S.tiles().some((o) => hot(o.number) && touching(o.id, id))) return "Er ligt al een 6 of 8 naast deze tegel";
    return null;
  }

  return { EDGE_KINDS, NAMES, NUMBERS, MAX, WALL_MAX, KNIGHT_PER_LEVEL, KNIGHT_NAMES,
    build, lift, move, remove, wall, knight, number, fits, fitsText,
    connects, wayOpen, ownEdgesAt, reach, refuge, free, count, knightCount, foreignAt };
})();
