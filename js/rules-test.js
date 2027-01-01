// Tests voor de bouwregels (js/rules.js). Open tests.html met een dubbelklik: groen = goed, rood = de regel doet iets anders.
// Nieuwe regel of een fout gevonden? Zet er hier een regel bij: test("wat er moet gebeuren", uitkomst, "deel van de melding")
// of zonder derde argument als het gewoon mag.
//
// Het echte standaardbord; plekken worden op naam gezocht: V[0], V[1], ... is een wandeling langs hoekpunten in het
// binnenland met de randen E[0] (van V[0] naar V[1]), E[1], ... De kust gaat net zo met C[] en K[].
(() => {
  const model = Board.createModel();
  const edges = [...model.edges, ...model.seaEdges];
  const vertex = new Map([...model.vertices, ...model.seaVertices].map((v) => [v.id, v]));
  const edge = new Map(edges.map((e) => [e.id, e]));
  const other = (e, v) => (e.a === v ? e.b : e.a);
  const at = (v, list) => list.filter((e) => e.a === v || e.b === v);

  // Wandeling van n randen uit `list` vanaf hoekpunt v, zonder ergens twee keer te komen
  function walk(v, list, n, V = [v], E = []) {
    if (E.length === n) return { V, E };
    for (const e of at(v, list)) {
      const w = other(e, v);
      if (V.includes(w)) continue;
      const r = walk(w, list, n, [...V, w], [...E, e.id]);
      if (r) return r;
    }
    return null;
  }
  const inland = model.edges.filter((e) => e.tileIds.length === 2), coast = model.edges.filter((e) => e.tileIds.length === 1);
  const middle = model.vertices.find((v) => v.tileIds.length === 3 && v.tileIds.includes("0,0"));
  const { V, E } = walk(middle.id, inland, 5);
  const { V: C, E: K } = walk(coast[0].a, coast, 6);
  const branch = at(V[1], inland).find((e) => !E.includes(e.id)).id; // zijtak bij V[1]
  const open = model.seaEdges[0].id;                                 // rand in open zee

  // ---------- Een stand maken ----------
  const NAMES = { a: "Anna", b: "Bram" };
  function stand({ builds = {}, knights = {}, ...rest } = {}) {
    const B = new Map(Object.entries(builds)), K2 = new Map(Object.entries(knights));
    return { bb: true, phase: "rolled", turn: 5, setup: null, edges, edge: (id) => edge.get(id),
      seaEdge: (e) => e.sea || e.tileIds.length < 2, landEdge: (e) => !e.sea, wetEdge: () => false,
      land: (v) => vertex.get(v)?.tileIds.length > 0, volcanoAt: () => false, rouletteAt: () => false, isleAt: () => false, pirateAt: () => false, roverAt: () => false,
      build: (id) => B.get(id), builds: () => [...B.values()], knight: (id) => K2.get(id), knights: () => [...K2.values()],
      pending: null, roverBusy: false, shipMoved: false, metro: () => false, politics: () => 0, name: (s) => NAMES[s], ...rest };
  }
  const p = (kind, seat = "a", more = {}) => ({ kind, seat, turn: 1, ...more }); // stuk uit een eerdere beurt
  const k = (l, seat = "a", more = {}) => ({ seat, l, a: true, turn: 1, ...more });
  const list = (n, kind, more) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`los${i}`, p(kind, "a", more)]));

  let good = 0, bad = 0;
  const line = (cls, text) => { const d = document.createElement(cls === "h2" ? "h2" : "div"); if (cls !== "h2") d.className = cls; d.textContent = text; document.getElementById("out").append(d); };
  function test(name, got, want = null) {
    const ok = want === null ? got === null : typeof got === "string" && got.includes(want);
    ok ? good++ : bad++;
    line(ok ? "ok" : "bad", ok ? name : `${name}: verwacht ${want === null ? "mag" : `"${want}"`}, kreeg ${got === null ? "mag" : `"${got}"`}`);
  }
  const build = (s, kind, id, seat = "a") => Rules.build(stand(s), { kind, id, seat });
  const knight = (s, action, id, to, target) => Rules.knight(stand(s), { action, id, to, target, seat: "a" });

  // ---------- Samenwerken ----------
  line("h2", "Samenwerken (De Draak van Gennep)");
  const isle = { isleAt: (v) => v === V[0] }, opening = { phase: "setup", setup: { dorp: 1, stad: 0, ways: 1 } };
  test("in de opbouw niet op het vuureiland", build({ ...isle, ...opening }, "dorp", V[0]), "thuiseiland");
  test("in de opbouw wel op het thuiseiland", build({ ...isle, ...opening }, "dorp", V[2]));
  test("later wel op het vuureiland", build({ ...isle, builds: { [E[0]]: p("boot") } }, "dorp", V[0]));

  // ---------- Straat ----------
  line("h2", "Straat");
  test("aan een eigen dorp", build({ builds: { [V[0]]: p("dorp") } }, "straat", E[0]));
  test("aan een eigen straat", build({ builds: { [E[0]]: p("straat") } }, "straat", E[1]));
  test("los op het bord mag niet", build({}, "straat", E[0]), "aansluiten");
  test("een dorp van een ander onderbreekt", build({ builds: { [E[0]]: p("straat"), [V[1]]: p("dorp", "b") } }, "straat", E[1]), "aansluiten");
  test("een ridder van een ander onderbreekt", build({ builds: { [E[0]]: p("straat") }, knights: { [V[1]]: k(1, "b") } }, "straat", E[1]), "aansluiten");
  test("een eigen ridder onderbreekt niet", build({ builds: { [E[0]]: p("straat") }, knights: { [V[1]]: k(1) } }, "straat", E[1]));
  test("niet direct aan een eigen boot", build({ builds: { [K[0]]: p("boot") } }, "straat", K[1]), "aansluiten");
  test("niet in open zee", build({}, "straat", open), "op het land");
  const wet = (...ids) => (e) => e.tileIds.length === 2 && e.tileIds.every((id) => ids.includes(id)); // tsunami
  const [wetA, wetB] = edge.get(E[0]).tileIds;
  test("niet tussen twee tegels onder water", build({ builds: { [V[0]]: p("dorp") }, wetEdge: wet(wetA, wetB) }, "straat", E[0]), "onder water");
  test("wel aan de rand van het water", build({ builds: { [V[0]]: p("dorp") }, wetEdge: wet(wetA) }, "straat", E[0]));
  test("wel langs de kust van een natte tegel", build({ builds: { [C[0]]: p("dorp") }, wetEdge: wet(...edge.get(K[0]).tileIds) }, "straat", K[0]));
  test("niet op een andere straat", build({ builds: { [E[0]]: p("straat", "b") } }, "straat", E[0]), "Bram");
  test("vijftien is het maximum", build({ builds: { [V[0]]: p("dorp"), ...list(15, "straat") } }, "straat", E[0]), "geen straten meer");

  line("h2", "Dorp en stad");
  test("aan een eigen straat", build({ builds: { [E[0]]: p("straat") } }, "dorp", V[0]));
  test("aan een eigen boot", build({ builds: { [K[0]]: p("boot") } }, "dorp", C[0]));
  test("zonder eigen straat niet", build({ builds: { [E[0]]: p("straat", "b") } }, "dorp", V[0]), "eigen straat of boot");
  test("niet naast een dorp van een ander", build({ builds: { [E[0]]: p("straat"), [V[1]]: p("dorp", "b") } }, "dorp", V[0]), "Te dicht bij het dorp van Bram");
  test("niet naast een eigen stad", build({ builds: { [E[0]]: p("straat"), [V[1]]: p("stad") } }, "dorp", V[0]), "Te dicht bij de stad");
  test("ook niet naast een dorp over een rand in zee", build({ builds: { [E[0]]: p("straat"), [C[0]]: p("dorp", "b") },
    edges: [...edges, { id: "zee", a: V[0], b: C[0], sea: true }] }, "dorp", V[0]), "Te dicht bij het dorp van Bram");
  test("twee randen verder wel", build({ builds: { [E[0]]: p("straat"), [E[1]]: p("straat"), [V[2]]: p("dorp") } }, "dorp", V[0]));
  test("niet op een ridder", build({ builds: { [E[0]]: p("straat") }, knights: { [V[0]]: k(1) } }, "dorp", V[0]), "ridder");
  test("niet onder de mist", build({ builds: { [E[0]]: p("straat") }, land: () => false }, "dorp", V[0]), "mist");
  test("na de opbouw wel aan de roulettetegel", build({ builds: { [E[0]]: p("straat") }, rouletteAt: () => true }, "dorp", V[0]));
  test("na de opbouw wel aan de vulkaan", build({ builds: { [E[0]]: p("straat") }, volcanoAt: () => true }, "dorp", V[0]));
  test("stad op een eigen dorp", build({ builds: { [V[0]]: p("dorp") } }, "stad", V[0]));
  test("stad niet op een lege plek", build({ builds: { [E[0]]: p("straat") } }, "stad", V[0]), "eigen dorp");
  test("stad niet op andermans dorp", build({ builds: { [V[0]]: p("dorp", "b") } }, "stad", V[0]), "Bram");
  test("vier steden is het maximum", build({ builds: { [V[0]]: p("dorp"), ...list(4, "stad") } }, "stad", V[0]), "geen steden meer");
  test("stad mag ook als alle vijf dorpen op zijn", build({ builds: { [V[0]]: p("dorp"), ...list(4, "dorp") } }, "stad", V[0]));

  line("h2", "Boot");
  test("aan een eigen dorp aan zee", build({ builds: { [C[0]]: p("dorp") } }, "boot", K[0]));
  test("aan een eigen boot", build({ builds: { [K[0]]: p("boot") } }, "boot", K[1]));
  test("niet direct aan een straat", build({ builds: { [K[0]]: p("straat") } }, "boot", K[1]), "niet aan een straat");
  test("niet in het binnenland", build({ builds: { [V[0]]: p("dorp") } }, "boot", E[0]), "in zee");
  test("niet aan het vak van de zeerover", build({ builds: { [C[0]]: p("dorp") }, pirateAt: () => true }, "boot", K[0]), "zeerover");
  test("één hoek aan het vak van de zeerover mag", build({ builds: { [C[0]]: p("dorp") }, pirateAt: (v) => v === C[0] }, "boot", K[0]));

  line("h2", "Boot verzetten");
  const row = { [C[0]]: p("dorp"), [K[0]]: p("boot"), [K[1]]: p("boot") }; // dorp, boot, boot
  const move = (from, to, s = {}) => Rules.move(stand({ builds: row, ...s }), { from, to, seat: "a" });
  test("de laatste boot van de reeks", move(K[1], at(C[1], model.seaEdges)[0]?.id ?? K[1]));
  test("niet onder een eigen ridder weg", move(K[1], K[3], { knights: { [C[2]]: k(1) } }), "open einde");
  test("wel als er een ridder van een ander staat", move(K[1], at(C[1], model.seaEdges)[0]?.id ?? K[1], { knights: { [C[2]]: k(1, "b") } }));
  test("niet de middelste", move(K[0], K[2]), "open einde");
  test("niet los van de reeks", move(K[1], K[3]), "eigen boot of een eigen dorp");
  test("niet aan zichzelf vast", move(K[1], K[2]), "eigen boot of een eigen dorp");
  test("één keer per beurt", move(K[1], K[2], { shipMoved: true }), "al een boot verzet");
  test("niet een boot van deze beurt", move(K[1], K[2], { builds: { ...row, [K[1]]: p("boot", "a", { turn: 5 }) } }), "deze beurt");
  test("niet uit de ketting van de zeerover", move(K[1], K[2], { pirateAt: (v) => v === C[1] || v === C[2] }), "ketting");
  test("niet andermans boot", move(K[1], K[2], { builds: { [K[1]]: p("boot", "b") } }), "Anna");

  line("h2", "Opbouw");
  const now = (kind) => p(kind, "a", { turn: 5 });
  const first = { phase: "setup", setup: { dorp: 1, stad: 0, ways: 1 } }, back = { phase: "setup", setup: { dorp: 0, stad: 1, ways: 1 } };
  test("dorp op een lege plek", build(first, "dorp", V[0]));
  test("maar één dorp", build({ ...first, builds: { [V[0]]: now("dorp") } }, "dorp", V[3]), "staat er al");
  test("niet aan de vulkaan", build({ ...first, volcanoAt: () => true }, "dorp", V[0]), "vulkaan");
  test("niet aan de roulettetegel", build({ ...first, rouletteAt: () => true }, "dorp", V[0]), "roulette");
  test("ook geen stad aan de roulettetegel", build({ ...back, rouletteAt: () => true }, "stad", V[0]), "roulette");
  test("de afstandsregel geldt ook", build({ ...first, builds: { [V[1]]: p("dorp", "b") } }, "dorp", V[0]), "Te dicht");
  test("eerst het dorp, dan de straat", build(first, "straat", E[0]), "Zet eerst het dorp");
  test("straat aan het nieuwe dorp", build({ ...first, builds: { [V[0]]: now("dorp") } }, "straat", E[0]));
  test("straat niet aan het oude dorp", build({ ...first, builds: { [V[0]]: p("dorp"), [V[3]]: now("dorp") } }, "straat", E[0]), "nieuwe dorp");
  test("terug komt er een stad", build(back, "stad", V[0]));
  test("terug geen dorp", build(back, "dorp", V[0]), "een stad");
  test("laatste speler: elk zijn eigen straat", build({ phase: "setup", setup: { dorp: 1, stad: 1, ways: 2 },
    builds: { [V[1]]: now("dorp"), [V[4]]: now("stad"), [E[0]]: now("straat") } }, "straat", branch), "moet aan");
  test("ridders pas na de opbouw", knight(first, "build", V[0]), "na de opbouw");

  line("h2", "Weghalen en muren");
  const remove = (b, s = {}) => Rules.remove(stand({ builds: { x: b }, ...s }), { id: "x", seat: "a" });
  test("een stuk van deze beurt", remove(now("straat")));
  test("niet van een eerdere beurt", remove(p("straat")), "deze beurt");
  test("niet van een ander", remove({ ...now("straat"), seat: "b" }), "Anna");
  test("niet als er mist mee ontdekt is", remove({ ...now("boot"), explored: true }), "Deze boot heeft mist ontdekt");
  test("niet met een metropool", remove(now("stad"), { metro: () => true }), "metropool");
  const off = (id, builds, s = {}) => Rules.remove(stand({ builds, ...s }), { id, seat: "a" });
  const LOOSE = "Haal eerst weg";
  const chain = { [V[0]]: p("dorp"), [E[0]]: now("straat"), [E[1]]: now("straat"), [E[2]]: now("straat") };
  test("de laatste straat van de rij", off(E[2], chain));
  test("niet de eerste: dan ligt de rest los", off(E[0], chain), LOOSE);
  test("niet de middelste", off(E[1], chain), LOOSE);
  test("wel als de rest ook aan de andere kant vastzit", off(E[1], { ...chain, [V[3]]: p("dorp") }));
  test("niet onder een eigen ridder weg", off(E[0], { [V[0]]: p("dorp"), [E[0]]: now("straat") }, { knights: { [V[1]]: k(1) } }), LOOSE);
  test("wel als er een ridder van een ander staat", off(E[0], { [V[0]]: p("dorp"), [E[0]]: now("straat") }, { knights: { [V[1]]: k(1, "b") } }));
  test("niet onder een nieuw dorp weg", off(E[1], { [V[0]]: p("dorp"), [E[0]]: p("straat"), [E[1]]: now("straat"), [V[2]]: now("dorp") }), LOOSE);
  test("ook niet als dat dorp al een stad is", off(E[1], { [V[0]]: p("dorp"), [E[0]]: p("straat"), [E[1]]: now("straat"), [V[2]]: { ...now("stad"), from: now("dorp") } }), LOOSE);
  test("wel bij een dorp dat er al lag", off(E[0], { [V[0]]: p("dorp"), [E[0]]: now("straat") }));
  test("een dorp aan het eind van de straat", off(V[1], { [V[0]]: p("dorp"), [E[0]]: p("straat"), [V[1]]: now("dorp") }));
  test("niet een dorp waar een boot aan ligt", off(C[1], { [C[0]]: p("dorp"), [K[0]]: p("straat"), [C[1]]: now("dorp"), [K[1]]: now("boot") }), LOOSE);
  test("die stad wel: dan staat er weer een dorp", off(C[1], { [C[0]]: p("dorp"), [K[0]]: p("straat"), [C[1]]: { ...now("stad"), from: now("dorp") }, [K[1]]: now("boot") }));
  test("in de opbouw mag de straat gewoon weg", off(E[0], { [V[0]]: now("dorp"), [E[0]]: now("straat") }, first));
  const open1 = (s) => Rules.wayOpen(stand(s), edge.get(E[0]), "a");
  test("Gezant: straat met een open kant", open1({ builds: { [V[0]]: p("dorp"), [E[0]]: p("straat") } }) ? null : "dicht");
  test("Gezant: niet als de eigen ridder erop staat", open1({ builds: { [V[0]]: p("dorp"), [E[0]]: p("straat") }, knights: { [V[1]]: k(1) } }) ? null : "dicht", "dicht");
  const wall = (b, off) => Rules.wall(stand({ builds: b }), { id: "x", seat: "a", remove: off });
  test("muur om een eigen stad", wall({ x: p("stad") }));
  test("geen muur om een dorp", wall({ x: p("dorp") }), "om een stad");
  test("geen tweede muur", wall({ x: p("stad", "a", { wall: 2 }) }), "al een muur");
  test("muur van deze beurt mag weer weg", wall({ x: p("stad", "a", { wall: 5 }) }, true));
  test("drie muren is het maximum", wall({ x: p("stad"), ...list(3, "stad", { wall: 1 }) }), "geen muren meer");

  line("h2", "Ridders");
  const road = { [E[0]]: p("straat"), [E[1]]: p("straat"), [E[2]]: p("straat") };
  test("bouwen aan een eigen straat", knight({ builds: road }, "build", V[0]));
  test("bouwen zonder straat niet", knight({}, "build", V[0]), "eigen straat");
  test("twee gewone is het maximum", knight({ builds: road, knights: { x: k(1), y: k(1) } }, "build", V[0]), "geen gewone ridders meer");
  test("verplaatsen over eigen straten", knight({ builds: road, knights: { [V[0]]: k(1) } }, "move", V[0], V[3]));
  test("niet verder dan de straat", knight({ builds: road, knights: { [V[0]]: k(1) } }, "move", V[0], V[4]), "eigen straten");
  test("niet langs een vreemde ridder", knight({ builds: road, knights: { [V[0]]: k(3), [V[1]]: k(1, "b") } }, "move", V[0], V[2]), "eigen straten");
  test("een zwakkere wegduwen", knight({ builds: road, knights: { [V[0]]: k(2), [V[2]]: k(1, "b") } }, "move", V[0], V[2]));
  test("een even sterke niet", knight({ builds: road, knights: { [V[0]]: k(2), [V[2]]: k(2, "b") } }, "move", V[0], V[2]), "zwakkere");
  test("inactief kan niets", knight({ builds: road, knights: { [V[0]]: k(1, "a", { a: false }) } }, "move", V[0], V[2]), "actieve");
  test("net geactiveerd kan nog niets", knight({ builds: road, knights: { [V[0]]: k(1, "a", { act: 5 }) } }, "move", V[0], V[2]), "volgende beurt");
  test("één promotie per beurt", knight({ knights: { x: k(1, "a", { prom: 5 }) } }, "promote", "x"), "één keer");
  test("machtig pas met politiek 3", knight({ knights: { x: k(2) } }, "promote", "x"), "politiek");
  test("machtig met politiek 3", knight({ knights: { x: k(2) }, politics: () => 3 }, "promote", "x"));
  test("struikrover verjagen", knight({ knights: { x: k(1) }, roverAt: () => true }, "chase", "x"));
  test("te ver van de struikrover", knight({ knights: { x: k(1) } }, "chase", "x"), "struikrover");
  test("zeerover verjagen", knight({ knights: { x: k(1) }, pirateAt: () => true }, "chase", "x", null, "pirate"));
  test("eerst de weggeduwde ridder neerzetten", knight({ builds: road, pending: { seat: "b", options: [V[2]] } }, "build", V[0]), "weggeduwde ridder van Bram");
  test("weggeduwde ridder op een vrije plek", knight({ pending: { seat: "b", options: [V[2]] } }, "relocate", null, V[2]));

  line("h2", "Getal van een tegel");
  const number = (nums, id, n, more = {}) => Rules.number(stand({ tiles: () => Object.entries(nums).map(([id, number]) => ({ id, number })), broken: null, ...more }), { id, n });
  test("een gewoon getal", number({ "0,0": 4, "1,0": 6 }, "0,0", 9));
  test("een 6 zonder 6 of 8 ernaast", number({ "0,0": 4, "1,0": 5, "2,0": 8 }, "0,0", 6));
  test("een 6 naast een 8 niet", number({ "0,0": 4, "1,-1": 8 }, "0,0", 6), "6 of 8 naast");
  test("een 8 naast een 8 niet", number({ "0,0": 4, "0,1": 8 }, "0,0", 8), "6 of 8 naast");
  test("schuin ertegenover is geen buur", number({ "0,0": 4, "1,1": 8 }, "0,0", 6));
  test("een 6 mag zelf een 8 worden", number({ "0,0": 6, "1,0": 5 }, "0,0", 8));
  const wheel = (n) => number({}, "0,0", n, { tiles: () => [{ id: "0,0", number: 5, terrain: "roulette" }] });
  test("een 10 op de roulettetegel", wheel(10));
  test("geen 3 op de roulettetegel", wheel(3), "4 tot en met 10");
  test("geen 11 op de roulettetegel", wheel(11), "4 tot en met 10");
  const forest = (n) => number({}, "0,0", n, { tiles: () => [{ id: "0,0", number: 5, terrain: "dwaalbos" }] });
  test("een 4 op het Dwaalbos", forest(4));
  test("geen 2 op het Dwaalbos", forest(2), "Het Dwaalbos heeft een getal van 4 tot en met 10");
  test("geen 12 op het Dwaalbos", forest(12), "4 tot en met 10");
  test("geen 7", number({ "0,0": 4 }, "0,0", 7), "geen 7");
  test("een tegel zonder getal niet", number({ "0,0": null }, "0,0", 5), "geen getal");
  test("een kapotgeschoten tegel niet", number({ "0,0": 4 }, "0,0", 5, { broken: "0,0" }), "kapotgeschoten");

  const sum = document.getElementById("sum");
  sum.className = bad ? "bad" : "ok";
  sum.textContent = bad ? `${bad} van de ${good + bad} tests gaan fout` : `Alle ${good} tests goed`;
  document.title = `${bad ? `✗ ${bad} fout` : "✓ goed"} · bouwregels`;
  window.testResult = { good, bad };
})();
