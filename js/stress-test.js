// Stresstest: n worpen achter elkaar met de echte spelflow (dobbelen → stenen → lichtdans → kaarten → beurt eindigen
// → beurtwissel) en meten of de GPU het volhoudt. Bedoeld voor de beamerlaptop (Intel Iris Xe crashte vroeger bij
// zee + de oude 3D-dobbelstenen in WebGL samen).
//
// Starten:  index.html?zee=video&stresstest=100   (of in de console: StressTest.run(100))
// Burchten en Barbaren (uitbreiding in de instellingen): drie stenen, Noormannenschip + aanvallen, kaartruggen na een
// poort; na een 7 (na de eerste aanval) wordt de struikrover of de zeerover echt verzet. Per worp ook gebeurtenis,
// plek van de Noormannen en of er een aanval was. Meer aanvallen: Barbarians.debug.ship = true.
// Stoppen:  StressTest.stop()
// Uitslag:  StressTest.report()  — ook na een crash/herladen, want elke worp wordt in localStorage bewaard.
//
// Zonder lopend spel start de test zelf een testbord (geen telefoons nodig). Bij de videozee wacht hij eerst in het
// menu tot beide zeevideo's klaar zijn, zodat het spel draait zoals bedoeld (zee = video).
// Voortgang staat in de tabtitel ("Stresstest 37/100") en in de console; op het bord zelf komt geen tekst.
const StressTest = (() => {
  const KEY = "hexbord-stresstest";
  let running = false, stopAsked = false;
  let losses = [];       // webglcontextlost/-restored-meldingen
  let gaps = [];         // frametijden (ms) sinds de vorige meting
  let rafId = 0, lastFrame = 0;
  let diceResults = 0;
  let title = "";

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(test, maxMs, step = 100) {
    const t0 = performance.now();
    while (!test()) {
      if (stopAsked || performance.now() - t0 > maxMs) return false;
      await sleep(step);
    }
    return true;
  }

  // ---------- Meten ----------
  function canvasName(el) {
    if (el.id === "sea") return "zee";
    return el.id || "canvas";
  }
  function onLost(e) {
    const name = canvasName(e.target);
    // Bewust: de videozee geeft zijn context zelf vrij
    const meant = name === "zee" && Sea.debug.info().released;
    losses.push({ t: Date.now(), canvas: name, type: e.type, meant });
    if (!meant) console.warn(`Stresstest: WebGL ${e.type === "webglcontextlost" ? "KWIJT" : "terug"} (${name})`);
  }
  function watchFrames(now) {
    if (lastFrame) gaps.push(now - lastFrame);
    lastFrame = now;
    rafId = requestAnimationFrame(watchFrames);
  }
  function frameStats() {
    const g = gaps; gaps = [];
    if (!g.length) return { fps: 0, maxMs: 0, hitches: 0 };
    const total = g.reduce((a, b) => a + b, 0);
    return { fps: Math.round((g.length * 1000) / total), maxMs: Math.round(Math.max(...g)), hitches: g.filter((x) => x > 100).length };
  }
  function gpuState() {
    const sea = Sea.debug.info();
    return {
      zee: sea.front === "lite" ? "licht" : sea.front === "video" ? "video" : document.body.classList.contains("sea-fallback") ? "WEG" : "live",
      zeeWebGL: sea.gl,
    };
  }

  // ---------- Bewaren ----------
  function save(data) { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* vol */ } }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }

  // ---------- Spel klaarzetten ----------
  async function ensureGame() {
    if (gameStarted) return true;
    if (Sea.mode === "video") {
      console.info("Stresstest: wachten tot de zeevideo's klaar zijn (max. 3 min)…");
      const ready = () => { const s = Sea.debug.info(); return s.clips.open?.valid && s.clips.shore?.valid && !s.recording; };
      if (!(await until(ready, 180000, 500))) console.warn("Stresstest: zeevideo's niet op tijd klaar, toch beginnen");
    }
    withPhones = false; // testbord: startposities automatisch, dobbelknop op het bord
    applyConfig(Settings.getConfig());
    newBoard(); // met de uitbreiding uit de instellingen (Burchten en Barbaren weegt de mapgenerator anders)
    startGame();
    await until(() => phase === "roll", 15000);
    await sleep(5000); // intro (tegels, rover, eerste beurt) laten uitspelen
    return gameStarted;
  }

  // ---------- Eén worp ----------
  async function oneThrow() {
    const t0 = performance.now();
    const results0 = diceResults;
    const glow = $("glow");
    const attacks0 = isBB() ? Barbarians.attacks : 0;
    await until(() => !busyReason("roll"), 30000); // tsunami en tornado komen vóór het dobbelen
    roll();
    // stenen landen (dice-result) of het vangnet in js/dice.js
    const landed = await until(() => diceResults > results0, 13000);
    // Burchten en Barbaren: eerst een eventuele aanval van de Noormannen (krachtmeting, plunderen, terugvaren)
    // en de kaartruggen van een poort; pas daarna begint de lichtdans (vandaar ook langer wachten op de dans)
    if (isBB()) await until(() => !shipBusy && !attackBusy && !(Barbarians.busy && Barbarians.pos >= 7), 30000);
    // lichtdans: canvas gaat aan en weer uit (0×0 als hij klaar is)
    await until(() => glow.width > 0, isBB() ? 8000 : 4000);
    await until(() => glow.width === 0, 12000);
    await sleep(1500); // kaarten vliegen
    // Na een 7 (bij Burchten en Barbaren pas na de eerste aanval): struikrover of zeerover echt verzetten,
    // zoals aan tafel, en de animatie (sprong / draaikolk) laten uitspelen
    let moved = "";
    if (Rover.choosing) {
      const land = model.tiles.filter((t) => Board.LAND.has(t.terrain) && t.terrain !== "burcht" && t.id !== Rover.tile);
      const sea = isBB() && Pirate.choosing ? model.seaHexes || [] : [];
      if (sea.length && Math.random() < 0.5) {
        const h = sea[Math.floor(Math.random() * sea.length)];
        moved = Pirate.place(`${h.q},${h.r}`) ? "zeerover" : "";
        await sleep(6200);
      } else if (land.length) {
        moved = Rover.place(land[Math.floor(Math.random() * land.length)].id) ? "struikrover" : "";
        await sleep(3200);
      }
      if (Rover.choosing) Rover.cancel(); // niet gelukt: niet blijven hangen
    }
    // Kraken (dubbel gegooid en er ligt een boot binnen bereik): naar een vak met een boot, aanval laten uitspelen
    await until(() => !krakenBusy, 15000);
    if (krakenPick?.step === "vak") {
      placeKraken(krakenPick.prey[0]);
      await until(() => !krakenBusy, 20000);
      if (krakenPick?.step === "boot") { chooseKrakenBoat(krakenPick.options[0]); await sleep(100); await until(() => !krakenBusy, 20000); }
      moved = "kraken";
    }
    await until(() => !busyReason("end") && Date.now() >= lockUntil, 60000); // kaarten landen, vulkaan, Dwaalbos, reus, burcht
    endTurn();
    if (winBusy()) { await until(() => winner.step === "kroon", 30000); Winner.act("verder"); endTurn(); } // iemand wint: verder spelen
    await sleep(3200); // komeet + banier van de beurtwissel
    const extra = isBB() ? { gebeurtenis: lastRoll?.event ?? "-", noormannen: Barbarians.pos, aanval: Barbarians.attacks > attacks0 } : {};
    return { landed, ms: Math.round(performance.now() - t0), verzet: moved, ...extra };
  }

  // ---------- Hoofdlus ----------
  async function run(n = 100) {
    if (running) { console.warn("Stresstest loopt al"); return; }
    running = true; stopAsked = false; losses = []; gaps = [];
    title = document.title;
    addEventListener("webglcontextlost", onLost, true);
    addEventListener("webglcontextrestored", onLost, true);
    addEventListener("dice-result", countResult);
    const data = { start: new Date().toISOString(), n, done: 0, ua: navigator.userAgent, seaMode: Sea.mode, rows: [], finished: false };
    save(data);
    try {
      if (!(await ensureGame())) { console.warn("Stresstest: spel startte niet"); return; }
      lastFrame = 0; rafId = requestAnimationFrame(watchFrames);
      console.info(`Stresstest: ${n} worpen, zee = ${Sea.mode} (±12 s per worp, ≈ ${Math.round((n * 12) / 60)} min)`);
      for (let i = 1; i <= n && !stopAsked; i++) {
        document.title = `Stresstest ${i}/${n}`;
        if (!gameStarted) { console.warn("Stresstest: spel gestopt"); break; }
        await until(() => phase === "roll" && !Rover.choosing && !DevCards.busy, 15000);
        const lostBefore = losses.filter((l) => !l.meant).length;
        const r = await oneThrow();
        const row = { worp: i, ...r, ...frameStats(), ...gpuState(), webglKwijt: losses.filter((l) => !l.meant).length - lostBefore };
        data.rows.push(row);
        data.done = i;
        save(data);
        if (!r.landed || row.webglKwijt || row.zee === "WEG") console.warn("Stresstest: probleem bij worp", row);
        else if (i % 10 === 0) console.info(`Stresstest: ${i}/${n} goed (${row.fps} fps, langste frame ${row.maxMs} ms)`);
      }
      data.finished = !stopAsked;
      data.losses = losses;
      save(data);
    } finally {
      cancelAnimationFrame(rafId);
      removeEventListener("webglcontextlost", onLost, true);
      removeEventListener("webglcontextrestored", onLost, true);
      removeEventListener("dice-result", countResult);
      document.title = title;
      running = false;
    }
    report();
  }
  function countResult() { diceResults++; }

  function stop() { stopAsked = true; }

  // Samenvatting van de laatste test (ook na een crash: wat er tot dan toe bewaard is)
  function report() {
    const d = load();
    if (!d) { console.info("Nog geen stresstest gedaan"); return null; }
    const rows = d.rows || [];
    const bad = rows.filter((r) => !r.landed || r.webglKwijt || r.zee === "WEG");
    const sum = {
      gestart: d.start,
      zee: d.seaMode,
      worpen: `${rows.length}/${d.n}`,
      afgemaakt: d.finished ? "ja" : "NEE (gestopt, of de pagina liep vast/crashte)",
      problemen: bad.length,
      webglKwijt: rows.reduce((a, r) => a + (r.webglKwijt || 0), 0),
      stenenZonderUitslag: rows.filter((r) => !r.landed).length,
      gemFps: rows.length ? Math.round(rows.reduce((a, r) => a + r.fps, 0) / rows.length) : 0,
      langsteFrameMs: rows.length ? Math.max(...rows.map((r) => r.maxMs)) : 0,
      haperingen: rows.reduce((a, r) => a + r.hitches, 0),
      ...(rows.some((r) => "aanval" in r) ? {
        aanvallen: rows.filter((r) => r.aanval).length,
        struikroverVerzet: rows.filter((r) => r.verzet === "struikrover").length,
        zeeroverVerzet: rows.filter((r) => r.verzet === "zeerover").length,
      } : {}),
    };
    console.info("Stresstest:", sum);
    if (bad.length) console.table(bad);
    return sum;
  }

  // ?stresstest=100 in de adresbalk: na het laden vanzelf beginnen
  const q = new URLSearchParams(location.search).get("stresstest");
  if (q) setTimeout(() => run(Math.max(1, parseInt(q, 10) || 100)), 1500);

  return { run, stop, report, get running() { return running; }, rows: () => load()?.rows || [] };
})();
