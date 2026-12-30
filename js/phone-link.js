// Telefoonkant van de verbinding met het bord (js/lobby.js), voor de dobbeltelefoon (controller.js) en de host (host.js):
// joinen met de roomcode, hartslag, en bij elke storing vanzelf terugkomen. Het joinscherm (#code, #btn-join, #status,
// #step-join, #step-joined) is op beide pagina's hetzelfde en hoort hierbij.
//
//   PhoneLink.start({ role, onMessage, onBeat })  role "host", of niets voor een dobbeltelefoon; onBeat elke 2 s
//   PhoneLink.send(msg)                           false = geen verbinding
//   PhoneLink.side                                de plek die het bord gaf: "links", "rechts" of "host"
const PhoneLink = (() => {
  const PREFIX = "hexbord-";      // zelfde als in lobby.js
  const BEAT_MS = 2000;           // zo vaak een ping; het bord antwoordt
  const SILENT_MS = 8000;         // zo lang niets gehoord = weg (scherm uit, wifi weg): WebRTC meldt dat zelf vaak niet
  const CONNECT_MS = 12000;       // zo lang mag verbinden duren
  const SLOW_MS = 2500;           // korter weg dan dit: het spelscherm blijft gewoon staan
  const FIRST_MS = 60000;         // code uit de QR-link klopt: een minuut blijven proberen
  const AWAY_MS = 10 * 60000;     // bord kwijt (herladen, potje later verder): tien minuten blijven proberen
  const FULL_MS = 30000;          // room vol: een net weggevallen telefoon houdt zijn plek nog even bezet
  const KEY = "hexbord-telefoon"; // sessionStorage: wie deze telefoon is, voor na herladen
  const $ = (id) => document.getElementById(id);

  let role = null, onMessage = () => {}, onBeat = () => {};
  let peer = null, conn = null, side = null, room = "";
  let beat = 0, slow = 0, retry = 0, giveUp = 0;
  let heard = 0, until = 0, tries = 0, fullSince = 0;
  let replaced = false; // een andere telefoon heeft deze plek overgenomen: niet zelf terugkomen

  // Dezelfde telefoon (id) krijgt na herladen meteen zijn plek terug, en na een herstart van het bord zijn oude kant
  let self = null;
  try { self = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* opslag geblokkeerd */ }
  self ??= { id: Math.random().toString(36).slice(2) + Date.now().toString(36) };
  function remember() {
    Object.assign(self, { room, side });
    try { sessionStorage.setItem(KEY, JSON.stringify(self)); } catch { /* opslag geblokkeerd */ }
  }

  // ---------- Joinscherm ----------
  function setStatus(text) { $("status").textContent = text; }
  function showGame(on) {
    $("step-join").hidden = on;
    $("step-joined").hidden = !on;
  }

  // ---------- Verbinden ----------
  // Alles van de vorige poging weg; wat er daarna nog van binnenkomt telt niet meer mee (peer en conn zijn anders)
  function drop() {
    clearInterval(beat);
    for (const t of [slow, retry, giveUp]) clearTimeout(t);
    retry = 0;
    const old = peer;
    peer = conn = null;
    old?.destroy();
  }

  function join() {
    const code = $("code").value.trim().toUpperCase();
    if (code.length !== 4) { setStatus("Vul een code van 4 letters in."); return; }
    if (typeof Peer === "undefined") { setStatus("De pagina is niet goed geladen. Herlaad hem."); return; }
    drop();
    room = code;
    $("btn-join").disabled = true;
    setStatus(side ? "Opnieuw verbinden…" : "Verbinden…");
    KeepAwake.on();
    const me = peer = new Peer();
    giveUp = setTimeout(() => lost("Het bord antwoordt niet."), CONNECT_MS);
    me.on("open", () => {
      if (me !== peer || conn) return;
      const c = conn = me.connect(PREFIX + code, { reliable: true, metadata: { role, id: self.id, side: self.room === code ? self.side : null } });
      c.on("open", () => {
        if (c !== conn) return;
        clearTimeout(giveUp);
        heard = Date.now();
        beat = setInterval(tick, BEAT_MS);
      });
      c.on("data", (msg) => { if (c === conn) receive(msg); });
      c.on("close", () => { if (c === conn) lost("Verbinding verbroken."); });
    });
    me.on("error", (err) => {
      // Zolang het bord zelf nog antwoordt, maakt een storing bij de server (internet even weg) niets uit
      if (me !== peer || conn?.open) return;
      lost(err.type === "peer-unavailable" ? "Room niet gevonden. Klopt de code?" : `Verbinden lukt niet (${err.type}).`);
    });
  }

  function receive(msg) {
    heard = Date.now();
    if (msg?.type === "full") { fullSince ||= heard; return; } // het bord sluit zo zelf
    if (msg?.type === "replaced") { replaced = true; return; }
    until = heard + AWAY_MS;
    if (msg?.type === "pong") return;
    if (msg?.type === "welcome") {
      clearTimeout(slow);
      tries = fullSince = 0;
      side = msg.side;
      remember();
      setStatus("");
      showGame(true);
    }
    onMessage(msg);
  }

  // Verbinding weg of niet gelukt: vanzelf opnieuw, zolang dat zin heeft
  function lost(why) {
    drop();
    showGame(false);
    $("btn-join").disabled = false;
    if (replaced) { setStatus("Een andere telefoon heeft het overgenomen."); return; }
    if (Date.now() > (fullSince ? fullSince + FULL_MS : until)) {
      setStatus(fullSince ? "Deze room is al vol." : why);
      fullSince = 0;
      return;
    }
    setStatus(fullSince ? "Deze room is al vol. Nog even proberen…" : side ? "Het bord is even weg. Opnieuw verbinden…" : `${why} Nog eens proberen…`);
    retry = setTimeout(join, tries++ ? (fullSince ? 3000 : 5000) : 1000);
  }

  // ---------- Hartslag ----------
  // Stil gevallen: opnieuw joinen. Het bord geeft dezelfde plek terug; duurt het langer, dan komt het joinscherm in beeld
  function again() {
    if (replaced) { lost(""); return; }
    join();
    slow = setTimeout(() => showGame(false), SLOW_MS);
  }
  function tick() {
    if (Date.now() - heard > SILENT_MS) { again(); return; }
    send({ type: "ping" });
    onBeat();
  }
  // Scherm weer aan: meteen kijken of het bord er nog is, en weer een minuut blijven proberen (ook als hij het had opgegeven)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || replaced || !(side || retry)) return;
    until = Math.max(until, Date.now() + FIRST_MS);
    if (!peer) join(); else if (conn?.open && Date.now() - heard > SILENT_MS) again();
  });

  function send(msg) {
    if (!conn?.open) return false;
    conn.send(msg);
    return true;
  }

  function start(o) {
    ({ role = null, onMessage, onBeat = () => {} } = o);
    const byHand = () => { replaced = false; tries = until = fullSince = 0; join(); };
    $("btn-join").addEventListener("click", byHand);
    $("code").addEventListener("keydown", (e) => { if (e.key === "Enter") byHand(); });
    // Code uit de QR-link: meteen joinen
    const code = new URLSearchParams(location.search).get("room");
    if (!code) return;
    $("code").value = code;
    until = Date.now() + FIRST_MS;
    join();
  }

  return { start, send, get side() { return side; }, get connected() { return Boolean(conn?.open); } };
})();
